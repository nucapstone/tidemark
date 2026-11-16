"""
Holds `TidePairs`, the tide's reading of every gauge the lab keeps at each
pass beside the constituents each fit keeps and how far the reading misses
across gaps of each length at the anchors, for the `pairings` step in
`tidemark.analysis.matchup.steps` to split into its tables.
"""

from collections.abc import Iterable, Mapping
from functools       import partial
from numpy.random    import default_rng
from polars          import DataFrame, Float64, col, concat, lit
from pydantic        import BaseModel, InstanceOf
from typing          import NamedTuple, Self

from tidemark.analysis.matchup.pairing import Pairing, gathered
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.tides.frames    import ConstituentSchema, OutageSchema, READ
from tidemark.analysis.tides.gaps      import Gaps
from tidemark.analysis.tides.readings  import TidePair
from tidemark.sources.gauges.frames    import KEY, Placement


class Fit(NamedTuple):
    """
    What the tide fit gives at one gauge the lab keeps.
    """

    constituents: DataFrame | None
    """
    The constituents the fit keeps, or none where no tide was fit.
    """

    read: DataFrame
    """
    Each pass holding a reading on both sides, beside the columns `READ`
    names.
    """

    trials: DataFrame | None
    """
    The stretches hidden at an anchor beside its key, or none elsewhere.
    """


class TidePairs(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The tide's reading of every gauge the lab keeps at each pass, beside the
    constituents each fit keeps and the miss the anchors measure.
    """

    constituents: InstanceOf[DataFrame]
    """
    The constituents each fit keeps, as `ConstituentSchema` lays them out.
    """

    gaps: Gaps
    """
    How far the tide's reading misses across gaps of each length at the
    anchors.
    """

    read: InstanceOf[DataFrame]
    """
    Each pass holding a reading on both sides at each gauge, beside the
    columns `READ` names and the error of the tide's reading.
    """

    @staticmethod
    def fitted(
        config  : PipelineConfig,
        pairing : Pairing,
        placed  : Mapping[str, Placement]
    ) -> Fit | None:
        """
        Fits the tide of `pairing` and reads the gauge from it at every
        pass, hiding `gap_trials` stretches of each length in `gap_hours`
        where the gauge is an anchor, or does neither where the lab drops
        the gauge.

        Args:
            config  : The settings naming the gauges reading a dry bed, the
                      lengths and the count of the stretches hidden at each
                      anchor, and the seed they are drawn from.
            pairing : The gauge's series beside the passes over it.
            placed  : Whether each gauge is an anchor and its latitude,
                      under its key, as `Placement.placed` gives them.
        """
        if pairing.dropped:
            return None

        reading = TidePair(
            dry      = pairing.station in config.dry_beds,
            latitude = placed[pairing.station].latitude,
            pairing  = pairing
        )

        return Fit(
            constituents = None if reading.tide is None else reading.tide.constituents,
            read         = reading.read,
            trials       = reading.trials(
                count = config.gap_trials,
                gaps  = config.gap_hours,
                rng   = default_rng([config.seed, *pairing.station.encode()])
            ).with_columns(station=lit(pairing.station))
            if placed[pairing.station].anchor else None
        )

    @classmethod
    def joined(cls, fits: Iterable[Fit | None]) -> Self:
        """
        Joins the fit `fitted` gives at each gauge, setting on each reading
        the error the anchors measure across a gap as long as its own, the
        error interpolated linearly between the lengths hidden and left
        empty past the longest.
        """
        kept = [fit for fit in fits if fit]
        gaps = Gaps.measured(fit.trials for fit in kept if fit.trials is not None)

        return cls(
            constituents = ConstituentSchema.stacked(
                fit.constituents for fit in kept if fit.constituents is not None
            ).sort(KEY, "constituent"),
            gaps = gaps,
            read = gaps.errored(
                concat(
                    [
                        OutageSchema.empty().with_columns(
                            lit(None, Float64).alias(name) for name in READ
                        ),
                        *(fit.read for fit in kept)
                    ],
                    how = "diagonal_relaxed"
                )
            )
        )

    def outages(self, window_minutes: int) -> DataFrame:
        """
        Picks out each pass whose readings on either side sit further apart
        than `window_minutes`, beside its height less the tide's reading of
        the gauge.

        Returns:
            The passes, as `OutageSchema` lays them out.
        """
        return (
            self.read.filter(col("gap_minutes") > window_minutes)
                     .with_columns(
                         residual = col("height_navd88_2010") - col("tide_level_navd88")
                     )
                     .select(OutageSchema.columns())
                     .sort(KEY, "time")
        )

    @classmethod
    def over(
        cls,
        config   : PipelineConfig,
        pairings : Iterable[Pairing],
        placed   : Mapping[str, Placement]
    ) -> Self:
        """
        Fits the tide of each of `pairings` through `fitted`, several gauges
        at a time, and joins the fits through `joined`.

        Args:
            config   : The settings `fitted` reads.
            pairings : Each gauge's series beside the passes over it.
            placed   : Whether each gauge is an anchor and its latitude,
                       under its key, as `Placement.placed` gives them.
        """
        return cls.joined(
            gathered(read=partial(cls.fitted, config, placed=placed), gauges=pairings)
        )
