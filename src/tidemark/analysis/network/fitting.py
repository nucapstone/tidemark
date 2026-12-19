"""
Holds `Fitting`, the passes the network fit reads laid out once for the
four tables it computes: each gauge's baseline, the curves of how its median
settles, the fit of every gauge and pass together, and the fold that holds
each gauge, with the gauges at its place, out of that fit.
"""

from collections.abc import Mapping
from functools       import cached_property
from polars          import DataFrame, Series, col, concat, lit
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.geodesy.geoid    import GeoidGrid
from tidemark.analysis.network.fits     import Network, RIDGE_DELTA, RIDGE_HALF
from tidemark.analysis.network.frames   import BaselineSchema, CurveSchema, FitSchema, FoldSchema, Role
from tidemark.analysis.network.medians  import Medians, weighted_median
from tidemark.analysis.network.variance import Setting, Variance, VarianceMode
from tidemark.sources.gauges.frames     import KEY

READ = [KEY, "cycle_number", "pass_number"]
"""
The columns naming one pass at one gauge.
"""


class Fitting(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The passes the fits read, the anchors holding the zero point, and the
    elevations each gauge held out is measured against.
    """

    passes: InstanceOf[DataFrame]
    """
    One row per pass at each gauge the fits keep, holding its keys, `time`,
    `residual`, `level`, `cross_track` in kilometers, `spread` and
    `tide_error` in meters, and `scale`, the standard deviation of the
    level's error in meters.
    """

    places: frozendict[str, str]
    """
    The place of each gauge, so the sensors at one place are held out
    together.
    """

    priors: InstanceOf[DataFrame]
    """
    One row per anchor, holding `station`, the `elevation` that fixes its
    zero point, its `sigma`, and `anchor`.
    """

    references: InstanceOf[DataFrame]
    """
    One row per gauge a fold measures, holding `station`, the `elevation`
    in meters it is measured against, and its `role`.
    """

    calibrate_priors: bool = False
    """
    Whether bootstrap intervals perturb active anchor prior targets by
    their survey uncertainties beside resampling whole passes.
    """

    hierarchical: bool = False
    """
    Whether `fits` and `folds` weight observations by fold-clean Empirical
    Bayes site and Level 2 variance components estimated through `Variance`.
    """

    paired: InstanceOf[DataFrame] | None = None
    """
    Optional secondary-product rows paired against anchor Level 3 passes to
    identify stream-specific Level 3 minus Level 2 offsets without altering
    target rows.
    """

    settings: frozendict[str, Setting] | None = None
    """
    Optional coastal setting mapping per gauge read by `Variance.estimate`,
    defaulting to Maine's shipped setting table where none is given.
    """

    sigma_delta: float | None = None
    """
    The prior standard deviation in meters on stream-specific Level 3 minus
    Level 2 offsets, or none to omit inter-product offsets.
    """

    sigma_half: float | None = None
    """
    The prior standard deviation in meters on each pass's KaRIn
    left-versus-right half-swath offset jump, or none to omit it.
    """

    sigma_quad: float | None = None
    """
    The prior standard deviation in meters per square kilometer on each
    pass's opt-in symmetric quadratic baseline dilation term, or none to
    leave it out.
    """

    variance_mode: VarianceMode = VarianceMode.GLOBAL
    """
    Which variance model `Variance.estimate` applies when `hierarchical` is
    enabled, defaulting to `VarianceMode.GLOBAL` for cross-region
    generalization.
    """

    @cached_property
    def network(self) -> Network:
        """
        Sets every kept pass at every gauge beside the anchors, pairing
        anchor Level 3 and Level 2 passes when `paired` and `sigma_delta`
        are both configured.
        """
        rows = self.passes.select(
            *READ,
            "time",
            "level",
            "cross_track",
            "scale",
            *[name for name in ("product", "stream") if name in self.passes.columns]
        )

        if (
            self.paired          is not None
            and self.sigma_delta is not None
            and "product"            in rows.columns
        ):
            secondary = self.paired.select(
                [name for name in rows.columns if name in self.paired.columns]
            )
            rows = Network.paired(
                anchors   = self.priors.filter(col("anchor"))[KEY].to_list(),
                primary   = rows,
                secondary = secondary
            )

        return Network(
            calibrate_priors = self.calibrate_priors,
            priors           = self.priors,
            rows             = rows,
            sigma_delta      = self.sigma_delta,
            sigma_half       = self.sigma_half,
            sigma_quad       = self.sigma_quad
        )

    @classmethod
    def anchored(cls, stations: DataFrame) -> DataFrame:
        """
        Measures each anchor's fold against zero, the zero point the agency
        fixed. A target holds no reference until its survey elevations ship.

        Returns:
            One row per anchor holding `station`, `elevation`, and `role`.
        """
        return stations.filter(col("anchor")).select(
            KEY,
            elevation = lit(0.0),
            role      = lit(Role.ANCHOR)
        )

    def baseline(self, resamples: int, seed: int) -> DataFrame:
        """
        Takes each gauge's median residual over its kept passes.
        """
        return self.medians("residual").baseline(resamples, seed).select(
            BaselineSchema.columns()
        )

    def curves(self, orderings: int, resamples: int, seed: int) -> DataFrame:
        """
        Takes each gauge's median residual after its first passes, in time
        order and in random orders.
        """
        return self.medians("residual").curves(orderings, resamples, seed).select(
            CurveSchema.columns()
        )

    def fits(self, resamples: int, seed: int) -> DataFrame:
        """
        Solves for each gauge's fitted elevation beside each pass's terms,
        applying hierarchical Empirical Bayes weighting when configured,
        empty where no pass is kept.
        """
        if self.passes.is_empty():
            return FitSchema.empty()

        network = self.network

        if self.hierarchical:
            network = Variance.estimate(
                network,
                mode     = self.variance_mode,
                settings = self.settings
            ).weighted(network)

        return network.fit(resamples, seed).select(FitSchema.columns())

    def folds(self, resamples: int, seed: int) -> DataFrame:
        """
        Holds each gauge out with the gauges at its place and reads its
        elevation from its own passes, beside the single-gauge baseline's
        over the same passes, each against the elevation the gauge's
        reference gives, empty where no pass is kept.

        When `hierarchical` is enabled, variance components are re-estimated
        strictly from the gauges outside each held-out place so no held-out
        residual leaks into its own weighting.
        """
        if self.passes.is_empty():
            return FoldSchema.empty()

        network = self.network

        if self.hierarchical:
            parts = []

            for station in network.system.stations:
                single = self.references.filter(col(KEY) == station)

                if single.is_empty() or not network.used(station, self.places).any():
                    continue

                weighted = Variance.estimate(
                    network,
                    mode     = self.variance_mode,
                    settings = self.settings,
                    skip     = network.away(places=self.places, station=station)
                ).weighted(network)
                parts.append(weighted.held_out(single, resamples, seed, self.places))

            held = concat(parts) if parts else DataFrame()
        else:
            held = network.held_out(
                self.references,
                resamples,
                seed,
                self.places
            )

        if held.is_empty():
            return FoldSchema.empty()

        rows     = network.rows
        passes   = self.medians("level")
        baseline = DataFrame(
            [
                {
                    KEY      : station,
                    "median" : float(
                        weighted_median(
                            *Medians.arrays(
                                passes.residuals.join(
                                    rows.filter(
                                        Series(
                                            network.used(station, self.places)[
                                                :len(rows)
                                            ]
                                        )
                                    ).select(READ),
                                    how = "semi",
                                    on  = READ
                                ).sort("time")
                            )
                        )
                    )
                }
                for station in held[KEY]
            ]
        )

        return (
            held.join(baseline, on=KEY)
                .join(self.references.select(KEY, "role"), how="left", on=KEY)
                .with_columns(
                    baseline_difference = col("median") - col("reference"),
                    difference          = col("elevation") - col("reference"),
                    place               = col(KEY).replace_strict(
                        self.places,
                        default = col(KEY)
                    )
                )
                .select(FoldSchema.columns())
        )

    def medians(self, residual: str) -> Medians:
        """
        Sets each kept pass's `residual` or level beside the weight it
        carries.
        """
        return Medians(
            residuals = self.passes.select(
                *READ,
                "time",
                "spread",
                "tide_error",
                residual = residual
            )
        )

    @classmethod
    def read(
        cls,
        *,
        pairs      : DataFrame,
        references : DataFrame,
        residuals  : DataFrame,
        rows       : DataFrame,
        stations   : DataFrame
    ) -> Self:
        """
        Reads the passes the fits keep from `pairs` and the `rows` that
        screen them, and the anchors from the catalog and the residuals.

        Args:
            pairs: One row per pass at each gauge, holding `spread`, the
                   height's uncertainty in meters, beside its keys, its
                   instant, its residual, and the tide's error.
            references: The elevation each gauge's fold is measured against,
                        under its role.
            residuals: The statistics of each gauge's residuals, whose
                       `level_sigma` the anchors' priors read.
            rows: What the fits read at each pass beyond `pairs`.
            stations: The station catalog's rows.
        """
        passes = (
            pairs.join(
                rows.filter(~col("screened"), ~col("damaged")).select(
                    *READ,
                    "product",
                    "cross_track",
                    "distance_to_water"
                ),
                on = [*READ, "product"]
            )
            .with_columns(
                level = col("height_navd88_2010") + col("distance_to_water"),
                scale = (
                    col("spread").pow(2) + col("tide_error").fill_null(0).pow(2)
                ).sqrt()
            )
            .sort(KEY, "time")
        )

        return cls(
            passes = passes,
            places = frozendict(stations.select(KEY, "name").iter_rows()),
            priors = (
                stations.filter(
                    col("anchor"),
                    col(KEY).is_in(passes[KEY].unique())
                )
                        .select(KEY)
                        .join(
                            (
                                residuals.group_by(KEY)
                                         .agg(sigma=col("level_sigma").median())
                            ),
                            how = "left",
                            on  = KEY
                        )
                        .select(
                            KEY,
                            anchor    = lit(True),
                            elevation = lit(0.0),
                            sigma     = col("sigma").fill_null(GeoidGrid.SIGMA)
                        )
            ),
            references = references
        )

    def transfer(
        self,
        *,
        calibrate_priors : bool             = True,
        hierarchical     : bool             = True,
        paired           : DataFrame | None = None,
        settings         : Mapping[str, Setting] | None = None,
        sigma_delta      : float | None                 = RIDGE_DELTA,
        sigma_half       : float | None                 = RIDGE_HALF,
        sigma_quad       : float | None                 = None,
        variance_mode    : VarianceMode                 = VarianceMode.GLOBAL
    ) -> Self:
        """
        Configures the joint datum-transfer model with paired-anchor
        stream-specific inter-product offsets, KaRIn half-swath jump
        regularization, fold-clean variance weighting, and parametric anchor
        prior bootstrap calibration.
        """
        return self.model_copy(
            update = {
                "calibrate_priors" : calibrate_priors,
                "hierarchical"     : hierarchical,
                "paired"           : paired if paired is not None else self.paired,
                "settings"         : frozendict(
                    settings
                ) if settings is not None else self.settings,
                "sigma_delta"      : sigma_delta,
                "sigma_half"       : sigma_half,
                "sigma_quad"       : sigma_quad,
                "variance_mode"    : variance_mode
            }
        )
