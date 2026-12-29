"""
Holds the ranges a gauge's directory under `data/gauges/` keeps, their
readings in one file in time order, as `Range`, beside `Extent`, how
many readings files hold, `Ranges`, the bookkeeping every source shares,
`AirRanges`, the months of a NOAA station's air temperature, `CoopsRanges`,
the months of a NOAA station's water levels, `ErddapRanges`, the joins,
tallies, and patches an ERDDAP gauge's ranges take, `UsgsRanges`, the
ranges of a USGS gauge, none replacing another, `Tally`, the stretch a
tally counts readings over, and `written`, which writes every Parquet
file of a gauge's directory. `tidemark fetch gauges` writes them through
`tidemark.sources.gauges.series`.
"""

from collections.abc   import Iterable, Mapping, Sequence
from datetime          import UTC, datetime, timedelta
from enum              import StrEnum
from itertools         import pairwise, takewhile
from more_itertools    import consecutive_groups, minmax
from operator          import attrgetter
from pathlib           import Path
from polars            import DataFrame, DataType, Datetime, Expr, Int64, LazyFrame, List, String, all_horizontal
from polars            import any_horizontal, col, concat, datetime_range, lit, read_parquet, scan_parquet, selectors
from polars.exceptions import PolarsError
from pyarrow.parquet   import FileMetaData, ParquetWriter, read_metadata, read_table
from pyarrow.types     import is_timestamp
from pydantic          import AwareDatetime, BaseModel, JsonValue, field_validator, model_validator
from pydantic_core     import from_json, to_json
from re                import fullmatch
from typing            import ClassVar, Self
from urllib.parse      import quote

from tidemark.analysis.pipeline.config import Days
from tidemark.sources.gauges.frames    import AirSchema, Instant, KEY, SeriesSchema, TableSchema
from tidemark.sources.gauges.series    import ErddapRequest
from tidemark.sources.storage.atomic   import refreshing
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

        The schema of each file is read before any group of rows, so a file
        holding no group of rows is refused as one holding some is.

        Returns:
            The extent of every reading the files hold together, with no
            first or newest instant where they hold none.

        Raises:
            ArrowInvalid: When a file is not Parquet, such as an answer the
                          server cut short.
            ValueError: When a file's schema holds no `time` column, or one
                        that `zoned` refuses.
        """
        footers = list(map(read_metadata, paths))

        if not all(map(cls.zoned, footers)):
            raise ValueError(
                f"every file holds one `time` column in {Instant.time_zone}"
            )

        times = [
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

    @staticmethod
    def zoned(footer: FileMetaData) -> bool:
        """
        Reads whether the schema `footer` records holds one column named
        `time`, of timestamps in the time zone `Instant` declares, which is
        the zone every file of a gauge's directory holds and the only one
        `polars` reads beside it as one column.

        A column of timestamps Parquet records as adjusted to UTC reads in
        that zone where the footer carries no Arrow schema naming another,
        such as `America/New_York` or `Etc/UTC`.
        """
        times = [
            field.type
            for field in footer.schema.to_arrow_schema()
            if field.name == "time"
        ]

        return len(times) == 1 and (
            is_timestamp(kind := times[0]) and kind.tz == Instant.time_zone
        )


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's series covers, or one join of
    several, from its first instant up to the instant after its last. Those
    bounds name the range in the series file's footer and any separate file
    holding its readings.
    """

    # `epoch` is 1970-01-01, the instant ERDDAP counts every time from, which
    # falls before the first reading of any gauge, `spelled` matches every span
    # `from_span` reads, each instant with or without the one to six digits of a
    # fraction of a second `%f` reads, whether or not `span` writes it so, and
    # `stamp` is the basic format of ISO 8601, with fractional seconds when present.
    epoch   : ClassVar[datetime] = datetime.fromtimestamp(0, UTC)
    spelled : ClassVar[str]      = (
        r"[0-9]{8}T[0-9]{6}(?:[.][0-9]{1,6})?Z--[0-9]{8}T[0-9]{6}(?:[.][0-9]{1,6})?Z"
    )
    stamp: ClassVar[str] = "%Y%m%dT%H%M%SZ"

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

        Polars converts each bound to the unit of the column it is compared
        with, which drops a fraction of a millisecond from a bound beside
        a column timed to the millisecond. A range carrying such a fraction
        compares the column in microseconds, beside a comparison of the
        column as the file holds it that keeps both bounds and so leaves out
        no reading of the range. Only a comparison of the column as the file
        holds it lets a scan skip each group of rows whose footer places
        it outside the range, and a range carrying no such fraction needs
        no other.
        """
        instant = col("time")

        if not any(bound.microsecond % 1000 for bound in (self.start, self.end)):
            return instant.is_between(self.start, self.end, closed="left")

        return instant.is_between(self.start, self.end) & (
            instant.dt.cast_time_unit("us")
                   .is_between(self.start, self.end, closed="left")
        )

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
        return cls.from_span(path.stem)

    @classmethod
    def from_span(cls, span: str, *, exact: bool = True) -> Self | None:
        """
        Reads the range `span` joins the two instants of, as `span` writes
        them.

        Args:
            span: Two instants in the basic format of ISO 8601, joined by a
                  double hyphen.
            exact: Whether to read no range where the range read writes an
                   instant another way than `span` does, such as without the
                   fraction of a second of zero `span` carries, so the range
                   read always writes `span` back.

        Returns:
            That range, or `None` where `span` joins no two instants a range
            writes, its end falls at or before its start, or `exact` refuses
            how it writes them.
        """
        try:
            start, end = (
                datetime.strptime(
                    instant,
                    "%Y%m%dT%H%M%S.%fZ" if "." in instant else cls.stamp
                ).replace(tzinfo=UTC)
                for instant in span.split("--")
            )
            covered = cls(end=end, start=start)
        except ValueError:
            return None

        return covered if covered.span == span or not exact else None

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
        Reads the current instant in UTC at the clock's full precision.
        """
        return datetime.now(UTC)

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

    def shared(self, other: Range) -> Range | None:
        """
        Covers every instant this range and `other` share, or `None` where
        they share none.
        """
        return Range(
            end   = min(self.end, other.end),
            start = max(self.start, other.start)
        ) if self.overlaps(other) else None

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

    def tiled(self, others: Iterable[Range]) -> bool:
        """
        Reads whether `others` together cover every instant this range
        covers.
        """
        reached = self.start

        for other in sorted(others, key=attrgetter("start")):
            if other.start > reached:
                break
            reached = max(reached, other.end)

        return reached >= self.end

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
    holds, the readings of every range in one file in time order, whose
    footer records each range, beside the `manifest.json` naming the request
    every range answers.

    A fetch keeps each answer as a file of its own, named for its range,
    until `consolidate` writes it into the one file, and a directory filled
    before the one file, a range to a file, reads the same until a fetch
    consolidates it.
    """

    name: ClassVar[str] = "series.parquet"
    """
    The name of the file holding the readings of every range.
    """

    replacing: ClassVar[bool] = True
    """
    Whether a range replaces the readings each range fetched before it
    holds inside it.
    """

    required: ClassVar[frozenset[str]] = frozenset()
    """
    The columns every file of these ranges must hold, beside `time` and
    an elevation column where a subclass names none.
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
        Reads how many readings the directory's files hold and the instants
        of the first and the newest.
        """
        return Extent.read(*self.files)

    @property
    def files(self) -> list[Path]:
        """
        Locates the series file, where a fetch has written it, and then the
        file of each range kept beside it, in the order `loose` gives.
        """
        return [
            *filter(Path.is_file, [self.series]),
            *(self.directory / covered.name for covered in self.loose)
        ]

    @property
    def held(self) -> list[Range]:
        """
        Reads which ranges the directory holds, each range the series file
        records and each kept beside it in a file of its own.

        Returns:
            Those ranges in the order of the instants they end on, which is
            the order they were fetched in, and then of those they start on.
        """
        return sorted({*self.recorded, *self.loose}, key=attrgetter("end", "start"))

    @property
    def lasting(self) -> list[Range]:
        """
        Lists each range held that no range fetched after it covers
        entirely, which is every range where none replaces another, in the
        order `held` gives.
        """
        held = self.held

        return [
            older
            for order, older in enumerate(held)
            if not (
                self.replacing
                and any(later.covers(older) for later in held[order + 1:])
            )
        ]

    @property
    def loose(self) -> list[Range]:
        """
        Reads which ranges the directory keeps in a file of their own from
        the names of the files in it, leaving out every file whose name a
        fetch does not write, including one an interrupted fetch left under
        a temporary name.

        Returns:
            Those ranges in the order `held` gives.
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
    def measurable(self) -> bool:
        """
        Reads whether every file `files` locates reads whole, which it does
        where `Extent.read` reads its bounds, `footer` reads its record,
        and `pyarrow` decodes every page of its readings, each page matching
        the checksum its header records where it records one, and does
        not where a file is cut short, its schema holds no `time` column
        `Extent.zoned` accepts, its footer records an instant no `datetime`
        holds, or a page of its readings is damaged under a footer that
        reads.
        """
        files = self.files

        try:
            Extent.read(*files)
            for path in files:
                self.footer(path)
                read_table(path, page_checksum_verification=True).validate(full=True)
        # A failed checksum raises `OSError`, and `ArrowInvalid` is a `ValueError`.
        except (OSError, OverflowError, ValueError):
            return False

        return True

    @property
    def recorded(self) -> dict[Range, dict[str, JsonValue]]:
        """
        Reads each range the footer of the series file records beside what
        the footer of that range's own answer recorded, such as its query,
        the instant it was retrieved, and the provenance of its fetch, in
        the order `held` gives, and none where no fetch has written the
        series file.

        Each span reads as its range however it writes the instants, a
        fraction of a second of zero included, so a directory's own series
        file holding such a span reads, whereas `takes` refuses one in a
        release, since `readable` reads each span exactly.
        """
        if not self.series.is_file():
            return {}

        recorded = {
            Range.from_span(span, exact=False): record
            for span, record in self.footer(self.series)["ranges"].items()
        }

        return {
            covered: recorded[covered]
            for covered in sorted(recorded, key=attrgetter("end", "start"))
        }

    @property
    def records(self) -> dict[Range, dict[str, JsonValue]]:
        """
        Reads each range `lasting` lists beside what the footer of its own
        answer recorded, from the series file as `recorded` reads it or
        from the file it is kept in, and nothing for a range whose answer
        recorded nothing, such as one held from before a fetch recorded any.
        """
        recorded = self.recorded | {
            covered: self.footer(self.directory / covered.name)
            for covered in self.loose
        }

        return {covered: recorded[covered] for covered in self.lasting}

    @property
    def series(self) -> Path:
        """
        Locates the file holding the readings of every range, whether or not
        a fetch has written it yet.
        """
        return self.directory / self.name

    @property
    def starts(self) -> list[datetime]:
        """
        Lists the first instant of each range the directory holds, in the
        order `held` gives.
        """
        return [covered.start for covered in self.held]

    @property
    def table(self) -> LazyFrame:
        """
        Reads every reading `frames` keeps as one table carrying the columns
        the files hold, not yet read from disk.
        """
        return combined(self.frames())

    @property
    def unread(self) -> list[Path]:
        """
        Locates each file named as a range's file is, as `Range.spelled`
        reads a name, that `loose` reads as no range, such as one whose
        instant carries a fraction of a second of zero, in three digits or
        in six, or whose end falls at or before its start.
        """
        return [
            path
            for path in self.directory.glob("*.parquet")
            if fullmatch(Range.spelled, path.stem) and Range.from_path(path) is None
        ]

    def answer(self, covered: Range) -> LazyFrame:
        """
        Reads the file the range `covered` is kept in beside the series
        file, as the series file holds its readings.

        Returns:
            The readings, not yet read from disk.
        """
        return scan_parquet(self.directory / covered.name)

    @staticmethod
    def chronological(path: Path) -> bool:
        """
        Reads whether the readings of the file at `path` sit in time order.
        """
        return (
            scan_parquet(path)
            .select(col("time").is_sorted())
            .collect()
            .item()
        )

    def consolidate(self):
        """
        Writes the readings of each range kept in a file of its own into
        the series file, as `write` sets out, recording every range no range
        fetched after it covers, and leaves a directory keeping no such file
        as it stands, so a fetch that leaves none writes nothing here.
        """
        if self.loose:
            self.write(self.table, self.records)

    @classmethod
    def covered(cls, path: Path, ranges: Iterable[Range]) -> bool:
        """
        Reads whether every reading of the file at `path` falls inside one
        of `ranges`.
        """
        return (
            scan_parquet(path)
            .select(
                (
                    any_horizontal(False, *(span.within for span in ranges))
                    .fill_null(False)
                    .all()
                )
            )
            .collect()
            .item()
        )

    @classmethod
    def dated(cls, path: Path) -> bool:
        """
        Reads whether every instant of the file at `path` in a column
        `leading` declares as one falls a day or more inside the first and
        the last a `datetime` holds, so `Range.runs` covers the day of each.
        The instants are read from the readings, whether or not the footer
        records their bounds, and compared in milliseconds, which hold every
        instant either other unit does.
        """
        day      = timedelta(days=1)
        instants = selectors.datetime() & selectors.by_name(
            cls.leading().columns,
            require_all = False
        )

        return (
            scan_parquet(path)
            .select(
                all_horizontal(
                    instants.dt.cast_time_unit("ms").is_between(
                        datetime.min.replace(tzinfo=UTC) + day,
                        datetime.max.replace(tzinfo=UTC) - day
                    ).all()
                )
            )
            .collect()
            .item()
        )

    def discard(self):
        """
        Removes the file of each range that a range fetched after it covers
        entirely, since `scanned` keeps none of its readings.
        """
        for covered in set(self.loose) - set(self.lasting):
            (self.directory / covered.name).unlink()

    def extract(
        self,
        covered : Range,
        ranges  : Sequence[Range],
        series  : Path
    ) -> LazyFrame:
        """
        Reads from the series file at `series`, whose footer records
        `ranges` in order, the readings it keeps of the range `covered`,
        each one inside `covered` that no range recorded after it covers.

        Returns:
            The readings, not yet read from disk.
        """
        return scan_parquet(series).filter(
            covered.within,
            ~self.superseded(ranges.index(covered), ranges)
        )

    @staticmethod
    def footer(path: Path) -> dict[str, JsonValue]:
        """
        Reads what the footer of the Parquet file at `path` records under
        its `tidemark` key, and nothing where it records none.

        Raises:
            ArrowInvalid: When the file is not Parquet.
            ValueError: When the record is not a JSON object.
        """
        record = from_json((read_metadata(path).metadata or {}).get(b"tidemark", b"{}"))

        if not isinstance(record, dict):
            raise ValueError("a gauge footer records a JSON object")

        return record

    def frames(self, wanted: Range | None = None) -> list[LazyFrame]:
        """
        Reads the series file, where a fetch has written it, and then the
        file of each range kept beside it that reaches into `wanted`, or
        of every one where none is given, each without the readings a range
        fetched after their own replaces.

        A reading of the series file is left out where a range kept
        beside it covers its instant and no range the series file records
        after that one does, and a reading of a range kept beside it as
        `superseded` tests it.

        Returns:
            One table for each file, not yet read from disk.
        """
        held, loose = self.held, set(self.loose)
        reached     = [
            (order, covered)
            for order, covered in enumerate(held)
            if covered in loose and (wanted is None or covered.overlaps(wanted))
        ]
        frames = [
            self.answer(covered).remove(self.superseded(order, held))
            for order, covered in reached
        ]

        if not self.series.is_file():
            return frames

        replaced = [
            covered.within & ~self.superseded(
                0,
                [covered, *(later for later in held[order + 1:] if later not in loose)]
            )
            for order, covered in reached
            if self.replacing
        ]
        series = scan_parquet(self.series)

        return [
            series.remove(any_horizontal(*replaced)) if replaced else series,
            *frames
        ]

    def holds(self, asked: Range) -> bool:
        """
        Reads whether the ranges hold any reading taken inside `asked`.
        """
        return not (
            self.scanned(asked)
                .head(1)
                .collect()
                .is_empty()
        )

    def keep(self, asked: Range) -> Extent | None:
        """
        Keeps the answer to `asked` that `unfinished` names as a range the
        directory holds, in a file of its own until `consolidate` writes
        it into the series file, and removes the file of each range a range
        fetched after it covers, as `discard` does.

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

    @classmethod
    def leading(cls) -> DataFrame:
        """
        Builds the empty frame leading every read of the ranges, which
        declares the type each of their columns reads as.
        """
        return cls.schema.empty()

    def newest(self, instant: Expr) -> datetime | None:
        """
        Finds the newest of the instants `instant` reads off the readings
        the directory holds, or `None` where it holds none.
        """
        return (
            self.scanned()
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

    @classmethod
    def readable(cls, path: Path) -> bool:
        """
        Reads whether the file at `path` reads as a series file, which it
        does where it is Parquet and its footer records one range or more
        under `ranges`, each by a span `Range.from_span` reads beside an
        object, as `recorded` reads them, and does not where there is no
        such file or its footer is damaged.
        """
        try:
            ranges = cls.footer(path)["ranges"]
        # `ArrowInvalid` is a `ValueError`, and a damaged footer raises `OSError`.
        except (KeyError, OSError, TypeError, ValueError):
            return False

        return isinstance(ranges, dict) and bool(ranges) and all(
            Range.from_span(span) is not None and isinstance(record, dict)
            for span, record in ranges.items()
        )

    def scanned(self, wanted: Range | None = None) -> LazyFrame:
        """
        Reads every reading the directory holds as one table, or every
        reading taken inside `wanted` where it is given. Where `replacing`
        is true, `frames` keeps each instant from the last range fetched
        that covers it. A USGS gauge keeps every revision.

        The frame `leading` builds leads the table, so every column it
        declares is present and a directory holding no range reads as no
        reading at all. Each file is filtered to `wanted` before `combined`
        converts its instants, so the filter reaches the scan of the file.

        Returns:
            A lazy frame of the readings. Where files use different time
            units, `shared_unit` may read the instants to check their bounds.
        """
        frames = self.frames(wanted)

        if wanted is not None:
            frames = [frame.filter(wanted.within) for frame in frames]

        return combined([self.leading().lazy(), *frames]).drop(KEY)

    @classmethod
    def superseded(cls, order: int, ranges: Sequence[Range]) -> Expr:
        """
        Tests whether a reading of the range at `order` in `ranges` falls
        inside a range after it, which `scanned` reads that instant from, as
        no reading does where no range replaces another.
        """
        return any_horizontal(
            False,
            *(
                later.within
                for later in ranges[order + 1:]
                if cls.replacing and later.overlaps(ranges[order])
            )
        )

    def take(self, other: Ranges) -> int:
        """
        Takes into the directory every range `other` holds that no range
        here covers, leaving the readings of every range held in the series
        file alone, in time order, as `consolidate` writes it, whether
        either directory kept its ranges in a series file, a range to a
        file, or both.

        The series file of `other` moves with one rename where the directory
        holds no range and that file, its readings in time order, holds
        every range of `other`. Otherwise `refreshing` stages a copy of
        this directory. Each loose file taken goes into that copy through
        a hard link, and `written` stores each range taken from the series
        file beside its footer record. The copy replaces this directory only
        after consolidation has removed the loose files.

        Where `takes` refuses `other`, no range of `other` is taken and
        every file of it stays in place, so the directory never holds part
        of what `other` held.

        Returns:
            How many ranges it took.
        """
        if not self.takes(other):
            return 0

        held, loose = self.held, set(other.loose)
        recorded    = other.recorded
        ranges      = list(recorded)
        taken       = [
            covered
            for covered in other.held
            if not any(mine.covers(covered) for mine in held)
        ]

        if not held and not loose and self.chronological(other.series):
            other.series.rename(self.series)
            return len(taken)

        with refreshing(self.directory) as directory:
            for covered in taken:
                path = directory / covered.name
                if covered in loose:
                    path.hardlink_to(other.directory / covered.name)
                else:
                    written(
                        path,
                        self.extract(covered, ranges, other.series).collect(),
                        **recorded[covered]
                    )

            type(self)(directory=directory).consolidate()

        for covered in loose.intersection(taken):
            (other.directory / covered.name).unlink()

        if ranges and set(ranges) <= set(taken):
            other.series.unlink()

        return len(taken)

    def takes(self, other: Ranges) -> bool:
        """
        Reads whether `take` takes the ranges `other` holds, which it
        does where `other` holds one range or more, every file of which
        reads as `measurable` reads it, holds its columns as `typed` reads
        them, and holds its instants as `dated` does, every reading of a
        replacing series file falls inside one of its recorded ranges and
        every reading of a loose replacing range file falls inside the range
        its name records as `covered` checks, and neither a series file
        `readable` refuses nor a file `unread` locates. A seed asks before
        it readies a directory for them, so it never empties a directory for
        no range or for readings it cannot read.
        """
        return (
            not other.unread
            and (not other.series.is_file() or self.readable(other.series))
            and bool(other.held)
            and other.measurable
            and all(self.typed(path) and self.dated(path) for path in other.files)
            and (
                not self.replacing
                or (
                    (
                        not other.series.is_file()
                        or self.covered(other.series, other.recorded)
                    )
                    and all(
                        self.covered(other.directory / span.name, [span])
                        for span in other.loose
                    )
                )
            )
        )

    @classmethod
    def typed(cls, path: Path) -> bool:
        """
        Reads whether the file at `path` holds every expected measurement
        column `required` names, or `time` beside an elevation column where
        a subclass names none, and whether every column of the file that
        `leading` declares holds a type `alike` reads as the one declared
        there, and reads as that type once the two are combined, as a 32-bit
        integer beside a 64-bit one and an instant in any unit do, and as a
        boolean beside a float, a date beside an instant, and an instant in
        no time zone do not.
        """
        declared = cls.leading()
        answer   = scan_parquet(path)

        try:
            held   = answer.collect_schema()
            schema = concat(
                [
                    declared.lazy(),
                    answer.with_columns(
                        selectors.datetime().dt.cast_time_unit(Instant.time_unit)
                    )
                ],
                how = "diagonal_relaxed"
            ).collect_schema()
        # `polars` raises `SchemaError` on two types no one type holds.
        except PolarsError:
            return False

        names = set(held)

        if not (
            (cls.required or frozenset({"time"})) <= names
            and (cls.required or names & set(SeriesSchema.elevations().values()))
        ):
            return False

        return all(
            schema[name] == kind and alike(kind, held[name])
            for name, kind in declared.schema.items()
            if name in held
        )

    def unfinished(self, asked: Range) -> Path:
        """
        Names the temporary file the file of `asked` is written under until
        it is whole.
        """
        return self.directory / f"{asked.name}{Store.incomplete}"

    def write(self, readings: LazyFrame, records: Mapping[Range, dict[str, JsonValue]]):
        """
        Writes `readings` as the series file, in time order, two readings at
        one instant in the order they came, as `written` writes a file, and
        then removes the file of each range kept beside it.

        The footer records each range of `records` by its span, beside
        the record `records` holds for it, in the order `held` gives.
        The file is written under a temporary name until it is whole, as
        `Store.replacing` sets out, so an interrupted write leaves every
        file it read in place.
        """
        with Store.replacing(self.series) as partial:
            written(
                path     = partial,
                readings = readings.sort("time", maintain_order=True).collect(),
                ranges   = {
                    covered.span: records[covered]
                    for covered in sorted(records, key=attrgetter("end", "start"))
                }
            )

        for covered in self.loose:
            (self.directory / covered.name).unlink()


class AirRanges(Ranges):
    """
    The monthly ranges of one NOAA station's air temperature, which a fetch
    writes to `air/series.parquet` and reads as `AirSchema` declares.
    """

    required : ClassVar[frozenset[str]]    = frozenset({"air_celsius", "time"})
    schema   : ClassVar[type[TableSchema]] = AirSchema


class CoopsRanges(Ranges):
    """
    The monthly ranges of one NOAA station's water levels, which a
    fetch writes to `series.parquet` on the station datum and reads as
    `SeriesSchema` declares.
    """

    required: ClassVar[frozenset[str]] = frozenset({"stnd_meters", "time", "verified"})


class ErddapRanges(Ranges):
    """
    The ranges of one gauge's series the NERACOOS ERDDAP answered with,
    which a fetch saves, joins on disk once they are due, compares with the
    ERDDAP's tallies, and patches day by day.
    """

    required: ClassVar[frozenset[str]] = frozenset({"navd88_meters", "time"})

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
        bounding how many ranges a gauge's series file records however often
        it is fetched.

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

    @staticmethod
    def answers(
        covered : Range,
        record  : Mapping[str, JsonValue]
    ) -> list[tuple[Range, dict[str, JsonValue]]]:
        """
        Lists the answers the readings of the range `covered` came from as
        its `record` names them, its own first, across the whole range, and
        then each of those `credited` wrote under `answers`, across its part
        of the range. Each reading came from the last one listed that covers
        its instant.

        Returns:
            Each answer's part of the range beside what its footer recorded,
            nothing for an answer that recorded nothing.
        """
        return [
            (
                covered,
                {name: held for name, held in record.items() if name != "answers"}
            ),
            *(
                (
                    Range.from_span(answer["range"], exact=False),
                    {name: held for name, held in answer.items() if name != "range"}
                )
                for answer in record.get("answers", [])
            )
        ]

    def carry(
        self,
        asked   : Range,
        partial : Path,
        records : Mapping[Range, dict[str, JsonValue]],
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

        The footer of the answer keeps its own record and adds, for each
        run of days added, the answers `records` holds for it, as `credited`
        writes them, `records` being each range those readings were held in
        beside its record.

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
            (self.scanned(asked) if stored is None else stored)
            .filter(~self.day.is_in(answered.implode()))
            .collect()
        )

        if not absent.is_empty():
            runs = Range.runs(absent.select(self.day.unique().sort()).to_series())
            held = [
                (part, source)
                for covered, record in records.items()
                for reach, source in self.answers(covered, record)
                for run in runs
                if (inside := reach.shared(asked)) and (part := inside.shared(run))
            ]
            written(
                partial,
                (
                    combined([answer, absent])
                    .sort("time", maintain_order=True)
                    .select(request.variables)
                ),
                **self.credited(held, self.footer(partial))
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
    def credited(
        answers : Sequence[tuple[Range, dict[str, JsonValue]]],
        record  : Mapping[str, JsonValue]
    ) -> dict[str, JsonValue]:
        """
        Adds to `record`, a range's own, each of `answers` its readings came
        from, in the order `ErddapRanges.answers` gives, under `answers`,
        naming the part of the range each covers by its span under `range`,
        beside what the answer recorded. An answer the ones after it cover
        together is left out, since no reading came from it, so an answer
        asked for again takes the place of the one before it.
        """
        parts    = [covered for covered, _ in answers]
        credited = [
            {**source, "range": covered.span}
            for order, (covered, source) in enumerate(answers)
            if not covered.tiled(parts[order + 1:])
        ]

        return {**record, **({"answers": credited} if credited else {})}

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
        Records every range `due` covers as the one range `due` in the
        footer of the series file, keeping each reading `scanned` keeps and
        the columns `request` asks for, asking the ERDDAP for nothing. The
        record of `due` holds each answer the ranges it covers came from, as
        `credited` writes them, and no query of its own.

        The file is written through `write`, so an interrupted join leaves
        every range it read in place.
        """
        records = self.records
        joined  = [
            answer
            for covered, record in records.items()
            if due.covers(covered)
            for answer in self.answers(covered, record)
        ]
        self.write(
            self.table.select(request.variables),
            {
                covered: record
                for covered, record in records.items()
                if not due.covers(covered)
            } | {due: self.credited(joined, {})}
        )

    def patch(
        self,
        provenance : Mapping[str, object],
        request    : ErddapRequest,
        span       : Range
    ) -> tuple[int, list[Range]]:
        """
        Asks the NERACOOS ERDDAP for every reading inside `span` again and
        writes the answer into the series file, each reading at an instant a
        range held covers, so a day the ERDDAP added a reading to or revised
        reads as it now answers, with no range of its own.

        The file is rewritten through `write`. A day missing from the
        answer keeps every reading held for it, even where the answer covers
        another day of the same run. The record of each range holding a day
        the answer covers keeps what it held and adds, for the part of the
        range on that run of days, the query, the instant the answer was
        retrieved, and `provenance`, as `credited` writes them.

        Returns:
            How many readings the answer holds inside `span` and the runs
            of consecutive days they fall on.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
            HTTPError: When the server refuses the query, as
                       `ErddapRequest.save` sets out.
        """
        partial = self.unfinished(span)
        request.save(span, partial, provenance)

        try:
            # pyarrow raises `ArrowInvalid` on an answer that is not Parquet.
            fresh  = read_parquet(partial, use_pyarrow=True).filter(span.within)
            record = self.footer(partial)
        finally:
            partial.unlink()

        if fresh.is_empty():
            return 0, []

        days     = fresh.select(self.day.unique().sort()).to_series()
        answered = self.day.is_in(days.implode())
        covered  = any_horizontal(
            False,
            *(each.within for each in self.held if each.overlaps(span))
        )
        runs    = Range.runs(days)
        records = {}

        for each, kept in self.records.items():
            (_, own), *later = self.answers(each, kept)
            patched          = [
                (part, record)
                for run in runs
                if (held := each.shared(span)) and (part := held.shared(run))
            ]
            records[each] = self.credited([*later, *patched], own)

        self.write(
            combined(
                frames = [
                    self.table.remove(span.within & covered & answered),
                    fresh.lazy().filter(covered)
                ]
            ).select(request.variables),
            records
        )

        return fresh.height, runs

    def save(
        self,
        asked      : Range,
        provenance : Mapping[str, object],
        request    : ErddapRequest
    ) -> tuple[Extent, list[datetime]] | None:
        """
        Saves the NERACOOS ERDDAP's answer to `asked`, which `request` asks
        for, as a range the directory holds, once `prepare` has readied the
        directory for it, as `keep` sets out, its footer recording the query
        and `provenance`, with the readings `carry` adds, which come from
        the directory as it stood before `prepare` where `manifest.json`
        records other columns and `prepare` empties it.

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
        records, stored = self.records, (
            None if Store.matches(self.directory, request)
            else (
                self.scanned(asked)
                    .collect()
                    .lazy()
            )
        )

        self.prepare(request)
        request.save(asked, partial := self.unfinished(asked), provenance)
        carried, days = self.carry(asked, partial, records, request, stored)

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
            self.scanned(wanted)
                .with_columns(col("navd88_meters").fill_nan(None))
                .group_by(col("time").dt.truncate(every.polars).cast(Instant))
                .agg(
                    *(col(name).mean() for name in request.averaged),
                    count = col("navd88_meters").count().cast(Int64)
                )
                .collect()
        )


class UsgsRanges(Ranges):
    """
    The ranges of one USGS gauge's series, each holding the readings one
    query answered, either a window of the gauge's whole record or every
    reading USGS modified since the newest the directory held, so no range
    replaces the readings another holds, every range held stays, and the
    series keeps, at each instant, the reading USGS modified last.

    Two ranges can hold a reading at one instant, so the instant alone does
    not tell which range a reading of the series file came from, and the
    series file names that range in the column `member` names. A series file
    leaving a reading's range unnamed reads as the gauge's own series all
    the same, and no other directory takes a range from it, as `readable`
    and `take` set out.
    """

    member: ClassVar[str] = "range"
    """
    The column of the series file naming, by its span, the range each
    reading came from, which no read of the series carries.
    """

    replacing : ClassVar[bool]           = False
    required  : ClassVar[frozenset[str]] = frozenset(
        {"gage_feet", "last_modified", "navd88_meters", "time"}
    )

    def answer(self, covered: Range) -> LazyFrame:
        """
        Reads the file of the range `covered` as `Ranges.answer` does, each
        reading beside the span of `covered` in the column `member` names.
        """
        return super().answer(covered).with_columns(
            lit(covered.span).alias(self.member)
        )

    def changed(self, kept: Sequence[Range], since: datetime) -> list[Range]:
        """
        Finds the days holding a reading inside one of the ranges `kept`
        that USGS modified after `since`.

        Returns:
            Each run of consecutive such days as one range, as `Range.runs`
            covers them, in the order the runs fall.
        """
        return Range.runs(
            (
                self.scanned()
                    .filter(
                        any_horizontal(False, *(covered.within for covered in kept)),
                        col("last_modified") > since
                    )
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

    def extract(
        self,
        covered : Range,
        ranges  : Sequence[Range],
        series  : Path
    ) -> LazyFrame:
        """
        Reads from the series file at `series` the readings the column
        `member` names as those of the range `covered`, without that column,
        whichever other range of `ranges` covers their instants.

        Returns:
            The readings, not yet read from disk.
        """
        return (
            scan_parquet(series)
            .filter(col(self.member) == covered.span)
            .drop(self.member)
        )

    @classmethod
    def leading(cls) -> DataFrame:
        """
        Builds the frame `Ranges.leading` does behind an empty
        `last_modified` column, which every range of a USGS gauge holds.
        """
        return DataFrame(schema={"last_modified": Instant, **super().leading().schema})

    @classmethod
    def readable(cls, path: Path) -> bool:
        """
        Reads whether the file at `path` reads as the series file of a USGS
        gauge, which it does where `Ranges.readable` reads it as a series
        file and the column `member` names holds, for every reading, the
        span of a range its footer records, so `extract` reads every reading
        of the file under one of those ranges. A file without that column,
        holding it as anything but strings, holding bytes of it that do not
        decode, naming no range for a reading, or holding a schema `polars`
        cannot read, such as one naming that column twice, does not.
        """
        if not super().readable(path):
            return False

        series = scan_parquet(path)

        try:
            if series.collect_schema().get(cls.member) != String:
                return False

            named = (
                series.select(col(cls.member).unique())
                      .collect()
                      .to_series()
            )
        # `polars` raises `DuplicateError` or `ComputeError` on a file it cannot read.
        except PolarsError:
            return False

        return set(named) <= cls.footer(path)["ranges"].keys()

    def scanned(self, wanted: Range | None = None) -> LazyFrame:
        """
        Reads the directory's readings as `Ranges.scanned` does, without the
        column `member` names.
        """
        return super().scanned(wanted).drop(self.member, strict=False)

    def write(self, readings: LazyFrame, records: Mapping[Range, dict[str, JsonValue]]):
        """
        Writes `readings` as the series file, as `Ranges.write` sets out,
        each reading's range named in the column `member` names by the span
        the footer then records, which is the span the range writes, where
        the series file recorded that range another way, such as with a
        fraction of a second of zero.
        """
        recorded = self.footer(self.series)["ranges"] if self.series.is_file() else {}
        spans    = {
            span: covered.span
            for span in recorded
            if (covered := Range.from_span(span, exact=False)).span != span
        }

        super().write(readings.with_columns(col(self.member).replace(spans)), records)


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


def alike(declared: DataType, held: DataType) -> bool:
    """
    Reads whether a column of type `held` holds the kind of value a column
    of type `declared` does, as two integers or two floats of any width, two
    instants in any unit, and two lists whose values do.
    """
    if isinstance(declared, List) and isinstance(held, List):
        return alike(declared.inner, held.inner)

    return (
        declared.is_integer() and held.is_integer()
        or declared.is_float() and held.is_float()
        or held.base_type() == declared.base_type()
    )


def combined[F: (DataFrame, LazyFrame)](frames: Sequence[F]) -> F:
    """
    Combines the columns of the readings, keeping each timestamp column
    at its finest precision, as `shared_unit` picks its unit. A relaxed
    concatenation alone rounds instants to the coarsest unit, so a
    millisecond range could move a reading from another range across the
    start of a query.

    Raises:
        ValueError: When no unit holds every instant of a column.
    """
    schemas = [frame.collect_schema() for frame in frames]
    timed   = {
        name
        for schema in schemas
        for name, kind in schema.items()
        if isinstance(kind, Datetime)
    }
    finest = {
        name: shared_unit(
            columns = [
                (frame.lazy().select(name), kind.time_unit)
                for frame, schema in zip(frames, schemas, strict=True)
                if isinstance(kind := schema.get(name), Datetime)
            ]
        )
        for name in timed
    }

    return concat(
        [
            frame.with_columns(
                col(name).dt.cast_time_unit(unit)
                for name, unit in finest.items()
                if isinstance(kind := schema.get(name), Datetime)
                and kind.time_unit != unit
            )
            for frame, schema in zip(frames, schemas, strict=True)
        ],
        how = "diagonal_relaxed"
    )


def leaf(kind: DataType, name: str) -> str:
    """
    Names the Parquet column holding the values of the column `name` of type
    `kind`, which a list column holds under `list.element`, level by level.
    """
    return leaf(kind.inner, f"{name}.list.element") if isinstance(kind, List) else name


def shared_unit(columns: Sequence[tuple[LazyFrame, str]]) -> str:
    """
    Picks the finest unit among `columns`, each a frame of one column of
    instants beside its unit, that holds every instant of them.

    A 64-bit count of nanoseconds since 1970 reaches only from 1677 to 2262,
    so where a column in a coarser unit holds an instant outside those years
    beside one in nanoseconds, the unit is the microsecond, which every
    instant a `datetime` holds fits.

    Raises:
        ValueError: When the unit is then the microsecond and an instant
                    counted in nanoseconds carries a fraction of one.
    """
    finest = max((unit for _, unit in columns), key=("ms", "us", "ns").index)
    ticks  = selectors.datetime().to_physical()
    limits = {"ms": (2**63 - 1) // 1_000_000, "us": (2**63 - 1) // 1_000}

    if finest != "ns" or all(
        (
            frame.select(ticks.is_between(-limits[unit], limits[unit]).all())
                 .collect()
                 .item()
        )
        for frame, unit in columns
        if unit != "ns"
    ):
        return finest

    if all(
        (
            frame.select((ticks % 1000 == 0).all())
                 .collect()
                 .item()
        )
        for frame, unit in columns
        if unit == "ns"
    ):
        return "us"

    raise ValueError(
        "no unit holds both an instant outside 1677 to 2262 and one timed to the "
        "nanosecond"
    )


def written(path: Path, readings: DataFrame, **recorded: object):
    """
    Writes `readings` to `path` as every Parquet file of a gauge's directory
    is written, in groups of 65,536 rows compressed with zstd at level 19,
    the time column delta encoded, every other column dictionary encoded
    but a boolean one, which Parquet keeps no dictionary for and writes as
    plain values, and a page index beside each column, its footer recording
    `recorded` under a `tidemark` key.

    No column is byte stream split, and the footer holds `recorded` once,
    without the Arrow schema `pyarrow` writes by default, which would carry
    it a second time.
    """
    table = readings.to_arrow()

    with ParquetWriter(
        path,
        table.schema,
        column_encoding   = {"time": "DELTA_BINARY_PACKED"},
        compression       = "zstd",
        compression_level = 19,
        store_schema      = False,
        use_dictionary    = [
            leaf(kind, name)
            for name, kind in readings.schema.items()
            if name != "time"
        ],
        write_page_index = True
    ) as writer:
        writer.write_table(table, row_group_size=65_536)
        writer.add_key_value_metadata({"tidemark": to_json(recorded).decode()})
