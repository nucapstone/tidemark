"""
Reads each gauge's water level series into one frame, from every range the
NERACOOS ERDDAP or NOAA's CO-OPS Data API answered with beside any file the
stakeholder provides for the same gauge. `tidemark fetch gauges`, which the
`data:fetch:gauges` task runs, fetches what each gauge's series lacks, and
`load_series` in `tidemark.gauges.catalog` reads it.
"""

from collections.abc import Iterable, Mapping, Sequence
from datetime        import UTC, date, datetime, timedelta
from enum            import StrEnum
from functools       import cached_property
from itertools       import takewhile
from more_itertools  import consecutive_groups, minmax
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Expr, Float64, Int64, LazyFrame, String, all_horizontal, any_horizontal, col
from polars          import concat, datetime as instant_from, lit, read_csv, read_parquet, scan_parquet
from pyarrow.parquet import read_metadata, write_table
from pydantic        import AwareDatetime, BaseModel, Field, model_validator
from pydantic_core   import to_json
from requests        import HTTPError
from typing          import ClassVar, Self
from urllib.parse    import quote

from tidemark.gauges.frames   import Instant, KEY, MeansSchema, SeriesFrame, SeriesSchema
from tidemark.gauges.schemas  import CoopsInventory, CoopsLevels, CoopsStretch, ErddapRecord, ErddapVariables
from tidemark.geodesy.datums  import Datum
from tidemark.pipeline.config import Days, Identifier, Names
from tidemark.pipeline.runs   import Revision
from tidemark.storage.store   import Request, Source, Store


class CoopsRequest(Request):
    """
    The NOAA station a series is read from, the datum NOAA's CO-OPS Data API
    is asked to give its heights above, and the columns each month holds,
    which `Store.prepare` records as the `manifest.json` of the station's
    directory.

    Every month is asked for as the six-minute `water_level` product in
    meters and in GMT on the station datum, which the Data API documents as
    the original reference all of a station's data is collected to, so no
    revision of another datum's height changes a reading held. The Data API
    writes the CSV's header as `Date Time, Water Level, Sigma, O or I (for
    verified), F, R, L, Quality`.
    """

    station: Identifier

    # The series' names for the Data API's CSV columns, in the CSV's own order.
    columns: list[Identifier] = Field(
        default_factory = lambda: [
            "time", "stnd_meters",
            "sigma_meters", "coops_outliers_or_inferred",
            "coops_flat_tolerance", "coops_rate_of_change",
            "coops_height_limit", "verified"
        ]
    )
    datum: Datum = Datum.STND

    @property
    def asked(self) -> dict[str, str]:
        """
        Writes the parameters every query of the station shares, naming the
        station, the datum, the units, the time zone, and the CSV format
        as the Data API spells them, and this project in the `application`
        parameter the Data API documents for the caller's name.
        """
        return {
            "application" : "tidemark",
            "datum"       : self.datum.name,
            "format"      : "csv",
            "station"     : self.station,
            "time_zone"   : "gmt",
            "units"       : "metric"
        }

    def means(self) -> DataFrame:
        """
        Asks the Data API for the verified monthly mean water levels of the
        station from `Range.epoch` to now, in one query, which the Data API
        allows to span 200 years.

        Returns:
            One row for each month NOAA has verified, its first instant as
            `time` beside `msl`, the month's mean sea level in meters above
            `datum`.

        Raises:
            HTTPError: When the Data API refuses the query, as
                       `CoopsLevels.table` sets out.
        """
        table = CoopsLevels.table(
            "Year",
            **self.asked,
            begin_date = f"{Range.epoch:%Y%m%d}",
            end_date   = f"{Range.now():%Y%m%d}",
            product    = "monthly_mean"
        )

        if table is None:
            return MeansSchema.empty()

        return MeansSchema.validate(
            (
                read_csv(table, columns=[0, 1, 5], new_columns=["year", "month", "msl"])
                .drop_nulls("msl")
                .select("msl", time=instant_from("year", "month", 1, time_zone="UTC"))
            )
        )

    def query(self, covered: Range) -> dict[str, str]:
        """
        Writes the query asking the Data API for every reading taken inside
        `covered`.

        Returns:
            The query's parameters, each as the Data API spells it.
        """
        return self.asked | {
            "begin_date": f"{covered.start:%Y%m%d %H:%M}",
            # The Data API reads `end_date` as the last minute it answers for.
            "end_date" : f"{covered.end - timedelta(microseconds=1):%Y%m%d %H:%M}",
            "product"  : "water_level"
        }

    def save(self, covered: Range, path: Path, provenance: Mapping[str, object]):
        """
        Asks the Data API for every reading taken inside `covered` and
        writes them to `path` as Parquet, each reading's quality level read
        as whether NOAA has verified it, writing an empty series carrying
        the same columns where no reading matches.

        The file is written with zstd at level 19, the time column delta
        encoded and no column dictionary encoded, and its footer records,
        under a `tidemark` key, the instant the answer was retrieved and the
        query beside `provenance`.

        Raises:
            HTTPError  : When the Data API refuses the query, as
                         `CoopsLevels.table` sets out.
            RetryError : When the Data API still answers a status the
                         session retries once its last retry has run.
        """
        query    = self.query(covered)
        table    = CoopsLevels.table("Date Time", **query)
        empty    = SeriesSchema.empty().select(self.columns)
        readings = empty if table is None else read_csv(
            table,
            schema = empty.schema | {"verified": String}
        ).with_columns(col("verified") == "v")

        write_table(
            readings.to_arrow().replace_schema_metadata(
                {
                    "tidemark": to_json(
                        {"query": query, "retrieved": Range.now(), **provenance}
                    )
                }
            ),
            path,
            column_encoding   = {"time": "DELTA_BINARY_PACKED"},
            compression       = "zstd",
            compression_level = 19,
            use_dictionary    = False
        )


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

    @property
    def averaged(self) -> list[str]:
        """
        Names every column the request asks for but `time`, each of which a
        tally averages.
        """
        return [name for name in self.variables if name != "time"]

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
        Asks the NERACOOS ERDDAP how many readings with an elevation
        each day or month of `covered` holds and the mean of each column
        `averaged` names there, through its `orderByCount` and `orderByMean`
        filters.

        Returns:
            One row for each day or month holding a reading, its first
            instant beside `count` and the mean of each column `averaged`
            names, and no row at all where no reading matches.

        Raises:
            HTTPError  : When the server refuses the query for any reason
                         but an empty range, as `save` sets out.
            RetryError : When the server still answers a status the session
                         retries once its last retry has run.
        """
        # ERDDAP 2.30 answers an `orderBy` filter's Parquet query with an empty body.
        address = self.url(covered, "csv")

        try:
            counts, means = (
                ErddapRecord.frame(
                    ",".join(self.variables),
                    f"{address}&{every.filter(kind)}",
                    null_values            = "NaN",
                    schema_overrides       = {"time": Instant},
                    skip_rows_after_header = 1
                )
                for kind in ("orderByCount", "orderByMean")
            )
        except HTTPError as refused:
            if self.nothing not in refused.response.text:
                raise
            return DataFrame(
                schema = {"count": Int64, "time": Instant} | dict.fromkeys(
                    self.averaged,
                    Float64
                )
            )

        return counts.select("time", count=col("navd88_meters").cast(Int64)).join(
            means.select("time", *(col(name).cast(Float64) for name in self.averaged)),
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
            answered: The readings the gauge's source answered with.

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


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's series covers, or one join of
    several, from its first instant up to the instant after its last, which
    name the file its readings are saved in.
    """

    # `epoch` is 1970-01-01, the instant ERDDAP counts every time from, which
    # falls before the first reading of any gauge, and `stamp` is the basic format
    # of ISO 8601, in UTC to the second.
    epoch : ClassVar[datetime] = datetime.fromtimestamp(0, UTC)
    stamp : ClassVar[str]      = "%Y%m%dT%H%M%SZ"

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

    # The suffix a file is written under until it is whole.
    incomplete: ClassVar[str] = ".part"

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
        directory holds, and removes each range that a range fetched after
        it covers entirely, since `scanned` keeps none of its readings.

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
        held = self.held

        for order, older in enumerate(held):
            if any(later.covers(older) for later in held[order + 1:]):
                (self.directory / older.name).unlink()

        return answer

    def prepare(self, request: Request):
        """
        Readies the directory for `request`, which empties it where its
        `manifest.json` is missing or records another request, and removes
        every file an earlier fetch left under a temporary name.
        """
        Store.prepare(self.directory, request)

        for stale in self.directory.glob(f"*{self.incomplete}"):
            stale.unlink()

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

    def unfinished(self, asked: Range) -> Path:
        """
        Names the temporary file the file of `asked` is written under until
        it is whole.
        """
        return self.directory / f"{asked.name}{self.incomplete}"


class ErddapRanges(Ranges):
    """
    The ranges of one gauge's series the NERACOOS ERDDAP answered with,
    which a fetch saves, joins on disk once they are due, compares with the
    ERDDAP's tallies, and patches day by day.
    """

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

        return [
            Range(end=last + timedelta(days=1), start=first)
            for first, last in map(minmax, consecutive_groups(days, datetime.toordinal))
        ]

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
            of any column `request.averaged` names, differs, in order.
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

        return joined.filter(~same).sort("time")["time"].to_list()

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

    def patch(self, request: ErddapRequest, span: Range) -> int:
        """
        Asks the NERACOOS ERDDAP for every reading inside `span` again and
        writes the answer into the files the directory holds, each reading
        into the file `scanned` reads its instant from, so a day the ERDDAP
        added a reading to or revised reads as it now answers, with no range
        of its own.

        Each file is rewritten through `write`. An answer holding no reading
        is set aside, since the readings it covers would otherwise read
        as removed.

        Returns:
            How many readings the answer holds.

        Raises:
            ArrowInvalid : When the answer is not Parquet.
            HTTPError    : When the server refuses the query, as
                           `ErddapRequest.save` sets out.
            RetryError   : When the server still answers a status the
                           session retries once its last retry has run.
        """
        partial = self.unfinished(span)
        request.save(span, partial)

        try:
            # pyarrow raises `ArrowInvalid` on an answer that is not Parquet.
            fresh = read_parquet(partial, use_pyarrow=True)
        finally:
            partial.unlink()

        if fresh.is_empty():
            return 0

        held = self.held

        for order, covered in enumerate(held):
            if not covered.overlaps(span):
                continue

            owned = span.within & covered.within & ~self.superseded(order, held)
            self.write(
                covered,
                concat(
                    [
                        scan_parquet(self.directory / covered.name).remove(owned),
                        fresh.lazy().filter(owned)
                    ],
                    how = "diagonal_relaxed"
                ).sort("time"),
                request
            )

        return fresh.height

    def save(self, asked: Range, request: ErddapRequest) -> Extent | None:
        """
        Saves the NERACOOS ERDDAP's answer to `asked`, which `request` asks
        for, as a range the directory holds, once `prepare` has readied the
        directory for it, as `keep` sets out.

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
        self.prepare(request)
        request.save(asked, self.unfinished(asked))

        return self.keep(asked)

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


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series, meaning the ranges its source answered
    with, the file the stakeholder may provide for it, and the frame the
    two make together over a span, which reads the same whichever source the
    ranges came from.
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
    def elevations(self) -> list[Expr]:
        """
        Computes each elevation the frame reads off another the source
        publishes, which a series its source gives on NAVD 88 needs none of.
        """
        return []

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

    @property
    def unchanged(self) -> str:
        """
        Writes the line `tidemark fetch gauges` prints for a gauge whose
        fetch found nothing to ask for, naming the days its ranges hold
        readings over.
        """
        return (
            f"Found nothing new for {self.station}, "
            f"holding {self.ranges.extent.holding}"
        )

    def counted(self, fetched: int) -> str:
        """
        Writes the line `tidemark fetch gauges` prints for a gauge once
        its fetch has saved `fetched` readings, naming that count in the
        singular or the plural and the days its ranges now hold readings
        over.
        """
        return (
            f"Fetched {fetched:,} {'reading' if fetched == 1 else 'readings'} "
            f"of {self.station}, holding {self.ranges.extent.holding}"
        )

    def distinct(self, readings: DataFrame) -> DataFrame:
        """
        Keeps `readings` as the source answered them, one row per reading.
        """
        return readings

    def frame(self, span: Days) -> SeriesFrame:
        """
        Reads the series over `span` into one frame, one row per reading,
        ordered by time.

        Only the ranges reaching into the span are read, and each reading is
        kept only where no range fetched after its own covers its instant,
        so a reading the server revised or removed between two fetches reads
        as the later fetch answered. Each elevation the series reads off
        another is worked out on the source's readings, and the provided
        file's readings then replace them across each stretch of the file's,
        as `Provided.replace` sets out, before `distinct` reads them.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError : When no fetch has saved any range of the
                                gauge's series, naming the command that
                                fetches it.
            ValueError        : When the span ends before the day it starts.
        """
        if not self.ranges.held:
            raise FileNotFoundError(
                f"{self.station} has no series fetched, which tidemark fetch gauges "
                f"{self.station} fetches"
            )

        wanted   = Range.over(span)
        readings = (
            self.provided.replace(
                self.ranges.inside(wanted).with_columns(*self.elevations)
            )
            .filter(wanted.within)
            .collect()
        )

        return SeriesSchema.validate(
            (
                self.distinct(readings)
                    .with_columns(
                        col("navd88_meters").fill_nan(None),
                        lit(self.station).alias(KEY)
                    )
                    .sort("time", maintain_order=True)
            )
        ).select(SeriesSchema.columns())


class CoopsSeries(Series):
    """
    One NOAA station's water level series, which NOAA's CO-OPS Data API
    answers one calendar month at a time on the station datum, each month
    saved as a range of its own, and which the frame reads on the datum the
    station catalog names for the station, through the height of that datum
    above the station datum the catalog keeps.
    """

    coops_id       : Identifier
    datum          : Datum
    datum_accepted : str | None   = None
    datum_epoch    : str | None   = None
    mllw_stnd_m    : float | None = None
    navd88_stnd_m  : float | None = None
    retired        : date | None  = None

    @property
    def elevations(self) -> list[Expr]:
        """
        Computes the elevation above the datum the catalog names for the
        station, as the elevation above the station datum less that datum's
        height above it, which stays empty where the catalog keeps no
        height.
        """
        height = {Datum.MLLW: self.mllw_stnd_m, Datum.NAVD: self.navd88_stnd_m}

        return [
            (col("stnd_meters") - lit(height[self.datum], Float64)).alias(
                SeriesSchema.elevations()[self.datum]
            )
        ]

    @property
    def gap(self) -> str | None:
        """
        Writes the line `tidemark publish gauges` prints for a station
        missing a month the CO-OPS data inventory lists, naming each month
        `lacking` reads.

        Returns:
            That line, or `None` where the station holds every month the
            inventory lists.
        """
        return (
            f"{self.station} lacks {', '.join(f'{month:%Y-%m}' for month in lacking)}"
            if (lacking := self.lacking) else
            None
        )

    @cached_property
    def inventory(self) -> CoopsInventory:
        """
        Asks the CO-OPS data inventory once for the stretches of readings
        the station holds, as `CoopsInventory.from_station` reads them.
        """
        return CoopsInventory.from_station(self.coops_id)

    @property
    def kept(self) -> list[Path]:
        """
        Locates every file the station's directory keeps for its series, its
        `manifest.json`, `means_file` where a fetch has recorded it, and the
        file of each range it holds.
        """
        return [
            *filter(Path.is_file, (Store.manifest(self.directory), self.means_file)),
            *self.ranges.files
        ]

    @property
    def lacking(self) -> list[datetime]:
        """
        Lists each month the CO-OPS data inventory lists six-minute water
        levels in that the station's directory holds no range of.

        Returns:
            The first instant of each such month in UTC, in order.
        """
        held = set(self.ranges.starts)

        return [month for month in self.inventory.months(None) if month not in held]

    @cached_property
    def means(self) -> DataFrame:
        """
        Asks the Data API once for the verified monthly mean of every month
        of the station's series, as `CoopsRequest.means` reads them.
        """
        return self.request.means()

    @property
    def means_file(self) -> Path:
        """
        Locates `means.parquet`, the verified monthly means the Data API
        gave for the station when a fetch last saved its months, which a
        later fetch compares the Data API's own with.
        """
        return self.directory / "means.parquet"

    @property
    def newest_verified(self) -> datetime | None:
        """
        Finds the instant of the newest verified reading the station's
        directory holds, or `None` where it holds none.
        """
        return (
            self.ranges.scanned(self.ranges.held)
                .filter(col("verified"))
                .select(col("time").max())
                .collect()
                .item()
        )

    @property
    def operating(self) -> bool:
        """
        Reads whether NOAA still operates the station, which it does until
        the catalog names the date NOAA removed it.
        """
        return self.retired is None

    @cached_property
    def provenance(self) -> dict[str, object]:
        """
        Gathers what the footer of each month a fetch saves records beside
        its query, meaning the datum heights the catalog keeps for the
        station and the `Revision` of the code fetching it.
        """
        return {
            "datums"   : self.model_dump(
                include = {
                    "datum_accepted", "datum_epoch", "mllw_stnd_m", "navd88_stnd_m"
                }
            ),
            "revision" : Revision.checked_out().model_dump()
        }

    @property
    def recorded(self) -> DataFrame:
        """
        Reads the monthly means `means_file` records, and none where no
        fetch has recorded them.
        """
        if not self.means_file.is_file():
            return MeansSchema.empty()

        return MeansSchema.validate(read_parquet(self.means_file))

    @cached_property
    def request(self) -> CoopsRequest:
        """
        Builds the request every month of the series is asked with.
        """
        return CoopsRequest(station=self.coops_id)

    def fetched(self, month: Range) -> Extent | None:
        """
        Saves the Data API's answer to `month` as a range the station's
        directory holds, as `Ranges.keep` sets out.

        Returns:
            How many readings the answer holds and the instants of its first
            and newest, or `None` where the answer was set aside.
        """
        self.request.save(month, self.ranges.unfinished(month), self.provenance)

        return self.ranges.keep(month)

    def months(self, *, refresh: bool = False) -> list[Range]:
        """
        Decides which calendar months of the series to ask the Data API for,
        from the stretches `inventory` lists.

        A station whose `manifest.json` records another request, or none,
        and any station under `refresh` ask for every month the inventory
        lists six-minute water levels in. Any other station asks for each
        such month that is:

        - Past the newest reading it holds
        - Missing from its directory
        - Holding a reading past the newest verified one it holds and one at
          or before the newest verified one the inventory lists, which NOAA
          has verified since
        - Given a verified monthly mean other than the one `means_file`
          records, where a fetch has recorded them, which NOAA has revised
          since
        - Holding a reading past the newest verified one the inventory
          lists, at a station NOAA still operates

        Args:
            refresh: Whether to ask for every month the inventory lists,
                     whatever the station holds.

        Returns:
            One range for each month, from its first instant up to the next
            month's, or up to now for the month still running, in order.
        """
        inventory = self.inventory
        listed    = inventory.months(None)
        last      = col("time").dt.offset_by("1mo") - CoopsStretch.step

        if refresh or not Store.matches(self.directory, self.request):
            return Range.monthly(listed, now=Range.now())

        return Range.monthly(
            DataFrame({"time": listed}, schema={"time": Instant})
                .join(self.means, how="left", on="time")
                .join(self.recorded, how="left", on="time", suffix="_recorded")
                .filter(
                    any_horizontal(
                        col("time").is_in(inventory.months(self.ranges.extent.last)),
                        col("time").is_in(self.lacking),
                        (last > (self.newest_verified or Range.epoch))
                        & (col("time") <= lit(inventory.newest, Instant)),
                        lit(self.means_file.is_file())
                        & col("msl").ne_missing(col("msl_recorded")),
                        lit(self.operating) & (last > (inventory.newest or Range.epoch))
                    )
                )["time"],
            now = Range.now()
        )

    def record(self):
        """
        Records the monthly means the Data API gives now as `means_file`,
        writing them under a temporary name first and renaming the file
        once whole.
        """
        partial = self.means_file.with_suffix(Ranges.incomplete)
        self.means.write_parquet(partial)
        partial.replace(self.means_file)

    def save(self, months: Iterable[Range]) -> str:
        """
        Asks the Data API for each of `months` in turn, oldest first, once
        the station's directory is readied for the series' request, and
        saves each answer as a range the directory holds, so a fetch that
        stops partway leaves every month before the one it stopped on in
        place, and then records the monthly means as `record` sets out.

        Returns:
            The line `tidemark fetch gauges` prints for this station, naming
            how many readings the answers hold and the days its ranges now
            hold readings over, or that it found nothing new where `months`
            holds none.

        Raises:
            HTTPError  : When the Data API refuses a month, as
                         `CoopsLevels.table` sets out.
            RetryError : When the Data API still answers a status the
                         session retries once its last retry has run.
        """
        self.ranges.prepare(self.request)
        answers = [self.fetched(month) for month in months]
        self.record()

        if not answers:
            return self.unchanged

        return self.counted(sum(answer.rows for answer in answers if answer))


class ErddapSeries(Series):
    """
    One gauge's water level series as the NERACOOS ERDDAP publishes it under
    the gauge's own dataset id, fetched whole the first time and through the
    tallies of each month and day afterward.
    """

    @cached_property
    def published(self) -> ErddapRequest:
        """
        Asks the NERACOOS ERDDAP which columns the gauge's dataset
        publishes, once for each series, as `ErddapRequest.from_dataset`
        reads them.
        """
        return ErddapRequest.from_dataset(self.station)

    @cached_property
    def ranges(self) -> ErddapRanges:
        """
        Reads the gauge's directory as the ranges of its series the ERDDAP
        answered with.
        """
        return ErddapRanges(directory=self.directory)

    def answered(self, now: datetime) -> str:
        """
        Saves the ERDDAP's answer for the whole series up to `now`,
        with the columns `published` names, among the gauge's ranges, as
        `ErddapRanges.save` sets out.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, naming
            how many readings the answer holds and the days the gauge's
            ranges now hold readings over, or that it kept the readings in
            place where the answer held none.
        """
        if (answer := self.ranges.save(Range.whole(now), self.published)) is None:
            return self.kept(Range.epoch)

        return self.counted(answer.rows)

    def caught(
        self,
        last    : datetime,
        now     : datetime,
        request : ErddapRequest,
        runs    : list[Range]
    ) -> str:
        """
        Fetches each run of days that differs into the files already holding
        it, as `ErddapRanges.patch` sets out, up to the first run reaching
        past `last`, the newest reading held. That run is fetched up to
        `now` as a range of its own, starting no later than the newest range
        held ends, which covers every run after it and leaves no instant
        before `now` outside every range.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, naming
            how many readings the answers hold and the days the gauge's
            ranges now hold readings over.
        """
        if not runs:
            return self.unchanged

        fetched = 0

        for run in runs:
            if run.end > last:
                answer = self.ranges.save(
                    Range(end=now, start=min(run.start, self.ranges.held[-1].end)),
                    request
                )
                fetched += answer.rows if answer else 0
                break

            fetched += self.ranges.patch(request, run)

        if not fetched:
            return self.kept(runs[0].start)

        return self.counted(fetched)

    def distinct(self, readings: DataFrame) -> DataFrame:
        """
        Keeps one of each reading the ERDDAP answers with more than once,
        every column alike, which it sometimes does with the first reading
        of a month, and keeps both of two readings at one instant that
        differ.
        """
        return readings.unique(maintain_order=True)

    def fetch(self, *, refresh: bool = False) -> str:
        """
        Fetches the readings the gauge lacks from the NERACOOS ERDDAP into
        its directory, saving the answer as a file of its own.

        A gauge holding no reading or no readable `manifest.json`, and
        any gauge under `refresh`, is fetched whole, with the columns the
        dataset's information table names. Any other gauge first has the
        range `ErddapRanges.due` names joined on disk, and then asks only
        for the days `ErddapRanges.changed` finds differing, with the
        columns `manifest.json` records. The first run of days reaching past
        the newest reading held is asked for up to now, from no later than
        the newest range held ends, and saved as a range of its own, whereas
        an earlier one is written into the files already holding it. A join
        or a refused query asks the information table, once for each series
        as `published` reads it, which columns the dataset publishes, and
        where it names other columns than `manifest.json` records, the fetch
        empties the directory and asks for the whole series with those in
        their place.

        Args:
            refresh: Whether to fetch the whole series again, replacing
                     every range the gauge holds.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, as
            `answered` or `caught` writes it.

        Raises:
            ArrowInvalid : When an answer is not Parquet, as
                           `ErddapRanges.save` and `ErddapRanges.patch`
                           set out.
            HTTPError    : When the server refuses a query the columns the
                           information table names do not explain.
            RetryError   : When the server still answers a status the
                           session retries once its last retry has run.
        """
        now      = Range.now()
        recorded = ErddapRequest.recorded(self.directory)
        last     = self.ranges.extent.last

        if refresh or recorded is None or last is None:
            return self.answered(now)

        if (due := self.ranges.due) is not None:
            if recorded != self.published:
                return self.answered(now)

            self.ranges.join(due, recorded)

        try:
            return self.caught(last, now, recorded, self.ranges.changed(now, recorded))
        except HTTPError:
            # A dataset that stops publishing a column refuses every query naming it.
            if recorded == self.published:
                raise

            return self.answered(now)

    def kept(self, since: datetime) -> str:
        """
        Writes the line `tidemark fetch gauges` prints for a gauge whose
        ERDDAP answered with no reading from `since` on, naming the days its
        ranges hold readings over, which stay in place.
        """
        return (
            f"Kept the readings of {self.station} in place, since the ERDDAP "
            f"answered with none from {since:%Y-%m-%d %H:%M} UTC on, "
            f"holding {self.ranges.extent.holding}"
        )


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
