"""
Holds `TidePairs`, the tide's reading of every gauge the lab keeps at each
pass beside the constituents each fit keeps and how far the reading misses
across gaps of each length at the anchors, for the `pairings` step in
`tidemark.analysis.matchup.steps` to split into its tables.
"""

from collections.abc import Iterable, Mapping
from numpy.random    import default_rng
from operator        import attrgetter
from polars          import DataFrame, Float64, col, concat, lit
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.matchup.pairing import Pairing, gathered
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.tides.frames    import ConstituentSchema, OutageSchema, READ
from tidemark.analysis.tides.gaps      import Gaps
from tidemark.analysis.tides.readings  import TidePair
from tidemark.sources.gauges.frames    import KEY, Placement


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
        Fits the tide of each of `pairings` the lab does not drop and
        reads each gauge from it at every pass, several gauges at a time,
        setting on each reading the error the anchors measure across a gap
        as long as its own, from `gap_trials` stretches of each length in
        `gap_hours` hidden at each anchor, the error interpolated linearly
        between those lengths and left empty past the longest.

        Args:
            config   : The settings naming the gauges reading a dry bed, the
                       lengths and the count of the stretches hidden at each
                       anchor, and the seed they are drawn from.
            pairings : Each gauge's series beside the passes over it.
            placed   : Whether each gauge is an anchor and its latitude,
                       under its key, as `Placement.placed` gives them.
        """
        readings = [
            TidePair(
                dry      = pairing.station in config.dry_beds,
                latitude = placed[pairing.station].latitude,
                pairing  = pairing
            )
            for pairing in pairings
            if not pairing.dropped
        ]
        tided = gathered(read=attrgetter("read", "tide"), gauges=readings)
        gaps  = Gaps.measured(
            gathered(
                read = lambda reading: reading.trials(
                    count = config.gap_trials,
                    gaps  = config.gap_hours,
                    rng = default_rng([config.seed, *reading.pairing.station.encode()])
                ).with_columns(station=lit(reading.pairing.station)),
                gauges = [
                    reading
                    for reading in readings
                    if placed[reading.pairing.station].anchor
                ]
            )
        )

        return cls(
            constituents = ConstituentSchema.stacked(
                tide.constituents for _, tide in tided if tide
            ).sort(KEY, "constituent"),
            gaps = gaps,
            read = gaps.errored(
                concat(
                    [
                        OutageSchema.empty().with_columns(
                            lit(None, Float64).alias(name) for name in READ
                        ),
                        *(frame for frame, _ in tided)
                    ],
                    how = "diagonal_relaxed"
                )
            )
        )
