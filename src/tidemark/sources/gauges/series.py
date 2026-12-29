"""
Reads each gauge's water level series into one frame, from every range the
NERACOOS ERDDAP, NOAA's CO-OPS Data API, or the USGS Water Data API answered
with beside any file the stakeholder provides for the same gauge. `tidemark
fetch gauges`, which the `data:fetch:gauges` task runs, fetches what each
gauge's series lacks, and `load_series` in `tidemark.sources.gauges.catalog`
reads it.
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime        import date, datetime, time, timedelta
from functools       import cached_property, partial
from hashlib         import sha256
from io              import StringIO
from pathlib         import Path
from polars          import DataFrame, Expr, Float64, Int64, LazyFrame, String, any_horizontal, arg_where, col, concat
from polars          import datetime as instant_from, exclude, int_range, lit, read_csv, read_parquet, struct, when
from pydantic        import AwareDatetime, BaseModel, Field
from requests        import HTTPError
from tempfile        import TemporaryDirectory
from typing          import ClassVar, Self

from tidemark.analysis.geodesy.datums   import Datum
from tidemark.analysis.pipeline.config  import Days, Identifier, Names
from tidemark.analysis.pipeline.runs    import Revision
from tidemark.site.identity.terminal    import Item, Notice, Status
from tidemark.sources.gauges.exceptions import Unreferenced
from tidemark.sources.gauges.frames     import AirFrame, AirSchema, Instant, KEY, MeansSchema, SeriesFrame, SeriesSchema
from tidemark.sources.gauges.frames     import TableSchema
from tidemark.sources.gauges.ranges     import AirRanges, CoopsRanges, ErddapRanges, Extent, Range, Ranges, Tally
from tidemark.sources.gauges.ranges     import UsgsRanges, written
from tidemark.sources.gauges.schemas    import CoopsInventory, CoopsLevels, CoopsStretch, ErddapRecord, ErddapVariables
from tidemark.sources.gauges.schemas    import FOOT, UsgsLocation, UsgsPage, UsgsTimeSeries
from tidemark.sources.services.schemas  import Fetched
from tidemark.sources.storage.atomic    import refreshing
from tidemark.sources.storage.releases  import Credit, Pack
from tidemark.sources.storage.store     import Evidence, Fingerprint, Pinned, PinnedFiles, Replacements, Request
from tidemark.sources.storage.store     import Snapshot, Source, Store

type GaugeSeries = CoopsSeries | ErddapSeries | UsgsSeries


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

    product: ClassVar[str] = "water_level"
    """
    The Data API product every month is asked for.
    """

    schema: ClassVar[type[TableSchema]] = SeriesSchema
    """
    The table each month's readings are written as, whose empty frame
    stands in for a month no reading matches.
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

    def parsed(self, empty: DataFrame, table: StringIO) -> DataFrame:
        """
        Reads the Data API's CSV `table` under `columns` as `empty` types
        them, each reading's quality level read as whether NOAA has verified
        it.
        """
        return read_csv(
            table,
            new_columns = self.columns,
            schema      = empty.schema | {"verified": String}
        ).with_columns(col("verified") == "v")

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
            "product"  : self.product
        }

    def save(self, covered: Range, path: Path, provenance: Mapping[str, object]):
        """
        Asks the Data API for every reading taken inside `covered` and
        writes them to `path` as Parquet, each reading's quality level read
        as whether NOAA has verified it, writing an empty series carrying
        the same columns where no reading matches.

        The file is written as `stored` writes a range, its footer recording
        the query beside `provenance`.

        Raises:
            HTTPError: When the Data API refuses the query, as
                       `CoopsLevels.table` sets out.
        """
        query = self.query(covered)
        table = CoopsLevels.table("Date Time", **query)
        empty = self.schema.empty().select(self.columns)
        stored(
            path       = path,
            provenance = provenance,
            query      = query,
            readings   = empty if table is None else self.parsed(empty, table)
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

    def query(self, covered: Range) -> dict[str, str]:
        """
        Names what a query for every reading taken inside `covered` asks the
        NERACOOS ERDDAP for, the dataset, the columns, and the two instants
        the readings fall between, each under the constraint `url` writes
        it as.
        """
        return {
            "dataset"   : self.dataset,
            "time<"     : covered.end.isoformat(),
            "time>="    : covered.start.isoformat(),
            "variables" : ",".join(self.variables)
        }

    def save(self, covered: Range, path: Path, provenance: Mapping[str, object]):
        """
        Asks the NERACOOS ERDDAP for every reading taken inside `covered`
        and writes the readings of the Parquet file it answers with to
        `path`, writing an empty series carrying the requested columns where
        no reading matches.

        The file is written as `stored` writes a range, in place of the
        Snappy the ERDDAP compresses its answer with, its footer recording
        the query beside `provenance`.

        Raises:
            ArrowInvalid: When the answer is not Parquet.
            HTTPError: When the server refuses the query for any reason
                       but an empty range, such as a dataset id it does
                       not carry, or still refuses once `Fetched.patience`
                       stops, as `Fetched.answered` sets out.
        """
        try:
            # pyarrow raises `ArrowInvalid` on an answer that is not Parquet.
            readings = read_parquet(
                ErddapRecord.answered(self.url(covered)).content,
                use_pyarrow = True
            )
        except HTTPError as refused:
            if self.nothing not in refused.response.text:
                raise
            readings = SeriesSchema.empty().select(self.variables)

        stored(
            path       = path,
            provenance = provenance,
            query      = self.query(covered),
            readings   = readings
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
    What one fetch of a gauge's series added, beside how many of the
    months or the ranges it saved the gauge held none of before, how many
    it replaced once the source revised them, the extent the series holds
    afterward, and the folder holding it.
    """

    added     : int
    directory : Path
    extent    : Extent
    new       : int
    revised   : int
    station   : str

    @property
    def item(self) -> Item:
        """
        Writes the fetch as a row of the ledger `tidemark fetch gauges`
        prints, the gauge, the readings it added, the months or the ranges
        it fetched new and replaced as revised, and the days of the first
        and the newest reading the series holds.
        """
        return Item(
            count = self.added,
            label = self.station,
            link  = self.directory,
            rest  = (f"{self.new:,}", f"{self.revised:,}", *self.extent.days)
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


class Month(BaseModel, extra="forbid", frozen=True):
    """
    One calendar month a fetch asks NOAA's CO-OPS Data API for, beside
    whether it is a month of the station's air temperature rather than its
    water levels, whether the station held a range of it, and what showed
    NOAA revised the readings held there, as `CoopsSeries.months` decides
    them.
    """

    covered  : Range
    air      : bool            = False
    evidence : Evidence | None = None
    held     : bool            = False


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


class UsgsRequest(Request):
    """
    The USGS monitoring location a gauge's series is read from, the gage
    datum each gage height is converted with, and the columns each range
    holds, which `Store.prepare` records as the `manifest.json` of the
    gauge's directory, so a gage datum USGS changes fetches the series
    again.

    The gage datum is the altitude the monitoring location records in feet
    above NAVD 88, beside its accuracy and the method that set it, and each
    reading's elevation above NAVD 88 is its gage height plus that altitude,
    times `FOOT`, the meters in the international foot.
    """

    accuracy : float | None
    altitude : float
    location : str
    method   : str | None
    # The series' columns, in the order each range holds them.
    columns: list[Identifier] = Field(
        default_factory = lambda: [
            "time", "gage_feet", "navd88_meters",
            "last_modified", "usgs_qualifiers", "verified"
        ]
    )

    @property
    def elevation(self) -> Expr:
        """
        Computes each reading's elevation in meters above NAVD 88 from its
        gage height.
        """
        return ((col("gage_feet") + self.altitude) * FOOT).alias("navd88_meters")

    @classmethod
    def from_location(cls, location: UsgsLocation) -> Self:
        """
        Builds the request for the series `location` records.

        Raises:
            Unreferenced: When the location records no altitude, or one on a
                          datum other than NAVD 88, naming the datum.
        """
        if location.altitude is None:
            raise Unreferenced(f"{location.identifier} records no altitude")

        if not location.on_navd88:
            raise Unreferenced(
                f"{location.identifier} records its altitude on "
                f"{location.vertical_datum or 'no datum'} rather than NAVD 88"
            )

        return cls(
            accuracy = location.accuracy,
            altitude = location.altitude,
            location = location.identifier,
            method   = location.method
        )

    def save(
        self,
        path       : Path,
        provenance : Mapping[str, object],
        **query    : str
    ) -> Extent:
        """
        Asks the API for every gage height `query` matches at the location
        and writes them to `path` as `stored` writes a range, each beside
        its elevation above NAVD 88, in time order, the footer recording the
        query beside `provenance`.

        Returns:
            How many readings the file holds and the instants of its first and
            newest.

        Raises:
            HTTPError: When the API refuses a page, as `UsgsFetched` sets
                       out.
        """
        readings = (
            UsgsPage.collected(monitoring_location_id=self.location, **query)
                    .with_columns(self.elevation)
                    .select(self.columns)
                    .sort("time")
        )
        stored(
            path       = path,
            provenance = provenance,
            query      = query,
            readings   = readings
        )

        return Extent.read(path)


class CoopsAirRequest(CoopsRequest):
    """
    The NOAA station an air temperature series is read from and the columns
    each month holds, which `Store.prepare` records as the `manifest.json`
    of the station's `air` directory.

    Every month is asked for as the six-minute `air_temperature` product in
    degrees Celsius and in GMT, whose CSV the Data API heads `Date Time, Air
    Temperature, X, N, R`, the three flags the response help page defines
    as set to 1 where the maximum expected air temperature, the minimum
    expected air temperature, or the rate of change tolerance limit was
    exceeded.
    """

    product : ClassVar[str]               = "air_temperature"
    schema  : ClassVar[type[TableSchema]] = AirSchema

    columns: list[Identifier] = Field(
        default_factory = lambda: [
            "time", "air_celsius", "coops_maximum",
            "coops_minimum", "coops_rate_of_change"
        ]
    )

    def parsed(self, empty: DataFrame, table: StringIO) -> DataFrame:
        """
        Reads the Data API's CSV `table` under `columns` as `empty` types
        them.
        """
        return read_csv(table, new_columns=self.columns, schema=empty.schema)


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series, meaning the ranges its source answered
    with, the file the stakeholder may provide for it, and the frame the
    two make together over a span, which reads the same whichever source the
    ranges came from, up to `through`, the newest reading a table records it
    read, wherever that is set.
    """

    station : Identifier
    through : AwareDatetime | None = None

    @property
    def checked(self) -> Pinned | None:
        """
        Pins what `pinned` pins without the digest of each column, through
        the pin `PinnedFiles` keeps for this series up to `through`, which
        holds for as long as `files` read as they did when it was taken.
        """
        return PinnedFiles.checked(
            self.fingerprint,
            sha256(
                f"{type(self).__name__} {self.model_dump_json()}".encode()
            ).hexdigest(),
            self.pinnable,
            current = lambda: self.fingerprint
        )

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
        Computes each elevation the frame works out from another the source
        publishes, none where the frame reads every elevation as the ranges
        hold it.
        """
        return []

    @property
    def files(self) -> list[Path]:
        """
        Locates every file the gauge's directory keeps for its series, the
        files `Store.records` names where a fetch has written them, the
        series file holding its ranges beside each range kept in a file of
        its own, and each of `sidecars` a fetch has written, which `tidemark
        pack` packs.
        """
        return [
            *Store.records(self.directory),
            *self.ranges.files,
            *filter(Path.is_file, self.sidecars)
        ]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Include stakeholder readings in the analysis key. Release archives
        continue to take their inventory from `files`.
        """
        public = Fingerprint.read(self.directory, self.files)
        path   = self.provided.path
        if not path.is_file():
            return public
        private = Fingerprint.read(path.parent, [path])
        return public.model_copy(
            update = {
                "digests": frozendict(
                    {
                        **public.digests,
                        "provided/" + path.name: private.digests[path.name]
                    }
                )
            }
        )

    @property
    def pinnable(self) -> LazyFrame:
        """
        Reads every reading the ranges hold that `reached` keeps, one row
        per reading as `distinct` keeps them, through the columns `pinning`
        selects.

        A copy or an earlier revision of a reading the ranges still hold
        drops out as `distinct` drops it.
        """
        readings = self.ranges.scanned().filter(self.reached)
        if self.provided.path.is_file():
            readings = (
                self.provided.replace(readings.with_columns(*self.elevations))
                    .filter(self.reached)
            )

        return readings.map_batches(
            self.distinct,
            schema = self.distinct(readings.clear().collect()).schema
        ).select(self.pinning)

    @property
    def pinned(self) -> Pinned | None:
        """
        Pins `pinnable` as `Pinned.read` reads it, or none where it holds
        no readings.
        """
        with Snapshot.of(self).reading():
            return Pinned.read(self.pinnable)

    @property
    def pinning(self) -> list[Expr]:
        """
        Selects what `pinned` hashes of each reading, every column the
        ranges hold.
        """
        return [col("*")]

    @cached_property
    def provenance(self) -> dict[str, object]:
        """
        Gathers what the footer of each range a fetch writes records beside
        its query, the `Revision` of the code fetching it.
        """
        return {"revision": Revision.checked_out().model_dump()}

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

    @property
    def reached(self) -> Expr:
        """
        Tests whether each reading falls at or before `through`, which every
        reading does where it is not set.
        """
        return lit(True) if self.through is None else col("time") <= self.through

    @property
    def sidecars(self) -> list[Path]:
        """
        Locates each file the gauge's directory keeps beside its ranges
        and its records, none for most gauges, whether or not a fetch has
        written it.
        """
        return []

    @cached_property
    def store(self) -> Store:
        """
        Resolves the repository's `data/` directory once for this series,
        which every path the series reads or writes sits under.
        """
        return Store()

    def counted(self, added: int, *, new: int, revised: int) -> Fetch:
        """
        Writes each range the fetch kept into the gauge's series file, as
        `Ranges.consolidate` sets out, and records a fetch of this gauge
        that added `added` readings, saved `new` months or ranges the gauge
        held none of, and replaced `revised` once the source revised them,
        beside the extent its ranges hold now.
        """
        self.ranges.consolidate()

        return Fetch(
            added     = added,
            directory = self.directory,
            extent    = self.ranges.extent,
            new       = new,
            revised   = revised,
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

        Within the span and the bound `reached` sets, each instant reads
        from the last range fetched that covers it, except at a USGS gauge,
        where `distinct` keeps the reading USGS modified last. The series
        computes elevations from the source's readings, then applies each
        stretch of the provided file as `Provided.replace` sets out, before
        `distinct` reads the result.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError: When no fetch has saved any range of the
                               gauge's series, naming the command that
                               fetches it.
            ValueError: When the span ends before the day it starts.
        """
        if not self.ranges.held:
            raise FileNotFoundError(
                f"{self.station} has no series fetched, which tidemark fetch gauges "
                f"{self.station} fetches"
            )

        wanted   = Range.over(span)
        readings = (
            self.provided.replace(
                (
                    self.ranges.scanned(wanted)
                        .filter(self.reached)
                        .with_columns(*self.elevations)
                )
            )
            .filter(wanted.within, self.reached)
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

    def replaced(
        self,
        evidence : Evidence,
        last     : datetime,
        now      : datetime,
        runs     : Iterable[Range]
    ) -> int:
        """
        Adds to the `Replacements` of the gauge's directory, as fetched at
        `now` on `evidence`, the days of each of `runs` that fall before the
        day holding `last`, the newest reading held, leaving out that day
        and every day after it.

        Returns:
            How many runs of days it recorded.
        """
        day     = datetime.combine(last.date(), time(), last.tzinfo)
        revised = [
            Range(end=min(run.end, day), start=run.start).revised(evidence, now)
            for run in runs
            if run.start < day
        ]
        Replacements.record(self.directory, revised)

        return len(revised)

    def staging(self, directory: Path) -> Self:
        """
        Route writes to a private copy, including cached ranges and air
        temperatures.
        """
        staged = self.model_copy(update={"directory": directory})
        for key in ("ranges", "air"):
            staged.__dict__.pop(key, None)
        return staged


class CoopsAir(BaseModel, extra="forbid", frozen=True):
    """
    One NOAA station's air temperature, which NOAA's CO-OPS Data API answers
    one calendar month at a time as `CoopsAirRequest` asks, each month saved
    as a range of its own in the `air` directory beside the station's water
    levels, so the tar of the NOAA stations carries both.
    """

    coops_id  : Identifier
    directory : Path
    station   : Identifier

    @property
    def files(self) -> list[Path]:
        """
        Locates the records in the station's `air` directory, its series
        file, and any months still in files of their own.
        """
        return [*Store.records(self.directory), *self.ranges.files]

    @property
    def matched(self) -> bool:
        """
        Reads whether the directory's `manifest.json` records the request
        the air temperature is fetched with.
        """
        return Store.matches(self.directory, self.request)

    @cached_property
    def ranges(self) -> AirRanges:
        """
        Reads the `air` directory as the months of air temperature it holds.
        """
        return AirRanges(directory=self.directory)

    @cached_property
    def request(self) -> CoopsAirRequest:
        """
        Builds the request every month of air temperature is asked with.
        """
        return CoopsAirRequest(station=self.coops_id)

    def frame(self) -> AirFrame:
        """
        Reads every air temperature the months hold into one frame, one row
        per reading, ordered by time, each reading kept only where no month
        fetched after its own covers its instant.

        Raises:
            FileNotFoundError: When no fetch has saved any month, naming the
                               command that fetches it.
        """
        if not self.ranges.held:
            raise FileNotFoundError(
                f"{self.station} has no air temperature fetched, which tidemark "
                f"fetch gauges {self.station} fetches"
            )

        return AirSchema.validate(
            (
                self.ranges.scanned()
                    .with_columns(lit(self.station).alias(KEY))
                    .sort("time")
                    .collect()
            )
        ).select(AirSchema.columns())

    def months(self, inventory: CoopsInventory, *, refresh: bool) -> list[Month]:
        """
        Decides which calendar months of air temperature to ask the Data
        API for, every month a stretch of air temperatures in `inventory`
        reaches into where the `air` directory records another request, or
        none, or under `refresh`, and otherwise each such month missing from
        the directory or reaching past the newest reading it holds.

        Returns:
            One month for each, marked as asking for air temperature, in
            order.
        """
        held  = set(self.ranges.starts)
        fresh = refresh or not self.matched
        asked = set(inventory.months(None, air=True))

        if not fresh:
            asked = {start for start in asked if start not in held} | set(
                inventory.months(self.ranges.extent.last, air=True)
            )

        return [
            Month(air=True, covered=covered, held=not fresh and covered.start in held)
            for covered in Range.monthly(asked, now=Range.now())
        ]

    def seed(self, staged: Path, store: Store) -> int:
        """
        Takes into the `air` directory each month the release unpacked under
        `staged` holds that no month the directory holds covers, once the
        directory is readied for `request`, as `Ranges.take` sets out, and
        none where the release records another request or `Ranges.takes`
        refuses its months, which leaves the directory as it stands.

        Returns:
            How many months it took.
        """
        unpacked = AirRanges(directory=store.staged(self.directory, staged))

        if not (
            Store.matches(unpacked.directory, self.request)
            and self.ranges.takes(unpacked)
        ):
            return 0

        with Store.refresh(self.directory, self.request) as directory:
            return AirRanges(directory=directory).take(unpacked)


class ErddapSeries(Series):
    """
    One gauge's water level series as the NERACOOS ERDDAP publishes it under
    the gauge's own dataset id, fetched whole the first time and through the
    tallies of each month and day afterward.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds the water levels Tidemark's fetch kept for each gauge "
            "the NERACOOS ERDDAP serves, a gauge to a file, from the ranges "
            "`tidemark fetch gauges` requested from it."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    pack: ClassVar[Pack] = Pack.ERDDAP

    @property
    def pinning(self) -> list[Expr]:
        """
        Selects what `pinned` hashes of each reading, every column but the
        QARTOD codes `SeriesSchema.flags` names, beside `failed`, whether
        `SeriesSchema.failed` matches the reading.

        The pin covers every flag a screen reads, and holds where the ERDDAP
        grades a reading again without the reading starting or stopping
        failing.
        """
        return [exclude(SeriesSchema.flags()), SeriesSchema.failed().alias("failed")]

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

    def answered(self, last: datetime | None, now: datetime) -> Fetch:
        """
        Saves the ERDDAP's answer for the whole series up to `now`,
        with the columns `published` names, among the gauge's ranges, as
        `ErddapRanges.save` sets out, an answer holding no reading leaving
        the readings held, which move under the columns `published` names
        where those changed, and counts it new where it holds a reading past
        `last`, as `Extent.past` reads it.
        """
        answer, _ = self.ranges.save(
            Range.whole(now),
            self.provenance,
            self.published
        ) or (Extent(), [])

        return self.counted(answer.rows, new=answer.past(last), revised=0)

    def caught(
        self,
        last    : datetime,
        now     : datetime,
        request : ErddapRequest,
        runs    : list[Range]
    ) -> Fetch:
        """
        Writes each revised run of days into the series file, as
        `ErddapRanges.patch` sets out, up to the first run reaching past
        `last`, the newest reading held. That run is fetched up to `now`
        as a range of its own, starting no later than the newest range held
        ends, which covers every run after it and leaves no instant before
        `now` outside every range.

        A patch, and the run reaching past `last` where its answer is kept,
        each record only the runs of days the ERDDAP returned readings for,
        as `replaced` sets out.

        Returns:
            What the fetch added, nothing where no run of days differs or
            the ERDDAP answered every run with no reading, the range of its
            own counted new where it holds a reading past `last`, and each
            run of days `replaced` records counted revised.
        """
        fetched = new = 0
        kept: list[Range] = []

        for run in runs:
            if run.end > last:
                if saved := self.ranges.save(
                    Range(end=now, start=min(run.start, self.ranges.held[-1].end)),
                    self.provenance,
                    request
                ):
                    answer, days = saved
                    fetched     += answer.rows
                    new          = answer.past(last)
                    kept.extend(
                        Range.runs(day for day in days if run.start <= day < run.end)
                    )

                break

            patched, revised = self.ranges.patch(self.provenance, request, run)
            fetched         += patched
            kept.extend(revised)

        return self.counted(
            fetched,
            new     = new,
            revised = self.replaced(Evidence.TALLY, last, now, kept)
        )

    def distinct(self, readings: DataFrame) -> DataFrame:
        """
        Keeps one of each reading the ERDDAP answers with more than once,
        every column alike, which it sometimes does with the first reading
        of a month, and keeps both of two readings at one instant that
        differ.

        The readings are ordered by time, two at one instant kept in the
        order they came, which leaves the time column flagged as sorted, and
        only the rows sharing an instant with a neighbor are compared column
        by column, every later copy among them removed.
        """
        time    = col("time")
        ordered = readings.sort(time, maintain_order=True)
        shared  = ordered.select(
            arg_where((time == time.shift(1)) | (time == time.shift(-1)))
        ).to_series()
        copies = (
            ordered[shared].with_columns(row=shared)
                           .filter(~struct(exclude("row")).is_first_distinct())
        )

        return ordered.remove(int_range(ordered.height).is_in(copies["row"]))

    def fetch(self, *, refresh: bool = False) -> Fetch:
        """
        Fetches the readings the gauge lacks from the NERACOOS ERDDAP into
        its directory, writing each answer it keeps, and each range the
        directory keeps in a file of its own, into the gauge's series file,
        as `counted` sets out.

        A gauge holding no reading or no readable `manifest.json` is fetched
        whole, with the columns the dataset's information table names,
        and so is any other gauge under `refresh`, once it compares its
        tallies as `refreshed` sets out. Any other gauge first has the range
        `ErddapRanges.due` names joined on disk, and then asks only for
        the days `ErddapRanges.changed` finds differing, with the columns
        `manifest.json` records. The first run of days reaching past the
        newest reading held is asked for up to now, from no later than the
        newest range held ends, and saved as a range of its own, whereas
        an earlier one is written among the readings already held. A join
        or a refused query asks the information table, once for each series
        as `published` reads it, which columns the dataset publishes, and
        where it names other columns than `manifest.json` records, the fetch
        requests the whole series with those columns. For any day the ERDDAP
        omits, `ErddapRanges.save` carries over the readings held, leaving
        each new column empty.

        Args:
            refresh: Whether to fetch the whole series again, replacing
                     every range the gauge holds.

        Returns:
            What the fetch added, beside the extent the series holds after
            it.

        Raises:
            ArrowInvalid: When an answer is not Parquet, as
                          `ErddapRanges.save` and `ErddapRanges.patch` set
                          out.
            HTTPError: When the server refuses a query the columns the
                       information table names do not explain.
        """
        with refreshing(self.directory) as staged:
            result = self.staging(staged).refreshed_ranges(refresh)
        return result.model_copy(update={"directory": self.directory})

    def refreshed(
        self,
        last     : datetime,
        now      : datetime,
        recorded : ErddapRequest
    ) -> Fetch:
        """
        Compares the ERDDAP's tallies with the ones the gauge's readings
        make through `ErddapRanges.changed`, as any other fetch does,
        wherever `recorded`, the request `manifest.json` records, names the
        columns `published` names, and then fetches the whole series again,
        as `answered` does. Each day of a run that differed is recorded as
        `replaced` sets out where the answer holds a reading for it, and a
        day the answer leaves out keeps the readings held.

        Returns:
            What the fetch added, each run of days `replaced` records
            counted revised.

        Raises:
            HTTPError: When the server refuses a tally, as
                       `ErddapRequest.tally` sets out.
        """
        runs = self.ranges.changed(now, recorded) if recorded == self.published else []
        answer, days = self.ranges.save(
            Range.whole(now),
            self.provenance,
            self.published
        ) or (Extent(), [])
        kept = Range.runs(
            day for day in days if any(run.start <= day < run.end for run in runs)
        )

        return self.counted(
            answer.rows,
            new     = answer.past(last),
            revised = self.replaced(Evidence.TALLY, last, now, kept)
        )

    def refreshed_ranges(self, refresh: bool) -> Fetch:
        """
        Build and validate the complete station revision before publication.
        """
        now      = Range.now()
        recorded = ErddapRequest.recorded(self.directory)
        last     = self.ranges.extent.last

        if recorded is None or last is None:
            return self.answered(last, now)

        if refresh:
            return self.refreshed(last, now, recorded)

        if (due := self.ranges.due) is not None:
            if recorded != self.published:
                return self.answered(last, now)

            self.ranges.join(due, recorded)

        try:
            return self.caught(last, now, recorded, self.ranges.changed(now, recorded))
        except HTTPError:
            # A dataset that stops publishing a column refuses every query naming it.
            if recorded == self.published:
                raise

            return self.answered(last, now)


class RequestedSeries(Series):
    """
    One gauge's series whose request every range answers is known before any
    reading is fetched, as the `request` of a NOAA station's series and of
    a USGS gauge's builds it, so a release's tar seeds the gauge wherever it
    lags. Either series reads NAVD 88 through `navd88_offset_m`, the NAVD 88
    offset the station catalog measures for a gauge without a surveyed NAVD
    88 tie, wherever the catalog measures one.
    """

    navd88_offset_m: float | None = None

    @property
    def matched(self) -> bool:
        """
        Reads whether the directory's `manifest.json` records the request
        the series is fetched with.
        """
        return Store.matches(self.directory, self.request)

    def behind(self, instant: datetime, last: datetime) -> bool:
        """
        Reads whether a gauge whose newest reading is `last` still lags a
        release published at `instant`, which a gauge holding readings under
        the request it is fetched with never does, since its next fetch asks
        the source for every reading it lacks.
        """
        return False

    def lags(self, instant: datetime) -> bool:
        """
        Reads whether the gauge holds no reading, records another request
        than it is fetched with, or is `behind` a release published at
        `instant`, any of which that release may fill.
        """
        return (
            (last := self.ranges.extent.last) is None
            or not self.matched
            or self.behind(instant, last)
        )

    def prepare(self):
        """
        Readies the gauge's directory for the series' request, as
        `Ranges.prepare` sets out.
        """
        self.ranges.prepare(self.request)

    def seed(self, staged: Path) -> int:
        """
        Takes into the gauge's directory each range the release unpacked
        under `staged` holds for the gauge that no range the directory holds
        covers, as `Ranges.take` sets out, once the directory is readied for
        the series' request, each of `sidecars` the gauge holds none of, and
        each of the release's `Replacements` the directory does not record
        yet.

        A release whose `manifest.json` for the gauge records another
        request than the series asks with seeds nothing, and neither does
        one whose ranges `Ranges.takes` refuses, such as a USGS gauge's
        series file leaving a reading's range unnamed, a range's file cut
        short, or a directory holding no range at all. Either leaves the
        gauge's directory as it stands, the readings it holds under another
        request among them.

        Args:
            staged: The directory a release's tar was unpacked in, holding
                    each file under its path below `data/`.

        Returns:
            How many ranges it took.
        """
        unpacked = Ranges(directory=self.store.staged(self.directory, staged))

        if not (
            Store.matches(unpacked.directory, self.request)
            and self.ranges.takes(unpacked)
        ):
            return 0

        with refreshing(self.directory) as directory:
            return self.staging(directory).take(unpacked)

    def take(self, unpacked: Ranges) -> int:
        """
        Stage release ranges and sidecars together.
        """
        self.prepare()
        for kept in self.sidecars:
            if (
                (released := unpacked.directory / kept.name).is_file()
                and not kept.is_file()
            ):
                released.rename(kept)

        Replacements.record(self.directory, Replacements.read(unpacked.directory))

        return self.ranges.take(unpacked)


class CoopsSeries(RequestedSeries):
    """
    One NOAA station's water level series, which NOAA's CO-OPS Data API
    answers one calendar month at a time on the station datum, each month
    saved as a range of its own, and which the frame reads on the datum
    the station catalog names for the station, through the height of that
    datum above the station datum the catalog keeps, and on NAVD 88 as well
    through the NAVD 88 offset the catalog measures for a station without a
    NAVD 88 tie.
    """

    air_name: ClassVar[str] = "air"
    """
    The name of the directory in the station's directory that holds its
    air temperature.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds the water levels Tidemark's fetch kept for each NOAA "
            "station, a station to a file on the station datum, beside the verified "
            "monthly means the station records, as `tidemark fetch gauges` requested "
            "them a month at a time from the CO-OPS Data API."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    means_name: ClassVar[str] = "means.parquet"
    """
    The name of the file in the station's directory that records the
    verified monthly means.
    """

    pack: ClassVar[Pack] = Pack.COOPS

    coops_id       : Identifier
    datum          : Datum
    datum_accepted : str | None   = None
    datum_epoch    : str | None   = None
    mllw_stnd_m    : float | None = None
    navd88_stnd_m  : float | None = None
    retired        : date | None  = None

    @cached_property
    def air(self) -> CoopsAir:
        """
        Places the station's air temperature in the `air` directory beside
        its water levels.
        """
        return CoopsAir(
            coops_id  = self.coops_id,
            directory = self.directory / self.air_name,
            station   = self.station
        )

    @property
    def elevations(self) -> list[Expr]:
        """
        Computes the elevation above each datum of `heights`, as the
        elevation above the station datum less that datum's height above it,
        which stays empty where the catalog keeps no height.
        """
        return [
            (col("stnd_meters") - lit(height, Float64)).alias(
                SeriesSchema.elevations()[datum]
            )
            for datum, height in self.heights.items()
        ]

    @property
    def files(self) -> list[Path]:
        """
        Locates every file the station's directory keeps, as `Series.files`
        names them, beside the files of its air temperature.
        """
        return [*super().files, *self.air.files]

    @property
    def heights(self) -> dict[Datum, float | None]:
        """
        Reads the height above the station datum of the datum the catalog
        names for the station, and where the catalog measures a NAVD 88
        offset for the station and keeps that datum's height, the height of
        NAVD 88 as well, that datum's height less the offset.
        """
        above = {Datum.MLLW: self.mllw_stnd_m, Datum.NAVD: self.navd88_stnd_m}[
            self.datum
        ]

        return {self.datum: above} | (
            {} if above is None or self.navd88_offset_m is None
            else {Datum.NAVD: above - self.navd88_offset_m}
        )

    @cached_property
    def inventory(self) -> CoopsInventory:
        """
        Asks the CO-OPS data inventory once for the stretches of readings
        the station holds, as `CoopsInventory.from_station` reads them.
        """
        return CoopsInventory.from_station(self.coops_id)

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
        return self.ranges.newest(col("time").filter(col("verified")))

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
        Gathers what the footer of each month a fetch saves records
        beside its query, the `Revision` of the code fetching it as
        `Series.provenance` reads it beside the datum heights the catalog
        keeps for the station.
        """
        return super().provenance | {
            "datums": self.model_dump(
                include = {
                    "datum_accepted", "datum_epoch", "mllw_stnd_m", "navd88_stnd_m"
                }
            )
        }

    @cached_property
    def ranges(self) -> CoopsRanges:
        """
        Reads the station's directory as the monthly ranges of its water
        levels.
        """
        return CoopsRanges(directory=self.directory)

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

    @property
    def sidecars(self) -> list[Path]:
        """
        Locates `means_file`, which the station's directory keeps beside
        its months.
        """
        return [self.means_file]

    def asked(self, month: Month, provenance: Mapping[str, object]) -> Month:
        """
        Writes the Data API's answer to `month` under the name
        `Ranges.unfinished` gives it, its footer recording `provenance`,
        as `CoopsRequest.save` sets out, in the directory `holding` picks
        for `month`.

        Returns:
            `month`, once its answer is written, which `save` keeps.
        """
        holder = self.holding(month)
        holder.request.save(
            month.covered,
            holder.ranges.unfinished(month.covered),
            provenance
        )

        return month

    def behind(self, instant: datetime, last: datetime) -> bool:
        """
        Reads whether the station is one NOAA still operates whose newest
        reading, `last`, falls before `instant`, which a station NOAA has
        retired never is once it holds its series.
        """
        return self.operating and last < instant

    def holding(self, month: Month) -> Self | CoopsAir:
        """
        Picks what holds `month`, the station's `air` temperature where
        `month.air` marks it a month of air temperature and the station's
        water levels otherwise.
        """
        return self.air if month.air else self

    def lags(self, instant: datetime) -> bool:
        """
        Reads whether the station lags a release published at `instant`,
        as `RequestedSeries.lags` sets out, or its `air` directory records
        another request than the air temperature is fetched with, or none.
        """
        return super().lags(instant) or not self.air.matched

    def levels(self, *, refresh: bool = False) -> list[Month]:
        """
        Decides which calendar months of the series to ask the Data API for,
        from the stretches `inventory` lists, beside whether the station
        holds a range of each and what shows NOAA revised the readings it
        holds there.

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

        A month the station holds that NOAA has verified since takes
        `Evidence.VERIFIED`, and one whose verified monthly mean NOAA
        has revised since takes `Evidence.MEAN`, under `refresh` as well,
        whereas a change of request leaves no month of water levels marked
        as held, since `prepare` clears the old water levels.

        Args:
            refresh: Whether to ask for every month the inventory lists,
                     whatever the station holds.

        Returns:
            One month for each, covering its first instant up to the next
            month's, or up to now for the month still running, in order.
        """
        inventory = self.inventory
        listed    = inventory.months(None)
        last      = col("time").dt.offset_by("1mo") - CoopsStretch.step

        if not self.matched:
            return [
                Month(covered=covered) for covered in Range.monthly(
                    listed,
                    now = Range.now()
                )
            ]

        tested = (
            DataFrame({"time": listed}, schema={"time": Instant})
                .join(self.means, how="left", on="time")
                .join(self.recorded, how="left", on="time", suffix="_recorded")
                .with_columns(
                    held = col("time").is_in(self.ranges.starts),
                    mean = lit(self.means_file.is_file())
                    & col("msl").ne_missing(col("msl_recorded")),
                    verified = (last > (self.newest_verified or Range.epoch))
                    & (col("time") <= lit(inventory.newest, Instant))
                )
                .with_columns(
                    evidence = (
                        when(col("held") & col("verified"))
                        .then(lit(Evidence.VERIFIED))
                        .when(col("held") & col("mean"))
                        .then(lit(Evidence.MEAN))
                    )
                )
        )
        chosen = tested if refresh else tested.filter(
            any_horizontal(
                ~col("held"),
                col("time").is_in(inventory.months(self.ranges.extent.last)),
                "mean",
                "verified",
                lit(self.operating) & (last > (inventory.newest or Range.epoch))
            )
        )
        covering = {
            covered.start: covered
            for covered in Range.monthly(chosen["time"], now=Range.now())
        }

        return [
            Month(covered=covering[start], evidence=evidence, held=held)
            for start, evidence, held in (
                chosen.select("time", "evidence", "held")
                      .iter_rows()
            )
            if start in covering
        ]

    def months(self, *, refresh: bool = False) -> list[Month]:
        """
        Lists the water level months from `levels` and the air temperature
        months from `CoopsAir.months`. A change to the water level request
        prompts a fresh request for every air temperature month, while
        `prepare` keeps the `air` directory for its own request check.

        Returns:
            Those months, the water levels' first, each in order.
        """
        return [
            *self.levels(refresh=refresh),
            *self.air.months(
                self.inventory,
                refresh = refresh or not self.matched
            )
        ]

    def prepare(self):
        """
        Readies the station's directory for its request, as
        `RequestedSeries.prepare` sets out, keeping its `air` directory
        as it stands, whose own `manifest.json` records the request its
        air temperatures answer, which `CoopsAir` readies it for apart.
        A station holding no `air` directory is readied with nothing set
        aside.
        """
        if not self.air.directory.is_dir():
            super().prepare()
            return

        with TemporaryDirectory(dir=self.directory.parent) as aside:
            kept = Path(aside, self.air_name)
            self.air.directory.rename(kept)

            try:
                super().prepare()
            finally:
                kept.rename(self.air.directory)

    def record(self):
        """
        Records the monthly means the Data API gives now as `means_file`, as
        `written` writes a file and `Store.replacing` puts it in place.
        """
        with Store.replacing(self.means_file) as partial:
            written(partial, self.means)

    def save(
        self,
        months : Sequence[Month],
        track  : Callable[[Sequence[Month]], Iterable[Month]] = iter
    ) -> Fetch:
        """
        Readies the station's directory for the series' request, and then
        its `air` directory for the air temperature's, sends every one of
        `months` to the Data API at once through `Fetched.sent`, as far as
        the host's `Pace` takes them, as `asked` writes each answer with
        the provenance read once here, and keeps each month as a range the
        station's directory holds, oldest first, as `Ranges.keep` sets out,
        each month of air temperature in the `air` directory, whatever order
        the answers land in, waiting on each as `track` hands it over. It
        then records the monthly means as `record` sets out. A refused month
        stops the update without publishing any of its months.

        Each month kept that carries its `Evidence` is added to the
        `Replacements` of the station's directory on success.

        Args:
            months: The months `CoopsSeries.months` decides to ask for,
                    in order.
            track: Hands over each month as its answer is awaited, which a
                   bar counting the months passes through.

        Returns:
            What the fetch added, water levels and air temperatures alike,
            nothing where `months` holds none, and how many months it kept
            the station held no range of and replaced as revised, beside the
            extent the water level series holds after it.

        Raises:
            HTTPError: When the Data API refuses a month, as
                       `CoopsLevels.table` sets out.
        """
        with refreshing(self.directory) as staged:
            result = self.staging(staged).save_months(months, track)
        return result.model_copy(update={"directory": self.directory})

    def save_months(
        self,
        months : Sequence[Month],
        track  : Callable[[Sequence[Month]], Iterable[Month]]
    ) -> Fetch:
        """
        Build and validate the complete station revision before publication.
        """
        self.prepare()
        self.air.ranges.prepare(self.air.request)
        kept: list[tuple[Month, Extent]] = []

        for month in Fetched.sent(
            months,
            partial(self.asked, provenance=self.provenance),
            track
        ):
            if extent := self.holding(month).ranges.keep(month.covered):
                kept.append((month, extent))

        fetched  = Range.now()
        replaced = [
            month.covered.revised(month.evidence, fetched)
            for month, _ in kept
            if month.evidence
        ]
        Replacements.record(self.directory, replaced)
        self.record()
        self.air.ranges.consolidate()

        return self.counted(
            sum(extent.rows for _, extent in kept),
            new     = sum(not month.held for month, _ in kept),
            revised = len(replaced)
        )

    def seed(self, staged: Path) -> int:
        """
        Takes into the station's directory what the release unpacked under
        `staged` holds for it, as `RequestedSeries.seed` sets out, and
        then into its `air` directory each month of air temperature, as
        `CoopsAir.seed` sets out, either left as it stands where the release
        records another request for it or `Ranges.takes` refuses its months.

        Returns:
            How many months it took, of either.
        """
        unpacked = Ranges(directory=self.store.staged(self.directory, staged))
        air      = AirRanges(directory=unpacked.directory / self.air_name)
        levels   = (
            Store.matches(unpacked.directory, self.request)
            and self.ranges.takes(unpacked)
        )
        temperatures = (
            Store.matches(air.directory, self.air.request)
            and self.air.ranges.takes(air)
        )
        if not levels and not temperatures:
            return 0
        with refreshing(self.directory) as directory:
            station = self.staging(directory)
            taken   = station.take(unpacked) if levels else 0
            if temperatures:
                station.air.ranges.prepare(station.air.request)
                taken += station.air.ranges.take(air)
            return taken


class UsgsSeries(RequestedSeries):
    """
    One USGS gauge's water level series, which the USGS Water Data API's
    `continuous` collection answers in pages, first a window of at most
    1,100 days at a time across the gauge's whole record, the longest `time`
    the collection accepts, and afterward as every reading USGS has modified
    since the newest modification the gauge's directory holds, which covers
    both the readings published since and the ones USGS has revised. Where
    no survey set the gauge's gage datum, the frame reads each elevation
    above NAVD 88 through the NAVD 88 offset the catalog measures for it.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds the gage heights Tidemark's fetch kept for each USGS "
            "gauge, beside each one's elevation above NAVD 88, a gauge to a file, "
            "from the ranges `tidemark fetch gauges` requested from the USGS Water "
            "Data API."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    pack: ClassVar[Pack] = Pack.USGS

    usgs_id: str

    @property
    def elevations(self) -> list[Expr]:
        """
        Computes each gage height's elevation above NAVD 88 through the NAVD
        88 offset the catalog measures, as the gage height times `FOOT` plus
        the offset, which leaves a gauge the catalog measures none for on
        the elevation each range holds.
        """
        return [] if self.navd88_offset_m is None else [
            (col("gage_feet") * FOOT + self.navd88_offset_m).alias("navd88_meters")
        ]

    @cached_property
    def location(self) -> UsgsLocation:
        """
        Asks the API once for the monitoring location the series is read
        from, as `UsgsLocation.from_identifier` reads it.
        """
        return UsgsLocation.from_identifier(self.usgs_id)

    @cached_property
    def ranges(self) -> UsgsRanges:
        """
        Reads the gauge's directory as the ranges of its series the API
        answered with.
        """
        return UsgsRanges(directory=self.directory)

    @cached_property
    def request(self) -> UsgsRequest:
        """
        Builds the request the series is asked with from its monitoring
        location, as `UsgsRequest.from_location` builds it.
        """
        return UsgsRequest.from_location(self.location)

    @property
    def unsurveyed(self) -> Notice | None:
        """
        Writes the notice naming the gauge where no survey set the altitude
        of its gage datum, giving the altitude, its accuracy where USGS
        records one, and how USGS set it, or `None` where a survey set it.

        Raises:
            Unreferenced: When the location records no altitude on NAVD 88,
                          as `UsgsRequest.from_location` sets out.
        """
        request = self.request

        if self.location.surveyed:
            return None

        stated = (
            "" if (accuracy := request.accuracy) is None
            else f", give or take {accuracy} ft"
        )
        method = (request.method or "by no method named").lower()

        return Notice(
            item   = self.station,
            reason =
                f"gage datum at {request.altitude} ft above NAVD 88{stated}, {method}"
        )

    def distinct(self, readings: DataFrame) -> DataFrame:
        """
        Keeps, at each instant, the reading USGS modified last, since a
        range fetched after another holds every reading USGS revised since.
        """
        return (
            readings.sort("last_modified", maintain_order=True)
                    .unique("time", keep="last", maintain_order=True)
                    .drop("last_modified")
        )

    def fetch(self, *, refresh: bool = False) -> Fetch:
        """
        Fetches the readings the gauge lacks from the USGS Water Data API
        into its directory, once the directory is readied for the series'
        request.

        A gauge holding no reading, one whose `manifest.json` records
        another request, such as a gage datum USGS has changed since, and
        any gauge under `refresh` is fetched whole, from the first reading
        its series' metadata names, one window of at most 1,100 days at a
        time, each saved as a range of its own. Any other gauge asks across
        its whole record for every reading USGS modified after the newest
        modification it holds, saving them as one range where there are
        any. Either way, a gauge that held readings under the same request
        records each run of days USGS modified a reading in, as `revised`
        sets out.

        Args:
            refresh: Whether to fetch the whole series again, replacing
                     every range the gauge holds.

        Returns:
            What the fetch added, beside how many ranges it saved holding a
            reading past the newest the gauge held, how many runs of days it
            recorded as revised, and the extent the series holds after it.

        Raises:
            HTTPError: When the API refuses a page, as `UsgsFetched` sets
                       out.
            Unreferenced: When the monitoring location records its altitude
                          on a datum other than NAVD 88.
        """
        with refreshing(self.directory) as staged:
            result = self.staging(staged).refreshed_ranges(refresh)
        return result.model_copy(update={"directory": self.directory})

    def modified(self, last: datetime | None, newest: datetime, now: datetime) -> Fetch:
        """
        Saves every reading USGS modified after `newest`, across the gauge's
        whole record, as one range from the first of them up to `now`, and
        saves nothing where USGS modified none, counting the range new where
        it holds a reading past `last`, as `Extent.past` reads it.
        """
        partial = self.ranges.unfinished(Range(end=now, start=newest))
        answer  = self.request.save(
            partial,
            self.provenance,
            last_modified = f"{(newest + timedelta(microseconds=1)).isoformat()}/.."
        )

        if not answer.rows:
            partial.unlink()
            return self.counted(0, new=0, revised=0)

        covered = Range(end=now, start=answer.first)
        partial.replace(self.ranges.unfinished(covered))
        self.ranges.keep(covered)

        return self.counted(
            answer.rows,
            new     = answer.past(last),
            revised = self.revised([covered], last, newest, now)
        )

    def refreshed_ranges(self, refresh: bool) -> Fetch:
        """
        Build and validate the complete station revision before publication.
        """
        now     = Range.now()
        matched = self.matched
        last    = self.ranges.extent.last if matched else None
        newest  = self.ranges.newest(col("last_modified")) if matched else None
        self.prepare()

        if refresh or newest is None:
            return self.whole(last, newest, now)

        return self.modified(last, newest, now)

    def revised(
        self,
        kept   : list[Range],
        last   : datetime | None,
        newest : datetime | None,
        now    : datetime
    ) -> int:
        """
        Records each run of days `UsgsRanges.changed` finds among the
        ranges `kept` since `newest`, the newest modification the gauge held
        before the fetch, as `replaced` sets out on `Evidence.MODIFIED`, and
        records nothing where the gauge held no reading.

        Returns:
            How many runs of days it recorded.
        """
        if last is None or newest is None:
            return 0

        return self.replaced(
            Evidence.MODIFIED,
            last,
            now,
            self.ranges.changed(kept, newest)
        )

    def whole(
        self,
        last   : datetime | None,
        newest : datetime | None,
        now    : datetime
    ) -> Fetch:
        """
        Replaces every range the gauge holds with its whole record up to
        `now`, from the first reading its series' metadata names, in windows
        of at most 1,100 days, every window sent at once, as far as the
        host's `Pace` takes them, removing the ranges held and keeping each
        window as a range of its own only once every window has landed, so
        a fetch that stops partway leaves the ranges the gauge held as they
        were.

        Each window kept is counted new where it holds a reading past
        `last`, the newest reading the gauge held, and each run of days USGS
        modified a reading in after `newest` is recorded, as `revised` sets
        out. A record whose metadata names no first reading saves no window
        and leaves every range held in place.
        """
        windows = Range.spanning(
            end     = now,
            longest = timedelta(days=1100),
            start   = UsgsTimeSeries.from_location(self.usgs_id).begin or now
        )

        if not windows:
            return self.counted(0, new=0, revised=0)

        answered = list(
            Fetched.sent(windows, partial(self.window, provenance=self.provenance))
        )

        for held in self.ranges.files:
            held.unlink()

        for window in windows:
            self.ranges.keep(window)

        return self.counted(
            sum(extent.rows for extent in answered),
            new     = sum(extent.past(last) for extent in answered),
            revised = self.revised(windows, last, newest, now)
        )

    def window(self, asked: Range, provenance: Mapping[str, object]) -> Extent:
        """
        Saves every reading of the window `asked` covers under the name
        `Ranges.unfinished` gives it, its footer recording `provenance`, as
        `UsgsRequest.save` sets out.

        Returns:
            How many readings the window holds and the instants of its first
            and newest.
        """
        return self.request.save(
            self.ranges.unfinished(asked),
            provenance,
            time = asked.interval
        )


def fetched(series: Iterable[Snapshot[GaugeSeries]]) -> dict[str, GaugeSeries]:
    """
    Keys the series of each gauge whose snapshot holds any file by the
    gauge's station key, leaving out a gauge no fetch has filled.
    """
    return {
        snapshot.record.station: snapshot.record
        for snapshot in series
        if snapshot.paths
    }


def stored(
    path       : Path,
    provenance : Mapping[str, object],
    query      : Mapping[str, str],
    readings   : DataFrame
):
    """
    Writes `readings`, the answer to one range of a gauge's series, to
    `path` as `written` writes a file, its footer recording, under a
    `tidemark` key, the instant the answer was retrieved and `query` beside
    `provenance`, which `Ranges.consolidate` carries into the footer of the
    gauge's series file.
    """
    written(path, readings, query=query, retrieved=Range.now(), **provenance)
