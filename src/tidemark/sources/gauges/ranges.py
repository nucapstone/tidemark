"""
Holds the ranges a gauge's directory under `data/gauges/` keeps, one
file for each, as `Range`, beside `Extent`, how many readings files
hold, `Ranges`, the bookkeeping every source shares, `AirRanges`, the
months of a NOAA station's air temperature, `ErddapRanges`, the joins,
tallies, and patches an ERDDAP gauge's ranges take, `UsgsRanges`, the
ranges of a USGS gauge, none replacing another, and `Tally`, the stretch
a tally counts readings over. `tidemark fetch gauges` writes them through
`tidemark.sources.gauges.series`.
"""

from collections.abc import Iterable, Sequence
from datetime        import UTC, datetime, timedelta
from enum            import StrEnum
from itertools       import pairwise, takewhile
from more_itertools  import consecutive_groups, minmax
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Expr, Int64, LazyFrame, all_horizontal, any_horizontal, col, concat
from polars          import datetime_range, lit, read_parquet, scan_parquet
from pyarrow.parquet import read_metadata
from pydantic        import AwareDatetime, BaseModel, field_validator, model_validator
from typing          import ClassVar, Self
from urllib.parse    import quote

from tidemark.analysis.pipeline.config import Days
from tidemark.sources.gauges.frames    import AirSchema, Instant, KEY, SeriesSchema, TableSchema
from tidemark.sources.gauges.series    import ErddapRequest
from tidemark.sources.storage.store    import Evidence, Replacement, Request, Store


class Extent(BaseModel, extra="forbid", frozen=True):
    """
    How many readings one or more saved files hold and the instants of
    the first and the newest, read from the footer each Parquet file ends
    on, which records the count of rows and, for each group of rows, the
    smallest and the largest value of every column.
    """

    first : AwareDatetime | None = None
    last  : AwareDatetime | None = None
    rows  : int = 0

    @property
    def days(self) -> tuple[str, str]:
        """
        Writes the days of the first and the newest reading, each empty
        where the files hold no reading.
        """
        return (
            ("", "") if self.first is None else
            (f"{self.first:%Y-%m-%d}", f"{self.last:%Y-%m-%d}")
        )

    def past(self, last: datetime | None) -> int:
        """
        Counts the files as one range new to a gauge where they hold a
        reading past `last`, the newest reading the gauge held, or any
        reading where it held none.

        Returns:
            1 where they do, and 0 otherwise.
        """
        return int(self.last is not None and (last is None or self.last > last))

    @classmethod
    def read(cls, *paths: Path) -> Self:
        """
        Reads the footer of each of `paths`, where a group of rows whose
        footer records no smallest or largest `time` adds its rows but no
        instant.

        Returns:
            The extent of every reading the files hold together, with no
            first or newest instant where they hold none.

        Raises:
            ArrowInvalid: When a file is not Parquet, such as an answer the
                          server cut short.
        """
        footers = list(map(read_metadata, paths))
        times   = [
            footer.row_group(group).column(footer.schema.names.index("time"))
            for footer in footers
            for group in range(footer.num_row_groups)
        ]
        bounds = [
            column.statistics
            for column in times
            if column.is_stats_set and column.statistics.has_min_max
        ]

        return cls(
            first = min((bound.min for bound in bounds), default=None),
            last  = max((bound.max for bound in bounds), default=None),
            rows  = sum(footer.num_rows for footer in footers)
        )


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's series covers, or one join of
    several, from its first instant up to the instant after its last, which
    name the file its readings are saved in.
    """

    # `epoch` is 1970-01-01, the instant ERDDAP counts every time from, which
    # falls before the first reading of any gauge, and `stamp` is the basic format
    # of ISO 8601, with fractional seconds when present.
    epoch : ClassVar[datetime] = datetime.fromtimestamp(0, UTC)
    stamp : ClassVar[str]      = "%Y%m%dT%H%M%SZ"

    end   : AwareDatetime
    start : AwareDatetime

    @field_validator("end", "start")
    @classmethod
    def utc(cls, instant: datetime) -> datetime:
        """
        Compare and name intervals in UTC, including both folds of a local
        hour.
        """
        return instant.astimezone(UTC)

    @property
    def interval(self) -> str:
        """
        Writes the range as the interval of RFC 3339 instants
        a query of the USGS Water Data API reads, such as
        `2007-10-01T05:00:00+00:00/2010-10-05T05:00:00+00:00`.
        """
        return "/".join(
            instant.isoformat() for instant in (self.start, self.end)
        )

    @property
    def long(self) -> bool:
        """
        Reads whether the range spans 30 days or more.
        """
        return self.end - self.start >= timedelta(days=30)

    @property
    def name(self) -> str:
        """
        Names the file the answer is saved in after `span`, such as
        `20260826T103000Z--20260927T134500Z.parquet`.
        """
        return f"{self.span}.parquet"

    @property
    def span(self) -> str:
        """
        Joins the two instants in the basic format of ISO 8601, separated
        by the double hyphen ISO 8601-1:2019 permits in place of its usual
        slash, which a path would read as a directory separator, such as
        `20260826T103000Z--20260927T134500Z`.
        """
        return "--".join(
            instant.strftime("%Y%m%dT%H%M%S.%fZ" if instant.microsecond else self.stamp)
            for instant in (self.start, self.end)
        )

    @property
    def within(self) -> Expr:
        """
        Tests whether the time of each reading falls inside the range.
        """
        return col("time").is_between(self.start, self.end, closed="left")

    def covers(self, other: Range) -> bool:
        """
        Reads whether this range covers every instant `other` covers.
        """
        return self.start <= other.start and other.end <= self.end

    @classmethod
    def from_path(cls, path: Path) -> Self | None:
        """
        Reads the range a saved answer's file name records.

        Returns:
            The range the name joins, or `None` where the name is not one a
            fetch writes, such as the copy of a file macOS writes under a
            name opening on `._`, a duplicate named with a trailing number,
            or a name whose end falls at or before its start.
        """
        try:
            start, end = (
                datetime.strptime(
                    instant,
                    "%Y%m%dT%H%M%S.%fZ" if "." in instant else cls.stamp
                ).replace(tzinfo=UTC)
                for instant in path.stem.split("--")
            )
            return cls(end=end, start=start)
        except ValueError:
            return None

    @classmethod
    def monthly(cls, starts: Iterable[datetime], *, now: datetime) -> list[Self]:
        """
        Covers each calendar month opening at one of `starts`, from its
        first instant up to the next month's, or up to `now` for the month
        still running, leaving out a month that opens at or after `now`.

        Returns:
            One range for each month, in order.
        """
        return [
            cls(**month)
            for month in (
                DataFrame({"start": sorted(starts)}, schema={"start": Instant})
                .filter(col("start") < now)
                .with_columns(
                    end = col("start").dt.offset_by("1mo").clip(upper_bound=now)
                )
                .iter_rows(named=True)
            )
        ]

    @staticmethod
    def now() -> datetime:
        """
        Reads the current instant in UTC to the second, the precision a
        range's name records it to.
        """
        return datetime.now(UTC).replace(microsecond=0)

    @classmethod
    def over(cls, span: Days) -> Self:
        """
        Covers every instant of `span`, from the start of its first day to
        the start of the day after its last.

        Returns:
            That range.

        Raises:
            ValueError: When the span ends before the day it starts.
        """
        instants = span.ordered().instants

        return cls(end=instants[1], start=instants[0])

    def overlaps(self, other: Range) -> bool:
        """
        Reads whether this range and `other` share any instant.
        """
        return self.start < other.end and other.start < self.end

    def revised(self, evidence: Evidence, fetched: datetime) -> Replacement:
        """
        Records the range as one a fetch replaced at `fetched` once
        `evidence` showed its source revised the readings held there.
        """
        return Replacement(evidence=evidence, fetched=fetched, revised=self.span)

    @classmethod
    def runs(cls, days: Iterable[datetime]) -> list[Self]:
        """
        Covers each run of consecutive days among `days`, each the first
        instant of a day and in order, from the first day of the run up to
        the day after its last.
        """
        return [
            cls(end=last + timedelta(days=1), start=first)
            for first, last in map(minmax, consecutive_groups(days, datetime.toordinal))
        ]

    @classmethod
    def spanning(cls, *, end: datetime, longest: timedelta, start: datetime) -> list[Self]:
        """
        Splits the instants from `start` up to `end` into consecutive ranges
        none longer than `longest`, the last ending at `end`.

        Returns:
            Those ranges in order, and none where `end` falls at or before
            `start`.
        """
        bounds = [
            *datetime_range(start, end, longest, closed="left", eager=True),
            end
        ]

        return [cls(end=last, start=first) for first, last in pairwise(bounds)]

    @model_validator(mode="after")
    def the_range_ends_after_it_starts(self) -> Self:
        """
        Raises where the range ends at or before the instant it starts,
        since such a range covers no instant.
        """
        if self.end <= self.start:
            raise ValueError("a range ends after the instant it starts")

        return self

    @classmethod
    def whole(cls, end: datetime) -> Self:
        """
        Covers a gauge's whole series up to `end`, from `epoch`.

        Returns:
            That range.
        """
        return cls(end=end, start=cls.epoch)


class Ranges(BaseModel, extra="forbid", frozen=True):
    """
    The ranges of one gauge's series its directory under `data/gauges/`
    holds, one file for each range beside the `manifest.json` naming the
    request every range answers.
    """

    schema: ClassVar[type[TableSchema]] = SeriesSchema
    """
    The table each range holds the readings of, whose empty frame leads
    every read of the ranges.
    """

    directory: Path

    @property
    def extent(self) -> Extent:
        """
        Reads how many readings the ranges hold and the instants of the
        first and the newest.
        """
        return Extent.read(*self.files)

    @property
    def files(self) -> list[Path]:
        """
        Locates the file of each range the directory holds, in the order
        `held` gives.
        """
        return [self.directory / covered.name for covered in self.held]

    @property
    def held(self) -> list[Range]:
        """
        Reads which ranges the directory holds from the names of the files
        in it, leaving out every file whose name a fetch does not write,
        including one an interrupted fetch left under a temporary name.

        Returns:
            Those ranges in the order of the instants they end on, which is
            the order they were fetched in, and then of those they start on.
        """
        return sorted(
            (
                covered
                for path in self.directory.glob("*.parquet")
                if (covered := Range.from_path(path)) is not None
            ),
            key = attrgetter("end", "start")
        )

    @property
    def starts(self) -> list[datetime]:
        """
        Lists the first instant of each range the directory holds, in the
        order `held` gives.
        """
        return [covered.start for covered in self.held]

    def discard(self):
        """
        Removes each range that a range fetched after it covers entirely,
        since `scanned` keeps none of its readings.
        """
        held = self.held

        for order, older in enumerate(held):
            if any(later.covers(older) for later in held[order + 1:]):
                (self.directory / older.name).unlink()

    def holds(self, asked: Range) -> bool:
        """
        Reads whether the ranges hold any reading taken inside `asked`.
        """
        return not (
            self.inside(asked)
                .head(1)
                .collect()
                .is_empty()
        )

    def inside(self, wanted: Range) -> LazyFrame:
        """
        Reads every reading taken inside `wanted` from the ranges reaching
        into it, as `scanned` keeps them.

        Returns:
            Those readings, not yet read from disk.
        """
        return self.scanned(
            [covered for covered in self.held if covered.overlaps(wanted)]
        ).filter(wanted.within)

    def keep(self, asked: Range) -> Extent | None:
        """
        Keeps the answer to `asked` that `unfinished` names as a range the
        directory holds, and removes each range a range fetched after it
        covers, as `discard` does.

        The answer is renamed only once its footer reads as Parquet, so
        neither an interrupted fetch nor an answer cut short leaves a file
        under a name a later fetch reads as a range. An answer holding no
        reading is set aside where the ranges hold readings inside `asked`,
        since those readings would otherwise read as removed.

        Returns:
            How many readings the answer holds and the instants of its first
            and newest, or `None` where the answer was set aside.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
        """
        partial = self.unfinished(asked)
        answer  = Extent.read(partial)

        if not answer.rows and self.holds(asked):
            partial.unlink()
            return None

        partial.replace(self.directory / asked.name)
        self.discard()

        return answer

    def newest(self, instant: Expr) -> datetime | None:
        """
        Finds the newest of the instants `instant` reads off the readings
        the directory holds, or `None` where it holds none.
        """
        return (
            self.scanned(self.held)
                .select(instant.max())
                .collect()
                .item()
        )

    def prepare(self, request: Request):
        """
        Readies the directory for `request`, which empties it where its
        `manifest.json` is missing or records another request, and removes
        every file an earlier fetch left under a temporary name.
        """
        Store.prepare(self.directory, request)

        for stale in self.directory.glob(f"*{Store.incomplete}"):
            stale.unlink()

    def scanned(self, ranges: Sequence[Range]) -> LazyFrame:
        """
        Reads the files `ranges` names as one table, keeping each reading
        only where no range after its own in `ranges` covers its instant.

        An empty frame of `schema` leads the table, so every column it
        declares is present and an empty list of ranges reads as no reading
        at all.

        Args:
            ranges: The ranges to read, in the order they were fetched in.

        Returns:
            The readings, not yet read from disk.
        """
        return concat(
            [
                self.schema.empty().lazy(),
                *(
                    scan_parquet(self.directory / covered.name).remove(
                        self.superseded(order, ranges)
                    )
                    for order, covered in enumerate(ranges)
                )
            ],
            how = "diagonal_relaxed"
        ).drop(KEY)

    @staticmethod
    def superseded(order: int, ranges: Sequence[Range]) -> Expr:
        """
        Tests whether a reading of the range at `order` in `ranges` falls
        inside a range after it, which `scanned` reads that instant from.
        """
        return any_horizontal(
            False,
            *(
                later.within
                for later in ranges[order + 1:]
                if later.overlaps(ranges[order])
            )
        )

    def take(self, other: Ranges) -> int:
        """
        Moves into the directory, each with one rename, every range `other`
        holds that no range here covers, and then removes each range a range
        fetched after it covers, as `discard` does.

        Returns:
            How many ranges it moved.
        """
        held  = self.held
        taken = [
            covered
            for covered in other.held
            if not any(mine.covers(covered) for mine in held)
        ]

        for covered in taken:
            (other.directory / covered.name).rename(self.directory / covered.name)

        self.discard()

        return len(taken)

    def unfinished(self, asked: Range) -> Path:
        """
        Names the temporary file the file of `asked` is written under until
        it is whole.
        """
        return self.directory / f"{asked.name}{Store.incomplete}"


class AirRanges(Ranges):
    """
    The ranges of one NOAA station's air temperature its `air` directory
    holds, one calendar month to a file, which read as `AirSchema` declares.
    """

    schema: ClassVar[type[TableSchema]] = AirSchema


class ErddapRanges(Ranges):
    """
    The ranges of one gauge's series the NERACOOS ERDDAP answered with,
    which a fetch saves, joins on disk once they are due, compares with the
    ERDDAP's tallies, and patches day by day.
    """

    @property
    def day(self) -> Expr:
        """
        Truncates the time of each reading to the first instant of its day.
        """
        return col("time").dt.truncate(Tally.DAY.polars).cast(Instant)

    @property
    def due(self) -> Range | None:
        """
        Decides whether the ranges shorter than 30 days saved since the
        newest one spanning 30 days or more are due to be joined into
        one, which they are once they span 30 days together or number 30,
        bounding how many files a gauge keeps however often it is fetched.

        Returns:
            The range from the first instant those ranges cover to the last,
            or `None` where they are not yet due.
        """
        recent = list(
            takewhile(lambda covered: not covered.long, reversed(self.held))
        )

        if not recent:
            return None

        joined = Range(
            end   = recent[0].end,
            start = min(covered.start for covered in recent)
        )

        return joined if joined.long or len(recent) >= 30 else None

    def carry(
        self,
        asked   : Range,
        partial : Path,
        request : ErddapRequest,
        stored  : LazyFrame | None = None
    ) -> tuple[int, list[datetime]]:
        """
        Adds to the answer to `asked` that `partial` holds each reading the
        directory holds inside `asked`, or each reading of `stored` where it
        is given, on a day the answer holds no reading for, since the ERDDAP
        no longer serving a day does not remove its readings, leaving empty
        each column of `request` that the readings lack and dropping each
        column they hold that `request` does not name. An answer holding
        no reading is left as it is where the directory holds a range, for
        `keep` to set aside.

        Returns:
            How many readings it added, and the first instant of each day the
            answer held a reading for, in order.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
        """
        if not Extent.read(partial).rows and self.held:
            return 0, []

        answer   = read_parquet(partial)
        answered = answer.select(self.day.unique().sort()).to_series()
        absent   = (
            (self.inside(asked) if stored is None else stored)
            .filter(~self.day.is_in(answered.implode()))
            .collect()
        )

        if not absent.is_empty():
            (
                concat([answer, absent], how="diagonal_relaxed")
                .sort("time")
                .select(request.variables)
                .write_parquet(partial)
            )

        return absent.height, answered.to_list()

    def changed(self, now: datetime, request: ErddapRequest) -> list[Range]:
        """
        Finds the days whose readings on the NERACOOS ERDDAP differ from the
        ones the directory holds, comparing the tally of each month and then
        the tally of each day from the first month that differs up to `now`,
        so a reading that reaches the ERDDAP late or one it revises is found
        wherever it falls.

        Returns:
            Each run of consecutive days that differ as one range, in the
            order the runs fall, and none where every month agrees.

        Raises:
            HTTPError: When the server refuses a tally, as
                       `ErddapRequest.tally` sets out.
        """
        months = self.differ(Tally.MONTH, request, Range.whole(now))

        if not months:
            return []

        days = self.differ(Tally.DAY, request, Range(end=now, start=months[0]))

        return Range.runs(days)

    @staticmethod
    def codecs(path: Path) -> set[str]:
        """
        Reads the codec of every column chunk the Parquet file at `path`
        holds, as its footer names each, such as `ZSTD` or `SNAPPY`.
        """
        footer = read_metadata(path)

        return {
            footer.row_group(group).column(column).compression
            for group in range(footer.num_row_groups)
            for column in range(footer.num_columns)
        }

    def compress(self, request: ErddapRequest):
        """
        Writes again, through `write`, each range the directory holds whose
        footer names a codec other than zstd for any column, such as the
        Snappy the NERACOOS ERDDAP answers with, reading the readings back
        from the range itself and asking the ERDDAP for nothing.
        """
        for covered in self.held:
            if self.codecs(path := self.directory / covered.name) - {"ZSTD"}:
                self.write(covered, scan_parquet(path), request)

    def differ(
        self,
        every   : Tally,
        request : ErddapRequest,
        wanted  : Range
    ) -> list[datetime]:
        """
        Compares the ERDDAP's tally of each day or month of `wanted` with
        the one the directory's readings make.

        A day or month the ERDDAP holds no reading for is left out however
        many readings the directory holds there, since a source that stops
        serving a stretch has not corrected it.

        Returns:
            The first instant of each day or month the ERDDAP holds a reading
            for whose count, or whose mean of any column `request.averaged`
            names, differs, in order.
        """
        joined = request.tally(wanted, every).join(
            self.tally(every, request, wanted),
            coalesce = True,
            how      = "full",
            on       = "time",
            suffix   = "_held"
        )
        # Two means of the same readings agree to within rounding.
        same = all_horizontal(
            col("count").eq_missing(col("count_held")),
            *(
                col(name).is_close(f"{name}_held", abs_tol=1e-9, rel_tol=0).fill_null(
                    col(name).is_null() & col(f"{name}_held").is_null()
                )
                for name in request.averaged
            )
        )

        return joined.filter(~same & col("count").is_not_null()).sort(
            "time"
        )["time"].to_list()

    def join(self, due: Range, request: ErddapRequest):
        """
        Writes the readings of every range `due` covers into one file
        named for it, keeping each reading `scanned` keeps and the columns
        `request` asks for, and removes the ranges it replaces, asking the
        ERDDAP for nothing.

        The file is written through `write`, so an interrupted join leaves
        every range it read in place.
        """
        covered = [each for each in self.held if due.covers(each)]
        self.write(due, self.scanned(covered), request)

        for each in covered:
            if each != due:
                (self.directory / each.name).unlink()

    def patch(self, request: ErddapRequest, span: Range) -> tuple[int, list[Range]]:
        """
        Asks the NERACOOS ERDDAP for every reading inside `span` again and
        writes the answer into the files the directory holds, each reading
        into the file `scanned` reads its instant from, so a day the ERDDAP
        added a reading to or revised reads as it now answers, with no range
        of its own.

        Each file is rewritten through `write`. A day missing from the
        answer keeps every reading held for it, even where the answer covers
        another day of the same run.

        Returns:
            How many readings the answer holds inside `span` and the runs
            of consecutive days they fall on.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
            HTTPError: When the server refuses the query, as
                       `ErddapRequest.save` sets out.
        """
        partial = self.unfinished(span)
        request.save(span, partial)

        try:
            # pyarrow raises `ArrowInvalid` on an answer that is not Parquet.
            fresh = read_parquet(partial, use_pyarrow=True).filter(span.within)
        finally:
            partial.unlink()

        if fresh.is_empty():
            return 0, []

        days     = fresh.select(self.day.unique().sort()).to_series()
        answered = self.day.is_in(days.implode())
        held     = self.held

        for order, covered in enumerate(held):
            if not covered.overlaps(span):
                continue

            owned = span.within & covered.within & ~self.superseded(order, held)
            self.write(
                covered,
                concat(
                    [
                        scan_parquet(self.directory / covered.name).remove(
                            owned & answered
                        ),
                        fresh.lazy().filter(owned)
                    ],
                    how = "diagonal_relaxed"
                ).sort("time", maintain_order=True),
                request
            )

        return fresh.height, Range.runs(days)

    def save(
        self,
        asked   : Range,
        request : ErddapRequest
    ) -> tuple[Extent, list[datetime]] | None:
        """
        Saves the NERACOOS ERDDAP's answer to `asked`, which `request` asks
        for, as a range the directory holds, once `prepare` has readied
        the directory for it, as `keep` sets out, with the readings `carry`
        adds, which come from the directory as it stood before `prepare`
        where `manifest.json` records other columns and `prepare` empties
        it.

        Returns:
            How many readings the answer holds, those `carry` added aside, and
            the instants of its first and newest, beside the first instant of
            each day the answer held a reading for, or `None` where the answer
            was set aside.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
            HTTPError: When the server refuses the query, as
                       `ErddapRequest.save` sets out.
        """
        stored = (
            None if Store.matches(self.directory, request)
            else (
                self.inside(asked)
                    .collect()
                    .lazy()
            )
        )

        self.prepare(request)
        request.save(asked, partial := self.unfinished(asked))
        carried, days = self.carry(asked, partial, request, stored)

        answer = self.keep(asked)

        return (
            answer and (answer.model_copy(update={"rows": answer.rows - carried}), days)
        )

    def tally(self, every: Tally, request: ErddapRequest, wanted: Range) -> DataFrame:
        """
        Counts the readings with an elevation each day or month of `wanted`
        holds and averages there each column `request.averaged` names,
        as the ERDDAP's `orderByCount` and `orderByMean` do, reading each
        instant from the range `scanned` keeps it from.

        Returns:
            One row for each day or month holding a reading, its first
            instant beside `count` and each column's mean.
        """
        return (
            self.inside(wanted)
                .with_columns(col("navd88_meters").fill_nan(None))
                .group_by(col("time").dt.truncate(every.polars).cast(Instant))
                .agg(
                    *(col(name).mean() for name in request.averaged),
                    count = col("navd88_meters").count().cast(Int64)
                )
                .collect()
        )

    def write(self, covered: Range, readings: LazyFrame, request: ErddapRequest):
        """
        Writes `readings` as the file of `covered`, carrying the columns
        `request` asks for, under the name `unfinished` gives until the file
        is whole and then under its own.
        """
        partial = self.unfinished(covered)
        readings.select(request.variables).sink_parquet(partial)
        partial.replace(self.directory / covered.name)


class UsgsRanges(Ranges):
    """
    The ranges of one USGS gauge's series, each holding the readings one
    query answered, either a window of the gauge's whole record or every
    reading USGS modified since the newest the directory held, so no range
    replaces the readings another holds and the series keeps, at each
    instant, the reading USGS modified last.
    """

    def changed(self, kept: Sequence[Range], since: datetime) -> list[Range]:
        """
        Finds the days holding a reading of the ranges `kept` that USGS
        modified after `since`.

        Returns:
            Each run of consecutive such days as one range, as `Range.runs`
            covers them, in the order the runs fall.
        """
        return Range.runs(
            (
                self.scanned(kept)
                    .filter(col("last_modified") > since)
                    .select(
                        (
                            col("time").dt.truncate("1d")
                                       .unique()
                                       .sort()
                        )
                    )
                    .collect()
                    .to_series()
            )
        )

    def discard(self):
        """
        Keeps every range, since a later one replaces no reading of another.
        """

    def scanned(self, ranges: Sequence[Range]) -> LazyFrame:
        """
        Reads the files `ranges` names as `Ranges.scanned` does, led by an
        empty `last_modified` column, so an empty list of ranges still reads
        as no reading at all with the column every range of a USGS gauge
        holds.
        """
        return concat(
            [
                DataFrame(schema={"last_modified": Instant}).lazy(),
                super().scanned(ranges)
            ],
            how = "diagonal_relaxed"
        )

    @staticmethod
    def superseded(order: int, ranges: Sequence[Range]) -> Expr:
        """
        Reads no reading as superseded, since a later range holds only the
        readings USGS modified since the one before it.
        """
        return lit(False)


class Tally(StrEnum):
    """
    The stretch of time a tally counts readings over, each named as the
    ERDDAP's `orderBy` filters round an instant to it.
    """

    DAY   = "1day"
    MONTH = "1month"

    @property
    def polars(self) -> str:
        """
        Names the same stretch as `Expr.dt.truncate` reads it.
        """
        return {Tally.DAY: "1d", Tally.MONTH: "1mo"}[self]

    def filter(self, kind: str) -> str:
        """
        Writes the ERDDAP filter `kind`, such as `orderByCount`, over this
        stretch, as the query string of an address carries it.
        """
        return quote(f'{kind}("time/{self}")', safe="()/")
