"""
Loads each gauge's water level series into one frame, reading every range
of the gauge's record the NERACOOS ERDDAP answered with beside any file
the stakeholder provides for the same gauge. `tidemark fetch gauges`, which
the `data:gauges` task runs, fetches what each gauge's record lacks, and
`load_series` reads it.
"""

from collections.abc import Sequence
from datetime        import UTC, datetime, timedelta
from functools       import cached_property
from itertools       import takewhile
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Datetime, Expr, LazyFrame, any_horizontal, col, concat, lit, read_parquet
from polars          import scan_parquet
from pyarrow.parquet import read_metadata
from pydantic        import AwareDatetime, BaseModel, model_validator
from requests        import HTTPError
from typing          import ClassVar, Self

from tidemark.gauges.frames   import KEY, SeriesFrame, SeriesSchema
from tidemark.gauges.schemas  import ErddapRecord, ErddapVariables
from tidemark.pipeline.config import Days, Identifier, Names
from tidemark.storage.cache   import Request, Source, Store


class ErddapRequest(Request):
    """
    The dataset a gauge's series is read from and the columns every query
    of it asks the NERACOOS ERDDAP for, which `Store.prepare` records as the
    `manifest.json` of the gauge's directory.
    """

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
            # ERDDAP answers a query no reading matches with a 404 naming it.
            if "Your query produced no matching results" not in refused.response.text:
                raise
            (
                SeriesSchema.empty()
                            .select(self.variables)
                            .write_parquet(path)
            )

    def url(self, covered: Range) -> str:
        """
        Builds the address of the query through `erddapy`, asking for the
        server's Parquet response and for every reading taken at or after
        the first instant of `covered` and before its end.

        Returns:
            That address.
        """
        return ErddapRecord.tabledap().get_download_url(
            constraints = {"time<": covered.end, "time>=": covered.start},
            dataset_id  = self.dataset,
            response    = "parquet",
            variables   = self.variables
        )


class Extent(BaseModel, extra="forbid", frozen=True):
    """
    How many readings one or more saved files hold and the instants of
    the first and the newest, read from the footer each Parquet file ends
    on, which records the count of rows and, for each group of rows, the
    smallest and the largest value of every column, so no reading is read.
    """

    first : AwareDatetime | None
    last  : AwareDatetime | None
    rows  : int

    @property
    def holding(self) -> str:
        """
        Names the days the files hold readings over.

        Returns:
            The days of the first and the newest reading, or `none` where the
            files hold no reading.
        """
        return (
            "none" if self.first is None else
            f"readings from {self.first:%Y-%m-%d} to {self.last:%Y-%m-%d}"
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


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's record covers, or one join of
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
        Covers a gauge's whole record up to `end`, from 1970-01-01, the
        instant ERDDAP counts every time from, which falls before the first
        reading of any gauge.

        Returns:
            That range.
        """
        return cls(end=end, start=datetime.fromtimestamp(0, UTC))


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series, meaning the ranges of its record the
    NERACOOS ERDDAP answered with, the file the stakeholder may provide for
    it, and the frame the two make together over a span.

    Each gauge keeps one directory under `data/gauges/`, holding one file
    for each range beside the `manifest.json` naming the columns every range
    carries.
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

    @property
    def extent(self) -> Extent:
        """
        Reads how many readings the gauge's ranges hold and the instants of
        the first and the newest.
        """
        return Extent.read(*(self.directory / covered.name for covered in self.ranges))

    @property
    def joined(self) -> Range | None:
        """
        Decides whether the ranges shorter than 30 days saved since the
        newest one spanning 30 days or more are joined into one, which they
        are once they span 30 days together or number 30, bounding how many
        files a gauge keeps however often it is fetched.

        Returns:
            The range from the first instant those ranges cover to the last,
            or `None` where they are not yet joined.
        """
        recent = list(
            takewhile(lambda covered: not covered.long, reversed(self.ranges))
        )

        if not recent:
            return None

        joined = Range(
            end   = recent[0].end,
            start = min(covered.start for covered in recent)
        )

        return joined if joined.long or len(recent) >= 30 else None

    @cached_property
    def provided(self) -> Path:
        """
        Locates the file the stakeholder may provide for this gauge, which
        carries the columns the ERDDAP answers with under the same names.

        Returns:
            `data/provided/gauges/<station>.parquet`, whether or not the
            stakeholder has provided it.
        """
        return self.store.provided / Source.GAUGES / f"{self.station}.parquet"

    @property
    def ranges(self) -> list[Range]:
        """
        Reads which ranges of its record the gauge holds from the names
        of the files in its directory, leaving out every file whose name a
        fetch does not write, including one an interrupted fetch left under
        a temporary name.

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

    @cached_property
    def store(self) -> Store:
        """
        Resolves the repository's `data/` directory once for this series,
        which every path the series reads or writes sits under.
        """
        return Store()

    @property
    def supplied(self) -> DataFrame:
        """
        Reads every reading a provided file carries.

        Each time is read as UTC, so a time the file writes with no zone
        counts as UTC and a time in another zone is converted. An empty
        series forms no stretch in `frame`, so it replaces nothing.

        Returns:
            Those readings, or an empty series where the stakeholder has
            provided no file for this gauge.
        """
        if not self.provided.is_file():
            return SeriesSchema.empty()

        return read_parquet(self.provided).with_columns(
            col("time").cast(Datetime("us", "UTC"))
        )

    def answered(self, asked: Range, request: ErddapRequest) -> str:
        """
        Saves the ERDDAP's answer to `asked`, which `request` asks for, as
        a range the gauge holds, and removes each range that a range fetched
        after it covers entirely, since `frame` reads none of its readings.

        The directory is readied for `request` first, which empties it where
        its `manifest.json` records another request. The answer is written
        under a temporary name and renamed once its footer reads as Parquet,
        so neither an interrupted fetch nor an answer cut short leaves a
        file under a name a later fetch reads as a range, and the next fetch
        removes the temporary file. An answer holding no reading is set
        aside where the gauge holds readings, since the readings it covers
        would otherwise read as removed.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, naming
            how many readings the answer holds and the days the gauge's
            ranges now hold readings over.

        Raises:
            ArrowInvalid : When the answer is not Parquet.
            HTTPError    : When the server refuses the query, as
                           `ErddapRequest.save` sets out.
            RetryError   : When the server still answers a status the
                           session retries once its last retry has run.
        """
        self.store.prepare(self.directory, request)

        for stale in self.directory.glob("*.part"):
            stale.unlink()

        partial = self.directory / f"{asked.name}.part"
        request.save(asked, partial)
        answer = Extent.read(partial)

        if not answer.rows and self.extent.rows:
            partial.unlink()
            return (
                f"Kept the readings of {self.station} in place, since the ERDDAP "
                f"answered with none from {asked.start:%Y-%m-%d %H:%M} UTC on, "
                f"holding {self.extent.holding}"
            )

        partial.replace(self.directory / asked.name)
        ranges = self.ranges

        for order, older in enumerate(ranges):
            if any(later.covers(older) for later in ranges[order + 1:]):
                (self.directory / older.name).unlink()

        return (
            f"Fetched {answer.rows:,} {'reading' if answer.rows == 1 else 'readings'} "
            f"of {self.station}, holding {self.extent.holding}"
        )

    def fetch(self, *, refresh: bool = False) -> str:
        """
        Fetches the readings the gauge lacks from the NERACOOS ERDDAP into
        its directory, saving the answer as a file of its own.

        A gauge holding no reading or no readable `manifest.json`, and
        any gauge under `refresh`, is fetched whole, with the columns the
        dataset's information table names. Any other gauge first has the
        ranges `joined` names joined on disk, and is then asked for every
        reading from its newest one to now, with the columns `manifest.json`
        records. A join and a refused query each ask the information
        table which columns the dataset publishes, and where it names
        other columns than `manifest.json` records, the fetch empties the
        directory and asks for the whole record with those in their place.

        Args:
            refresh: Whether to fetch the whole record again, replacing
                     every range the gauge holds.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, as
            `answered` writes it.

        Raises:
            HTTPError: When the server refuses a query the columns the
                       information table names do not explain.
        """
        now      = datetime.now(UTC).replace(microsecond=0)
        recorded = ErddapRequest.recorded(self.directory)
        last     = self.extent.last

        if refresh or recorded is None or last is None:
            return self.answered(
                Range.whole(now),
                ErddapRequest.from_dataset(self.station)
            )

        if (joined := self.joined) is not None:
            if (request := ErddapRequest.from_dataset(self.station)) != recorded:
                return self.answered(Range.whole(now), request)

            self.join(joined, recorded)

        try:
            # QARTOD's spike test flags the newest reading 2 until the next one arrives.
            return self.answered(
                Range(end=now, start=last.replace(microsecond=0)),
                recorded
            )
        except HTTPError:
            # A dataset that stops publishing a column refuses every query naming it.
            if (request := ErddapRequest.from_dataset(self.station)) == recorded:
                raise

            return self.answered(Range.whole(now), request)

    def frame(self, span: Days) -> SeriesFrame:
        """
        Reads the series over `span` into one frame, one row per reading,
        ordered by time.

        Only the ranges reaching into the span are read, and each reading is
        kept only where no range fetched after its own covers its instant,
        so a reading the server revised or removed between two fetches reads
        as the later fetch answered.

        A provided file's readings fall into stretches, a new stretch
        starting wherever two of them sit more than an hour apart. Across
        each stretch, from its first reading to its last, the readings the
        file carries replace the ones the ERDDAP answered with, and every
        reading outside every stretch comes from the ERDDAP. The stretches
        are read from the whole file, so one reaching past either end of the
        span replaces the ERDDAP's readings up to that end.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError : When no fetch has saved any range of the
                                gauge's record, naming the command that
                                fetches it.
            ValueError        : When the span ends before the day it starts.
        """
        ranges = self.ranges

        if not ranges:
            raise FileNotFoundError(
                f"{self.station} has no series fetched, which tidemark fetch gauges "
                f"{self.station} fetches"
            )

        start, end = span.ordered().instants
        supplied   = self.supplied
        # An hour spans four fifteen-minute steps, the coarsest step a gauge reads at.
        stretches = (
            supplied.sort("time")
                    .group_by(
                        (
                            (col("time").diff() > timedelta(hours=1))
                            .fill_null(False)
                            .cum_sum()
                        ),
                        maintain_order = True
                    )
                    .agg(first=col("time").min(), last=col("time").max())
        )
        replaced = any_horizontal(
            lit(False),
            *(
                col("time").is_between(first, last)
                for first, last in stretches.select("first", "last").iter_rows()
            )
        )
        readings = (
            concat(
                [
                    supplied.lazy(),
                    self.scanned(
                        [
                            covered
                            for covered in ranges
                            if covered.start < end and start < covered.end
                        ]
                    ).remove(replaced)
                ],
                how = "diagonal_relaxed"
            )
            .filter(col("time").is_between(start, end, closed="left"))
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

    def join(self, joined: Range, request: ErddapRequest):
        """
        Writes the readings of every range `joined` covers into one file
        named for it, keeping each reading `scanned` keeps and the columns
        `request` asks for, and removes the ranges it replaces, asking the
        ERDDAP for nothing.

        The file is written under a temporary name and renamed once whole,
        so an interrupted join leaves every range it read in place.
        """
        covered = [each for each in self.ranges if joined.covers(each)]
        partial = self.directory / f"{joined.name}.part"
        (
            self.scanned(covered)
                .select(request.variables)
                .sink_parquet(partial)
        )
        partial.replace(self.directory / joined.name)

        for each in covered:
            if each != joined:
                (self.directory / each.name).unlink()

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
                            lit(False),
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
