"""
Holds `Pairing`, which screens one gauge's water level series and pairs each
pass over the gauge with the level interpolated to the pass's instant, for
the steps in `tidemark.analysis.matchup.steps` to gather across every gauge.
"""

from collections.abc import Iterable
from functools       import cached_property
from polars          import DataFrame, col, lit
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.pipeline.config import PipelineConfig, Span
from tidemark.sources.gauges.frames    import Instant, KEY, SeriesFrame, SeriesSchema
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.gauges.series    import GaugeSeries
from tidemark.sources.storage.store    import Snapshot
from tidemark.sources.swot.frames      import PassHeightFrame


class Pairing(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge's series beside the passes over it and whether the lab drops
    the gauge.
    """

    passes: InstanceOf[DataFrame]
    """
    The gauge's rows of the heights table, holding each pass's cycle and
    pass number, its instant, and its height on NAVD 88 at epoch 2010.0.
    """

    series: GaugeSeries
    """
    The gauge's series.
    """

    window_minutes: int
    """
    The most minutes apart the readings on either side of a pass may sit.
    """

    dropped: bool = False
    """
    Whether the lab drops the gauge, which leaves its passes unpaired.
    """

    @property
    def pairs(self) -> DataFrame:
        """
        Pairs each pass with the gauge's level at the pass's instant,
        interpolated linearly in time between the readings on either side
        that `screened` keeps, as Fan and colleagues interpolate a gauge's
        level to the instant of a pass. A reading taken at the instant of a
        pass is the one before it, and the level runs from that reading by
        the change to the next per microsecond times the microseconds since.

        Returns:
            One row per pass whose readings on either side sit within
            `window_minutes` of each other, holding the pass's keys, its
            instant and height, the level, the gap between the two
            readings, and the residual, the height less the level, and no
            row where the gauge is `dropped`.
        """
        if self.dropped:
            return self.passes.clear()

        time, before = col("time"), col("before")
        gap          = col("after") - before
        readings     = self.screened.select(time.cast(Instant), "navd88_meters")
        level        = col("level_before") + (
            col("level_after") - col("level_before")
        ) / gap.dt.total_microseconds() * (time - before).dt.total_microseconds()

        return (
            self.passes.with_columns(time.cast(Instant))
            .sort("time")
            .join_asof(
                readings.select(before="time", level_before="navd88_meters"),
                left_on  = "time",
                right_on = "before"
            )
            .join_asof(
                readings.select(after="time", level_after="navd88_meters"),
                allow_exact_matches = False,
                left_on             = "time",
                right_on            = "after",
                strategy            = "forward"
            )
            .with_columns(
                gap_minutes  = gap.dt.total_minutes(fractional=True),
                level_navd88 = level,
                station      = lit(self.station)
            )
            .with_columns(residual=col("height_navd88_2010") - col("level_navd88"))
            .filter(col("gap_minutes") <= self.window_minutes)
            .drop("after", "before", "level_after", "level_before")
        )

    @cached_property
    def readings(self) -> SeriesFrame:
        """
        Reads the gauge's series over the days its passes span, once for
        `pairs` and `removed` alike.
        """
        times = self.passes["time"]

        return self.series.frame(
            Span(times.min().date(), times.max().date())
        )

    @property
    def removed(self) -> dict[str, int]:
        """
        Counts the readings of `readings` each screen removes, `dropped`
        every one where the gauge is `dropped`, and otherwise `qartod` each
        one `SeriesSchema.failed` matches and `no_distance` each other one
        `SeriesSchema.no_distance` matches.
        """
        if self.dropped:
            return {"dropped": self.readings.height}

        failed = SeriesSchema.failed()

        return self.readings.select(
            no_distance = (SeriesSchema.no_distance() & ~failed).sum(),
            qartod      = failed.sum()
        ).row(0, named=True)

    @property
    def screened(self) -> SeriesFrame:
        """
        Leaves out of `readings` each reading with no level and each reading
        either screen of `removed` counts.
        """
        return self.readings.filter(
            col("navd88_meters").is_not_null(),
            ~SeriesSchema.failed(),
            ~SeriesSchema.no_distance()
        )

    @property
    def station(self) -> str:
        """
        Reads the key the station catalog files the gauge under.
        """
        return self.series.station

    @classmethod
    def over(
        cls,
        config  : PipelineConfig,
        heights : PassHeightFrame,
        ratings : Ratings,
        series  : Iterable[Snapshot[GaugeSeries]]
    ) -> list[Self]:
        """
        Sets each gauge's series beside the passes over it, one for each
        gauge the heights table holds a pass at whose series `tidemark fetch
        gauges` has kept, so a gauge with no series fetched pairs no pass.

        Args:
            config  : The settings naming the window between two readings.
            heights : The height each pass gives at each gauge.
            ratings : The lab's rating of each gauge.
            series  : The snapshot of each gauge's series.
        """
        passes = heights.select(
            KEY,
            "cycle_number",
            "pass_number",
            "time",
            "height_navd88_2010"
        ).partition_by(KEY, as_dict=True, include_key=False)

        return [
            cls(
                dropped        = snapshot.record.station in ratings.dropped,
                passes         = passes[(snapshot.record.station,)],
                series         = snapshot.record,
                window_minutes = config.window_minutes
            )
            for snapshot in series
            if snapshot.paths and (snapshot.record.station,) in passes
        ]

