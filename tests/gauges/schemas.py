"""
Pins the record each service answers with, covering the request it sends,
the session each thread sends it through, the refusals it sends again and
the waits between, the values it reads back, and what it does with an answer
it cannot read, beside the codes each flag column pairs with a name.
"""

from common.credentials import stored
from common.granules    import BAR_HARBOR
from common.series      import utc
from common.services     import (
    Answered,
    Answering,
    HOURLY,
    K22_OFFSET,
    PRELIMINARY,
    VDATUM_OFFSET,
    VERIFIED,
    coops_benchmark,
    coops_inventory,
    coops_listing,
    coops_sheet,
    coops_station,
    coops_throttled,
    erddap_dataset,
    erddap_info,
    hohonu_page,
    ngs_mark,
    raised,
    usgs_feature,
    usgs_page,
    usgs_series,
    vdatum_answer
)
from concurrent.futures  import ThreadPoolExecutor
from datetime            import datetime
from earthaccess.auth    import netrc_path
from inspect             import getmembers, isclass
from pathlib             import Path
from pydantic            import BaseModel, ValidationError
from pytest              import MonkeyPatch, approx, mark, param, raises
from requests            import ConnectTimeout, ConnectionError as Unreachable, HTTPError, PreparedRequest, ReadTimeout
from requests            import RequestException
from requests.exceptions import ChunkedEncodingError, SSLError
from socket              import gaierror
from ssl                 import SSLError as Untrusted
from tenacity            import wait
from urllib.parse        import urlsplit

from tidemark.credentials.logins import Source, UsgsLogin
from tidemark.gauges             import schemas
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.frames      import KEY, QartodFlag, StationSchema
from tidemark.gauges.schemas import (
    CoopsBenchmark,
    CoopsEntry,
    CoopsFetched,
    CoopsInventory,
    CoopsLevels,
    CoopsRoster,
    CoopsSheet,
    CoopsStation,
    CoopsStretch,
    ErddapCatalog,
    ErddapDataset,
    ErddapRecord,
    ErddapVariables,
    HohonuStation,
    Positioned,
    UsgsFetched,
    UsgsLocation,
    UsgsLocations,
    UsgsPage,
    UsgsTimeSeries
)
from tidemark.gauges.vendors   import Vendor
from tidemark.geodesy.datums   import Datum
from tidemark.geodesy.offsets  import Offset, Route, Tie
from tidemark.geodesy.schemas  import NgsMarks, VdatumConversion
from tidemark.services         import pacing
from tidemark.services.pacing  import Pace
from tidemark.services.schemas import Fetched
from tidemark.swot.aviso       import AvisoPass
from tidemark.swot.exceptions  import Truncated
from tidemark.swot.schemas     import OpendapPass


@mark.parametrize("block", ["benchmarks", "datums", "details"])
def test_a_coops_station_without_its_expanded_blocks_refuses_to_validate(
    answering : Answering,
    block     : str
):
    """
    Asserts that a response fetched without
    `expand=benchmarks,details,datums` raises rather than reading a station
    NOAA has removed as one it still operates, which would file Wells under
    a dataset the ERDDAP does not carry, or a station's bench marks or datum
    table as listing none.
    """
    answering(CoopsStation, coops_station(details=False))

    with raises(ValidationError, match=f"stations.0.{block}"):
        CoopsStation.from_identifier("8419317")


@mark.parametrize(
    "datums, datum, navd88",
    [
        param(
            {"MLLW": 2.607, "NAVD88": 4.208},
            Datum.NAVD,
            4.208,
            id = "tied to navd 88"
        ),
        param({"MHW": 5.493, "MLLW": 2.607}, Datum.MLLW, None, id="untied")
    ]
)
@mark.usefixtures("measured")
def test_a_coops_station_is_read_on_navd_88_wherever_its_datum_table_lists_it(
    answering : Answering,
    datum     : Datum,
    datums    : dict[str, float],
    navd88    : float | None
):
    """
    Asserts that a station whose datum table lists `NAVD88` takes NAVD
    88 for its series and its row, and one whose table lists none, as Bar
    Harbor's does, takes mean lower low water, and that the row carries the
    heights of NAVD 88 and of mean lower low water above the station datum,
    the epoch, and the date CO-OPS accepted them.
    """
    answering(
        CoopsStation,
        coops_station(accepted="Apr 17 2003", datums=datums, identifier="8413320")
    )
    row = CoopsStation.from_identifier("8413320").row

    assert row["datum"] is datum
    assert {
        name: row[name]
        for name, column in StationSchema.to_schema().columns.items()
        if column.metadata["source"] == "CO-OPS"
    } == {
        "coops_id"       : "8413320",
        "datum_accepted" : "2003-04-17",
        "datum_epoch"    : "1983-2001",
        "mllw_stnd_m"    : 2.607,
        "navd88_stnd_m"  : navd88,
        "retired"        : None
    }


@mark.parametrize(
    "stretches, newest",
    [
        param(
            [
                CoopsStretch(
                    first = utc(2010, 11, 17),
                    last  = utc(2010, 12, 4),
                    name  = VERIFIED
                ),
                CoopsStretch(
                    first = utc(2010, 12, 9),
                    last  = utc(2010, 12, 20),
                    name  = VERIFIED
                ),
                CoopsStretch(
                    first = utc(2010, 11, 15),
                    last  = utc(2011, 1, 3),
                    name  = PRELIMINARY
                )
            ],
            utc(2010, 12, 20),
            id = "verified"
        ),
        param(
            [CoopsStretch(
                first = utc(2026, 1, 3),
                last  = utc(2026, 2, 10),
                name  = PRELIMINARY
            )],
            None,
            id = "preliminary alone"
        )
    ]
)
def test_a_coops_inventory_names_its_newest_verified_reading(
    newest    : datetime | None,
    stretches : list[CoopsStretch]
):
    """
    Asserts that the newest verified reading an inventory lists is the last
    reading of its latest verified stretch, a preliminary stretch running
    later adding nothing, and that an inventory listing preliminary readings
    alone names none.
    """
    assert CoopsInventory(stretches=stretches).newest == newest


def test_a_bench_mark_is_named_by_its_stamping_or_else_its_designation():
    """
    Asserts that a mark reads under the name the table of its station's
    sheet gives it, its stamping where it carries one and its designation
    otherwise.
    """
    assert [
        CoopsBenchmark.model_validate(mark).named
        for mark in (
            coops_benchmark(),
            coops_benchmark("841 3320 SRM", pid=None, stamping=None)
        )
    ] == ["K 22 1934", "841 3320 SRM"]


@mark.parametrize(
    "after, months",
    [
        param(None, [(2025, 12), (2026, 1), (2026, 2)], id="every month"),
        param(utc(2026, 1, 15), [(2026, 1), (2026, 2)], id="after"),
        param(
            utc(2026, 1, 31, 23, 54),
            [(2026, 2)],
            id = "after a month's last reading"
        ),
        param(utc(2026, 2, 10, 6), [], id="after the last")
    ]
)
def test_a_coops_inventory_lists_each_month_its_six_minute_stretches_reach(
    after  : datetime | None,
    months : list[tuple[int, int]]
):
    """
    Asserts that the months listed are every calendar month a stretch of
    six-minute water levels reaches into, each listed once where a verified
    and a preliminary stretch overlap, counting only what each stretch holds
    after `after` where it is given, and none where every stretch ends by
    then.
    """
    inventory = CoopsInventory(
        stretches = [
            CoopsStretch(
                first = datetime(2025, 12, 20),
                last  = datetime(2026, 2, 10, 6),
                name  = VERIFIED
            ),
            CoopsStretch(
                first = datetime(2026, 1, 3),
                last  = datetime(2026, 2, 10, 6),
                name  = PRELIMINARY
            )
        ]
    )

    assert inventory.months(after) == [utc(year, number, 1) for year, number in months]


def test_a_bench_mark_sheet_reads_every_mark_bar_harbor_publishes(answering: Answering):
    """
    Asserts that the table of the sheet CO-OPS publishes for Bar Harbor,
    8413320, read from the page holding it as CO-OPS serves it, gives each
    of its eight marks a height above mean lower low water and mean high
    water, `K 22` at 18.126 m and 14.790 m.
    """
    page = Path(__file__).with_name("fixtures") / "bar-harbor-sheet.html"
    answering(CoopsSheet, Answered(content=page.read_bytes()))
    sheet = CoopsSheet.from_station("8413320")

    assert len(sheet.heights) == 8
    assert sheet.heights["K 22 1934"] == {Datum.MHW: 14.79, Datum.MLLW: 18.126}


@mark.parametrize(
    "record",
    [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, CoopsFetched) and hasattr(model, "service")
    ]
)
@mark.usefixtures("waited")
def test_every_coops_record_sends_again_a_request_the_throttle_refuses(
    answering : Answering,
    record    : type[CoopsFetched]
):
    """
    Asserts that a request the CO-OPS throttle refuses once is sent again
    and read from its second answer, whether it went to the metadata API,
    the data inventory, or the Data API.
    """
    answering(record, coops_throttled(), Answered(text="answered"))

    assert record.answered(record.service).text == "answered"
    assert len(answering.calls(record)) == 2


@mark.parametrize(
    "answers, waits, message",
    [
        param(
            [coops_inventory()] * 3,
            2,
            "lists no stretch of readings",
            id = "no stretch"
        ),
        param(
            [Answered(content=b'<html><meta charset="utf-8"><body>busy</body></html>')],
            0,
            "answered no XML: mismatched tag",
            id = "no xml"
        )
    ]
)
def test_an_unreadable_or_empty_coops_inventory_raises_naming_its_address(
    answering : Answering,
    answers   : list[Answered],
    message   : str,
    waited    : list[float],
    waits     : int
):
    """
    Asserts that an inventory answer that is not XML raises at once, and
    one whose envelope still lists no stretch of any kind once asked three
    times, 5 s apart, raises too, each naming the address, so the station
    fails with a line of its own rather than reading as one holding nothing
    to fetch or ending the command before the lines of every other station.
    """
    answering(CoopsInventory, *answers)

    with raises(HTTPError, match=f"service.test/asked {message}"):
        CoopsInventory.from_station("8419317")

    assert waited == approx([5.0] * waits)


def test_a_bench_mark_sheet_without_its_table_raises_naming_its_address(
    answering: Answering
):
    """
    Asserts that a page carrying no table of heights raises rather than
    reading as a sheet listing no mark.
    """
    answering(
        CoopsSheet,
        Answered(text="<HTML><BODY><PRE>Page  1 of  7</PRE></BODY></HTML>")
    )

    with raises(HTTPError, match="service.test/asked carries no table of bench mark"):
        CoopsSheet.from_station("8413320")


def test_a_coops_inventory_listing_no_stretch_is_asked_again(
    answering : Answering,
    waited    : list[float]
):
    """
    Asserts that an inventory answering once with an envelope listing no
    stretch is asked again 5 s later and read from its second answer.
    """
    answering(
        CoopsInventory,
        coops_inventory(),
        coops_inventory((VERIFIED, "2025-03-01 00:00", "2025-03-31 23:54"))
    )

    assert CoopsInventory.from_station("8419317").newest == utc(2025, 3, 31, 23, 54)
    assert waited == approx([5.0])


def test_a_coops_inventory_reads_every_stretch_its_envelope_lists(answering: Answering):
    """
    Asserts that the inventory reads each `parameter` element of its SOAP
    envelope as a stretch whose instants sit in UTC, telling the six-minute
    water levels apart from every other kind of reading.
    """
    answering(
        CoopsInventory,
        coops_inventory(
            (PRELIMINARY, "2001-01-01 00:00", "2026-10-08 12:24"),
            (HOURLY, "1910-03-04 05:00", "1946-01-01 15:00")
        )
    )
    preliminary, hourly = CoopsInventory.from_station("8418150").stretches

    assert (preliminary.first, preliminary.last) == (
        utc(2001, 1, 1),
        utc(2026, 10, 8, 12, 24)
    )
    assert (preliminary.six_minute, hourly.six_minute) == (True, False)


@mark.parametrize("status", [param(404, id="missing"), param(400, id="malformed")])
def test_a_refused_request_raises_before_any_field_is_read(
    answering : Answering,
    status    : int
):
    """
    Asserts that a service answering with an error status raises there,
    naming the status, rather than handing an error page to the record to
    read.
    """
    answering(HohonuStation, Answered(status_code=status, text="<html>error</html>"))

    with raises(HTTPError, match=str(status)):
        HohonuStation.from_station("hohonu-246")


def test_a_coops_station_lists_the_pid_of_each_mark_its_sheet_publishes(
    answering: Answering
):
    """
    Asserts that a station names the PID of each mark its published sheet
    sets out that NGS files a datasheet under, leaving out a published mark
    without one and an unpublished mark with one.
    """
    answering(
        CoopsStation,
        coops_station(
            benchmarks = [
                coops_benchmark(),
                coops_benchmark("841 3320 D", pid=None, stamping="3320 D 2006"),
                coops_benchmark(
                    "841 3320 TIDAL 1",
                    pid       = "AI8315",
                    published = False,
                    stamping  = None
                )
            ]
        )
    )

    assert CoopsStation.from_identifier("8413320").pids == ["PE0281"]


def test_a_coops_station_refuses_heights_in_any_unit_but_meters(answering: Answering):
    """
    Asserts that a datums block giving its heights in feet, which a request
    without `units=metric` answers with, raises rather than reading each
    height as meters.
    """
    answering(CoopsStation, coops_station(units="feet"))

    with raises(ValidationError, match="stations.0.datums.units"):
        CoopsStation.from_identifier("8419317")


def test_a_coops_station_tied_to_navd_88_measures_no_offset(answering: Answering):
    """
    Asserts that a station whose datum table lists NAVD 88 asks no other
    service for an offset.
    """
    answering(CoopsStation, coops_station())
    answering(CoopsSheet)
    answering(VdatumConversion)

    assert CoopsStation.from_identifier("8419317").tie == Tie()
    assert answering.calls(CoopsSheet) == answering.calls(VdatumConversion) == []


@mark.parametrize(
    "record, expected",
    [
        param(
            erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME"),
            (-69.8148, 43.8943),
            id = "erddap"
        ),
        param(
            CoopsStation.model_validate(
                coops_station(
                    identifier = "8418150",
                    latitude   = 43.658054,
                    longitude  = -70.24416,
                    name       = "Portland"
                ).body
            ),
            (-70.24416, 43.658054),
            id = "coops"
        ),
        param(
            HohonuStation.model_validate(HohonuStation.payload(hohonu_page())),
            (-68.6629, 44.154),
            id = "hohonu"
        )
    ]
)
def test_every_position_reads_longitude_first(
    record   : Positioned,
    expected : tuple[float, float]
):
    """
    Asserts that a position is `(longitude, latitude)`, which is the
    order this package uses wherever a pair is passed and the order
    `always_xy=True` expects, so the geodesy step never has to guess which
    way round it is.
    """
    assert record.position == expected


@mark.parametrize(
    "suffix",
    [
        param(" {} tide gauge", id="tide-gauge"),
        param(", {} (RADAR) tide gauge", id="sensor"),
        param("", id="no-suffix")
    ]
)
def test_a_place_drops_whichever_vendor_the_title_names(suffix: str, vendor: Vendor):
    """
    Asserts that the place name drops the vendor the title names, the words
    after it, and a trailing comma, whichever vendor the dataset belongs to,
    rather than only the ones that happen to appear in today's titles.
    """
    place = "Maine Maritime Museum, Bath, Maine"

    assert erddap_dataset(
        f"{vendor.prefix}_tide_ME_X",
        place + suffix.format(vendor.name)
    ).place == place


def test_a_dataset_groups_its_attributes_by_variable(answering: Answering):
    """
    Asserts that the information table's attributes come back grouped by the
    variable each one describes, the dataset's own under `NC_GLOBAL`, in the
    order the table lists them.
    """
    answering(ErddapVariables, erddap_info(flagged=True))
    grouped = ErddapVariables.from_dataset("Hohonu_tide_Bath_ME").attributes

    assert list(grouped) == ["NC_GLOBAL", "time", "navd88_meters", "qartod_qc_rollup"]
    assert grouped["NC_GLOBAL"]["institution"] == "Gulf of Maine Research Institute"


@mark.parametrize(
    "removed, key, retired",
    [
        param("", "NWLON_8419317", None, id="operating"),
        param("2022-08-03 00:00:00", "8419317", "2022-08-03", id="removed")
    ]
)
def test_coops_station_keys_itself_by_whether_it_operates(
    answering : Answering,
    key       : str,
    removed   : str,
    retired   : str | None
):
    """
    Asserts that a station files itself under its `NWLON_<id>` dataset while
    it operates and under its bare station id once removed, and reads an
    empty removal date as no removal at all.
    """
    answering(CoopsStation, coops_station(removed=removed))
    station = CoopsStation.from_identifier("8419317")

    assert station.key == key
    assert station.row["retired"] == retired
    assert station.row["source"] == "coops"


@mark.parametrize(
    "identifier, title, expected",
    [
        param(
            "Hohonu_tide_Bath_ME",
            "Maine Maritime Museum, Bath, Maine",
            "ME",
            id = "spelled"
        ),
        param(
            "Hohonu_tide_Machias_radar",
            "Machias, ME, Hohonu (RADAR) tide gauge",
            "ME",
            id = "title-only"
        ),
        param(
            "Hohonu_tide_Squamscott_River_Mouth_NH",
            "Squamscott River Mouth",
            "NH",
            id = "id-only"
        ),
        param(
            "Greenstream_tide_RI_OBI",
            "Old Harbor, Block Island, RI",
            "RI",
            id = "rhode-island"
        ),
        param(
            "Hohonu_tide_Saugus_MA",
            "Fox Hill Yacht Club, Saugus, MA",
            "MA",
            id = "massachusetts"
        ),
        param("Some_dataset", "A gauge somewhere", None, id="none"),
        param("Hohonu_tide_Border_ME", "A gauge in New Hampshire", None, id="conflict")
    ]
)
def test_erddap_dataset_reads_the_one_state_named(
    expected   : str | None,
    identifier : str,
    title      : str
):
    """
    Asserts that the state comes out of the dataset id, the title, or
    whichever of the two carries it, and that naming no state or two states
    reads as none.
    """
    dataset = erddap_dataset(identifier, title)

    assert dataset.state == expected
    assert dataset.in_maine == (expected == "ME")


@mark.parametrize(
    "sensors, expected",
    [
        param([{"sensor_type": "Ultrasonic"}], "ultrasonic", id="ultrasonic"),
        param([{"sensor_type": "Radar"}], "radar", id="radar"),
        param(
            [{"sensor_type": "Radar"}, {"sensor_type": "Ultrasonic"}],
            "radar",
            id = "several"
        ),
        param([], None, id="none")
    ]
)
def test_hohonu_station_reads_the_sensor_its_page_lists(
    answering : Answering,
    expected  : str | None,
    sensors   : list[dict[str, str]]
):
    """
    Asserts that a gauge's sensing technology comes out of the page
    lowercased, that a page listing several sensors reports the first, and
    that a page listing none reads as none rather than raising.
    """
    answering(HohonuStation, hohonu_page(sensors=sensors))

    assert HohonuStation.from_station("hohonu-246").sensed == expected


def test_a_dataset_measures_how_far_another_position_sits_from_its_own():
    """
    Asserts that the distance between two records is the larger of the two
    differences in degrees, read record to record rather than off the frame,
    and that a record sits no distance from itself.
    """
    dataset = erddap_dataset(
        identifier = "Hohonu_tide_X_ME",
        latitude   = 43.8423,
        longitude  = -69.64,
        title      = "X, ME"
    )

    elsewhere = erddap_dataset(
        identifier = "Hohonu_tide_X_ME",
        latitude   = 43.8445,
        longitude  = -69.6409,
        title      = "X, ME"
    )

    assert dataset.apart_from(elsewhere) == approx(0.0022)
    assert dataset.apart_from(dataset) == 0


def test_a_dataset_naming_no_elevation_is_still_asked_for_one():
    """
    Asserts that a dataset whose information table names no water level is
    still asked for the time and the elevation, so the server refuses the
    request.
    """
    variables = ErddapVariables.model_validate(
        {
            "table": {
                "columnNames": [
                    "Row Type", "Variable Name", "Attribute Name", "Data Type", "Value"
                ],
                "rows": [["attribute", "NC_GLOBAL", "institution", "String", "GMRI"]]
            }
        }
    )

    assert variables.series == ["navd88_meters", "time"]


@mark.parametrize(
    "record, answer",
    [
        param(CoopsLevels, coops_throttled(), id="the coops throttle"),
        param(ErddapRecord, Answered(status_code=429), id="an erddap 429"),
        param(HohonuStation, Answered(status_code=503), id="a hohonu 503")
    ]
)
def test_a_refused_request_is_sent_again_once_its_host_reopens_ten_times_at_most(
    answer      : Answered,
    answering   : Answering,
    monkeypatch : MonkeyPatch,
    record      : type[Fetched],
    waited      : list[float]
):
    """
    Asserts that a request its service keeps refusing is sent again each
    time its host reopens, the host closing for a wait drawn from a window
    that starts at 1 s and doubles with each refusal up to 2 minutes, and
    that its tenth refusal raises, the same for every service, which takes
    the tenth answer the stand-in holds and no eleventh.
    """
    answering(record, *[answer] * 10)
    monkeypatch.setattr(wait.random, "uniform", lambda low, high: high)

    with raises(HTTPError, match=str(answer.status_code)):
        record.answered(record.service)

    assert waited == approx([1, 2, 4, 8, 16, 32, 64, 120, 120])


@mark.parametrize("record", [ErddapRecord, AvisoPass, OpendapPass])
@mark.parametrize(
    "failure",
    [
        param(
            raised(Unreachable("reset"), over=ConnectionResetError()),
            id = "a dropped connection"
        ),
        param(
            ChunkedEncodingError("Response ended prematurely"),
            id = "a reply cut short"
        )
    ]
)
@mark.usefixtures("waited")
def test_a_request_whose_connection_the_service_dropped_is_sent_again(
    answering : Answering,
    failure   : RequestException,
    record    : type[Fetched]
):
    """
    Asserts that a request whose connection the service dropped, or whose
    reply the connection cut short partway, is sent again and read from its
    second answer, by every record, those of SWOT's two services among them.
    """
    answering(record, failure, Answered(text="answered"))

    assert record.answered("https://service.test/asked").text == "answered"
    assert len(answering.calls(record)) == 2


@mark.parametrize(
    "record, error, refused",
    [
        *(
            param(
                ErddapRecord,
                Answered(status_code=status).refusal,
                True,
                id = f"{status}"
            )
            for status in (429, 500, 502, 503, 504)
        ),
        param(ErddapRecord, Answered(status_code=404).refusal, False, id="404"),
        param(ErddapRecord, Answered(status_code=403).refusal, False, id="403"),
        param(
            ErddapRecord,
            coops_throttled().refusal,
            False,
            id = "the coops throttle at the erddap"
        ),
        param(
            CoopsLevels,
            coops_throttled().refusal,
            True,
            id = "the coops throttle"
        ),
        param(
            CoopsLevels,
            Answered(status_code=403).refusal,
            False,
            id = "another coops 403"
        ),
        param(
            CoopsInventory,
            Answered(status_code=504).refusal,
            True,
            id = "a coops 504"
        ),
        param(ErddapRecord, ReadTimeout(), True, id="read timeout"),
        param(ErddapRecord, ConnectTimeout(), True, id="connect timeout"),
        param(ErddapRecord, ChunkedEncodingError(), True, id="cut short"),
        param(AvisoPass, ChunkedEncodingError(), True, id="cut short at aviso"),
        param(AvisoPass, Truncated(), True, id="a dods answer cut short"),
        param(AvisoPass, Answered(status_code=404).refusal, False, id="an aviso 404"),
        param(
            ErddapRecord,
            Truncated(),
            False,
            id = "a dods answer cut short at the erddap"
        ),
        param(
            ErddapRecord,
            raised(Unreachable(), over=ConnectionResetError()),
            True,
            id = "reset"
        ),
        param(
            ErddapRecord,
            raised(Unreachable(), over=ConnectionRefusedError()),
            True,
            id = "refused"
        ),
        param(
            ErddapRecord,
            raised(Unreachable(), over=gaierror()),
            False,
            id = "unresolved"
        ),
        param(
            ErddapRecord,
            raised(SSLError(), over=Untrusted()),
            False,
            id = "untrusted"
        ),
        param(ErddapRecord, ValueError(), False, id="another error")
    ]
)
def test_each_record_reads_which_failures_a_later_attempt_may_pass(
    error   : BaseException,
    record  : type[Fetched],
    refused : bool
):
    """
    Asserts that a record retries the statuses its service answers past what
    it accepts, while it is busy, or while its front end fails, a timeout, a
    body cut short, and a connection the service refused or dropped, whereas
    a status no attempt changes, a host the machine cannot resolve, and a
    certificate it cannot trust are not, and that only a CO-OPS record reads
    the CO-OPS throttle's 403, and only an AVISO record a `.dods` answer cut
    short, as a refusal to retry.
    """
    assert record.refused(error) is refused


@mark.parametrize(
    "named, navd88",
    [
        param("NAVD88", True, id="navd88"),
        param("MLLW", False, id="another"),
        param(None, False, id="absent")
    ]
)
def test_a_dataset_reports_the_datum_its_water_level_sits_on(
    answering : Answering,
    named     : str | None,
    navd88    : bool
):
    """
    Asserts that the datum comes out of the attribute the server publishes
    on the water level variable and reads as NAVD 88 only under the server's
    own spelling, and that a dataset carrying no such attribute reads as
    none rather than raising, which is what the datasets mirroring a NOAA
    station do.
    """
    answering(ErddapVariables, erddap_info(datum=named))
    variables = ErddapVariables.from_dataset("Greenstream_tide_ME_BKS")

    assert variables.datum     == named
    assert variables.on_navd88 is navd88


@mark.parametrize(
    "flagged, platform, expected",
    [
        param(True, False, ["navd88_meters", "qartod_qc_rollup", "time"], id="flagged"),
        param(False, True, ["navd88_meters", "time"], id="greenstream")
    ]
)
def test_a_dataset_names_the_series_columns_it_publishes(
    answering : Answering,
    expected  : list[str],
    flagged   : bool,
    platform  : bool
):
    """
    Asserts that a dataset names the columns of a gauge's series it
    publishes in sorted order, carrying the flag column where it publishes
    one and leaving out the `station` variable a Greenstream dataset
    carries, which the series takes from the station catalog.
    """
    answering(ErddapVariables, erddap_info(flagged=flagged, platform=platform))

    assert ErddapVariables.from_dataset("Greenstream_tide_ME_BKS").series == expected


@mark.parametrize(
    "flagged, expected",
    [
        param(
            True,
            {"qartod_qc_rollup": {flag.value: flag.name for flag in QartodFlag}},
            id = "flagged"
        ),
        param(False, {}, id="unflagged")
    ]
)
def test_a_dataset_pairs_each_flag_code_with_the_name_the_server_gives_it(
    answering : Answering,
    expected  : dict[str, dict[int, str]],
    flagged   : bool
):
    """
    Asserts that each code the server prints in a flag column's
    `flag_values` reads back beside the name its `flag_meanings` gives
    at the same place, matching `QartodFlag` member for member. A dataset
    carrying no flag column reads as none.
    """
    answering(ErddapVariables, erddap_info(flagged=flagged))

    assert ErddapVariables.from_dataset("Hohonu_tide_Bath_ME").flags == expected


@mark.parametrize(
    "record",
    [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel) and model.__module__ == schemas.__name__
    ]
)
def test_every_field_a_record_declares_carries_a_description(record: type[BaseModel]):
    """
    Asserts that each field says what it holds, since a reference page
    renders a record from its descriptions and a field added without its
    attribute docstring would reach that page empty.
    """
    assert [
        name for name, field in record.model_fields.items() if not field.description
    ] == []


@mark.parametrize(
    "record, field, says",
    [
        param(CoopsEntry, "identifier", "spells `id`", id="coops-entry-identifier"),
        param(CoopsEntry, "state", "two-letter state code", id="coops-entry-state"),
        param(CoopsStation, "identifier", "first entry", id="coops-identifier"),
        param(CoopsStation, "latitude", "spells `lat`", id="coops-latitude"),
        param(CoopsStation, "longitude", "spells `lng`", id="coops-longitude"),
        param(CoopsStation, "retired", "removed the station", id="coops-retired"),
        param(ErddapDataset, "identifier", "datasetID", id="erddap-identifier"),
        param(ErddapDataset, "institution", "organization", id="erddap-institution"),
        param(ErddapDataset, "latitude", "minLatitude", id="erddap-latitude"),
        param(ErddapDataset, "longitude", "minLongitude", id="erddap-longitude"),
        param(ErddapDataset, "title", "dataset's title", id="erddap-title"),
        param(ErddapVariables, "columns", "columnNames", id="erddap-columns"),
        param(ErddapVariables, "rows", "in the order", id="erddap-rows"),
        param(HohonuStation, "sensors", "installation_sensors", id="hohonu-sensors")
    ]
)
def test_each_description_sits_on_the_field_it_documents(
    record : type[BaseModel],
    field  : str,
    says   : str
):
    """
    Asserts each description names the field it documents, mostly by the
    spelling the service itself gives that field. The formatter reorders a
    record's fields without moving the attribute docstrings beneath them, so
    every description can shift onto the field beside it, and `docs:render`
    would then rewrite the records page from the shifted declarations,
    leaving no drift for `repo:audit` to report.
    """
    assert says in record.model_fields[field].description


def test_a_dataset_takes_its_standing_and_its_column_from_its_vendor(vendor: Vendor):
    """
    Asserts that a gauge whose dataset id opens on a declared prefix, in any
    case, reads as declared, reads as an anchor exactly where its vendor is
    declared one, and files the vendor under the prefix lowercased, as the
    `vendor` column holds it.
    """
    dataset = erddap_dataset(f"{vendor.prefix.upper()}_tide_ME_X", "Rockland, ME")

    assert (dataset.declared, dataset.anchor, dataset.row["vendor"]) == (
        True, vendor.anchor, vendor.prefix
    )


def test_a_dataset_under_an_undeclared_prefix_is_undeclared_and_names_no_vendor():
    """
    Asserts that a dataset whose prefix no vendor is declared under reads
    as undeclared, which is how the catalog tells the gauges it leaves out
    from those it writes, and that asking for its vendor raises rather than
    reading it as any vendor.
    """
    dataset = erddap_dataset("acme_tide_ME_X", "Rockland, ME")

    assert not dataset.declared

    with raises(KeyError, match="acme"):
        dataset.vendor


@mark.parametrize(
    "answer, held, line",
    [
        param(
            Answered(
                status_code = 400,
                text        = '{"code": "InvalidQuery", "description": "too large"}'
            ),
            None,
            "400 for https://service.test/asked",
            id = "another refusal"
        ),
        param(
            Answered(
                headers     = {"Retry-After": "1465"},
                status_code = 429,
                text        = '{"error": {"code": "OVER_RATE_LIMIT"}}'
            ),
            None,
            "without an API key, which resets in 1465 seconds, and a key saved through "
            "`mise run data:login:usgs` or set in API_USGS_PAT raises it",
            id = "the hourly limit"
        ),
        param(
            Answered(status_code=429),
            None,
            "which resets in an unstated number of seconds, and a key saved through "
            "`mise run data:login:usgs` or set in API_USGS_PAT raises it",
            id = "the hourly limit naming no reset"
        ),
        param(
            Answered(headers={"Retry-After": "1465"}, status_code=429),
            Source.ENVIRONMENT,
            "past the hourly limit on requests with the key API_USGS_PAT supplies, "
            "which resets in 1465 seconds",
            id = "a keyed hourly limit"
        ),
        param(
            Answered(reason="Forbidden", status_code=403),
            Source.ENVIRONMENT,
            "https://service.test/asked rejected the key API_USGS_PAT supplies (403 "
            "Forbidden), so correct or unset it",
            id = "a rejected variable"
        ),
        param(
            Answered(reason="Forbidden", status_code=403),
            Source.NETRC,
            "https://service.test/asked rejected the key the api.waterdata.usgs.gov "
            "entry in ~/.netrc supplies (403 Forbidden), so run `mise run "
            "data:login:usgs` to save a new one",
            id = "a rejected entry"
        ),
        param(
            Answered(reason="Forbidden", status_code=403),
            None,
            "403 for https://service.test/asked",
            id = "a keyless 403"
        )
    ]
)
def test_a_usgs_refusal_raises_at_once_naming_the_limit_or_the_key(
    answer      : Answered,
    answering   : Answering,
    held        : Source | None,
    line        : str,
    monkeypatch : MonkeyPatch,
    waited      : list[float]
):
    """
    Asserts that a request the API refuses for any reason but its hourly
    limit or a rejected key, such as a window longer than the collection
    accepts, raises the refusal as it came, that the 429 past the limit
    raises naming the seconds its `Retry-After` gives until the limit
    resets, or an unstated number where it gives none, adding that a key
    raises the limit where none was sent, and that the 403 rejecting a key
    names where the key came from, each sent once, never waited on, and
    never naming the key.
    """
    match held:
        case Source.ENVIRONMENT : monkeypatch.setenv(UsgsLogin.variables, "s3cret")
        case Source.NETRC       : stored(UsgsLogin.host, UsgsLogin.account, "s3cret")

    answering(UsgsPage, answer)

    with raises(HTTPError) as refused:
        UsgsPage.collected(monitoring_location_id="USGS-01049505")

    assert str(refused.value).endswith(line)
    assert "s3cret" not in str(refused.value)
    assert (len(answering.calls(UsgsPage)), waited) == (1, [])


@mark.parametrize(
    "variable, entry, key",
    [
        param("s3cret", None, "s3cret", id="variable"),
        param(None, "saved", "saved", id="entry"),
        param("s3cret", "saved", "s3cret", id="variable-first"),
        param("", None, None, id="empty"),
        param(None, None, None, id="unset")
    ]
)
def test_a_usgs_request_carries_the_key_a_source_holds_in_one_header(
    entry       : str | None,
    key         : str | None,
    monkeypatch : MonkeyPatch,
    transport   : list[PreparedRequest],
    variable    : str | None
):
    """
    Asserts that a request to the API carries the key `API_USGS_PAT` holds,
    or else the one the `~/.netrc` entry holds, in its `X-Api-Key` header
    alone, never in its address and never as the HTTP Basic authorization
    `requests` would read from that entry, and carries no such header where
    neither holds a key, an empty variable holding none.
    """
    if variable is not None:
        monkeypatch.setenv(UsgsLogin.variables, variable)
    if entry:
        stored(UsgsLogin.host, UsgsLogin.account, entry)

    UsgsFetched.opened.__wrapped__(0).get(
        f"{UsgsFetched.service}/continuous/items",
        params = {"f": "json"}
    )

    (sent,) = transport

    assert sent.headers.get(UsgsLogin.header) == key
    assert "Authorization" not in sent.headers
    assert not any(secret in sent.url for secret in ("s3cret", "saved"))


@mark.parametrize(
    "transport, address",
    [
        param([], "https://service.test/items", id="another host"),
        param([], "http://api.waterdata.usgs.gov/ogcapi/v1/", id="plain http"),
        param(
            [(302, {"Location": "https://service.test/items"})],
            "https://api.waterdata.usgs.gov/ogcapi/v1/",
            id = "a redirect"
        )
    ],
    indirect = ["transport"]
)
def test_the_usgs_key_reaches_no_other_host(
    address     : str,
    monkeypatch : MonkeyPatch,
    transport   : list[PreparedRequest]
):
    """
    Asserts that a USGS session sends the key to no address but the API's
    host over HTTPS, whether a request names another host or plain HTTP or
    the API redirects it elsewhere.
    """
    monkeypatch.setenv(UsgsLogin.variables, "s3cret")
    UsgsFetched.opened.__wrapped__(0).get(address)

    elsewhere = [
        sent for sent in transport
        if not sent.url.startswith(f"https://{UsgsLogin.host}/")
    ]

    assert elsewhere
    assert all(UsgsLogin.header not in sent.headers for sent in elsewhere)


def test_a_hohonu_page_without_its_data_element_names_the_address(answering: Answering):
    """
    Asserts that a page carrying no `__NEXT_DATA__` element raises an error
    naming the address, rather than failing later on an empty body.
    """
    answering(HohonuStation, hohonu_page(embedded=False))

    with raises(ValueError, match="service.test/asked carries no __NEXT_DATA__"):
        HohonuStation.from_station("hohonu-246")


def test_a_malformed_netrc_fails_a_usgs_request_naming_the_file(
    monkeypatch : MonkeyPatch,
    transport   : list[PreparedRequest]
):
    """
    Asserts that a `~/.netrc` the standard library cannot read fails a
    request to the API naming the file and the line it broke on, as an error
    each fetch reports beside the gauge, before anything is sent.
    """
    monkeypatch.setattr(
        UsgsFetched,
        "opened",
        staticmethod(UsgsFetched.opened.__wrapped__)
    )
    netrc_path().write_text("machine\n", encoding="utf-8")

    with raises(RequestException, match="does not parse at line 2"):
        UsgsFetched.answered(f"{UsgsFetched.service}/continuous/items")

    assert transport == []


def test_a_refused_request_to_a_host_silent_for_ten_minutes_raises_at_once(
    answering   : Answering,
    monkeypatch : MonkeyPatch,
    waited      : list[float]
):
    """
    Asserts that a request refused by a host that has answered nothing for
    10 minutes raises at once rather than waiting for the host to reopen.
    """
    monkeypatch.setattr(pacing, "monotonic", lambda: 600)
    Pace.paces[urlsplit(ErddapRecord.service).netloc] = Pace(answered=0)
    answering(ErddapRecord, Answered(status_code=503))

    with raises(HTTPError, match="503"):
        ErddapRecord.answered(ErddapRecord.service)

    assert (waited, len(answering.calls(ErddapRecord))) == ([], 1)


def test_a_usgs_box_reaches_a_thousandth_of_a_degree_and_keeps_its_tidal_locations(
    answering: Answering
):
    """
    Asserts that the locations near a position are asked for inside a box a
    thousandth of a degree from it each way, west, south, east, and north,
    and that the tidal streams and the estuaries among them are kept.
    """
    answering(
        UsgsLocations,
        Answered(
            body = {
                "features": [
                    usgs_feature("USGS-01"),
                    usgs_feature("USGS-02", site_type="Stream"),
                    usgs_feature("USGS-03", site_type="Estuary")
                ]
            }
        )
    )

    found = UsgsLocations.from_position((-70.3817, 43.46163))

    assert [location.identifier for location in found.tidal] == ["USGS-01", "USGS-03"]
    assert found.matched is None
    assert answering.calls(UsgsLocations)[0]["params"]["bbox"] == (
        "-70.382700,43.460630,-70.380700,43.462630"
    )


@mark.network
def test_every_flag_column_on_the_erddap_carries_the_declared_flags(catalog: Catalog):
    """
    Asserts that each flag column the NERACOOS ERDDAP publishes for a
    low-cost gauge pairs its codes and names exactly as `QartodFlag` does,
    naming the station and the column of any that differs, run by hand
    before a release to catch the server changing them.
    """
    read = {
        (station, column): pairs
        for station in catalog.low_cost[KEY]
        for column, pairs in ErddapVariables.from_dataset(station).flags.items()
    }

    assert read
    assert read == dict.fromkeys(read, {flag.value: flag.name for flag in QartodFlag})


@mark.parametrize("searched", [param(False, id="search"), param(True, id="listing")])
def test_a_catalog_the_erddap_answers_with_a_page_raises_naming_it(
    answering : Answering,
    searched  : bool
):
    """
    Asserts that a search or a listing the ERDDAP answers with a page in
    place of its CSV table, as a server's front end can with a 200, raises
    `HTTPError` naming the address and the page rather than reading the page
    as a table.
    """
    answering(
        ErddapCatalog,
        *[Answered(content=b"griddap,Dataset ID\n,Hohonu_tide_Bath_ME")] * searched,
        Answered(text="<html>Down for maintenance</html>")
    )

    with raises(HTTPError, match="answered <html>Down for maintenance</html>"):
        ErddapCatalog.from_service()


@mark.parametrize(
    "begin, expected",
    [
        param("2007-10-01T05:00:00+00:00", utc(2007, 10, 1, 5), id="a series"),
        param(None, None, id="no series")
    ]
)
def test_a_usgs_series_reads_the_instant_its_first_reading_was_taken(
    answering : Answering,
    begin     : str | None,
    expected  : datetime | None
):
    """
    Asserts that the series metadata of a location's gage height is asked
    for under the statistic USGS files a series of points under, and that a
    location recording no such series reads as beginning at no instant.
    """
    answering(UsgsTimeSeries, usgs_series(begin))

    assert UsgsTimeSeries.from_location("USGS-01049505").begin == expected
    assert answering.calls(UsgsTimeSeries)[0]["params"] == {
        "f": "json",
        "monitoring_location_id" : "USGS-01049505",
        "parameter_code"         : "00065",
        "skipGeometry"           : "true",
        "statistic_id"           : "00011"
    }


@mark.parametrize(
    "method, surveyed",
    [
        param(
            "GNSS2 - Level 2 Quality Survey Grade Global Navigation Satellite System",
            True,
            id = "gnss"
        ),
        param("Differentially corrected Global Positioning System.", True, id="dgps"),
        param("Interpolated from Digital Elevation Model", False, id="elevation model"),
        param("Interpolated from topographic map", False, id="map"),
        param(None, False, id="no method")
    ]
)
def test_a_usgs_altitude_counts_as_surveyed_unless_usgs_interpolated_it(
    method   : str | None,
    surveyed : bool
):
    """
    Asserts that a location's altitude reads as set by a survey wherever
    USGS names a method that did not interpolate it from a map or a model.
    """
    assert UsgsLocation.model_validate(usgs_feature(method=method)).surveyed is surveyed


@mark.parametrize(
    "failure",
    [
        param(ReadTimeout("read timed out"), id="unanswered"),
        param(ChunkedEncodingError("connection broken"), id="cut off"),
        param(
            raised(Unreachable("connection aborted"), over=ConnectionResetError()),
            id = "dropped"
        )
    ]
)
def test_a_usgs_page_the_api_leaves_unanswered_or_cuts_off_is_sent_again(
    answering : Answering,
    failure   : Exception,
    waited    : list[float]
):
    """
    Asserts that a page the API leaves unanswered past the timeout, cuts off
    partway, or drops the connection on is sent again to the same address
    once the host reopens, after a wait drawn from the first second, and
    read whole.
    """
    answering(
        UsgsPage,
        failure,
        usgs_page(
            (
                "2026-03-01T00:00:00+00:00", 3.5, "Approved",
                None, "2026-04-30T18:19:04+00:00"
            )
        )
    )

    assert UsgsPage.collected(monitoring_location_id="USGS-01049505").height == 1
    assert answering.calls(UsgsPage)[0] == answering.calls(UsgsPage)[1]
    assert len(waited) == 1
    assert 0 <= waited[0] <= 1


@mark.parametrize(
    "header, slept",
    [
        param("30", 30.5, id="seconds"),
        param("Wed, 21 Oct 2015 07:28:00 GMT", 0.5, id="a date passed"),
        param("soon", 0.5, id="unreadable"),
        param("Wed, 21 Oct 99999999999 07:28:00 GMT", 0.5, id="a date out of range")
    ]
)
def test_a_refusal_closes_its_host_as_long_as_its_retry_after_header_asks(
    answering   : Answering,
    header      : str,
    monkeypatch : MonkeyPatch,
    slept       : float,
    waited      : list[float]
):
    """
    Asserts that a request refused with a `Retry-After` header is sent again
    once its host reopens after the wait the header asks for, in seconds or
    until a date, or after none where the header cannot be read, lengthened
    by the wait drawn from the window, here half of its first second.
    """
    answering(
        ErddapRecord,
        Answered(headers={"Retry-After": header}, status_code=429),
        Answered(text="answered")
    )
    monkeypatch.setattr(wait.random, "uniform", lambda low, high: high / 2)

    assert ErddapRecord.answered(ErddapRecord.service).text == "answered"
    assert (waited, len(answering.calls(ErddapRecord))) == (approx([slept]), 2)


def test_a_usgs_location_reads_its_gage_datum_and_position(answering: Answering):
    """
    Asserts that a location is asked for by its id and reads its altitude
    in feet, the accuracy and the datum of that altitude, and its position
    longitude first.
    """
    answering(UsgsLocation, Answered(body=usgs_feature()))
    location = UsgsLocation.from_identifier("USGS-01049505")

    assert (
        location.identifier, location.altitude, location.accuracy,
        location.position, location.on_navd88, location.tidal
    ) == ("USGS-01049505", -0.9, 0.1, (-69.7694444444444, 44.2302777777778), True, True)
    assert answering.calls(UsgsLocation)[0]["url"] == (
        f"{UsgsFetched.service}/monitoring-locations/items/USGS-01049505"
    )


def test_a_usgs_query_follows_each_next_link_and_reads_every_page(answering: Answering):
    """
    Asserts that a query sends the parameters every query shares with its
    own on the first page alone, follows the address each page names as the
    next, and reads every page's readings in the order they arrived, the
    gage height in feet, the approval as whether USGS approved the reading,
    and the qualifier codes as a list.
    """
    answering(
        UsgsPage,
        usgs_page(
            (
                "2026-03-01T00:00:00+00:00", 3.51, "Approved",
                None, "2026-04-30T18:19:04.827271+00:00"
            ),
            following = "https://api.test/next"
        ),
        usgs_page(
            (
                "2026-03-01T00:06:00+00:00", 3.4, "Provisional",
                ["FORCEINTERPOLATION"],
                "2026-03-01T00:08:18+00:00"
            )
        )
    )

    frame = UsgsPage.collected(
        monitoring_location_id = "USGS-01049505",
        time = "2026-03-01T00:00:00Z/.."
    )

    assert frame.rows() == [
        (
            3.51,
            utc(2026, 4, 30, 18, 19, 4, 827271),
            utc(2026, 3, 1),
            None, True
        ),
        (
            3.4,
            utc(2026, 3, 1, 0, 8, 18),
            utc(2026, 3, 1, 0, 6),
            ["FORCEINTERPOLATION"],
            False
        )
    ]
    assert [call["url"] for call in answering.calls(UsgsPage)] == [
        f"{UsgsFetched.service}/continuous/items",
        "https://api.test/next"
    ]
    assert answering.calls(UsgsPage)[0]["params"] == UsgsPage.asked | {
        "monitoring_location_id": "USGS-01049505",
        "time": "2026-03-01T00:00:00Z/.."
    }
    assert answering.calls(UsgsPage)[1]["params"] == {}


def test_a_usgs_request_reads_its_answer_through_the_read_it_is_given(
    answering: Answering
):
    """
    Asserts that a request to the API reads the response it answers with
    through the `read` a caller names, sending none of it as the query.
    """
    answering(UsgsPage, Answered(body={"features": []}))

    assert UsgsPage.answered(
        f"{UsgsPage.service}/continuous/items",
        limit = "1",
        read  = lambda response: response.json()["features"]
    ) == []
    assert answering.calls(UsgsPage)[0]["params"] == {"limit": "1"}


def test_coops_roster_keeps_the_maine_stations(answering: Answering):
    """
    Asserts that the roster reports the identifier of every Maine station in
    ascending order and leaves every other state out.
    """
    answering(
        CoopsRoster,
        coops_listing(("8418150", "ME"), ("8423898", "NH"), ("8410140", "ME"))
    )

    assert CoopsRoster.from_service().maine == ["8410140", "8418150"]


def test_each_record_asks_the_address_and_query_its_service_documents(
    answering: Answering
):
    """
    Asserts that each record requests the documented path with the query
    that service needs and carries a timeout, since a request without one
    can hang a rebuild indefinitely.
    """
    answering(
        CoopsRoster, coops_listing(("8418150", "ME"))
    )
    answering(CoopsStation, coops_station())
    answering(HohonuStation, hohonu_page())

    CoopsRoster.from_service()
    CoopsStation.from_identifier("8419317")
    HohonuStation.from_station("hohonu-246")

    assert answering.calls(CoopsRoster) == [{
        "timeout": 60,
        "url": "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json",
        "params": {"type": "waterlevels"}
    }]
    assert answering.calls(CoopsStation)[0]["params"] == {
        "expand" : "benchmarks,details,datums",
        "units"  : "metric"
    }
    assert answering.calls(CoopsStation)[0]["url"].endswith("/stations/8419317.json")
    assert answering.calls(
        HohonuStation
    )[0]["url"] == "https://dashboard.hohonu.io/station/hohonu-246/x"


@mark.parametrize(
    "named, datum, height",
    [
        param("K 22 1934", Datum.MLLW, 18.126, id="listed"),
        param("K 22 1934", Datum.MSL, None, id="another datum"),
        param("NO 13 1975", Datum.MLLW, None, id="another mark")
    ]
)
def test_a_bench_mark_sheet_reads_a_height_only_where_its_table_lists_it(
    answering : Answering,
    datum     : Datum,
    height    : float | None,
    named     : str
):
    """
    Asserts that a sheet is asked for at the station's own page and reads a
    mark's height above a datum only where its table lists both.
    """
    answering(CoopsSheet, coops_sheet(("K 22 1934", 18.126, 14.79)))

    assert CoopsSheet.from_station("8413320").height(named, datum=datum) == height
    assert answering.calls(CoopsSheet)[0]["url"] == f"{CoopsSheet.service}/8413320.html"


def test_the_dataset_listing_finds_every_gauge_publishing_a_water_level(
    answering: Answering
):
    """
    Asserts that the listing searches the server by the CF standard name
    every water level on it carries rather than by a pattern the dataset ids
    follow, reads each one it found out of `allDatasets`, and keeps only the
    Maine gauges.

    The search answers with a Maine gauge beside a New Hampshire one, so the
    Maine subset has something to leave out, and `allDatasets` answers with
    a third the search never found, so the filter has something to drop.
    """
    listing = "\n".join(
        [
            "minLatitude,minLongitude,institution,title,datasetID",
            "degrees_north,degrees_east,,,",
            "43.8943,-69.8148,Gulf of Maine Research Institute,"
            '"Maine Maritime Museum, Bath, Maine",Hohonu_tide_Bath_ME',
            "43.0921,-70.8644,Gulf of Maine Research Institute,"
            '"Adams Point, NH tide gauge",Hohonu_tide_Adams_Point_NH',
            "43.8943,-69.8148,Gulf of Maine Research Institute,"
            '"Maine Maritime Museum, Bath, Maine",Hohonu_temperature_Bath_ME'
        ]
    )
    answering(
        ErddapCatalog,
        Answered(
            content = b"\n".join(
                [
                    b"griddap,Dataset ID", b",Hohonu_tide_Bath_ME",
                    b",Hohonu_tide_Adams_Point_NH"
                ]
            )
        ),
        Answered(content=listing.encode())
    )
    carried = ErddapCatalog.from_service()

    assert "sea_surface_height_above_geopotential_datum" in answering.calls(
        ErddapCatalog
    )[0]["url"]
    assert "allDatasets" in answering.calls(ErddapCatalog)[1]["url"]
    assert [dataset.identifier for dataset in carried.datasets] == [
        "Hohonu_tide_Bath_ME", "Hohonu_tide_Adams_Point_NH"
    ]
    assert [dataset.identifier for dataset in carried.maine] == ["Hohonu_tide_Bath_ME"]


def test_the_session_carries_this_project_in_its_user_agent():
    """
    Asserts that the session every record's requests share on one thread
    identifies this project, which the Hohonu dashboard needs, since it
    refuses the `User-Agent` a bare Python client sends, and that every
    record reads the same session rather than opening one of its own.
    """
    assert CoopsRoster.connection() is HohonuStation.connection()
    assert "tidemark" in HohonuStation.connection().headers["User-Agent"]


def test_the_session_is_one_per_thread():
    """
    Asserts that each thread reads a session of its own, so two workers of
    a fetch never share one, while one thread reads the same session each
    time.
    """
    with ThreadPoolExecutor(2) as workers:
        threaded = workers.submit(ErddapRecord.connection).result()

    assert ErddapRecord.connection() is ErddapRecord.connection()
    assert threaded is not ErddapRecord.connection()


@mark.parametrize(
    "graded, listed, chosen",
    [
        param(
            {},
            [("3320 D 2006", 5.943, 2.607), ("K 22 1934", 18.126, 14.79)],
            K22_OFFSET,
            id = "k 22"
        ),
        param(
            {"vertical_class": "1"},
            [("3320 D 2006", 5.943, 2.607), ("K 22 1934", 18.126, 14.79)],
            VDATUM_OFFSET,
            id = "no tolerated mark"
        ),
        param(
            {},
            [("3320 D 2006", 5.943, 2.607)],
            VDATUM_OFFSET,
            id = "a tolerated mark the sheet leaves out"
        )
    ]
)
def test_a_coops_station_without_a_navd_88_tie_measures_its_offset_from_its_marks(
    answering : Answering,
    chosen    : Offset,
    graded    : dict[str, str],
    listed    : list[tuple[str, float, float]]
):
    """
    Asserts that Bar Harbor, whose datum table lists no NAVD 88, measures
    its offset from `K 22`, the one published mark NGS gives an adjusted
    NAVD 88 height of a tolerated order and class, beside VDatum's on mean
    lower low water at the station, and falls back on VDatum's where no mark
    is tolerated or the sheet gives the tolerated mark no height.
    """
    answering(
        CoopsStation,
        coops_station(
            benchmarks = [
                coops_benchmark(),
                coops_benchmark("841 3320 D", pid=None, stamping="3320 D 2006")
            ],
            datums     = {"MLLW": 1.058},
            identifier = "8413320",
            latitude   = BAR_HARBOR.latitude,
            longitude  = BAR_HARBOR.longitude,
            name       = "Bar Harbor"
        )
    )
    answering(CoopsSheet, coops_sheet(*listed))
    answering(NgsMarks, Answered(body=[ngs_mark(**graded)]))
    answering(VdatumConversion, vdatum_answer())
    tie = CoopsStation.from_identifier("8413320").tie

    assert tie.chosen == chosen
    assert tie.vdatum == VDATUM_OFFSET
    assert answering.calls(NgsMarks)[0]["params"] == {"pid": "PE0281"}
    assert answering.calls(VdatumConversion)[0]["params"]["s_v_frame"] == "MLLW"


@mark.parametrize(
    "feature, agency",
    [
        param(
            usgs_feature(
                accuracy = 4.3,
                altitude = 0.0,
                method   = "Interpolated from Digital Elevation Model"
            ),
            Offset(meters=0.0, route=Route.AGENCY, uncertainty_m=4.3 * 0.3048),
            id = "camp ellis"
        ),
        param(usgs_feature(), None, id="surveyed"),
        param(
            usgs_feature(altitude=None, method="Interpolated from topographic map"),
            None,
            id = "no altitude"
        ),
        param(
            usgs_feature(accuracy=None, method="Interpolated from topographic map"),
            None,
            id = "no accuracy"
        ),
        param(
            usgs_feature(datum="NGVD29", method="Interpolated from topographic map"),
            None,
            id = "another datum"
        )
    ]
)
def test_a_usgs_location_carries_an_unsurveyed_altitude_as_its_offset(
    agency  : Offset | None,
    feature : dict[str, object]
):
    """
    Asserts that a location whose altitude no survey set carries it on NAVD
    88 as its offset at the accuracy USGS states, both in meters, as Camp
    Ellis's 0.0 ft give or take 4.3 ft, and that a surveyed altitude, one
    without an accuracy, or one on another datum carries none.
    """
    assert UsgsLocation.model_validate(feature).tie == Tie(agency=agency)
