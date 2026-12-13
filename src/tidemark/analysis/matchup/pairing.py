"""
Holds `Pairing`, which screens one gauge's water level series and pairs each
pass over the gauge with the level interpolated to the pass's instant, for
the steps in `tidemark.analysis.matchup.steps` to gather across every gauge
through `gathered`, several gauges at a time on a thread pool.
"""

from collections.abc    import Callable, Iterable, Iterator, Mapping
from concurrent.futures import ThreadPoolExecutor
from functools          import cached_property
from polars             import DataFrame, Expr, col, lit, min_horizontal, when
from pydantic           import AwareDatetime, BaseModel, InstanceOf
from typing             import Self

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
    The gauge's rows to pair, either its rows of the heights table, holding
    each pass's cycle and pass number, the level and the stream its height
    was read from, its instant, and its height on NAVD 88 at epoch 2010.0,
    or each SWOT sample near it beside the instant it was measured at.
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

    heads: InstanceOf[DataFrame] | None = None
    """
    The head of each pass at the gauge, its cycle and pass beside `head`
    in meters, where `PipelineConfig.heads` names one for the gauge, which
    `leveled` adds to the gauge's level.
    """

    offset: float = 0.0
    """
    The meters `screened` adds to each reading before `shifted`, which
    levels the gauge's record across its published step onto the later
    level.
    """

    shifted: AwareDatetime | None = None
    """
    The instant the gauge's published level stepped, or `None` where it
    holds one level throughout.
    """

    @property
    def bracketed(self) -> DataFrame:
        """
        Sets beside each of `passes` the readings `screened` keeps on either
        side of its instant, a reading taken at the instant of a row being
        the one before it, at any gap between the two.

        Returns:
            Each row holding a reading on both sides, beside the instants
            and the levels of the two, under `before` and `after` and
            `level_before` and `level_after`, the minutes between them, and
            the gauge's key.
        """
        time     = col("time")
        readings = self.screened.select(time.cast(Instant), "navd88_meters")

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
            .drop_nulls(["before", "after"])
            .with_columns(
                gap_minutes = (col("after") - col("before")).dt.total_minutes(
                    fractional = True
                ),
                station = lit(self.station)
            )
        )

    @property
    def leveled(self) -> DataFrame:
        """
        Sets beside each of `passes` the gauge's level at its instant,
        interpolated linearly in time between the readings on either side
        that `bracketed` finds, as Fan and colleagues interpolate a gauge's
        level to the instant of a pass, and the level the pass is paired
        with, the gauge's own plus the pass's head where `heads` holds the
        gauge's.

        Returns:
            Each row whose readings on either side sit within
            `window_minutes` of each other and whose pass `heads` holds
            where it is set, beside the gauge's level as `gauge_navd88`,
            the level paired as `level_navd88`, the minutes between the two
            readings, the minutes to the nearer of them, and the gauge's
            key, and no row where the gauge is `dropped`.
        """
        if self.dropped:
            return self.passes.clear()

        time, before, after = col("time"), col("before"), col("after")
        leveled             = (
            self.bracketed.filter(col("gap_minutes") <= self.window_minutes)
            .with_columns(
                gauge_navd88 = interpolated(after="level_after", before="level_before"),
                nearest_minutes = min_horizontal(time - before, after - time)
                .dt.total_minutes(fractional=True)
            )
            .drop("after", "before", "level_after", "level_before")
        )

        if self.heads is None:
            return leveled.with_columns(level_navd88="gauge_navd88")

        return leveled.join(
            self.heads.select("cycle_number", "pass_number", "head"),
            on = ["cycle_number", "pass_number"]
        ).with_columns(level_navd88=col("gauge_navd88") + col("head")).drop("head")

    @property
    def pairs(self) -> DataFrame:
        """
        Pairs each pass with the gauge's level at the pass's instant, as
        `leveled` reads it.

        Returns:
            One row per pass whose readings on either side sit within
            `window_minutes` of each other, holding the pass's keys, its
            instant and height, the level, the gap between the two
            readings, and the residual, the height less the level, and no
            row where the gauge is `dropped`.
        """
        if self.dropped:
            return self.passes.clear()

        return self.leveled.with_columns(
            residual = col("height_navd88_2010") - col("level_navd88")
        ).drop("nearest_minutes")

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
        either screen of `removed` counts, then adds `offset` to each
        reading before `shifted`.
        """
        kept = self.readings.filter(SeriesSchema.kept())

        if self.shifted is None:
            return kept

        return kept.with_columns(
            navd88_meters = (
                when(col("time") < self.shifted)
                .then(col("navd88_meters") + self.offset)
                .otherwise(col("navd88_meters"))
            )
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
        heads   : DataFrame,
        heights : PassHeightFrame,
        ratings : Ratings,
        series  : Iterable[Snapshot[GaugeSeries]],
        steps   : Mapping[str, tuple[AwareDatetime, float]] | None = None
    ) -> Iterator[Self]:
        """
        Sets each gauge's series beside the passes over it, one for each
        gauge the heights table holds a pass at whose series `tidemark fetch
        gauges` has kept, so a gauge with no series fetched pairs no pass.
        Each is built as a caller reaches it, and a caller done with one
        lets go of the readings it read.

        Args:
            config: The settings naming the window between two readings.
            heads: The head of each pass at each gauge
                   `PipelineConfig.heads` names.
            heights: The height each pass gives at each gauge.
            ratings: The lab's rating of each gauge.
            series: The snapshot of each gauge's series.
            steps: The instant each stepped gauge's level shifted and
                   the offset that levels its record, under its key, as
                   `Neighbors.offsets` measures them.
        """
        steps  = steps or {}
        passes = heights.select(
            KEY,
            "cycle_number",
            "pass_number",
            "product",
            "stream",
            "time",
            "height_navd88_2010"
        ).partition_by(KEY, as_dict=True, include_key=False)

        return (
            cls(
                dropped        = snapshot.record.station in ratings.dropped,
                heads          = headed(config, heads, snapshot.record.station),
                offset         = steps.get(snapshot.record.station, (None, 0.0))[1],
                passes         = passes[(snapshot.record.station,)],
                shifted        = steps.get(snapshot.record.station, (None, 0.0))[0],
                series         = snapshot.record,
                window_minutes = config.window_minutes
            )
            for snapshot in series
            if snapshot.paths and (snapshot.record.station,) in passes
        )


def gathered[T](gauges: Iterable[object], read: Callable[[object], T]) -> list[T]:
    """
    Reads each of `gauges` through `read` on a default thread pool.
    """
    # Polars releases the GIL while it reads and joins, so the gauges run at once.
    with ThreadPoolExecutor() as threads:
        return list(threads.map(read, gauges))


def headed(config: PipelineConfig, heads: DataFrame, station: str) -> DataFrame | None:
    """
    Narrows `heads` to the heads of `station`'s passes where
    `PipelineConfig.heads` names one for the gauge, so a pass whose head
    `heads` lacks pairs with no level there.

    Returns:
        Those heads, or `None` where the setting names no head for the
        gauge, whose own level stands.
    """
    if station not in config.heads:
        return None

    return heads.filter(col(KEY) == station).drop(KEY)


def interpolated(after: str, before: str) -> Expr:
    """
    Interpolates the column `before`, read at the instant `before`, and the
    column `after`, read at the instant `after`, linearly in time to the
    row's `time`, running from the value before by the change to the value
    after per microsecond times the microseconds since.
    """
    gap = col("after") - col("before")

    return col(before) + (col(after) - col(before)) / gap.dt.total_microseconds() * (
        (col("time") - col("before")).dt.total_microseconds()
    )
