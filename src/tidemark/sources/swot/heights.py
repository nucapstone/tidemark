"""
Declares `Gathered`, the usable samples of one level of SWOT product on one
pass at one gauge, which reduces them to the one height, spread, and set of
uncertainties a row of the heights table carries. The `heights` step of the
analysis graph, which `tidemark run` computes, builds one for each pass at
each gauge.
"""

from dataclasses  import dataclass
from math         import pi, sqrt
from numpy        import isfinite, median, moveaxis, nanmedian, ndarray
from numpy.random import Generator
from polars       import DataFrame
from scipy.stats  import bootstrap, median_abs_deviation
from typing       import Self

from tidemark.analysis.pipeline.config import PipelineConfig, Reduction, Reference


@dataclass(frozen=True, kw_only=True)
class Gathered:
    """
    The usable samples of one level on one pass at one gauge, one entry per
    sample in each array, holding the height in meters on the reference the
    settings name, the random error in meters the product states, NaN for a
    level that states none, the distance in meters from the gauge, and the
    instant in microseconds since 1970 in UTC, beside each column `terms`
    holds under its name.
    """

    distances : ndarray
    errors    : ndarray
    heights   : ndarray
    instants  : ndarray
    terms     : dict[str, ndarray]

    @property
    def independent(self) -> float:
        """
        Counts the independent samples among those the height rests on,
        meaning a quarter of them, since JPL D-56407 oversamples the
        Unsmoothed file so that each pixel of 250 meters is a quarter of the
        resolution cell of 500 meters (§4.1.3).
        """
        return len(self.heights) / 4

    def kept(self, reduction: Reduction) -> Gathered:
        """
        Narrows the samples to those `reduction` keeps.
        """
        marked = reduction.kept(self.heights)

        return Gathered(
            distances = self.distances[marked],
            errors    = self.errors[marked],
            heights   = self.heights[marked],
            instants  = self.instants[marked],
            terms     = {name: values[marked] for name, values in self.terms.items()}
        )

    @classmethod
    def read(cls, part: DataFrame, reference: Reference) -> Self:
        """
        Reads the samples of one pass at one gauge out of `part`, one row
        per sample, taking each height from the column `reference` names
        beside the columns its `terms` name, and reading as NaN each random
        error the level leaves empty.
        """
        return cls(
            distances = part["distance"].to_numpy(),
            errors    = part["sample_uncertainty"].to_numpy(),
            heights   = part[reference.column].to_numpy(),
            instants  = part["time"].dt.epoch("us").to_numpy(),
            terms     = {name: part[name].to_numpy() for name in reference.terms}
        )

    def reduced(self, config: PipelineConfig, rng: Generator) -> dict[str, object]:
        """
        Reduces the samples to the row of the heights table they give,
        through the reduction `config` names.

        The analytic uncertainty and the product's own each divide a spread
        by the square root of the independent samples, scaled by √(π/2),
        the ratio of a median's standard error to a mean's over normally
        distributed values. The bootstrap resamples single samples, which
        treats each as independent, so its standard error is scaled by
        the square root of the count over `independent`. The spread excess
        is the part of the samples' standard deviation their random error
        leaves unexplained, both read as variances that add.

        Args:
            config: The settings naming the reduction, the resamples, and
                    the uncertainty the row names as the height's own.
            rng: The generator the bootstrap draws from.

        Returns:
            Each column the row carries beside its gauge and its pass, under
            the column's name, empty where the level states no random error
            or no sample kept holds the term.
        """
        reduction = config.reduction
        kept      = self.kept(reduction)
        deviation = float(Reduction.deviation(kept.heights))
        error = float(nanmedian(kept.errors)) if isfinite(kept.errors).any() else None
        scale     = sqrt(pi / 2 / kept.independent)
        resampled = bootstrap(
            (self.heights,),
            lambda heights, axis: reduction.center(moveaxis(heights, axis, -1)),
            method      = "percentile",
            n_resamples = config.resamples,
            rng         = rng,
            vectorized  = True
        )
        row = {
            config.reference.column: float(median(kept.heights)),
            "mad"                : float(median_abs_deviation(kept.heights)),
            "mean_distance"      : float(kept.distances.mean()),
            "sample_uncertainty" : error,
            "samples"            : len(kept.heights),

            "spread_excess": sqrt(
                max(deviation**2 - error**2, 0)
            ) if error is not None else None,

            "time"                 : int(median(kept.instants)),
            "time_end"             : int(kept.instants.max()),
            "time_start"           : int(kept.instants.min()),
            "uncertainty_analytic" : scale * deviation,

            "uncertainty_bootstrap": float(resampled.standard_error) * sqrt(
                len(self.heights) / self.independent
            ),

            "uncertainty_swot": scale * error if error is not None else None
        } | {
            name: float(nanmedian(values)) if isfinite(values).any() else None
            for name, values in kept.terms.items()
        }

        return row | {"uncertainty": row[config.uncertainty.column]}
