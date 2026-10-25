"""
Reads each gauge's water level series into one frame, from every range the
NERACOOS ERDDAP or NOAA's CO-OPS Data API answered with beside any file the
stakeholder provides for the same gauge. `tidemark fetch gauges`, which the
`data:fetch:gauges` task runs, fetches what each gauge's series lacks, and
`load_series` in `tidemark.gauges.catalog` reads it.
"""

from collections.abc    import Iterable, Mapping
from concurrent.futures import Executor, Future
from datetime           import date, datetime, timedelta
from functools          import cached_property
from pathlib            import Path
from polars             import DataFrame, Expr, Float64, Int64, LazyFrame, String, any_horizontal, col, concat
from polars             import datetime as instant_from, lit, read_csv, read_parquet
from pyarrow.parquet    import write_table
from pydantic           import BaseModel, Field
from pydantic_core      import to_json
from requests           import HTTPError
from typing             import ClassVar, Self

from tidemark.gauges.frames     import Instant, KEY, MeansSchema, SeriesFrame, SeriesSchema
from tidemark.gauges.ranges     import ErddapRanges, Extent, Range, Ranges, Tally
from tidemark.gauges.schemas    import CoopsInventory, CoopsLevels, CoopsStretch, ErddapRecord, ErddapVariables
from tidemark.geodesy.datums    import Datum
from tidemark.identity.terminal import Item, Status
from tidemark.pipeline.config   import Days, Identifier, Names
from tidemark.pipeline.runs     import Revision
from tidemark.storage.releases  import Credit, Pack
from tidemark.storage.store     import Fingerprint, Request, Source, Store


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

        The Data API writes the CSV's header as `Year, Month, Highest, MHHW,
        MHW, MSL, ...`, and the first, second, and sixth columns are read
        under those names stripped of spaces and in lowercase.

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
                read_csv(table, columns=[0, 1, 5])
                .rename(lambda name: name.strip().lower())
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
            HTTPError: When the Data API refuses the query, as
                       `CoopsLevels.table` sets out.
        """
        query    = self.query(covered)
        table    = CoopsLevels.table("Date Time", **query)
        empty    = SeriesSchema.empty().select(self.columns)
        readings = empty if table is None else read_csv(
            table,
            new_columns = self.columns,
            schema      = empty.schema | {"verified": String}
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
            HTTPError: When the server refuses the query for any reason
                       but an empty range, such as a dataset id it does
                       not carry, or still refuses once `Fetched.patience`
                       stops, as `Fetched.answered` sets out.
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
            HTTPError: When the server refuses the query for any reason but
                       an empty range, as `save` sets out.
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
        its source publishes or the source answered with none.
        """
        return "Fetched" if self.added else "Found"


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

    @property
    def files(self) -> list[Path]:
        """
        Locates every file the gauge's directory keeps for its series, its
        `manifest.json` where a fetch has written it and the file of each
        range it holds, which `tidemark pack` packs.
        """
        return [
            *filter(Path.is_file, [Store.manifest(self.directory)]),
            *self.ranges.files
        ]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.directory, self.files)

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

    def counted(self, added: int) -> Fetch:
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

    credit: ClassVar[Credit] = Credit(
        cited = ("coops2026",),
        cut   = (
            "This tar holds the water levels Tidemark's fetch kept for each NOAA "
            "station, a month to a file on the station datum, beside the verified "
            "monthly means the station records, as `tidemark fetch gauges` requested "
            "them from the CO-OPS Data API."
        ),
        producer = (
            "The data are NOAA's, produced by the National Ocean Service's Center for "
            "Operational Oceanographic Products and Services (CO-OPS)."
        ),
        quoted = (
            "NOS requests that attribution be given whenever NOS material is "
            "reproduced and re-disseminated.",
            "These raw data have not been subjected to the National Ocean Service's "
            "quality control or quality assurance procedures and do not meet the "
            "criteria and standards of official National Ocean Service data. They "
            "are released for limited public use as preliminary data to be used only "
            "with appropriate caution."
        ),
        source = "NOAA CO-OPS",
        terms  = "https://tidesandcurrents.noaa.gov/disclaimers.html"
    )
    """
    NOS's request for attribution of re-disseminated data, beside CO-OPS's
    caution on raw data, which covers each preliminary reading a month holds.
    """

    means_name: ClassVar[str] = "means.parquet"

    pack: ClassVar[Pack] = Pack.COOPS
    """
    The name of the file in the station's directory that records the
    verified monthly means.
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
    def files(self) -> list[Path]:
        """
        Locates every file the station's directory keeps for its series, as
        `Series.files` does, beside `means_file` where a fetch has recorded
        it.
        """
        return [*super().files, *filter(Path.is_file, [self.means_file])]

    @cached_property
    def inventory(self) -> CoopsInventory:
        """
        Asks the CO-OPS data inventory once for the stretches of readings
        the station holds, as `CoopsInventory.from_station` reads them.
        """
        return CoopsInventory.from_station(self.coops_id)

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
        Locates `means_name`, the verified monthly means the Data API gave
        for the station when a fetch last saved its months, which a later
        fetch compares the Data API's own with.
        """
        return self.directory / self.means_name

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

    def asked(self, month: Range, provenance: Mapping[str, object]) -> Range:
        """
        Writes the Data API's answer to `month` under the name
        `Ranges.unfinished` gives it, its footer recording `provenance`, as
        `CoopsRequest.save` sets out.

        Returns:
            `month`, once its answer is written, which `save` keeps.
        """
        self.request.save(month, self.ranges.unfinished(month), provenance)

        return month

    def lags(self, instant: datetime) -> bool:
        """
        Reads whether the station holds no reading, records another request
        than it is fetched with, or is one NOAA still operates whose newest
        reading falls before `instant`, which a station NOAA has retired
        never does once it holds its series.
        """
        last = self.ranges.extent.last

        return (
            last is None
            or not Store.matches(self.directory, self.request)
            or (self.operating and last < instant)
        )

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

    def save(self, answers: Iterable[Future[Range]]) -> Fetch:
        """
        Keeps each month `sent` asked for as a range the station's directory
        holds, oldest first, as `Ranges.keep` sets out, once its answer
        is written, whatever order the answers land in, and then records
        the monthly means as `record` sets out. A refused month stops the
        keeping there, so every month before it stays in place and none
        after it.

        Args:
            answers: The months `sent` returns, in the order it returns
                     them.

        Returns:
            What the fetch added, nothing where `answers` holds none, beside
            the extent the series holds after it.

        Raises:
            HTTPError: When the Data API refuses a month, as
                       `CoopsLevels.table` sets out.
        """
        kept = [self.ranges.keep(answer.result()) for answer in answers]
        self.record()

        return self.counted(sum(each.rows for each in kept if each))

    def seed(self, staged: Path) -> int:
        """
        Takes into the station's directory each month the release unpacked
        under `staged` holds for the station that no range the directory
        holds covers, as `Ranges.take` sets out, once the directory is
        readied for the series' request, and `means_file` where the station
        holds none.

        A release whose `manifest.json` for the station records another
        request than the series asks with seeds nothing.

        Args:
            staged: The directory a release's tar of the NOAA stations was
                    unpacked in, holding each file under its path below
                    `data/`.

        Returns:
            How many months it took.
        """
        unpacked = Ranges(directory=self.store.staged(self.directory, staged))

        if not Store.matches(unpacked.directory, self.request):
            return 0

        self.ranges.prepare(self.request)
        means = unpacked.directory / self.means_name

        if means.is_file() and not self.means_file.is_file():
            means.rename(self.means_file)

        return self.ranges.take(unpacked)

    def sent(self, months: Iterable[Range], requests: Executor) -> list[Future[Range]]:
        """
        Readies the station's directory for the series' request and then
        sends every one of `months` to the Data API through `requests` at
        once, as far as the host's `Pace` takes them, as `asked` writes its
        answer, with the provenance read once here.

        Returns:
            Each month's request, in the order of `months`, which `save`
            keeps.
        """
        self.ranges.prepare(self.request)

        return [requests.submit(self.asked, month, self.provenance) for month in months]


class ErddapSeries(Series):
    """
    One gauge's water level series as the NERACOOS ERDDAP publishes it under
    the gauge's own dataset id, fetched whole the first time and through the
    tallies of each month and day afterward.
    """

    credit: ClassVar[Credit] = Credit(
        cited = ("gmri2026", "usgs1994"),
        cut   = (
            "This tar holds the water levels Tidemark's fetch kept for each gauge "
            "the NERACOOS ERDDAP serves, in the ranges `tidemark fetch gauges` "
            "requested from it."
        ),
        producer = (
            "Each dataset names the Gulf of Maine Research Institute (GMRI), the U.S. "
            "Geological Survey (USGS), or Brown University as its institution and "
            "declares the license quoted below on its own page, as the Bath gauge's "
            "dataset does, and NERACOOS serves them through its ERDDAP."
        ),
        quoted = (
            "The data may be used and redistributed for free but is not intended for "
            "legal use, since it may contain inaccuracies. Neither the data "
            "Contributor, ERD, NOAA, nor the United States Government, nor any of "
            "their employees or contractors, makes any warranty, express or implied, "
            "including warranties of merchantability and fitness for a particular "
            "purpose, or assumes any legal liability for the accuracy, completeness, "
            "or usefulness, of this information.",
        ),
        source = "the NERACOOS ERDDAP",
        terms  = "https://data.neracoos.org/erddap/info/Hohonu_tide_Bath_ME/index.html"
    )
    """
    The `license` attribute every gauge's dataset declares alike, beside
    the institution each names.
    """

    pack: ClassVar[Pack] = Pack.ERDDAP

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

    def answered(self, now: datetime) -> Fetch:
        """
        Saves the ERDDAP's answer for the whole series up to `now`,
        with the columns `published` names, among the gauge's ranges, as
        `ErddapRanges.save` sets out, an answer holding no reading leaving
        the readings held in place.
        """
        answer = self.ranges.save(Range.whole(now), self.published)

        return self.counted(answer.rows if answer else 0)

    def caught(
        self,
        last    : datetime,
        now     : datetime,
        request : ErddapRequest,
        runs    : list[Range]
    ) -> Fetch:
        """
        Fetches each run of days that differs into the files already holding
        it, as `ErddapRanges.patch` sets out, up to the first run reaching
        past `last`, the newest reading held. That run is fetched up to
        `now` as a range of its own, starting no later than the newest range
        held ends, which covers every run after it and leaves no instant
        before `now` outside every range.

        Returns:
            What the fetch added, nothing where no run of days differs or
            the ERDDAP answered every run with no reading.
        """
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

        return self.counted(fetched)

    def distinct(self, readings: DataFrame) -> DataFrame:
        """
        Keeps one of each reading the ERDDAP answers with more than once,
        every column alike, which it sometimes does with the first reading
        of a month, and keeps both of two readings at one instant that
        differ.
        """
        return readings.unique(maintain_order=True)

    def fetch(self, *, refresh: bool = False) -> Fetch:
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
            What the fetch added, beside the extent the series holds after
            it.

        Raises:
            ArrowInvalid : When an answer is not Parquet, as
                           `ErddapRanges.save` and `ErddapRanges.patch`
                           set out.
            HTTPError    : When the server refuses a query the columns the
                           information table names do not explain.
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
