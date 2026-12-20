"""
Holds the responses the station catalog's services, the gauge fetch's
services, Earthdata's token request, and AVISO's THREDDS server answer with,
so a test exercises the real request path offline and a malformed answer is
as easy to pose as a well-formed one. Each answer carries one body of bytes.
Requests reads it as text, JSON, or a stream through the same interface the
live services use.
"""

from collections.abc   import Iterator, Mapping, Sequence
from dataclasses       import dataclass, field
from datetime          import UTC, datetime, timedelta
from http              import HTTPStatus
from io                import BytesIO
from json              import dumps
from pathlib           import Path
from polars            import DataFrame, Float64, Int32, col
from pydantic          import BaseModel
from pytest            import MonkeyPatch
from requests          import HTTPError, PreparedRequest, Request, RequestException, Response, Session
from requests.adapters import HTTPAdapter
from types             import MappingProxyType
from unittest.mock     import Mock
from urllib3           import HTTPResponse

from tidemark.analysis.geodesy.offsets import Offset, Route
from tidemark.sources.gauges.ranges    import Tally
from tidemark.sources.gauges.schemas   import ErddapDataset
from tidemark.sources.services.tapes   import Tape

type CoopsReading = tuple[str, float | None, str]
type UsgsReading  = tuple[str, float, str, list[str] | None, str]
# `CAMP_ELLIS` holds the fields `usgs_feature` changes to describe Camp Ellis's
# monitoring location, whose 0.0 ft altitude USGS interpolated from an elevation
# model. `FLAGGED` names the variables of an ERDDAP dataset publishing its
# aggregate QARTOD flag beside each reading. `HOURLY`, `PRELIMINARY`, and
# `VERIFIED` name three kinds of stretch the CO-OPS data inventory lists, the
# last two holding six-minute water levels, and `K22_OFFSET` and `VDATUM_OFFSET`
# are the offsets Bar Harbor's mean lower low water takes from `K 22` as
# `ngs_mark` describes it and from `vdatum_answer`.
CAMP_ELLIS = frozendict(
    accuracy   = 4.3,
    altitude   = 0.0,
    identifier = "USGS-432742070225401",
    method     = "Interpolated from Digital Elevation Model",
    position   = (-70.3817, 43.46163),
    site_type  = "Estuary"
)
FLAGGED    = ("navd88_meters", "qartod_qc_rollup", "time")
HOURLY     = "Verified Hourly Height Water Level"
K22_OFFSET = Offset(
    mark          = "PE0281",
    meters        = -1.821,
    route         = Route.MARK,
    uncertainty_m = 0.018
)
AIR           = "Air Temperature"
PRELIMINARY   = "Preliminary 6-Minute Water Level"
VDATUM_OFFSET = Offset(meters=-1.812, route=Route.VDATUM, uncertainty_m=0.117)
VERIFIED      = "Verified 6-Minute Water Level"


class Transport(HTTPAdapter):
    """
    Answers each prepared request with the next reply or transport error.
    """

    def __init__(self, answers: Iterator[Response | RequestException]):
        super().__init__()
        self.answers = answers

    def send(self, request: PreparedRequest, **options: object) -> Response:
        """
        Builds a fresh stream even when a test repeats the same answer.
        """
        answer = next(self.answers)
        if isinstance(answer, RequestException):
            raise answer
        return responded(
            content  = answer.content,
            headers  = answer.headers,
            prepared = request,
            reason   = answer.reason,
            status   = answer.status_code
        )


@dataclass
class Answering:
    """
    Mounts the offline transport on a real session for each record and keeps
    the arguments callers sent before Requests encoded the query.
    """

    monkeypatch : MonkeyPatch
    requests    : dict[type[BaseModel], Mock] = field(default_factory=dict)

    def __call__(self, record: type[BaseModel], *answers: Response | RequestException):
        """
        Routes both HTTP and HTTPS through the supplied sequence of replies.
        """
        session           = Session()
        session.trust_env = False
        transport         = Transport(iter(answers))
        session.mount("https://", transport)
        session.mount("http://", transport)
        self.requests[record] = session.get = Mock(wraps=session.get)
        self.monkeypatch.setattr(record, "connection", classmethod(lambda cls: session))

    def calls(self, record: type[BaseModel]) -> list[dict[str, object]]:
        """
        Reads the requests sent through the last session for this record.
        """
        return [
            {
                "params"  : options.get("params", {}),
                "timeout" : options["timeout"],
                "url"     : url
            }
            for (url,), options in self.requests[record].call_args_list
        ]


def coops_air(*readings: tuple[str, float | None], flags: str = "0,0,0") -> Response:
    """
    Builds the CSV the CO-OPS Data API answers a six-minute air temperature
    query with, one row for each `(time, celsius)` pair, its three flags as
    `flags` writes them, and its temperature left blank where it is `None`.

    Returns:
        That answer, which beneath its header carries the line the Data API
        writes where no reading matches, where `readings` holds none.
    """
    return coops_table(
        header = "Date Time, Air Temperature, X, N, R ",
        rows   = [
            f"{time},{'' if celsius is None else celsius},{flags}"
            for time, celsius in readings
        ]
    )


def coops_benchmark(
    designation : str        = "K 22",
    *,
    pid         : str | None = "PE0281",
    published   : bool       = True,
    stamping    : str | None = "K 22 1934"
) -> dict[str, object]:
    """
    Builds one bench mark the CO-OPS metadata API lists for a station, as
    the `benchmarks` block `expand` folds in writes it, `K 22` at Bar Harbor
    unless a caller names otherwise.
    """
    return {
        "designation" : designation,
        "idbPid"      : pid,
        "published"   : published,
        "stamping"    : stamping
    }


def coops_harmonics(
    *constituents : tuple[str, float, float],
    comment       : str = "Vector Average of 5 years (2015-2019)."
) -> Response:
    """
    Builds the response the CO-OPS harmonic constituents listing gives for
    a station, one entry per name beside its amplitude in meters and its
    Greenwich phase lag, each carrying `comment`.

    Returns:
        The response carrying that listing.
    """
    return reply(
        body = {
            "HarmonicConstituents" : [
                {
                    "amplitude" : amplitude,
                    "comments"  : comment,
                    "name"      : name,
                    "phase_GMT" : phase
                }
                for name, amplitude, phase in constituents
            ],
            "units"                : "meters"
        }
    )


def coops_inventory(*stretches: tuple[str, str, str]) -> Response:
    """
    Builds the SOAP envelope the CO-OPS data inventory answers with.

    Returns:
        That answer, carrying the envelope's bytes as its `content`, which
        hold one `parameter` element for each `(name, first, last)` triple in
        the inventory's own namespace, with each instant written to the
        minute.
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

    return reply(content=envelope.encode())


def coops_levels(*readings: CoopsReading, flags: str = "0,0,0,0") -> Response:
    """
    Builds the CSV the CO-OPS Data API answers a six-minute water level
    query with, one row for each `(time, level, quality)` triple, a sigma
    of 0.004 m, its four flags as `flags` writes them, unset unless a caller
    names others, and its level left blank where it is `None`, as the Data
    API leaves a missing one.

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


def coops_listing(*stations: tuple[str, str]) -> Response:
    """
    Builds the station listing CO-OPS answers with.

    Returns:
        That listing, carrying each `(identifier, state)` pair.
    """
    return reply(
        body = {"stations": [{"id": each, "state": state} for each, state in stations]}
    )


def coops_means(*months: tuple[int, int, float]) -> Response:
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


def coops_sensors(*names: str | tuple[str, int]) -> Response:
    """
    Builds the response the CO-OPS sensor listing gives for a station, one
    entry per name, enabled unless a pair gives its status, and null where
    `names` is empty.

    Returns:
        The response carrying that listing.
    """
    return reply(
        body = {
            "sensors" : [
                dict(
                    zip(
                        ("name", "status"),
                        (name, 1) if isinstance(name, str) else name
                    )
                )
                for name in names
            ] or None,
            "units"   : "feet"
        }
    )


def coops_sheet(*marks: tuple[str, float, float]) -> Response:
    """
    Builds the page of a station's bench mark sheet CO-OPS publishes that
    holds its table of bench mark heights, one line per mark naming it
    before its height above mean lower low water and above mean high water,
    laid out as the sheet lays the table out inside its `PRE` element.
    """
    rows = "\n".join(
        f"     {name:<43}{mllw:>6.3f}{mhw:>9.3f}" for name, mllw, mhw in marks
    )

    return reply(
        text = (
            "<HTML><BODY><PRE>Bench Mark Elevation Information"
            "                In METERS above:\n\n"
            "     Stamping or Designation                    MLLW        MHW\n\n"
            f"{rows}\n\n\n</PRE></BODY></HTML>"
        )
    )


def coops_station(
    accepted   : str = "Sep 14 2017",
    benchmarks : Sequence[dict[str, object]] = (),
    datums     : Mapping[str, float]         = MappingProxyType(
        {"MLLW": 4.502, "NAVD88": 6.068}
    ),
    details    : bool  = True,
    identifier : str   = "8419317",
    latitude   : float = 43.32,
    longitude  : float = -70.5633,
    name       : str   = "Wells",
    removed    : str   = "",
    units      : str   = "meters"
) -> Response:
    """
    Builds the single-station response CO-OPS answers with, carrying the
    bench marks `benchmarks` lists and the datum table `expand` folds in,
    which lists each datum `datums` names at its height above the station
    datum in `units`, beside the date CO-OPS accepted them and their epoch.

    Returns:
        That response, omitting the bench marks, details, and datums blocks
        `expand` folds in where `details` is false.
    """
    station = {
        "id"   : identifier,
        "lat"  : latitude,
        "lng"  : longitude,
        "name" : name
    }
    expanded = {
        "benchmarks" : {"benchmarks": list(benchmarks)},
        "datums"     : {
            "accepted" : accepted,
            "datums"   : [
                {"name": "STND", "value": 0.0},
                *({"name": each, "value": height} for each, height in datums.items())
            ],
            "epoch"    : "1983-2001",
            "units"    : units
        },
        "details"    : {"removed": removed}
    }

    return reply(
        body = {"stations": [station | (expanded if details else {})]}
    )


def coops_table(header: str, rows: Sequence[str]) -> Response:
    """
    Builds the CSV the CO-OPS Data API answers a query with, `header` and
    then `rows`, or beneath the header the line the Data API writes where
    nothing matches, where `rows` holds none.
    """
    return reply(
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


def coops_throttled() -> Response:
    """
    Builds the 403 CO-OPS refuses a caller sending too many requests with,
    which names the refusal in its `x-amzn-ErrorType` header and carries
    no `Retry-After`.
    """
    return reply(
        headers     = {"x-amzn-ErrorType": "ForbiddenException"},
        status_code = 403,
        text        = '{"message":"Forbidden"}'
    )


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


def erddap_info(
    datum    : str | None = "NAVD88",
    flagged  : bool       = False,
    platform : bool       = False
) -> Response:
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

    return reply(
        body = {
            "table": {
                "rows"        : rows,
                "columnNames" : [
                    "Row Type", "Variable Name", "Attribute Name", "Data Type", "Value"
                ]
            }
        }
    )


def erddap_nothing() -> Response:
    """
    Builds the 404 an ERDDAP answers a query no reading matches with.

    Returns:
        That refusal, carrying the message the server writes for it.
    """
    return erddap_refusal("Your query produced no matching results. (nRows = 0)")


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


def erddap_refusal(message: str) -> Response:
    """
    Builds the error an ERDDAP answers a tabledap query with.

    Returns:
        A 404 carrying `message` in the frame the server writes around it.
    """
    return reply(
        status_code = 404,
        text = f'Error {{\n    code=404;\n    message="Not Found: {message}";\n}}\n'
    )


def erddap_series(
    levels    : Sequence[float] = (0.259,),
    minutes   : Sequence[int]   = (0,),
    **columns : list[object]
) -> Response:
    """
    Builds the Parquet response an ERDDAP answers a tabledap query with, one
    reading at midnight unless `levels` and `minutes` name others.

    Returns:
        That response, carrying the readings `erddap_readings` builds from
        the same arguments as the bytes of a Parquet file compressed with
        Snappy, as the server compresses it.
    """
    written = BytesIO()
    erddap_readings(levels, minutes, **columns).write_parquet(
        written,
        compression = "snappy"
    )

    return reply(content=written.getvalue())


def erddap_tally(readings: DataFrame, every: Tally = Tally.MONTH) -> list[Response]:
    """
    Builds the answers an ERDDAP's `orderByCount` and `orderByMean` filters
    give over `readings`, one row for each day or month as CSV beneath the
    row of units the server writes.

    Returns:
        The count's answer and then the mean's, or the one 404 an ERDDAP
        answers with where no reading matches.
    """
    if readings.is_empty():
        return [erddap_nothing()]

    # The server lists the columns in the order the query names them, sorted.
    names   = sorted(readings.columns)
    columns = [name for name in names if name != "time"]
    keyed   = readings.with_columns(col("navd88_meters").fill_nan(None)).group_by(
        col("time").dt.truncate(every.polars)
    )
    answers = []

    for unit, tally in [
        ("count", keyed.agg(col(name).count() for name in columns)),
        ("m", keyed.agg(col(name).cast(Float64).mean() for name in columns))
    ]:
        rows = [
            ",".join(
                f"{row['time']:%Y-%m-%dT%H:%M:%SZ}" if name == "time" else
                "NaN" if row[name] is None else
                str(row[name])
                for name in names
            )
            for row in tally.sort("time").iter_rows(named=True)
        ]
        header = ",".join(names) + "\n" + ",".join(
            "UTC" if name == "time" else unit for name in names
        )
        answers.append(reply(content="\n".join([header, *rows, ""]).encode()))

    return answers


def ngs_mark(
    pid            : str = "PE0281",
    *,
    datum          : str = "NAVD 88",
    height         : str = "16.305",
    source         : str = "ADJUSTED",
    vertical_class : str = "0",
    vertical_order : str = "2"
) -> dict[str, str]:
    """
    Builds one mark NGS's Data Explorer answers a PID with, `K 22` at
    Bar Harbor as NGS describes it unless a caller names otherwise, with
    a single space for each attribute a caller passes as one, as the API
    writes an attribute the datasheet carries none of.
    """
    return {
        "orthoHt"    : height,
        "pid"        : pid,
        "vertClass"  : vertical_class,
        "vertDatum"  : datum,
        "vertOrder"  : vertical_order,
        "vertSource" : source
    }


def raised(error: RequestException, *, over: BaseException) -> RequestException:
    """
    Poses `error` as `requests` raises it over `over`, the error the
    operating system or `urllib3` raised first, such as a connection reset.

    Returns:
        `error`, raised from `over`.
    """
    error.__cause__ = over

    return error


def refusal(answer: Response) -> HTTPError:
    """
    Returns the exception Requests raises for a failed response.
    """
    try:
        answer.raise_for_status()
    except HTTPError as error:
        return error
    raise ValueError("the response was successful")


def reply(
    *,
    body        : object            = None,
    content     : bytes             = b"",
    headers     : Mapping[str, str] = MappingProxyType({}),
    reason      : str               = "",
    status_code : int               = 200,
    text        : str               = "",
    url         : str               = "https://service.test/asked"
) -> Response:
    """
    Builds a response from JSON, text or bytes for a direct read or a
    session's next request.
    """
    fields = dict(headers)
    if body is not None:
        fields.setdefault("Content-Type", "application/json")
        content = dumps(body, ensure_ascii=False).encode()
    return responded(
        headers  = fields,
        prepared = Request("GET", url).prepare(),
        reason   = reason,
        content  = content or text.encode(),
        status   = status_code
    )


def responded(
    prepared : PreparedRequest,
    status   : int               = 200,
    headers  : Mapping[str, str] = MappingProxyType({}),
    *,
    content  : bytes = b"",
    reason   : str   = ""
) -> Response:
    """
    Builds the reply to a prepared request using Requests' header and
    encoding handling.
    """
    raw = HTTPResponse(
        body            = BytesIO(content),
        headers         = headers,
        preload_content = False,
        reason          = reason or HTTPStatus(status).phrase,
        status          = status
    )
    return HTTPAdapter().build_response(prepared, raw)


def taped(directory: Path, *answers: tuple[str, bytes]) -> Tape:
    """
    Writes a tape holding each of `answers`, an address beside a body, as a
    JSON answer, into `directory`.

    Returns:
        The tape it wrote.
    """
    tape = Tape(
        bodies    = dict(answers),
        directory = directory,
        kinds     = dict.fromkeys(dict(answers), "application/json")
    )
    tape.write()

    return tape


def usgs_feature(
    identifier : str                    = "USGS-01049505",
    *,
    accuracy   : float | None = 0.1,
    altitude   : float | None = -0.9,
    datum      : str | None   = "NAVD88",
    method     : str | None   =
        "GNSS2 - Level 2 Quality Survey Grade Global Navigation Satellite System",
    position   : tuple[float, float] = (-69.7694444444444, 44.2302777777778),
    site_type  : str                 = "Tidal stream"
) -> dict[str, object]:
    """
    Builds one feature of the USGS Water Data API's `monitoring-locations`
    collection, Gardiner's as the API describes it unless a caller names
    otherwise, with `position` given longitude first.
    """
    return {
        "geometry"   : {"coordinates": list(position), "type": "Point"},
        "id"         : identifier,
        "type"       : "Feature",
        "properties" : {
            "altitude"             : altitude,
            "altitude_accuracy"    : accuracy,
            "altitude_method_name" : method,
            "site_type"            : site_type,
            "vertical_datum"       : datum
        }
    }


def usgs_page(*readings: UsgsReading, following: str | None = None) -> Response:
    """
    Builds one page the `continuous` collection answers a gage height
    query with, one feature for each `(time, feet, approval, qualifiers,
    modified)` reading, each value written as text as the API writes it,
    beside a link to `following` as the next page where it is given.
    """
    return reply(
        body = {
            "features": [
                {
                    "properties": {
                        "approval_status" : approval,
                        "last_modified"   : modified,
                        "qualifier"       : qualifiers,
                        "time"            : time,
                        "value"           : f"{feet}"
                    }
                }
                for time, feet, approval, qualifiers, modified in readings
            ],

            "links": [
                {"href": "https://api.test/self", "rel": "self"},
                *([{"href": following, "rel": "next"}] if following else [])
            ]
        }
    )


def usgs_series(begin: str | None = "2025-06-01T00:00:00+00:00") -> Response:
    """
    Builds the `time-series-metadata` answer for one location's gage height,
    a series beginning at `begin`, or no series at all where it is `None`.
    """
    return reply(
        body = {"features": [] if begin is None else [{"properties": {"begin": begin}}]}
    )


def vdatum_answer(height: str = "-1.812", uncertainty: str = "0.117") -> Response:
    """
    Builds VDatum's answer to a conversion, giving the converted height as
    `t_z` beside its uncertainty, the height on NAVD 88 of mean lower low
    water at Bar Harbor unless a caller names otherwise.
    """
    return reply(body={"t_z": height, "uncertainty": uncertainty})
