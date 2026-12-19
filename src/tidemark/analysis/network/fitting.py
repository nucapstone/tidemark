"""
Holds `Fitting`, the passes the network fit reads laid out once for the
four tables it computes: each gauge's baseline, the curves of how its median
settles, the fit of every gauge and pass together, and the fold that holds
each gauge, with the gauges at its place, out of that fit.
"""

from functools import cached_property
from polars    import DataFrame, Series, col, lit
from pydantic  import BaseModel, InstanceOf

from tidemark.analysis.geodesy.geoid   import GeoidGrid
from tidemark.analysis.network.fits    import Network
from tidemark.analysis.network.frames  import BaselineSchema, CurveSchema, FitSchema, FoldSchema, Role
from tidemark.analysis.network.medians import Medians, weighted_median
from tidemark.sources.gauges.frames    import KEY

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

    @cached_property
    def network(self) -> Network:
        """
        Sets every kept pass at every gauge beside the anchors.
        """
        return Network(
            priors = self.priors,
            rows   = self.passes.select(
                *READ,
                "time",
                "level",
                "cross_track",
                "scale"
            )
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
        Solves for each gauge's fitted elevation beside each pass's offset
        and tilt, empty where no pass is kept.
        """
        if self.passes.is_empty():
            return FitSchema.empty()

        return self.network.fit(resamples, seed).select(FitSchema.columns())

    def folds(self, resamples: int, seed: int) -> DataFrame:
        """
        Holds each gauge out with the gauges at its place and reads its
        elevation from its own passes, beside the single-gauge baseline's
        over the same passes, each against the elevation the gauge's
        reference gives, empty where no pass is kept.
        """
        if self.passes.is_empty():
            return FoldSchema.empty()

        held = self.network.held_out(
            self.references,
            resamples,
            seed,
            self.places
        )

        if held.is_empty():
            return FoldSchema.empty()

        rows     = self.network.rows
        passes   = self.medians("level")
        baseline = DataFrame(
            [
                {
                    KEY      : station,
                    "median" : float(
                        weighted_median(
                            *Medians.arrays(
                                passes.residuals.filter(
                                    Series(
                                        self.network.used(station, self.places)[
                                            :len(rows)
                                        ]
                                    )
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
    ) -> "Fitting":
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
