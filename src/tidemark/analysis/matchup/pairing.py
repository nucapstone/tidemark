"""
Holds `Pairing`, which screens one gauge's water level series and pairs each
pass over the gauge with the level interpolated to the pass's instant, for
the steps in `tidemark.analysis.matchup.steps` to gather across every gauge.
"""

from collections.abc import Iterable
from functools       import cached_property
from polars          import DataFrame, col, concat, lit, when
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.pipeline.config import PipelineConfig, Span
from tidemark.sources.gauges.frames    import KEY, QartodFlag, SeriesFrame
from tidemark.sources.gauges.series    import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.sources.storage.store    import Snapshot
from tidemark.sources.swot.frames      import PassHeightFrame


class Pairing(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge's series beside the passes over it.
    """

    passes: InstanceOf[DataFrame]
    """
    The gauge's rows of the heights table, holding each pass's cycle and
    pass number, its instant, and its height on NAVD 88 at epoch 2010.0.
    """

    series: Snapshot[CoopsSeries | ErddapSeries | UsgsSeries]
    """
    The snapshot of the gauge's series the steps read it through.
    """

    window_minutes: int
    """
    The most minutes apart the readings on either side of a pass may sit.
    """

    @property
    def failed(self) -> int:
        """
        Counts the readings of `readings` a QARTOD test failed, which the
        aggregate flag `qartod_qc_rollup` records.
        """
        return self.readings.filter(col("qartod_qc_rollup") == QartodFlag.FAIL).height

    @property
    def pairs(self) -> DataFrame:
        """
        Pairs each pass with the gauge's level at the pass's instant,
        interpolated linearly in time between the readings on either side
        that no QARTOD test failed, as Fan and colleagues interpolate a
        gauge's level to the instant of a pass.

        Returns:
            One row per pass whose readings on either side sit within
            `window_minutes` of each other, holding the pass's keys, its
            instant and height, the level, the gap between the two
            readings, and the residual, the height less the level.
        """
        kept = self.readings.filter(
            col("navd88_meters").is_not_null(),
            col("qartod_qc_rollup").fill_null(QartodFlag.GOOD) != QartodFlag.FAIL
        )

        return (
            concat(
                [
                    kept.select(
                        "time",
                        level_navd88 = "navd88_meters",
                        reading      = lit(True)
                    ),
                    self.passes.with_columns(reading=lit(False))
                ],
                how = "diagonal"
            )
            # A reading at the instant of a pass sorts ahead of it and brackets it.
            .sort("time", "reading", descending=[False, True])
            .with_columns(
                after        = when("reading").then("time").backward_fill(),
                before       = when("reading").then("time").forward_fill(),
                level_navd88 = col("level_navd88").interpolate_by("time")
            )
            .filter(~col("reading"))
            .with_columns(
                gap_minutes = (col("after") - col("before")).dt.total_seconds() / 60,
                residual    = col("height_navd88_2010") - col("level_navd88"),
                station     = lit(self.station)
            )
            .filter(col("gap_minutes") <= self.window_minutes)
            .drop("after", "before", "reading")
        )

    @cached_property
    def readings(self) -> SeriesFrame:
        """
        Reads the gauge's series over the days its passes span.
        """
        times = self.passes["time"]

        return self.series.record.frame(
            Span(times.min().date(), times.max().date())
        )

    @property
    def station(self) -> str:
        """
        Reads the key the station catalog files the gauge under.
        """
        return self.series.record.station

    @classmethod
    def over(
        cls,
        config  : PipelineConfig,
        heights : PassHeightFrame,
        series  : Iterable[Snapshot[CoopsSeries | ErddapSeries | UsgsSeries]]
    ) -> list[Self]:
        """
        Sets each gauge's series beside the passes over it, one for each
        gauge the heights table holds a pass at whose series `tidemark fetch
        gauges` has kept, so a gauge with no series fetched pairs no pass.

        Args:
            config  : The settings naming the window between two readings.
            heights : The height each pass gives at each gauge.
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
                passes         = passes[(snapshot.record.station,)],
                series         = snapshot,
                window_minutes = config.window_minutes
            )
            for snapshot in series
            if snapshot.paths and (snapshot.record.station,) in passes
        ]
