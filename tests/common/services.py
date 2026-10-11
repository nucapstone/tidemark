"""
Holds the responses the station catalog's services, the gauge fetch's
services, Earthdata's token request, and AVISO's THREDDS server answer with,
so a test exercises the real request path offline and a malformed answer is
as easy to pose as a well-formed one.

Each builder returns what `requests` would hand back, meaning an object
carrying `content`, `ok`, `reason`, `status_code`, `text`, `json`, `url`,
and `raise_for_status`, so a test patches the session rather than the record
and the code under test runs unchanged.
"""

from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses     import dataclass, field
from datetime        import UTC, datetime, timedelta
from io              import BytesIO
from json            import dumps
from polars          import DataFrame, Float64, Int32, col
from requests        import HTTPError
from types           import MappingProxyType
from typing          import Self

from tidemark.gauges.schemas import ErddapDataset

type Answering    = Callable[..., Recorded]
type CoopsReading = tuple[str, float | None, str]

# `HOURLY`, `PRELIMINARY`, and `VERIFIED` name three kinds of stretch the
# CO-OPS data inventory lists, the last two holding six-minute water levels.
HOURLY      = "Verified Hourly Height Water Level"
PRELIMINARY = "Preliminary 6-Minute Water Level"
VERIFIED    = "Verified 6-Minute Water Level"


@dataclass
class Answered:
    """
    One response a patched session returns, standing in for what `requests`
    hands back.
    """

    body        : object         = None
    content     : bytes          = b""
    headers     : dict[str, str] = field(default_factory=dict)
    reason      : str            = "OK"
    status_code : int            = 200
    text        : str            = ""
    url         : str            = "https://service.test/asked"

    @property
    def ok(self) -> bool:
        """
        Reads whether the status names success, the way `requests` does.
        """
        return self.status_code < 400

    def json(self) -> object:
        """
        Reads the body as the record's own parser would.

        Returns:
            What the service answered with.
        """
        return self.body

    def raise_for_status(self):
        """
        Raises when the status names an error, the way `requests` does.
        """
        if self.status_code >= 400:
            raise HTTPError(f"{self.status_code} for {self.url}", response=self)


@dataclass
class Admissions:
    """
    Stands in for the limiter every request to NOAA's CO-OPS Data API and
    data inventory waits on, admitting each request at once and recording
    the name each one waited under.
    """

    acquired: list[str] = field(default_factory=list)

    def try_acquire(self, name: str) -> bool:
        """
        Records the request in place of making it wait.

        Returns:
            Whether the request was admitted, which it always is.
        """
        self.acquired.append(name)

        return True


@dataclass
class Recorded:
    """
    A session that answers each request with the next response it was given
    and records every call, so a test asserts the address, the query, and
    the timeout the code sent.
    """

    answers : Iterator[Answered]
    calls   : list[dict[str, object]] = field(default_factory=list)

    @classmethod
    def answering(cls, *answers: Answered) -> Self:
        """
        Builds a session standing in for the one every record shares.

        Returns:
            A session answering with each of `answers` in turn.
        """
        return cls(answers=iter(answers))

    def get(
        self,
        url     : str,
        params  : dict[str, str] | None = None,
        timeout : int | None            = None
    ) -> Answered:
        """
        Records the request in place of sending it.

        Returns:
            The next response this session was given.
        """
        self.calls.append({"params": params, "timeout": timeout, "url": url})

        return next(self.answers)


def erddap_dataset(
    identifier : str,
    title      : str,
    latitude   : float = 43.8943,
    longitude  : float = -69.8148
) -> ErddapDataset:
    """
    Builds one row of the ERDDAP's `allDatasets` table.

    Returns:
        The record that reads such a row, positioned at Bath unless a
        caller moves it.
    """
    return ErddapDataset.model_validate(
        {
            "datasetID"    : identifier,
            "institution"  : "Gulf of Maine Research Institute",
            "minLatitude"  : latitude,
            "minLongitude" : longitude,
            "title"        : title
        }
    )


def erddap_readings(
    levels    : Sequence[float],
    minutes   : Sequence[int],
    **columns : list[object]
) -> DataFrame:
    """
    Builds the readings an ERDDAP answers a tabledap query with, each water
    surface elevation taken the given number of minutes after midnight UTC
    on the first of June 2025 and held to the millisecond, and each QARTOD
    flag held as a 32-bit integer, as the server writes them, with `columns`
    adding or replacing a column.
    """
    midnight = datetime(2025, 6, 1, tzinfo=UTC)

    return DataFrame(
        {
            "navd88_meters" : levels,
            "time"          : [midnight + timedelta(minutes=each) for each in minutes]
        }
        | columns
    ).with_columns(col("^.*qartod.*$").cast(Int32), col("time").dt.cast_time_unit("ms"))


def coops_inventory(*stretches: tuple[str, str, str]) -> Answered:
    """
    Builds the SOAP envelope the CO-OPS data inventory answers with.

    Returns:
        That envelope as bytes, carrying one `parameter` element for each
        `(name, first, last)` triple in the inventory's own namespace, with
        each instant written to the minute.
    """
    parameters = "".join(
        f'<parameter first="{first}" last="{last}" name="{name}"/>'
        for name, first, last in stretches
    )
    envelope = (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">'
        "<soapenv:Body><DataInventory xmlns="
        '"https://opendap.co-ops.nos.noaa.gov/axis/webservices/datainventory/wsdl">'
        f'<station ID="8418150" name="Portland">{parameters}</station>'
        "</DataInventory></soapenv:Body></soapenv:Envelope>"
    )

    return Answered(content=envelope.encode())


def coops_levels(*readings: CoopsReading, flags: str = "0,0,0,0") -> Answered:
    """
    Builds the CSV the CO-OPS Data API answers a six-minute water level
    query with, one row for each `(time, level, quality)` triple, its sigma
    as a quiet reading carries it, its four flags as `flags` writes them,
    unset unless a caller names others, and its level left blank where it is
    `None`, as the Data API leaves a missing one.

    Returns:
        That answer, which beneath its header carries the line the Data API
        writes where no reading matches, where `readings` holds none.
    """
    return coops_table(
        header = (
            "Date Time, Water Level, Sigma, O or I (for verified), F, R, L, "
            "Quality "
        ),
        rows = [
            f"{time},{'' if level is None else level},0.004,{flags},{quality}"
            for time, level, quality in readings
        ]
    )


def coops_listing(*stations: tuple[str, str]) -> Answered:
    """
    Builds the station listing CO-OPS answers with.

    Returns:
        That listing, carrying each `(identifier, state)` pair.
    """
    return Answered(
        body = {"stations": [{"id": each, "state": state} for each, state in stations]}
    )


def coops_means(*months: tuple[int, int, float]) -> Answered:
    """
    Builds the CSV the CO-OPS Data API answers a `monthly_mean` query with,
    one row for each `(year, month, msl)` triple, every other column as a
    month CO-OPS has verified carries one.

    Returns:
        That answer, which beneath its header carries the line the Data API
        writes where no month matches, where `months` holds none.
    """
    return coops_table(
        header = (
            "Year, Month,  Highest, MHHW, MHW, MSL, MTL, MLW, MLLW, DTL, GT, MN, DHQ, "
            "DLQ, HWI, LWI, Lowest, Inferred "
        ),
        rows = [
            f"{year},{month},6.1,5.6,5.5,{msl},4.1,2.7,2.6,4.1,3.0,2.8,0.1,0.1,3.5,"
            "9.7,2.2,0"
            for year, month, msl in months
        ]
    )


def coops_station(
    accepted   : str                 = "Sep 14 2017",
    datums     : Mapping[str, float] = MappingProxyType(
        {"MLLW": 4.502, "NAVD88": 6.068}
    ),
    details    : bool  = True,
    identifier : str   = "8419317",
    latitude   : float = 43.32,
    longitude  : float = -70.5633,
    name       : str   = "Wells",
    removed    : str   = "",
    units      : str   = "meters"
) -> Answered:
    """
    Builds the single-station response CO-OPS answers with, carrying the
    datum table `expand` folds in, which lists each datum `datums` names at
    its height above the station datum in `units`, beside the date CO-OPS
    accepted them and their epoch.

    Returns:
        That response, omitting the details and datums blocks `expand`
        folds in where `details` is false.
    """
    station = {
        "id"   : identifier,
        "lat"  : latitude,
        "lng"  : longitude,
        "name" : name
    }
    expanded = {
        "datums"  : {
            "accepted" : accepted,
            "datums"   : [
                {"name": "STND", "value": 0.0},
                *({"name": each, "value": height} for each, height in datums.items())
            ],
            "epoch"    : "1983-2001",
            "units"    : units
        },
        "details" : {"removed": removed}
    }

    return Answered(
        body = {"stations": [station | (expanded if details else {})]}
    )


def coops_table(header: str, rows: Sequence[str]) -> Answered:
    """
    Builds the CSV the CO-OPS Data API answers a query with, `header` and
    then `rows`, or beneath the header the line the Data API writes where
    nothing matches, where `rows` holds none.
    """
    return Answered(
        text = "\n".join(
            [
                header,
                *(
                    rows or [
                        "Error: No data was found. This product may not be offered "
                        "at this station at the requested time."
                    ]
                ),
                ""
            ]
        )
    )


def coops_throttled() -> Answered:
    """
    Builds the 403 CO-OPS refuses a caller sending too many requests with,
    which names the refusal in its `x-amzn-ErrorType` header and carries
    no `Retry-After`.
    """
    return Answered(
        headers     = {"x-amzn-ErrorType": "ForbiddenException"},
        status_code = 403,
        text        = '{"message":"Forbidden"}'
    )


def erddap_info(
    datum    : str | None = "NAVD88",
    flagged  : bool       = False,
    platform : bool       = False
) -> Answered:
    """
    Builds the information table an ERDDAP keeps for one dataset.

    Returns:
        That table, naming `datum` as the datum its water level sits on,
        and naming none at all where `datum` is `None`. Where `flagged` is
        true, it also carries the aggregate QARTOD column the low-cost
        gauges publish, with the flag attributes written as the NERACOOS
        ERDDAP prints them, and where `platform` is true, the `station`
        variable the Greenstream datasets carry.
    """
    rows = [
        [
            "attribute", "NC_GLOBAL", "institution",
            "String", "Gulf of Maine Research Institute"
        ],
        ["variable", "time", "", "double", ""],
        ["attribute", "time", "units", "String", "seconds since 1970-01-01T00:00:00Z"],
        ["variable", "navd88_meters", "", "float", ""],
        ["attribute", "navd88_meters", "units", "String", "m"]
    ]

    if datum is not None:
        rows.append(["attribute", "navd88_meters", "datum", "String", datum])
    if flagged:
        rows += [
            ["variable", "qartod_qc_rollup", "", "int", ""],
            [
                "attribute", "qartod_qc_rollup", "flag_meanings",
                "String", "GOOD UNKNOWN SUSPECT FAIL MISSING"
            ],
            ["attribute", "qartod_qc_rollup", "flag_values", "long", "1, 2, 3, 4, 9"]
        ]

    if platform:
        rows += [
            ["variable", "station", "", "String", ""],
            ["attribute", "station", "standard_name", "String", "platform_name"]
        ]

    return Answered(
        body = {
            "table": {
                "rows"        : rows,
                "columnNames" : [
                    "Row Type", "Variable Name", "Attribute Name", "Data Type", "Value"
                ]
            }
        }
    )


def erddap_nothing() -> Answered:
    """
    Builds the 404 an ERDDAP answers a query no reading matches with.

    Returns:
        That refusal, carrying the message the server writes for it.
    """
    return erddap_refusal("Your query produced no matching results. (nRows = 0)")


def erddap_refusal(message: str) -> Answered:
    """
    Builds the error an ERDDAP answers a tabledap query with.

    Returns:
        A 404 carrying `message` in the frame the server writes around it.
    """
    return Answered(
        status_code = 404,
        text = f'Error {{\n    code=404;\n    message="Not Found: {message}";\n}}\n'
    )


def erddap_series(
    levels    : Sequence[float] = (0.259,),
    minutes   : Sequence[int]   = (0,),
    **columns : list[object]
) -> Answered:
    """
    Builds the Parquet response an ERDDAP answers a tabledap query with, one
    reading at midnight unless `levels` and `minutes` name others.

    Returns:
        That response, carrying the readings `erddap_readings` builds from
        the same arguments as the bytes of a Parquet file.
    """
    written = BytesIO()
    erddap_readings(levels, minutes, **columns).write_parquet(written)

    return Answered(content=written.getvalue())


def erddap_tally(
    readings : DataFrame,
    every    : str             = "1month",
    since    : datetime | None = None
) -> list[Answered]:
    """
    Builds the answers an ERDDAP's `orderByCount` and `orderByMean` filters
    give over `readings`, from `since` on where it is given, one row for
    each day or month as CSV beneath the row of units the server writes.

    Returns:
        The count's answer and then the mean's, or the one 404 an ERDDAP
        answers with where no reading matches.
    """
    held = readings if since is None else readings.filter(col("time") >= since)

    if held.is_empty():
        return [erddap_nothing()]

    columns = [name for name in held.columns if name != "time"]
    keyed   = held.with_columns(col("navd88_meters").fill_nan(None)).group_by(
        col("time").dt.truncate({"1day": "1d", "1month": "1mo"}[every])
    )
    answers = []

    for unit, tally in [
        ("count", keyed.agg(col(name).count() for name in columns)),
        ("m", keyed.agg(col(name).cast(Float64).mean() for name in columns))
    ]:
        rows = [
            ",".join(
                [f"{row['time']:%Y-%m-%dT%H:%M:%SZ}"]
                + ["NaN" if row[name] is None else str(row[name]) for name in columns]
            )
            for row in tally.sort("time").iter_rows(named=True)
        ]
        header = ",".join(["time", *columns]) + "\n" + ",".join(
            ["UTC"] + [unit] * len(columns)
        )
        answers.append(Answered(content="\n".join([header, *rows, ""]).encode()))

    return answers


def hohonu_page(
    embedded  : bool  = True,
    latitude  : float = 44.154,
    longitude : float = -68.6629,
    sensors   : Sequence[dict[str, str]] = ()
) -> Answered:
    """
    Builds the page the Hohonu dashboard renders.

    Returns:
        That page, carrying no `__NEXT_DATA__` element where `embedded`
        is false.
    """
    payload = dumps(
        {
            "props": {
                "pageProps": {
                    "station": {
                        "installation_sensors" : sensors,
                        "latitude"             : latitude,
                        "longitude"            : longitude
                    }
                }
            }
        }
    )
    element = f'<script id="__NEXT_DATA__" type="application/json">{payload}</script>'

    return Answered(text=element if embedded else "<html>not a station page</html>")
