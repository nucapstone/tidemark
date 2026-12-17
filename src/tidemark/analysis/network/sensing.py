"""
Holds `Sensing`, one gauge's readings read for what the network fit needs
beside the pairs: the sensor elevation the gauge's network applied at each
instant, the span of water levels the gauge published, and the periods the
lab records it as damaged, from which each pass's distance to water and
whether it falls in a damaged period follow.
"""

from functools import reduce
from operator  import or_
from polars    import DataFrame, Expr, Int64, Series, col, lit
from pydantic  import BaseModel, InstanceOf

from tidemark.analysis.matchup.changes import Change
from tidemark.sources.gauges.frames    import SeriesSchema


class Sensing(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge's readings, the sensor changes that touch it, and the periods
    the lab records it as damaged.
    """

    damaged: InstanceOf[DataFrame]
    """
    One row per period the lab records the gauge as damaged or out of place,
    holding its `start` and `end` days.
    """

    readings: InstanceOf[DataFrame]
    """
    The gauge's series over the days its passes span.
    """

    changes: tuple[Change, ...] = ()
    """
    Each change to the gauge's sensor, after which the sensor stands at an
    elevation of its own.
    """

    @property
    def era(self) -> Expr:
        """
        Counts the changes to the gauge's sensor each reading's day falls
        after, so the days between two changes share one era.
        """
        return sum(
            (
                (col("time").dt.date() > change.days.end).cast(Int64)
                for change in self.changes
            ),
            lit(0, Int64)
        )

    @property
    def within(self) -> Expr:
        """
        Marks each instant on a day a period the lab records the gauge as
        damaged or out of place covers.
        """
        return reduce(
            or_,
            (
                col("time").dt.date().is_between(start, end)
                for start, end in self.damaged.select("start", "end").iter_rows()
            ),
            lit(False)
        )

    @property
    def zeros(self) -> DataFrame:
        """
        Reads the sensor elevation of each era, the highest level the series
        reports in that era at the readings where its sensor measures no
        distance, one row per era holding `era` and `sensor_navd88`, none
        for an era whose readings include no such level. Readings during a
        sensor change cannot establish the elevation on either side.
        """
        readings = self.readings

        if self.changes:
            readings = readings.filter(
                *(
                    ~col("time").dt.date().is_between(*change.days)
                    for change in self.changes
                )
            )

        return (
            readings.with_columns(era=self.era)
                    .filter(SeriesSchema.no_distance().over("era"))
                    .group_by("era")
                    .agg(sensor_navd88=col("navd88_meters").max())
        )

    def reaches(self, heights: Series) -> bool:
        """
        Whether the median of `heights`, a gauge's pass heights on NAVD 88,
        sits inside the span of the water levels the gauge published, the
        lowest and the highest of the readings no screen removes, so some
        level the gauge read matches the water SWOT measures.
        """
        levels = self.readings.filter(SeriesSchema.kept())["navd88_meters"]

        return levels.min() <= heights.median() <= levels.max()

    def rows(self, passes: DataFrame) -> DataFrame:
        """
        Sets beside each of `passes`, holding `time` and `gauge_navd88`, the
        sensor elevation in place at its instant, its distance to water, and
        whether it falls in a damaged period.

        Returns:
            Each row beside `sensor_navd88`, zero where the series reports
            no level at which the sensor measures no distance,
            `distance_to_water`, the elevation less the gauge's level, and
            `damaged`.
        """
        return (
            passes.with_columns(era=self.era)
            .join(self.zeros, how="left", on="era")
            .with_columns(sensor_navd88=col("sensor_navd88").fill_null(0.0))
            .with_columns(
                damaged           = self.within,
                distance_to_water = col("sensor_navd88") - col("gauge_navd88")
            )
            .drop("era")
        )
