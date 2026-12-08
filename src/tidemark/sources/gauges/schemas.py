"""
Holds one typed record per response the station catalog and the gauge fetch
read, covering the dataset listing the NERACOOS ERDDAP publishes about
its own holdings and the information table it keeps for each dataset, the
station listing, the single-station response, and the sensor listing the
NOAA CO-OPS metadata API returns, the inventory of each NOAA station's
readings and the water levels its Data API answers with, beside the
monitoring locations, the gage height series metadata, and the pages of
gage heights the USGS Water Data API answers with. Each record carries the
request that returns it and reads the values the catalog stores out of its
own fields through a property. `tidemark catalog` and the `data:catalog`
task make those requests when they rebuild `stations.parquet`, reading
the monitoring locations among them, and `tidemark fetch gauges` reads the
information table, the inventory, the water levels, and the gage heights.
"""

from collections.abc import Callable
from datetime        import UTC, date, datetime, timedelta
from erddapy         import ERDDAP
from functools       import cache, cached_property, partial
from http            import HTTPStatus
from io              import StringIO
from json            import dumps
from netrc           import NetrcParseError
from operator        import call
from polars          import DataFrame, Float64, List, String, col, concat, datetime_ranges, read_csv
from pydantic        import AliasPath, AwareDatetime, BeforeValidator, Field, field_validator
from re              import search
from requests        import HTTPError, RequestException, Response, Session
from turbohtml       import parse
from typing          import Annotated, ClassVar, Literal, Self
from xml.etree.ElementTree import ParseError, fromstring

from tidemark.analysis.geodesy.datums     import Datum
from tidemark.analysis.geodesy.offsets    import Offset, Route, Tie
from tidemark.analysis.geodesy.schemas    import NgsMarks, VdatumConversion
from tidemark.sources.credentials.entries import NetrcFile
from tidemark.sources.credentials.logins  import UsgsLogin
from tidemark.sources.gauges.exceptions   import Unlisted
from tidemark.sources.gauges.frames       import COOPS, COOPS_SENSORS, Instant, KEY, NERACOOS, SeriesSchema
from tidemark.sources.gauges.vendors      import Vendor
from tidemark.sources.services.schemas    import Fetched, Retrieved

# `Accepted` reads the date CO-OPS accepted a station's datums, which the metadata
# API writes as `Apr 17 2003`, `FOOT` holds the meters in the international foot,
# the one foot the Federal Register notice at 85 FR 62698 left in use after the
# U.S. survey foot was deprecated on 2022-12-31, and `Retired` reads the empty
# string the metadata API writes for an absent removal date as `None`.
Accepted = Annotated[
    date | None,
    BeforeValidator(
        lambda given: datetime.strptime(given, "%b %d %Y").date() if given else None
    )
]
FOOT    = 0.3048
Retired = Annotated[date | None, BeforeValidator(lambda given: given or None)]


class CoopsBenchmark(Retrieved):
    """
    One bench mark the CO-OPS metadata API lists for a NOAA station.
    """

    designation: str
    """
    The name CO-OPS files the mark under, such as `841 3320 D`.
    """

    published: bool
    """
    Whether the station's published bench mark sheet sets the mark out.
    """

    pid: str | None = Field(default=None, validation_alias="idbPid")
    """
    The PID NGS files the mark under, which the listing spells `idbPid` and
    leaves empty where no NGS datasheet carries the mark.
    """

    stamping: str | None = None
    """
    The words stamped on the mark, such as `K 22 1934`.
    """

    @property
    def named(self) -> str:
        """
        Names the mark as the table of the station's bench mark sheet does,
        by its stamping, or by its designation where it carries none.
        """
        return self.stamping or self.designation


class CoopsConstituent(Retrieved):
    """
    One harmonic constituent the CO-OPS metadata API publishes for a NOAA
    station.
    """

    amplitude: float
    """
    The constituent's amplitude, in the unit the request sets.
    """

    name: str
    """
    The constituent's standard name, such as `M2`.
    """

    comments: str = ""
    """
    How NOAA computed the constant, such as `Vector Average of 5 years
    (2015-2019).`, empty where the listing names nothing.
    """

    phase: float = Field(validation_alias="phase_GMT")
    """
    The constituent's Greenwich phase lag in degrees, which the listing
    spells `phase_GMT`.
    """


class CoopsEntry(Retrieved):
    """
    One station in the CO-OPS listing, which reports only the stations NOAA
    still operates.
    """

    identifier: str = Field(validation_alias="id")
    """
    The station id NOAA files this gauge under, which the listing spells `id`.
    """

    state: str | None = None
    """
    The two-letter state code the listing carries, which is absent where the
    listing files none.
    """


class CoopsFetched(Fetched):
    """
    A record one of the CO-OPS services answers with, the metadata API, the
    data inventory, and the Data API alike, every request to which is sent
    again wherever the CO-OPS throttle refuses it.

    CO-OPS limits the requests it accepts from one caller while its services
    are under heavy load, naming no rate, and refuses a request it limits
    with a 403 whose `x-amzn-ErrorType` header reads `ForbiddenException`
    and which carries no `Retry-After`. Such a request narrows the host's
    `Pace` and is sent again as `patience` sets out for every refusal.
    """

    @classmethod
    def refused(cls, error: BaseException) -> bool:
        """
        Reads whether `error` is a refusal a later attempt may pass, as
        every record does, or the 403 of the CO-OPS throttle.
        """
        return super().refused(error) or cls.throttled(error)

    @staticmethod
    def throttled(error: BaseException) -> bool:
        """
        Reads whether `error` is the 403 CO-OPS answers a caller sending too
        many requests with.
        """
        return (
            isinstance(error, HTTPError)
            and error.response             is not None
            and error.response.status_code     == 403
            and error.response.headers.get("x-amzn-ErrorType") == "ForbiddenException"
        )


class CoopsSensor(Retrieved):
    """
    One sensor the CO-OPS sensor listing names for a station.
    """

    name: str
    """
    The sensor's descriptive name, such as `Microwave WL` or `Wind`.
    """

    enabled: bool = Field(validation_alias="status")
    """
    Whether CO-OPS lists the sensor as enabled, which the listing spells
    `status` and writes as 1 or 0.
    """


class CoopsStretch(Retrieved):
    """
    One unbroken stretch of one kind of reading a NOAA station holds, as the
    CO-OPS data inventory lists it.
    """

    # The time between two six-minute readings.
    step: ClassVar[timedelta] = timedelta(minutes=6)

    first: datetime
    """
    The instant of the stretch's first reading, to the minute in UTC.
    """

    last: datetime
    """
    The instant of the stretch's last reading, to the minute in UTC.
    """

    name: str
    """
    What the stretch holds, such as `Verified 6-Minute Water Level`.
    """

    @property
    def air(self) -> bool:
        """
        Reads whether the stretch holds air temperatures, which is what the
        Data API's `air_temperature` product answers with.
        """
        return self.name == "Air Temperature"

    @property
    def six_minute(self) -> bool:
        """
        Reads whether the stretch holds six-minute water levels, preliminary
        or verified, which is what the Data API's `water_level` product
        answers with.
        """
        return self.name.endswith("6-Minute Water Level")

    @property
    def verified(self) -> bool:
        """
        Reads whether NOAA has verified the readings the stretch holds.
        """
        return self.name.startswith("Verified")

    @field_validator("first", "last")
    @classmethod
    def in_utc(cls, given: datetime) -> datetime:
        """
        Reads each instant as UTC, which the inventory writes it in with
        no zone.
        """
        return given.replace(tzinfo=UTC)


class ErddapRecord(Fetched):
    """
    A record the NERACOOS ERDDAP answers with, which every reader of that
    server reaches at the one address below.
    """

    service: ClassVar[str] = "https://data.neracoos.org/erddap"

    @classmethod
    def frame(cls, header: str, url: str, **options: object) -> DataFrame:
        """
        Reads the comma-separated table `url` answers with through the
        session the calling thread holds, whose first line opens on
        `header`.

        Args:
            header: What the table's first line opens on.
            url: The address `erddapy` built for this query.
            options: Further arguments for `read_csv`, such as the rows to
                     skip beneath the header.

        Returns:
            That table as a frame.

        Raises:
            HTTPError: When the answer is not that table, as `headed` sets
                       out.
        """
        return read_csv(cls.headed(cls.answered(url), header), **options)

    @classmethod
    def tabledap(cls) -> ERDDAP:
        """
        Opens `erddapy`'s handle on the server's tabular datasets.

        Returns:
            That handle.
        """
        return ERDDAP(protocol="tabledap", server=cls.service)


class Positioned(Retrieved):
    """
    A record naming where its gauge sits.

    A subclass whose service spells the latitude and longitude pair
    differently redeclares both fields with its own aliases. What every
    subclass inherits is the order each pair in this package takes, which is
    longitude first.
    """

    # A thousandth of a degree, about 111 meters north to south and about 80
    # meters east to west at these latitudes, places two records at one gauge.
    tolerance: ClassVar[float] = 0.001

    latitude: float
    """
    Where the gauge sits in degrees north.
    """

    longitude: float
    """
    Where the gauge sits in degrees east.
    """

    @property
    def position(self) -> tuple[float, float]:
        """
        Orders this record's coordinates longitude first.

        Returns:
            The longitude and latitude, the order `always_xy=True` expects
            and the order every pair in this package takes.
        """
        return self.longitude, self.latitude


class UsgsFetched(Fetched):
    """
    A record the USGS Water Data API answers with, which every reader of its
    OGC API collections reaches beneath the one address below, sending the
    key `UsgsLogin.found` reads, where a source holds one.

    The API accepts a limited number of requests an hour from one caller,
    which a key raises, and refuses the rest with a 429 whose `Retry-After`
    names the seconds until the limit resets, which can run to an hour, so
    `refusals` leaves the 429 out and `answered` raises it at once, naming
    when the limit resets, as it raises the 403 rejecting a key at once,
    naming where the key came from. A request the API leaves unanswered past
    the timeout, cuts off partway, or drops is a refusal `refused` reads as
    one a later attempt may pass, as for every record, so it is sent again
    at the pace the host's refusals set.
    """

    # `gauged` is the parameter code USGS files gage height under, in feet.
    gauged   : ClassVar[str]            = "00065"
    refusals : ClassVar[frozenset[int]] = Fetched.refusals - {429}
    service  : ClassVar[str] = f"https://{UsgsLogin.host}/ogcapi/v1/collections"

    @classmethod
    def answered[T = Response](
        cls,
        url      : str,
        *,
        read     : Callable[[Response], T] = lambda response: response,
        **params : str
    ) -> T:
        """
        Requests `url` and reads its response through `read` as every record
        does.

        Raises:
            HTTPError: When the API refuses the request past its hourly
                       limit, naming the seconds until the limit resets, or
                       rejects the key sent, naming where it came from, or
                       still refuses the request once `patience` stops.
            RequestException: When `~/.netrc` holds a line the standard
                              library cannot read, so no key can be read.
        """
        try:
            return super().answered(url, read=read, **params)
        except NetrcParseError as error:
            raise RequestException(NetrcFile.unparsed(error)) from error
        except HTTPError as refused:
            answer = refused.response
            found  = UsgsLogin.found()
            saved  = f"`mise run {UsgsLogin.task}`"
            status = getattr(answer, "status_code", None)

            if status == HTTPStatus.FORBIDDEN and found:
                remedy = (
                    UsgsLogin.remedy(found[0]) or f", so run {saved} to save a new one"
                )

                raise HTTPError(
                    f"{answer.url} rejected the key {UsgsLogin.supplier(found[0])} "
                    f"supplies ({status} {answer.reason}){remedy}",
                    response = answer
                ) from refused

            if status != HTTPStatus.TOO_MANY_REQUESTS:
                raise

            reset = answer.headers.get("Retry-After", "an unstated number of")
            limit = (
                f"with the key {UsgsLogin.supplier(found[0])} supplies"
                if found else "without an API key"
            )
            raising = "" if found else (
                f", and a key saved through {saved} or set in {UsgsLogin.variables} "
                "raises it"
            )

            raise HTTPError(
                f"{answer.url} refused the request past the hourly limit on requests "
                f"{limit}, which resets in {reset} seconds{raising}",
                response = answer
            ) from refused

    @classmethod
    def fetched(cls, path: str, **params: str) -> Self:
        """
        Requests `path` beneath the API's address as every record does,
        asking for the GeoJSON response every reader of the API reads.
        """
        return super().fetched(path, f="json", **params)

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, as every record
        does, sending the key `UsgsLogin.found` reads on every request to
        the API's host over HTTPS, where a source holds one.

        Args:
            thread: The number `threading.get_ident` gives the thread.

        Raises:
            NetrcParseError: When `~/.netrc` holds a line the standard
                             library cannot read.
        """
        session = Fetched.opened.__wrapped__(thread)

        if found := UsgsLogin.found():
            UsgsLogin.mounted(found[1], session)

        return session


class CoopsInventory(CoopsFetched):
    """
    Every stretch of readings one NOAA station holds, as the CO-OPS Water
    Level/Met Data Inventory lists them, naming the first and the last
    reading of each unbroken stretch.
    """

    service: ClassVar[str] = (
        "https://opendap.co-ops.nos.noaa.gov/axis/webservices/datainventory"
    )

    stretches: list[CoopsStretch]
    """
    Every stretch the inventory lists, one for each `parameter` element.
    """

    @property
    def newest(self) -> datetime | None:
        """
        Finds the instant of the newest verified six-minute reading the
        inventory lists, or `None` where it lists none.
        """
        return max(
            (
                stretch.last
                for stretch in self.stretches
                if stretch.six_minute and stretch.verified
            ),
            default = None
        )

    @classmethod
    def from_station(cls, identifier: str) -> Self:
        """
        Asks the inventory for the station NOAA files under `identifier`,
        asking again as `patience` sets out where it answers with an
        envelope listing no stretch, which the inventory sometimes does for
        a station holding many.

        Returns:
            The record its XML answer holds.

        Raises:
            HTTPError: When the answer is not XML, or its envelope still
                       lists no stretch on the last attempt, as `payload`
                       sets out.
        """
        return cls.answered(
            f"{cls.service}/response.jsp",
            format    = "xml",
            read      = lambda response: cls.model_validate(cls.payload(response)),
            stationId = identifier
        )

    def months(self, after: datetime | None, *, air: bool = False) -> list[datetime]:
        """
        Lists the calendar months a stretch of six-minute water levels
        reaches into, or under `air` a stretch of air temperatures, counting
        only the part of each stretch after `after` where it is given.

        Returns:
            The first instant of each such month in UTC, in order.
        """
        return (
            DataFrame(
                [
                    {"first": stretch.first, "last": stretch.last}
                    for stretch in self.stretches
                    if (stretch.air if air else stretch.six_minute)
                    and (after is None or stretch.last > after)
                ],
                schema = {"first": Instant, "last": Instant}
            )
            .select(
                datetime_ranges(
                    (
                        col("first").clip(after and after + CoopsStretch.step)
                                    .dt.truncate("1mo")
                    ),
                    "last",
                    "1mo"
                )
            )
            .explode("first", empty_as_null=False)
            .to_series()
            .unique()
            .sort()
            .to_list()
        )

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the attributes of every `parameter` element the SOAP envelope
        carries, whatever namespace the envelope gives it.

        Returns:
            Those attributes as the `stretches` field reads them.

        Raises:
            HTTPError: When the answer is not XML, or lists no stretch of
                       any kind, naming the address that answered.
        """
        try:
            envelope = fromstring(response.content)
        except ParseError as unreadable:
            raise HTTPError(
                f"{response.url} answered no XML: {unreadable}",
                response = response
            ) from unreadable

        stretches = [element.attrib for element in envelope.iterfind(".//{*}parameter")]

        if not stretches:
            raise Unlisted(
                f"{response.url} lists no stretch of readings",
                response = response
            )

        return {"stretches": stretches}

    @classmethod
    def refused(cls, error: BaseException) -> bool:
        """
        Reads whether `error` is a refusal a later attempt may pass, as
        every CO-OPS record does, or the envelope listing no stretch.
        """
        return super().refused(error) or isinstance(error, Unlisted)


class CoopsLevels(CoopsFetched):
    """
    The water levels NOAA's CO-OPS Data API answers with, as the CSV each of
    its products writes.
    """

    # The Data API answers a query no reading matches with a 200 holding its CSV
    # header and then `nothing`.
    nothing: ClassVar[str] = "No data was found"
    service: ClassVar[str] = "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter"

    @classmethod
    def table(cls, header: str, **params: str) -> StringIO | None:
        """
        Asks the Data API for the CSV table `params` describe, whose first
        line opens on `header`.

        Returns:
            The table, or `None` where no reading matches.

        Raises:
            HTTPError: When the Data API refuses the query, as `answered`
                       sets out, or answers with a line other than the table
                       or the one saying it found no reading.
        """
        answer = cls.answered(cls.service, **params)

        if cls.nothing in answer.text:
            return None

        return cls.headed(answer, header)


class CoopsRecord(CoopsFetched):
    """
    A record the NOAA CO-OPS metadata API answers with, which every reader
    of that service reaches at the one address below.
    """

    moving  : ClassVar[frozenset[str]] = frozenset({"self", "stormsurge"})
    service : ClassVar[str] = "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi"


class CoopsSheet(CoopsFetched):
    """
    The height of each bench mark of a NOAA station above
    the station's tidal datums, as the bench mark sheet
    CO-OPS publishes for the station sets them out, the sheet
    https://tidesandcurrents.noaa.gov/benchmarks.html shows, whose table the
    metadata API does not serve.

    The sheet lists NAVD 88 among the station's datums only where two or
    more of its marks carry a height on NAVD 88. VDatum's estimation of
    its uncertainties gives the tidal datums of the Gulf of Maine's tide
    stations a standard deviation of 1.6 cm in its Table 3, which each
    height above one carries.
    """

    # `uncertainty` is that standard deviation in meters.
    service     : ClassVar[str]   = "https://tidesandcurrents.noaa.gov/benchmarks"
    uncertainty : ClassVar[float] = 0.016

    heights: frozendict[str, frozendict[Datum, float]]
    """
    The height in meters of each mark above each datum the sheet's table
    lists, keyed by the stamping or the designation the table names the mark
    by.
    """

    @classmethod
    def from_station(cls, identifier: str) -> Self:
        """
        Asks CO-OPS for the bench mark sheet of the station `identifier`
        names.

        Returns:
            The record holding the heights the sheet's table sets out.
        """
        return cls.fetched(f"/{identifier}.html")

    def height(self, named: str, *, datum: Datum) -> float | None:
        """
        Reads the height of the mark the table names `named` above `datum`.

        Returns:
            That height in meters, or `None` where the table lists no such
            mark or no such datum.
        """
        return self.heights.get(named, frozendict()).get(datum)

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the table beneath the sheet's `Stamping or Designation` header
        out of the text `turbohtml` reads from the sheet's HTML, the header
        naming each datum after those words, and each line up to the blank
        line closing the table naming one mark before its height above each
        datum.

        Returns:
            Those heights as the `heights` field reads them.

        Raises:
            HTTPError: When the sheet carries no such table, naming the
                       address that answered.
        """
        text           = parse(response.content).text
        _, found, rest = text.partition("Stamping or Designation")

        if not found:
            raise HTTPError(
                f"{response.url} carries no table of bench mark heights",
                response = response
            )

        header, _, lines = rest.partition("\n")
        datums           = [Datum.from_listed(name) for name in header.split()]
        rows             = lines.strip("\n").partition("\n\n")[0].splitlines()

        return {
            "heights": {
                mark.strip(): dict(zip(datums, map(float, heights), strict=True))
                for mark, *heights in (row.rsplit(maxsplit=len(datums)) for row in rows)
            }
        }


class ErddapDataset(Positioned):
    """
    One tide dataset as the NERACOOS ERDDAP's `allDatasets` table describes
    it.

    The state, the vendor, and the place name all come out of the dataset's
    own id and title, since the server publishes no separate field for any
    of them.
    """

    institution: str
    """
    The organization the server's listing names for the dataset, which the
    catalog records as the gauge's operator.
    """

    title: str
    """
    The dataset's title, from which the record reads the gauge's place name
    and, together with the id, its state.
    """

    identifier: str = Field(validation_alias="datasetID")
    """
    The dataset id the server files this gauge under, which the listing
    spells `datasetID`.
    """

    latitude: float = Field(validation_alias="minLatitude")
    """
    Where the gauge sits in degrees north, which the listing spells
    `minLatitude`.
    """

    longitude: float = Field(validation_alias="minLongitude")
    """
    Where the gauge sits in degrees east, which the listing spells
    `minLongitude`.
    """

    @property
    def anchor(self) -> bool:
        """
        Sorts this gauge by the vendor its dataset id names, as
        `Vendor.known` declares it.

        Returns:
            Whether an agency has already established this gauge's
            vertical reference.
        """
        return self.vendor.anchor

    @property
    def declared(self) -> bool:
        """
        Reads whether `Vendor.known` declares a vendor under the prefix the
        dataset id opens on.
        """
        return self.prefix in Vendor.known()

    @property
    def in_maine(self) -> bool:
        """
        Reads whether this gauge sits on the coast the project covers.

        Returns:
            Whether the dataset's id or title places it in Maine.
        """
        return self.state == "ME"

    @property
    def place(self) -> str:
        """
        Cuts the dataset's title at the vendor's name, which removes that
        name, the words after it such as `tide gauge`, and a trailing comma.

        Returns:
            The place the gauge sits.
        """
        return self.title.partition(f" {self.vendor.name}")[0].rstrip(",")

    @property
    def prefix(self) -> str:
        """
        Reads the prefix the dataset id opens on, lowercased, which is the
        key `Vendor.known` declares each vendor under.
        """
        return self.identifier.partition("_")[0].lower()

    @property
    def row(self) -> dict[str, object]:
        """
        Builds the row this dataset contributes to the catalog.

        Returns:
            That row, keyed by the column names the schema declares.
        """
        return {
            "anchor"    : self.anchor,
            "latitude"  : self.latitude,
            "longitude" : self.longitude,
            "name"      : self.place,
            "operator"  : self.institution,
            "source"    : NERACOOS,
            "station"   : self.identifier,
            "vendor"    : self.prefix
        }

    @property
    def state(self) -> str | None:
        """
        Reads the state out of the dataset's id and title together.

        Both fields are read because neither carries the state for every
        gauge, in that the Machias datasets name it only in the title and
        the Squamscott one names it only in the id.

        Returns:
            The two-letter postal code of the one state the two name
            between them, or `None` where they name no state at all or
            name different ones.
        """
        spelled = {
            "Maine"         : "ME",
            "Massachusetts" : "MA",
            "New Hampshire" : "NH",
            "Rhode Island"  : "RI"
        }
        joined = f"{self.identifier} {self.title}"
        tokens = (
            joined.replace("_", " ")
                  .replace(",", " ")
                  .split()
        )
        named = {
            code
            for name, code in spelled.items()
            if name in joined or code in tokens
        }

        return named.pop() if len(named) == 1 else None

    @property
    def usgs(self) -> bool:
        """
        Reads whether the dataset id names USGS as the gauge's operator,
        whose monitoring location the catalog then looks up.
        """
        return self.prefix == "usgs"

    @property
    def vendor(self) -> Vendor:
        """
        Finds the vendor the prefix of the dataset id names, which is the
        gauge's maker across the low-cost network and the operator of a
        gauge another network runs.

        Raises:
            KeyError: When `Vendor.known` declares no vendor under the
                      prefix.
        """
        return Vendor.known()[self.prefix]


class ErddapVariables(ErddapRecord):
    """
    The variables and attributes one ERDDAP dataset publishes, read from the
    information table the server keeps for it.

    The vertical datum a water level sits on and the codes a flag column
    holds are attributes of a variable rather than columns of any listing,
    so reading either takes one request per gauge.
    """

    columns: list[str] = Field(
        validation_alias = AliasPath("table", "columnNames")
    )
    """
    The column names of the information table, read from `table.columnNames`.
    """

    rows: list[list[str]] = Field(validation_alias=AliasPath("table", "rows"))
    """
    Every row of the information table, each a list of cells in the order
    `columns` gives.
    """

    @property
    def attributes(self) -> dict[str, dict[str, str]]:
        """
        Groups the information table's attributes by the variable each one
        describes, in the order the table lists the variables.

        Returns:
            Each variable's attributes keyed by name, with the dataset's own
            attributes under `NC_GLOBAL`.
        """
        return {
            variable: dict(pairs)
            for variable, pairs in DataFrame(
                self.rows,
                orient = "row",
                schema = self.columns
            )
            .filter(col("Row Type") == "attribute")
            .select("Variable Name", "Attribute Name", "Value")
            .rows_by_key("Variable Name")
            .items()
        }

    @property
    def datum(self) -> str | None:
        """
        Reads the vertical datum off the water level variable's own
        attributes.

        Returns:
            The datum the dataset names, or `None` where no variable
            carries a `datum` attribute, which is what the datasets
            mirroring a NOAA station do.
        """
        return next(
            (held["datum"] for held in self.attributes.values() if "datum" in held),
            None
        )

    @property
    def flags(self) -> dict[str, dict[int, str]]:
        """
        Pairs each code a flag column lists in its `flag_values` with the
        name its `flag_meanings` gives at the same place, the attribute pair
        the CF conventions define for a variable holding flags.

        Returns:
            Those pairs for every flag column the dataset publishes, keyed
            by the column, and none at all for a dataset publishing no flag
            column.
        """
        return {
            variable: dict(
                zip(
                    map(int, held["flag_values"].split(",")),
                    held["flag_meanings"].split()
                )
            )
            for variable, held in self.attributes.items()
            if "flag_values" in held
        }

    @property
    def on_navd88(self) -> bool:
        """
        Reads whether the dataset's water level sits on NAVD 88, which the
        ERDDAP names `NAVD88` in the `datum` attribute.

        Returns:
            Whether the datum the dataset names is NAVD 88.
        """
        return self.datum == Datum.NAVD.listed

    @property
    def series(self) -> list[str]:
        """
        Names the columns of a gauge's series to request of this dataset,
        meaning the time and the water surface elevation, which the request
        names even where the dataset does not, so the server refuses it,
        beside each QARTOD flag column the dataset publishes.

        Returns:
            Those names in sorted order, leaving out `station`, which the
            series takes from the station catalog rather than from the
            server.
        """
        return sorted(
            {"navd88_meters", "time"}
            | SeriesSchema.to_schema().columns.keys() & self.attributes.keys() - {KEY}
        )

    @classmethod
    def from_dataset(cls, identifier: str) -> Self:
        """
        Asks the ERDDAP for one dataset's information table.

        Returns:
            The table the server keeps for the dataset `identifier`
            names.
        """
        return cls.fetched(f"/info/{identifier}/index.json")

    @classmethod
    def settled(cls, response: Response) -> bytes:
        """
        Reads the information table without its `actual_range` rows,
        which move with each reading past a variable's extremes, or its
        `ancillary_variables` rows, whose words move between answers.

        Returns:
            The table as JSON, every other row as the server sent it.
        """
        answer = response.json()
        table  = answer["table"]
        named  = table["columnNames"].index("Attribute Name")

        return dumps(
            answer | {
                "table": table | {
                    "rows": [row for row in table["rows"] if row[named] not in {
                        "actual_range", "ancillary_variables"
                    }]
                }
            },
            indent = 2
        ).encode()


class UsgsLocation(UsgsFetched, Positioned):
    """
    One USGS monitoring location, as a feature of the API's
    `monitoring-locations` collection describes it, whose altitude is the
    gage datum a USGS gauge's gage height is measured above.
    """

    accuracy: float | None = Field(
        default          = None,
        validation_alias = AliasPath("properties", "altitude_accuracy")
    )
    """
    How far the altitude may be off in feet, which the collection documents
    as half the contour interval for an altitude read off a map.
    """

    altitude: float | None = Field(
        default          = None,
        validation_alias = AliasPath("properties", "altitude")
    )
    """
    The altitude of the location in feet above `vertical_datum`, which is
    empty where USGS records none.
    """

    identifier: str = Field(validation_alias="id")
    """
    The monitoring location id, the agency code and the site number joined
    by a hyphen, such as `USGS-01049505`.
    """

    latitude: float = Field(validation_alias=AliasPath("geometry", "coordinates", 1))
    """
    Where the location sits in degrees north, the second coordinate of the
    feature's point.
    """

    longitude: float = Field(validation_alias=AliasPath("geometry", "coordinates", 0))
    """
    Where the location sits in degrees east, the first coordinate of the
    feature's point.
    """

    method: str | None = Field(
        default          = None,
        validation_alias = AliasPath("properties", "altitude_method_name")
    )
    """
    How USGS set the altitude, such as
    `Interpolated from Digital Elevation Model`.
    """

    site_type: str = Field(validation_alias=AliasPath("properties", "site_type"))
    """
    The hydrologic setting the collection names for the location, such as
    `Tidal stream` or `Estuary`.
    """

    vertical_datum: str | None = Field(
        default          = None,
        validation_alias = AliasPath("properties", "vertical_datum")
    )
    """
    The datum the altitude is referenced to, which the collection spells
    `NAVD88` for NAVD 88.
    """

    @property
    def on_navd88(self) -> bool:
        """
        Reads whether the altitude is referenced to NAVD 88.
        """
        return self.vertical_datum == Datum.NAVD.listed

    @property
    def row(self) -> dict[str, object]:
        """
        Builds the columns the location fills in its gauge's catalog row,
        its id as `usgs_id` beside the NAVD 88 offset `tie` carries.
        """
        return self.tie.row | {"usgs_id": self.identifier}

    @property
    def surveyed(self) -> bool:
        """
        Reads whether a survey set the altitude, which it did not where USGS
        interpolated the altitude from a map or an elevation model and names
        the method for that.
        """
        return self.method is not None and not self.method.startswith("Interpolated")

    @property
    def tidal(self) -> bool:
        """
        Reads whether the location sits on a tidal stream or an estuary,
        where a tide gauge reads the water.
        """
        return self.site_type in {"Estuary", "Tidal stream"}

    @property
    def tie(self) -> Tie:
        """
        Carries the altitude of the location's gage datum as its NAVD 88
        offset where no survey set it, at the accuracy USGS states for it,
        each converted from feet through `FOOT`.

        Returns:
            That one offset, or none where a survey set the altitude, or
            where USGS records no altitude on NAVD 88 or no accuracy for it.
        """
        if (
            self.surveyed
            or not self.on_navd88
            or self.altitude is None
            or self.accuracy is None
        ):
            return Tie()

        return Tie(
            agency = Offset(
                meters        = self.altitude * FOOT,
                route         = Route.AGENCY,
                uncertainty_m = self.accuracy * FOOT
            )
        )

    @classmethod
    def from_identifier(cls, identifier: str) -> Self:
        """
        Asks the API for the monitoring location `identifier` names.

        Returns:
            The record its feature holds.
        """
        return cls.fetched(f"/monitoring-locations/items/{identifier}")


class UsgsPage(UsgsFetched):
    """
    One page of the gage heights the API's `continuous` collection answers
    a query with, beside the address of the next page, where the query holds
    more readings than one page carries.
    """

    # `limit` sets the most readings the collection answers with on one page.
    asked: ClassVar[dict[str, str]] = {
        "f"              : "json",
        "limit"          : "50000",
        "parameter_code" : UsgsFetched.gauged,
        "properties"     : "approval_status,last_modified,qualifier,time,value",
        "skipGeometry"   : "true"
    }

    following: str | None = Field(default=None, validation_alias="links")
    """
    The address of the next page, which the page's `links` name under the
    relation `next`, and which is empty on the last page.
    """

    readings: list[dict[str, str | list[str] | None]] = Field(
        validation_alias = "features"
    )
    """
    The properties of every reading the page carries, one for each of the
    page's `features`.
    """

    @property
    def frame(self) -> DataFrame:
        """
        Reads the page's readings as a table, `time` and `last_modified`
        as instants in UTC, `value` as `gage_feet`, `approval_status`
        as `verified`, true where USGS has approved the reading, and the
        `qualifier` codes as `usgs_qualifiers`.
        """
        return DataFrame(
            self.readings,
            schema = {
                "approval_status" : String,
                "last_modified"   : String,
                "qualifier"       : List(String),
                "time"            : String,
                "value"           : String
            }
        ).select(
            gage_feet       = col("value").cast(Float64),
            last_modified   = col("last_modified").str.to_datetime(time_zone="UTC"),
            time            = col("time").str.to_datetime(time_zone="UTC"),
            usgs_qualifiers = "qualifier",
            verified        = col("approval_status") == "Approved"
        )

    @classmethod
    def collected(cls, **query: str) -> DataFrame:
        """
        Asks the collection for every gage height `query` matches, beside
        the parameters every query shares, one page after another.

        Returns:
            The readings of every page, as `frame` reads them, in the order
            the pages arrived.
        """
        url, params = f"{cls.service}/continuous/items", cls.asked | query
        pages       = []

        while url:
            page = cls.model_validate(cls.payload(cls.answered(url, **params)))
            pages.append(page.frame)
            url, params = page.following, {}

        return concat(pages)

    @field_validator("following", mode="before")
    @classmethod
    def linked(cls, links: list[dict[str, str]]) -> str | None:
        """
        Picks the address `links` name under the relation `next`.
        """
        return next((link["href"] for link in links if link["rel"] == "next"), None)

    @field_validator("readings", mode="before")
    @classmethod
    def properties(cls, features: list[dict[str, object]]) -> list[object]:
        """
        Reads the properties out of each feature, which carry the reading.
        """
        return [feature["properties"] for feature in features]


class UsgsTimeSeries(UsgsFetched):
    """
    The gage heights one USGS monitoring location records at its own
    interval, as the API's `time-series-metadata` collection describes
    the series whose statistic is `00011`, the code USGS gives a series of
    individual points.
    """

    begin: AwareDatetime | None = Field(
        default          = None,
        validation_alias = AliasPath("features", 0, "properties", "begin")
    )
    """
    The instant of the series' first reading, which is empty where the
    location records no such series.
    """

    @classmethod
    def from_location(cls, identifier: str) -> Self:
        """
        Asks the collection for the gage height series of the location
        `identifier` names.

        Returns:
            The record the collection's first feature holds.
        """
        return cls.fetched(
            "/time-series-metadata/items",
            monitoring_location_id = identifier,
            parameter_code         = cls.gauged,
            skipGeometry           = "true",
            statistic_id           = "00011"
        )


class CoopsHarmonics(CoopsRecord):
    """
    The harmonic constituents the CO-OPS metadata API publishes for one NOAA
    station, from the analysis NOAA's comment on each one names, such as a
    vector average of five yearly analyses.
    """

    units: Literal["meters"]
    """
    The unit every amplitude is given in, which the request sets to meters.
    """

    constituents: list[CoopsConstituent] = Field(
        validation_alias = "HarmonicConstituents"
    )
    """
    Every constituent the listing names, which it spells
    `HarmonicConstituents`.
    """

    @property
    def years(self) -> list[int]:
        """
        Reads the calendar years NOAA's analysis spans from the first range
        of years, such as `2015-2019`, that the comment on M2 names.

        Returns:
            Each year of that range, both ends included, or an empty list
            where the comment names none.
        """
        comment = next(
            (each.comments for each in self.constituents if each.name == "M2"),
            ""
        )

        if found := search(r"(\d{4})\s*-\s*(\d{4})", comment):
            return list(range(int(found[1]), int(found[2]) + 1))

        return []

    @classmethod
    def from_station(cls, identifier: str) -> Self:
        """
        Asks CO-OPS for the harmonic constituents of the station
        `identifier` names, with every amplitude in meters.

        Returns:
            The record holding the station's constituents.
        """
        return cls.fetched(f"/stations/{identifier}/harcon.json", units="metric")


class CoopsRoster(CoopsRecord):
    """
    The CO-OPS listing of every water level station NOAA still operates.
    """

    stations: list[CoopsEntry]
    """
    Every water level station the listing returned, with one entry for each.
    """

    @property
    def maine(self) -> list[str]:
        """
        Picks the Maine stations out of the listing.

        Returns:
            The identifier of every Maine station the listing reports, in
            ascending order.
        """
        return sorted(
            entry.identifier for entry in self.stations if entry.state == "ME"
        )

    @classmethod
    def from_service(cls) -> Self:
        """
        Asks CO-OPS for its water level stations.

        Returns:
            The listing of every station NOAA still operates.
        """
        return cls.fetched("/stations.json", type="waterlevels")


class CoopsSensors(CoopsRecord):
    """
    The sensors the CO-OPS metadata API lists for one station, which it
    answers as null at a station it lists none for.
    """

    sensors: list[CoopsSensor] | None
    """
    Every sensor the listing names, of any kind, enabled or not.
    """

    @property
    def water_level(self) -> str | None:
        """
        Picks the word `COOPS_SENSORS` holds for the station's water level
        instrument, reading only the enabled sensors.

        Returns:
            That word, or `None` where the listing names no such instrument
            or more than one.
        """
        words = {
            COOPS_SENSORS[sensor.name]
            for sensor in self.sensors or []
            if sensor.enabled and sensor.name in COOPS_SENSORS
        }

        return words.pop() if len(words) == 1 else None

    @classmethod
    def from_station(cls, identifier: str) -> Self:
        """
        Asks CO-OPS for the sensors of the station `identifier` names.

        Returns:
            The record holding the station's sensor listing.
        """
        return cls.fetched(f"/stations/{identifier}/sensors.json")


class CoopsStation(CoopsRecord, Positioned):
    """
    One NOAA station, read out of the `stations` list that wraps it and the
    bench marks, details, and datums blocks that `expand` folds into the
    same response.

    The bench marks, the removal date, and the datums carry no default, so
    a response fetched without those blocks raises rather than reading a
    station NOAA has removed as one it still operates or a station's bench
    marks or datums as none.
    """

    accepted: Accepted = Field(
        validation_alias = AliasPath("stations", 0, "datums", "accepted")
    )
    """
    The date CO-OPS accepted the station's datum heights, which stays empty
    where the datums block names none.
    """

    benchmarks: list[CoopsBenchmark] = Field(
        validation_alias = AliasPath("stations", 0, "benchmarks", "benchmarks")
    )
    """
    Every bench mark the metadata API lists for the station, read from the
    `benchmarks` list inside the response's `benchmarks` block.
    """

    datums: frozendict[str, float | None] = Field(
        validation_alias = AliasPath("stations", 0, "datums", "datums")
    )
    """
    The height of every datum the station's datum table lists above the
    station datum, keyed by its name, such as `MLLW` or `NAVD88`, read from
    the `datums` list inside the response's `datums` block.
    """

    epoch: str = Field(validation_alias=AliasPath("stations", 0, "datums", "epoch"))
    """
    The years the station's tidal datums average over, such as `1983-2001`.
    """

    identifier: str = Field(validation_alias=AliasPath("stations", 0, "id"))
    """
    The station id NOAA files this gauge under, read from the first entry of
    the response's `stations` list.
    """

    latitude: float = Field(validation_alias=AliasPath("stations", 0, "lat"))
    """
    Where the station sits in degrees north, which the response spells `lat`.
    """

    longitude: float = Field(validation_alias=AliasPath("stations", 0, "lng"))
    """
    Where the station sits in degrees east, which the response spells `lng`.
    """

    name: str = Field(validation_alias=AliasPath("stations", 0, "name"))
    """
    The place the station sits, as NOAA names it.
    """

    retired: Retired = Field(
        validation_alias = AliasPath("stations", 0, "details", "removed")
    )
    """
    The date NOAA removed the station, which stays empty while it operates.
    """

    units: Literal["meters"] = Field(
        validation_alias = AliasPath("stations", 0, "datums", "units")
    )
    """
    The unit the datums block gives every height in, which the request sets
    to meters.
    """

    @property
    def datum(self) -> Datum:
        """
        Picks the datum the station's series is read on, which is NAVD 88
        wherever the datum table lists it and mean lower low water, the
        nautical chart datum, otherwise.
        """
        return Datum.NAVD if Datum.NAVD.listed in self.datums else Datum.MLLW

    @property
    def key(self) -> str:
        """
        Builds the key the catalog files this station under.

        A station NOAA still operates takes the `NWLON_<id>` dataset the
        NERACOOS ERDDAP carries for it. A station NOAA has removed takes its
        bare station id instead, because that server carries no dataset for
        a station it no longer receives.

        Returns:
            Whichever of those two keys this station takes.
        """
        return self.identifier if self.retired else f"NWLON_{self.identifier}"

    @property
    def pids(self) -> list[str]:
        """
        Lists the PID of each mark the station's published bench mark sheet
        sets out that NGS files a datasheet under.
        """
        return [mark.pid for mark in self.benchmarks if mark.published and mark.pid]

    @property
    def row(self) -> dict[str, object]:
        """
        Builds the row this station contributes to the catalog.

        Returns:
            That row, with the removal date written as a plain date, beside
            the offsets `tie` measures.
        """
        return self.tie.row | {
            "anchor"         : True,
            "coops_id"       : self.identifier,
            "datum"          : self.datum,
            "datum_accepted" : self.accepted.isoformat() if self.accepted else None,
            "datum_epoch"    : self.epoch or None,
            "latitude"       : self.latitude,
            "longitude"      : self.longitude,
            "mllw_stnd_m"    : self.datums.get(Datum.MLLW.listed),
            "name"           : self.name,
            "navd88_stnd_m"  : self.datums.get(Datum.NAVD.listed),
            "operator"       : "NOAA CO-OPS",
            "retired"        : self.retired.isoformat() if self.retired else None,
            "source"         : COOPS,
            "station"        : self.key
        }

    @cached_property
    def tie(self) -> Tie:
        """
        Measures the NAVD 88 offset of a station whose datum table lists no
        NAVD 88, sending at once the requests for its bench mark sheet, for
        the NGS datasheet of each published mark it lists a PID for, and for
        the offset VDatum gives at the station on its datum.

        Each such mark the sheet gives a height above the station's datum
        for, whose datasheet carries a height on NAVD 88 that NGS gives a
        tolerance for, gives an offset as `Offset.from_mark` measures it, at
        the uncertainty `CoopsSheet.uncertainty` gives the sheet's height.

        Returns:
            The offset each such mark gives beside VDatum's, where its grids
            reach the station, and none where the datum table lists NAVD 88.
        """
        if self.datum is Datum.NAVD:
            return Tie()

        sheet, marks, conversion = Fetched.sent(
            [
                partial(CoopsSheet.from_station, self.identifier),
                partial(NgsMarks.from_pids, self.pids),
                partial(
                    VdatumConversion.from_datum,
                    self.datum,
                    latitude  = self.latitude,
                    longitude = self.longitude
                )
            ],
            call
        )
        tolerated = marks.tolerated

        return Tie(
            marks = [
                Offset.from_mark(
                    tolerated[mark.pid],
                    height        = height,
                    uncertainty_m = sheet.uncertainty
                )
                for mark in self.benchmarks
                if mark.pid in tolerated
                and (height := sheet.height(mark.named, datum=self.datum)) is not None
            ],
            vdatum = Offset.from_conversion(conversion)
        )

    @property
    def unreached(self) -> bool:
        """
        Reads whether the station's datum table lists no NAVD 88 and no
        route reached an offset for it, as `tie` measures it.
        """
        return self.datum is not Datum.NAVD and self.tie.chosen is None

    @classmethod
    def from_identifier(cls, identifier: str) -> Self:
        """
        Asks CO-OPS for one station, requesting its bench marks, the dates
        that bracket its series, and its datum table in the same response,
        with every height in meters.

        Returns:
            The station NOAA publishes under `identifier`.
        """
        return cls.fetched(
            f"/stations/{identifier}.json",
            expand = "benchmarks,details,datums",
            units  = "metric"
        )

    @field_validator("datums", mode="before")
    @classmethod
    def heights(cls, table: list[dict[str, object]]) -> dict[object, object]:
        """
        Pairs each datum the table lists with its height, which every entry
        of the table carries as `value` beside the datum's name and its
        description.
        """
        return {datum["name"]: datum["value"] for datum in table}


class ErddapCatalog(ErddapRecord):
    """
    Every dataset the NERACOOS ERDDAP publishes a water level for, read from
    `allDatasets`, the table the server keeps about its own holdings.

    This one reads its two tables through the session the calling thread
    holds, as every record does, building each address with `erddapy`, so
    the whole catalog reaches every service under one retry policy.
    """

    datasets: list[ErddapDataset]
    """
    Every dataset the `allDatasets` table returned, with one entry for each.
    """

    @property
    def maine(self) -> list[ErddapDataset]:
        """
        Narrows the listing to the coast the project covers.

        Returns:
            Every dataset whose id or title places its gauge in Maine.
        """
        return [dataset for dataset in self.datasets if dataset.in_maine]

    @classmethod
    def from_service(cls) -> Self:
        """
        Searches the server for every dataset publishing a water level,
        whoever makes or operates the gauge.

        The search names the CF standard name every water level on this
        server carries, so a gauge from any maker or operator that publishes
        one is found rather than filtered out before anything reads it. A
        second query then reads each one's title, operator, and position
        out of `allDatasets`, naming one column per field `ErddapDataset`
        declares and taking each column's name from that field's alias.

        Returns:
            The catalog holding one record per dataset found.
        """
        server  = cls.tabledap()
        heights = cls.frame(
            "griddap,",
            server.get_search_url(
                response      = "csv",
                standard_name = "sea_surface_height_above_geopotential_datum"
            )
        )
        server.dataset_id = "allDatasets"
        server.variables  = [
            str(field.validation_alias or name)
            for name, field in ErddapDataset.model_fields.items()
        ]
        # Line 2 of the `csv` response carries each column's units.
        listing = cls.frame(
            ",".join(server.variables),
            server.get_download_url(response="csv"),
            skip_rows_after_header = 1
        )

        return cls(
            datasets = listing.filter(
                col("datasetID").is_in(heights["Dataset ID"])
            ).to_dicts()
        )


class UsgsLocations(UsgsFetched):
    """
    The USGS monitoring locations inside one box, as features of the API's
    `monitoring-locations` collection.
    """

    moving: ClassVar[frozenset[str]] = frozenset({"timeStamp"})

    locations: list[UsgsLocation] = Field(validation_alias="features")
    """
    Every location the box holds, which the collection lists as `features`.
    """

    @property
    def matched(self) -> UsgsLocation | None:
        """
        Picks the one location on a tidal stream or an estuary the box
        holds, or `None` where it holds none or several.
        """
        return tidal[0] if len(tidal := self.tidal) == 1 else None

    @property
    def tidal(self) -> list[UsgsLocation]:
        """
        Narrows the box to the locations on a tidal stream or an estuary.
        """
        return [location for location in self.locations if location.tidal]

    @classmethod
    def from_position(cls, position: tuple[float, float]) -> Self:
        """
        Asks the API for every location within a thousandth of a degree of
        `position`, given longitude first.

        Returns:
            The record the box's features hold.
        """
        longitude, latitude = position

        return cls.fetched(
            "/monitoring-locations/items",
            bbox = ",".join(
                f"{edge:.6f}"
                for edge in (
                    longitude - Positioned.tolerance,
                    latitude  - Positioned.tolerance,
                    longitude + Positioned.tolerance,
                    latitude  + Positioned.tolerance
                )
            )
        )

