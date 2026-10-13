"""
Holds one typed record per response the station catalog reads, covering
the dataset listing the NERACOOS ERDDAP publishes about its own holdings,
the station listing and the single-station response the NOAA CO-OPS
metadata API returns, and the page the Hohonu dashboard renders for a
gauge. Each record carries the request that returns it and reads the values
the catalog stores out of its own fields through a property. `tidemark
catalog` and the `data:catalog` task make those requests when they rebuild
`stations.parquet`.
"""

from datetime           import date
from erddapy            import ERDDAP
from functools          import cache
from importlib.metadata import metadata
from io                 import StringIO
from polars             import DataFrame, col, read_csv
from pydantic           import AliasPath, BaseModel, BeforeValidator, Field
from pydantic_core      import from_json
from requests           import Response, Session
from requests.adapters  import HTTPAdapter, Retry
from threading          import get_ident
from typing             import Annotated, ClassVar, Self

from tidemark.gauges.frames  import COOPS, KEY, NERACOOS, SeriesSchema
from tidemark.gauges.vendors import Vendor

# The CO-OPS metadata API writes an absent removal date as an empty string.
Retired = Annotated[date | None, BeforeValidator(lambda given: given or None)]


class Retrieved(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    The options every record read out of a service's response shares,
    passing over any field the service adds beyond the record's own and
    holding each value as the service gave it.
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


class Fetched(Retrieved):
    """
    A record that one request to a public service returns.

    Every record below reaches its service the same way, so the request
    lives here once. A subclass names the address it starts from, or
    inherits it from an intermediate base holding the one address a whole
    service answers at, and names how to read the values out of the response
    where they do not arrive as plain JSON. A subclass whose service needs a
    session of another kind declares its own `opened`.

    A response the service refuses raises `HTTPError`, or `RetryError` once
    the session's retries of it run out, before any field is read.

    `retries` retries a request the service never answered, one it answered
    with a server error, and one it refused with a 429 as too many requests
    from one address, waiting as long as the service's `Retry-After` header
    asks or else longer between attempts each time. It never retries any
    other refusal, which no number of attempts changes.
    """

    retries: ClassVar[Retry] = Retry(
        backoff_factor   = 0.5,
        status_forcelist = (429, 500, 502, 503, 504),
        total            = 3
    )
    service: ClassVar[str]

    @classmethod
    def answered(cls, url: str, **params: str) -> Response:
        """
        Requests `url` through the session every record shares, with
        `params` as the query.

        The request carries a timeout, because a request without one can
        hang a rebuild indefinitely.

        Returns:
            The response the service answered with.

        Raises:
            HTTPError  : When the service answers with an error status the
                         session does not retry, so a refused request names
                         the address and the status rather than failing
                         later on an unreadable body.
            RetryError : When the service still answers a status the session
                         retries once its last retry has run.
        """
        response = cls.connection().get(url, params=params, timeout=60)
        response.raise_for_status()

        return response

    @classmethod
    def connection(cls) -> Session:
        """
        Finds the session the calling thread's requests go through, one for
        each thread, which every request that thread sends shares.

        Returns:
            The session the record's `opened` builds for this thread.
        """
        return cls.opened(get_ident())

    @classmethod
    def fetched(cls, path: str, **params: str) -> Self:
        """
        Requests `path` beneath the service's address with `params` as the
        query.

        Returns:
            The record read from the response.
        """
        return cls.model_validate(
            cls.payload(cls.answered(f"{cls.service}{path}", **params))
        )

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, held open for
        every request that thread sends.

        Every request through it names this project in its `User-Agent` by
        the `Repository` address the installed package's metadata carries
        from `[project.urls]`, which the Hohonu dashboard needs, since it
        refuses the one a bare Python client sends, and every request is
        retried as `retries` declares.

        Args:
            thread: The number `threading.get_ident` gives the thread.

        Returns:
            That session, built once for each thread identity, which
            Python may give a new thread once another has exited.
        """
        session = Session()
        session.headers["User-Agent"] = "tidemark (+{Repository})".format_map(
            dict(url.split(", ") for url in metadata("tidemark").get_all("Project-URL"))
        )

        for protocol in ("http://", "https://"):
            session.mount(protocol, HTTPAdapter(max_retries=Fetched.retries))

        return session

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the values that fill the record's fields.

        Returns:
            The JSON the response carries, which is what most services
            answer with.
        """
        return response.json()


class HohonuSensor(Retrieved):
    """
    One water level sensor the Hohonu dashboard lists against a gauge.
    """

    sensor_type: str
    """
    How this sensor measures the water, in the dashboard's own wording.
    """


class Positioned(Retrieved):
    """
    A record naming where its gauge sits.

    A subclass whose service spells the latitude and longitude pair
    differently redeclares both fields with its own aliases. What every
    subclass inherits is the order each pair in this package takes, which is
    longitude first.
    """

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

    def apart_from(self, other: Positioned) -> float:
        """
        Measures how far `other` sits from this record.

        Returns:
            The larger of the difference in latitude and the difference in
            longitude, in degrees.
        """
        return max(
            abs(mine - given) for mine, given in zip(self.position, other.position)
        )


class CoopsRecord(Fetched):
    """
    A record the NOAA CO-OPS metadata API answers with, which every reader
    of that service reaches at the one address below.
    """

    service: ClassVar[str] = "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi"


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


class ErddapRecord(Fetched):
    """
    A record the NERACOOS ERDDAP answers with, which every reader of that
    server reaches at the one address below.
    """

    service: ClassVar[str] = "https://data.neracoos.org/erddap"

    @classmethod
    def tabledap(cls) -> ERDDAP:
        """
        Opens `erddapy`'s handle on the server's tabular datasets.

        Returns:
            That handle.
        """
        return ERDDAP(protocol="tabledap", server=cls.service)


class HohonuStation(Fetched, Positioned):
    """
    One gauge's sensors and position as the Hohonu dashboard holds them,
    which is the only public source naming whether a gauge measures by
    ultrasound or by radar.
    """

    service: ClassVar[str] = "https://dashboard.hohonu.io/station"

    sensors: list[HohonuSensor] = Field(validation_alias="installation_sensors")
    """
    Every sensor installed at the gauge, which the page data spells
    `installation_sensors`.
    """

    @property
    def sensed(self) -> str | None:
        """
        Reads the sensing technology off the first sensor the page lists.

        Returns:
            That technology lowercased, or `None` where the page lists no
            sensor at all.
        """
        return self.sensors[0].sensor_type.lower() if self.sensors else None

    @classmethod
    def from_station(cls, station: str) -> Self:
        """
        Asks the dashboard for one gauge's page, where `station` is named as
        `hohonu-<number>`.

        Returns:
            The record that page renders.
        """
        return cls.fetched(f"/{station}/x")

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the `station` block under `props.pageProps` in the page's
        `__NEXT_DATA__` element, which is where Next.js writes the data
        behind every page it renders.

        Returns:
            The values that block carries, in place of the JSON body every
            other service answers with.

        Raises:
            ValueError: When the page carries no such element, naming the
                        address rather than failing later on an empty body.
        """
        embedded = response.text.partition('__NEXT_DATA__" type="application/json">')[2]

        if not embedded:
            raise ValueError(f"{response.url} carries no __NEXT_DATA__ element")

        return from_json(
            embedded.partition("</script>")[0]
        )["props"]["pageProps"]["station"]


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


class CoopsStation(CoopsRecord, Positioned):
    """
    One NOAA station, read out of the `stations` list that wraps it and the
    details block that `expand` folds into the same response.

    The removal date carries no default, so a response fetched without that
    block raises rather than reading a station NOAA has removed as one it
    still operates.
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
    def row(self) -> dict[str, object]:
        """
        Builds the row this station contributes to the catalog.

        Returns:
            That row, with the removal date written as a plain date.
        """
        return {
            "anchor"    : True,
            "coops_id"  : self.identifier,
            "latitude"  : self.latitude,
            "longitude" : self.longitude,
            "name"      : self.name,
            "operator"  : "NOAA CO-OPS",
            "retired"   : self.retired.isoformat() if self.retired else None,
            "source"    : COOPS,
            "station"   : self.key
        }

    @classmethod
    def from_identifier(cls, identifier: str) -> Self:
        """
        Asks CO-OPS for one station, requesting the dates that bracket its
        series in the same response.

        Returns:
            The station NOAA publishes under `identifier`.
        """
        return cls.fetched(f"/stations/{identifier}.json", expand="details")


class ErddapCatalog(ErddapRecord):
    """
    Every dataset the NERACOOS ERDDAP publishes a water level for, read from
    `allDatasets`, the table the server keeps about its own holdings.

    This one reads its two tables through the session every record shares,
    building each address with `erddapy`, so the whole catalog reaches every
    service over one connection under one retry policy.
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
    def frame(cls, url: str, **options: object) -> DataFrame:
        """
        Reads the comma-separated table `url` answers with through the
        session every record shares.

        Args:
            url     : The address `erddapy` built for this query.
            options : Further arguments for `read_csv`, such as the rows to
                      skip beneath the header.

        Returns:
            That table as a frame.
        """
        return read_csv(StringIO(cls.answered(url).text), **options)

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
            server.get_download_url(response="csv"),
            skip_rows_after_header = 1
        )

        return cls(
            datasets = listing.filter(
                col("datasetID").is_in(heights["Dataset ID"])
            ).to_dicts()
        )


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
        return self.datum == "NAVD88"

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


