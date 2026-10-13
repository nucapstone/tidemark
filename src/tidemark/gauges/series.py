"""
Loads each gauge's water level series into one frame, reading every range
the NERACOOS ERDDAP answered with beside any file the stakeholder provides
for the same gauge. `tidemark fetch gauges`, which the `data:fetch:gauges`
task runs, fetches what each gauge's series lacks, and `load_series` reads
it.
"""

from collections.abc import Sequence
from datetime        import UTC, datetime, timedelta
from enum            import StrEnum
from functools       import cached_property
from io              import BytesIO
from itertools       import takewhile
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Expr, Float64, Int64, LazyFrame, String, any_horizontal, col, concat, lit
from polars          import read_csv, read_parquet, scan_parquet
from pyarrow.parquet import read_metadata
from pydantic        import AwareDatetime, BaseModel, model_validator
from requests        import HTTPError
from typing          import ClassVar, Self
from urllib.parse    import quote

from tidemark.gauges.frames     import Instant, KEY, SeriesFrame, SeriesSchema
from tidemark.gauges.schemas    import ErddapRecord, ErddapVariables
from tidemark.identity.terminal import Item, Status
from tidemark.pipeline.config   import Days, Identifier, Names
from tidemark.storage.store     import Request, Source, Store


class ErddapRequest(Request):
    """
    The dataset a gauge's series is read from and the columns every query
    of it asks the NERACOOS ERDDAP for, which `Store.prepare` records as the
    `manifest.json` of the gauge's directory.
    """

    # ERDDAP answers a query no reading matches with a 404 naming it.
    nothing: ClassVar[str] = "Your query produced no matching results"

    dataset   : Identifier
    variables : Names

    @classmethod
    def from_dataset(cls, identifier: str) -> Self:
        """
        Asks the NERACOOS ERDDAP which columns of a series the dataset
        `identifier` publishes.

        Returns:
            The request for the time, the water surface elevation, and each
            QARTOD flag column the dataset publishes.
        """
        return cls(
            dataset   = identifier,
            variables = ErddapVariables.from_dataset(identifier).series
        )

    def save(self, covered: Range, path: Path):
        """
        Asks the NERACOOS ERDDAP for every reading taken inside `covered`
        and writes the Parquet file it answers with to `path`, writing
        an empty series carrying the requested columns where no reading
        matches.

        Raises:
            HTTPError  : When the server refuses the query for any reason
                         but an empty range or a status the session retries,
                         such as a dataset id it does not carry.
            RetryError : When the server still answers a status the session
                         retries once its last retry has run.
        """
        try:
            path.write_bytes(ErddapRecord.answered(self.url(covered)).content)
        except HTTPError as refused:
            if self.nothing not in refused.response.text:
                raise
            (
                SeriesSchema.empty()
                            .select(self.variables)
                            .write_parquet(path)
            )

    def tally(self, covered: Range, every: Tally) -> DataFrame:
        """
        Asks the NERACOOS ERDDAP how many readings with an elevation each
        day or month of `covered` holds and what each column averages there,
        through its `orderByCount` and `orderByMean` filters.

        Returns:
            One row for each day or month holding a reading, its first
            instant beside `count` and each column's mean, and no row at all
            where no reading matches.

        Raises:
            HTTPError  : When the server refuses the query for any reason
                         but an empty range, as `save` sets out.
            RetryError : When the server still answers a status the session
                         retries once its last retry has run.
        """
        columns = [name for name in self.variables if name != "time"]
        # ERDDAP 2.30 answers an `orderBy` filter's Parquet query with an empty body.
        address = self.url(covered, "csv")

        try:
            counts, means = (
                read_csv(
                    BytesIO(
                        ErddapRecord.answered(f"{address}&{every.filter(kind)}").content
                    ),
                    null_values            = "NaN",
                    schema_overrides       = {"time": String},
                    skip_rows_after_header = 1
                ).with_columns(
                    (
                        col("time").str.to_datetime(Tally.stamp, time_zone="UTC")
                                   .cast(Instant)
                    )
                )
                for kind in ("orderByCount", "orderByMean")
            )
        except HTTPError as refused:
            if self.nothing not in refused.response.text:
                raise
            return DataFrame(
                schema = {"count": Int64, "time": Instant} | dict.fromkeys(
                    columns,
                    Float64
                )
            )

        return counts.select("time", count=col("navd88_meters").cast(Int64)).join(
            means.select("time", *(col(name).cast(Float64) for name in columns)),
            on = "time"
        )

    def url(self, covered: Range, response: str = "parquet") -> str:
        """
        Builds the address of the query through `erddapy`, asking for the
        server's Parquet response, or the `response` named, and for every
        reading taken at or after the first instant of `covered` and before
        its end.

        Returns:
            That address.
        """
        return ErddapRecord.tabledap().get_download_url(
            constraints = {"time<": covered.end, "time>=": covered.start},
            dataset_id  = self.dataset,
            response    = response,
            variables   = self.variables
        )


class Extent(BaseModel, extra="forbid", frozen=True):
    """
    How many readings one or more saved files hold and the instants of
    the first and the newest, read from the footer each Parquet file ends
    on, which records the count of rows and, for each group of rows, the
    smallest and the largest value of every column.
    """

    first : AwareDatetime | None
    last  : AwareDatetime | None
    rows  : int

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


class Provided(BaseModel, extra="forbid", frozen=True):
    """
    The file the stakeholder may provide for one gauge, which carries the
    columns the NERACOOS ERDDAP answers with under the same names.
    """

    path: Path

    @property
    def readings(self) -> DataFrame:
        """
        Reads every reading the file carries.

        Each time is read as UTC, so a time the file writes with no zone
        counts as UTC and a time in another zone is converted.

        Returns:
            Those readings, or an empty series where the stakeholder has
            provided no file.
        """
        if not self.path.is_file():
            return SeriesSchema.empty()

        return read_parquet(self.path).with_columns(col("time").cast(Instant))

    def replace(self, answered: LazyFrame) -> LazyFrame:
        """
        Replaces the readings in `answered` with the ones the file carries
        across each stretch of them, a new stretch starting wherever two
        of the file's readings sit more than an hour apart, and keeps every
        reading of `answered` outside every stretch.

        The stretches are read from the whole file, so one reaching past
        either end of the span a caller reads replaces the readings in
        `answered` up to that end, and a file holding no reading forms no
        stretch, so it replaces nothing.

        Args:
            answered: The readings the ERDDAP answered with.

        Returns:
            The file's readings followed by those `answered` keeps, not yet
            read from disk.
        """
        readings = self.readings
        # An hour spans four fifteen-minute intervals, the coarsest a gauge reads at.
        stretches = (
            readings.sort("time")
                    .group_by(
                        (
                            (col("time").diff() > timedelta(hours=1))
                            .fill_null(False)
                            .cum_sum()
                        ),
                        maintain_order = True
                    )
                    .agg(first=col("time").min(), last=col("time").max())
                    .select("first", "last")
        )

        return concat(
            [
                readings.lazy(),
                answered.remove(
                    any_horizontal(
                        False,
                        *(
                            col("time").is_between(first, last)
                            for first, last in stretches.iter_rows()
                        )
                    )
                )
            ],
            how = "diagonal_relaxed"
        )


class Fetch(BaseModel, extra="forbid", frozen=True):
    """
    What one fetch of a gauge's series added, beside the extent the series
    holds afterward and the folder holding it.
    """

    added     : int
    directory : Path
    extent    : Extent
    station   : str

    @property
    def item(self) -> Item:
        """
        Writes the fetch as a row of the ledger `tidemark fetch gauges`
        prints, the gauge, the readings it added, and the days of the first
        and the newest reading the series holds.
        """
        return Item(
            count = self.added,
            label = self.station,
            link  = self.directory,
            rest  = self.extent.days
        )

    @property
    def status(self) -> Status:
        """
        Names the kind of the fetch's status word, a finished step where it
        added a reading and one that found nothing new otherwise.
        """
        return Status.FINISHED if self.added else Status.UNCHANGED

    @property
    def word(self) -> str:
        """
        Names what the fetch did, `Fetched` where it added a reading and
        `Found` where it added none, whether the series held every reading
        the ERDDAP publishes or the ERDDAP answered with none.
        """
        return "Fetched" if self.added else "Found"


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's series covers, or one join of
    several, from its first instant up to the instant after its last, which
    name the file its readings are saved in.
    """

    # The basic format of ISO 8601, in UTC to the second.
    stamp: ClassVar[str] = "%Y%m%dT%H%M%SZ"

    end   : AwareDatetime
    start : AwareDatetime

    @property
    def long(self) -> bool:
        """
        Reads whether the range spans 30 days or more.
        """
        return self.end - self.start >= timedelta(days=30)

    @property
    def name(self) -> str:
        """
        Joins the two instants in the basic format of ISO 8601, separated
        by the double hyphen ISO 8601-1:2019 permits in place of its usual
        slash, which a path would read as a directory separator.

        Returns:
            The name of the file the answer is saved in, such as
            `20260826T103000Z--20260927T134500Z.parquet`.
        """
        return f"{self.start:{self.stamp}}--{self.end:{self.stamp}}.parquet"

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
                datetime.strptime(instant, cls.stamp).replace(tzinfo=UTC)
                for instant in path.stem.split("--")
            )
            return cls(end=end, start=start)
        except ValueError:
            return None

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
        Covers a gauge's whole series up to `end`, from 1970-01-01, the
        instant ERDDAP counts every time from, which falls before the first
        reading of any gauge.

        Returns:
            That range.
        """
        return cls(end=end, start=datetime.fromtimestamp(0, UTC))


class Ranges(BaseModel, extra="forbid", frozen=True):
    """
    The ranges of one gauge's series its directory under `data/gauges/`
    holds, one file for each range beside the `manifest.json` naming the
    columns every range carries.
    """

    directory: Path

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

    @property
    def extent(self) -> Extent:
        """
        Reads how many readings the ranges hold and the instants of the
        first and the newest.
        """
        return Extent.read(*(self.directory / covered.name for covered in self.held))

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

    def changed(self, now: datetime, request: ErddapRequest) -> list[Range]:
        """
        Finds the days whose readings on the NERACOOS ERDDAP differ from
        the ones the directory holds, comparing the tally of each month and
        then the tally of each day of every month that differs, so a reading
        that reaches the ERDDAP late or one it revises is found wherever
        it falls.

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

        runs: list[Range] = []

        for day in self.differ(Tally.DAY, request, Range(end=now, start=months[0])):
            if runs and runs[-1].end == day:
                runs[-1] = Range(end=day + timedelta(days=1), start=runs[-1].start)
            else:
                runs.append(Range(end=day + timedelta(days=1), start=day))

        return runs

    def differ(
        self,
        every   : Tally,
        request : ErddapRequest,
        wanted  : Range
    ) -> list[datetime]:
        """
        Compares the ERDDAP's tally of each day or month of `wanted` with
        the one the directory's readings make.

        Returns:
            The first instant of each day or month whose count, or whose mean
            of any column `request` asks for, differs, in order.
        """
        columns = [name for name in request.variables if name != "time"]
        joined  = request.tally(wanted, every).join(
            self.tally(columns, every, wanted),
            coalesce = True,
            how      = "full",
            on       = "time",
            suffix   = "_held"
        )
        # Two means of the same readings agree to within rounding.
        same = col("count").eq_missing(col("count_held"))

        for name in columns:
            same &= ((col(name) - col(f"{name}_held")).abs() <= 1e-9).fill_null(
                col(name).is_null() & col(f"{name}_held").is_null()
            )

        return joined.filter(~same).sort("time")["time"].to_list()

    def join(self, due: Range, request: ErddapRequest):
        """
        Writes the readings of every range `due` covers into one file
        named for it, keeping each reading `scanned` keeps and the columns
        `request` asks for, and removes the ranges it replaces, asking the
        ERDDAP for nothing.

        The file is written under a temporary name and renamed once whole,
        so an interrupted join leaves every range it read in place.
        """
        covered = [each for each in self.held if due.covers(each)]
        partial = self.directory / f"{due.name}.part"
        (
            self.scanned(covered)
                .select(request.variables)
                .sink_parquet(partial)
        )
        partial.replace(self.directory / due.name)

        for each in covered:
            if each != due:
                (self.directory / each.name).unlink()

    def patch(self, request: ErddapRequest, span: Range) -> int:
        """
        Asks the NERACOOS ERDDAP for every reading inside `span` again and
        writes the answer into the files the directory holds, each reading
        into the file `scanned` reads its instant from, so a day the ERDDAP
        added a reading to or revised reads as it now answers, with no range
        of its own.

        Each file is rewritten under a temporary name and renamed once
        whole. An answer holding no reading is set aside, since the readings
        it covers would otherwise read as removed.

        Returns:
            How many readings the answer holds.

        Raises:
            HTTPError: When the server refuses the query, as
                       `ErddapRequest.save` sets out.
        """
        partial = self.directory / f"{span.name}.part"
        request.save(span, partial)
        fresh = read_parquet(partial)
        partial.unlink()

        if fresh.is_empty():
            return 0

        held = self.held

        for order, covered in enumerate(held):
            if not covered.overlaps(span):
                continue

            later = [each.within for each in held[order + 1:] if each.overlaps(covered)]
            owned     = span.within & covered.within & ~any_horizontal(False, *later)
            path      = self.directory / covered.name
            rewritten = self.directory / f"{covered.name}.part"
            (
                concat(
                    [scan_parquet(path).remove(owned), fresh.lazy().filter(owned)],
                    how = "diagonal_relaxed"
                )
                .sort("time")
                .select(request.variables)
                .sink_parquet(rewritten)
            )
            rewritten.replace(path)

        return fresh.height

    def save(self, asked: Range, request: ErddapRequest) -> Extent | None:
        """
        Saves the ERDDAP's answer to `asked`, which `request` asks for, as
        a range the directory holds, and removes each range that a range
        fetched after it covers entirely, since `scanned` keeps none of
        its readings.

        The directory is readied for `request` first, which empties it where
        its `manifest.json` records another request. The answer is written
        under a temporary name and renamed once its footer reads as Parquet,
        so neither an interrupted fetch nor an answer cut short leaves
        a file under a name a later fetch reads as a range, and the next
        fetch removes the temporary file. An answer holding no reading is
        set aside where the directory holds readings, since the readings it
        covers would otherwise read as removed.

        Returns:
            How many readings the answer holds and the instants of its first
            and newest, or `None` where the answer was set aside.

        Raises:
            ArrowInvalid : When the answer is not Parquet.
            HTTPError    : When the server refuses the query, as
                           `ErddapRequest.save` sets out.
            RetryError   : When the server still answers a status the
                           session retries once its last retry has run.
        """
        Store().prepare(self.directory, request)

        for stale in self.directory.glob("*.part"):
            stale.unlink()

        partial = self.directory / f"{asked.name}.part"
        request.save(asked, partial)
        answer = Extent.read(partial)

        if not answer.rows and self.extent.rows:
            partial.unlink()
            return None

        partial.replace(self.directory / asked.name)
        held = self.held

        for order, older in enumerate(held):
            if any(later.covers(older) for later in held[order + 1:]):
                (self.directory / older.name).unlink()

        return answer

    def scanned(self, ranges: Sequence[Range]) -> LazyFrame:
        """
        Reads the files `ranges` names as one table, keeping each reading
        only where no range after its own in `ranges` covers its instant.

        An empty series leads the table, so every column the schema declares
        is present and an empty list of ranges reads as no reading at all.

        Args:
            ranges: The ranges to read, in the order they were fetched in.

        Returns:
            The readings, not yet read from disk.
        """
        return concat(
            [
                SeriesSchema.empty().lazy(),
                *(
                    scan_parquet(self.directory / covered.name).remove(
                        any_horizontal(
                            False,
                            *(
                                later.within
                                for later in ranges[order + 1:]
                                if later.overlaps(covered)
                            )
                        )
                    )
                    for order, covered in enumerate(ranges)
                )
            ],
            how = "diagonal_relaxed"
        ).drop(KEY)

    def tally(self, columns: Sequence[str], every: Tally, wanted: Range) -> DataFrame:
        """
        Counts the readings with an elevation each day or month of `wanted`
        holds and averages each of `columns` there, as the ERDDAP's
        `orderByCount` and `orderByMean` do, reading each instant from the
        range `scanned` keeps it from.

        Returns:
            One row for each day or month holding a reading, its first
            instant beside `count` and each column's mean.
        """
        return (
            self.scanned([covered for covered in self.held if covered.overlaps(wanted)])
                .filter(wanted.within)
                .with_columns(col("navd88_meters").fill_nan(None))
                .group_by(col("time").dt.truncate(every.polars).cast(Instant))
                .agg(
                    (
                        col("navd88_meters")
                        .count()
                        .cast(Int64)
                        .alias("count")
                    ),
                    *(col(name).cast(Float64).mean() for name in columns)
                )
                .collect()
        )


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series, meaning the ranges the NERACOOS ERDDAP
    answered with, the file the stakeholder may provide for it, and the
    frame the two make together over a span.
    """

    station: Identifier

    @cached_property
    def directory(self) -> Path:
        """
        Places the gauge's ranges under `data/gauges/`, in a directory named
        for the station.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return self.store.directory(Source.GAUGES) / self.station

    @cached_property
    def provided(self) -> Provided:
        """
        Locates the file the stakeholder may provide for this gauge.

        Returns:
            The file at `data/provided/gauges/<station>.parquet`, whether or
            not the stakeholder has provided it.
        """
        return Provided(
            path = self.store.provided / Source.GAUGES / f"{self.station}.parquet"
        )

    @cached_property
    def ranges(self) -> Ranges:
        """
        Reads the gauge's directory as the ranges of its series it holds.
        """
        return Ranges(directory=self.directory)

    @cached_property
    def store(self) -> Store:
        """
        Resolves the repository's `data/` directory once for this series,
        which every path the series reads or writes sits under.
        """
        return Store()

    def answered(self, asked: Range, request: ErddapRequest) -> Fetch:
        """
        Saves the ERDDAP's answer to `asked`, which `request` asks for,
        among the gauge's ranges, as `Ranges.save` sets out, an answer
        holding no reading leaving the readings held in place.
        """
        answer = self.ranges.save(asked, request)

        return self.fetched(answer.rows if answer else 0)

    def caught(
        self,
        last    : datetime,
        now     : datetime,
        request : ErddapRequest,
        runs    : list[Range]
    ) -> Fetch:
        """
        Fetches each run of days that differs, the run reaching past
        `last`, the newest reading held, up to `now` as a range of its
        own, and every earlier run into the files already holding it, as
        `Ranges.patch` sets out.

        Returns:
            What the fetch added, nothing where no run of days differs or
            the ERDDAP answered every run with no reading.
        """
        fetched = 0

        for run in runs:
            if run.end > last:
                answer   = self.ranges.save(Range(end=now, start=run.start), request)
                fetched += answer.rows if answer else 0
            else:
                fetched += self.ranges.patch(request, run)

        return self.fetched(fetched)

    def fetch(self, *, refresh: bool = False) -> Fetch:
        """
        Fetches the readings the gauge lacks from the NERACOOS ERDDAP into
        its directory, saving the answer as a file of its own.

        A gauge holding no reading or no readable `manifest.json`, and
        any gauge under `refresh`, is fetched whole, with the columns
        the dataset's information table names. Any other gauge first has
        the range `Ranges.due` names joined on disk, and then asks only
        for the days `Ranges.changed` finds differing, with the columns
        `manifest.json` records. A run of days reaching past the newest
        reading held is asked for up to now and saved as a range of its own,
        whereas an earlier one is written into the files already holding
        it. A join and a refused query each ask the information table which
        columns the dataset publishes, and where it names other columns than
        `manifest.json` records, the fetch empties the directory and asks
        for the whole series with those in their place.

        Args:
            refresh: Whether to fetch the whole series again, replacing
                     every range the gauge holds.

        Returns:
            What the fetch added, beside the extent the series holds after
            it.

        Raises:
            HTTPError: When the server refuses a query the columns the
                       information table names do not explain.
        """
        now      = datetime.now(UTC).replace(microsecond=0)
        recorded = ErddapRequest.recorded(self.directory)
        last     = self.ranges.extent.last

        if refresh or recorded is None or last is None:
            return self.answered(
                Range.whole(now),
                ErddapRequest.from_dataset(self.station)
            )

        if (due := self.ranges.due) is not None:
            if (request := ErddapRequest.from_dataset(self.station)) != recorded:
                return self.answered(Range.whole(now), request)

            self.ranges.join(due, recorded)

        try:
            return self.caught(last, now, recorded, self.ranges.changed(now, recorded))
        except HTTPError:
            # A dataset that stops publishing a column refuses every query naming it.
            if (request := ErddapRequest.from_dataset(self.station)) == recorded:
                raise

            return self.answered(Range.whole(now), request)

    def fetched(self, added: int) -> Fetch:
        """
        Records a fetch of this gauge that added `added` readings, beside
        the extent its ranges hold now.
        """
        return Fetch(
            added     = added,
            directory = self.directory,
            extent    = self.ranges.extent,
            station   = self.station
        )

    def frame(self, span: Days) -> SeriesFrame:
        """
        Reads the series over `span` into one frame, one row per reading,
        ordered by time.

        Only the ranges reaching into the span are read, and each reading
        is kept only where no range fetched after its own covers its
        instant, so a reading the server revised or removed between two
        fetches reads as the later fetch answered. The provided file's
        readings then replace the ERDDAP's across each stretch of them, as
        `Provided.replace` sets out.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError : When no fetch has saved any range of the
                                gauge's series, naming the command that
                                fetches it.
            ValueError        : When the span ends before the day it starts.
        """
        held = self.ranges.held

        if not held:
            raise FileNotFoundError(
                f"{self.station} has no series fetched, which tidemark fetch gauges "
                f"{self.station} fetches"
            )

        wanted   = Range.over(span)
        readings = (
            self.provided.replace(
                self.ranges.scanned(
                    [covered for covered in held if covered.overlaps(wanted)]
                )
            )
            .filter(wanted.within)
            .collect()
        )

        # The ERDDAP sometimes repeats the first reading of a month, every column alike.
        return SeriesSchema.validate(
            (
                readings.unique(maintain_order=True)
                        .with_columns(
                            col("navd88_meters").fill_nan(None),
                            lit(self.station).alias(KEY)
                        )
                        .sort("time", maintain_order=True)
            )
        ).select(SeriesSchema.columns())


class Tally(StrEnum):
    """
    The stretch of time a tally counts readings over, each named as the
    ERDDAP's `orderBy` filters round an instant to it.
    """

    DAY = "1day"

    MONTH = "1month"
    # The instant each row of a tally opens on, in the CSV the ERDDAP writes.
    stamp: ClassVar[str] = "%Y-%m-%dT%H:%M:%SZ"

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


def load_series(*, span: Days, station: str) -> SeriesFrame:
    """
    Loads one gauge's water level series over `span`, as `tidemark fetch
    gauges` fetched it and with any file the stakeholder provides for the
    gauge preferred across each stretch of the readings that file carries.

    Args:
        span    : The first and the last day the series covers, both in UTC.
        station : The key the station catalog files the gauge under, which
                  is the gauge's NERACOOS ERDDAP dataset id.

    Returns:
        The series, one row per reading, carrying the station, the UTC
        instant, the water surface elevation the network publishes in meters
        above NAVD 88, and each QARTOD flag, which stays empty where the
        gauge's dataset publishes none.
    """
    return Series(station=station).frame(span)
