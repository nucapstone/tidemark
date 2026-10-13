"""
Pins the record each service answers with, covering the request it sends,
the session each thread sends it through and the refusals that session
retries, the values it reads back, and what it does with an answer it cannot
read, beside the codes each flag column pairs with a name.
"""

from collections.abc     import Callable
from common.services     import (
    Answered,
    Answering,
    coops_listing,
    coops_station,
    erddap_dataset,
    erddap_info,
    hohonu_page
)
from concurrent.futures import ThreadPoolExecutor
from inspect            import getmembers, isclass
from pydantic           import BaseModel, ValidationError
from pytest             import mark, param, raises
from requests           import HTTPError

from tidemark.gauges         import schemas
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY, QartodFlag
from tidemark.gauges.schemas import (
    CoopsEntry,
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapRecord,
    ErddapVariables,
    HohonuStation,
    Positioned
)
from tidemark.gauges.vendors import Vendor


def test_a_coops_station_without_its_details_block_refuses_to_validate(
    answering: Answering
):
    """
    Asserts that a response fetched without `expand=details` raises rather
    than reading a station NOAA has removed as one it still operates, which
    would file Wells under a dataset the ERDDAP does not carry.
    """
    answering(CoopsStation, coops_station(details=False))

    with raises(ValidationError, match="stations.0.details.removed"):
        CoopsStation.from_identifier("8419317")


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


@mark.parametrize("status", [404, 500], ids=["missing", "broken"])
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

    assert round(dataset.apart_from(elsewhere), 4) == 0.0022
    assert dataset.apart_from(dataset) == 0


@mark.parametrize(
    "record, expected",
    [
        (
            lambda: erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME"),
            (-69.8148, 43.8943)
        ),
        (
            lambda: CoopsStation.model_validate(
                {
                    "stations": [{
                        "id"      : "8418150",
                        "lat"     : 43.658054,
                        "lng"     : -70.24416,
                        "name"    : "Portland",
                        "details" : {"removed": ""}
                    }]
                }
            ),
            (-70.24416, 43.658054)
        )
    ],
    ids = ["erddap", "coops"]
)
def test_every_position_reads_longitude_first(
    record   : Callable[[], Positioned],
    expected : tuple[float, float]
):
    """
    Asserts that a position is `(longitude, latitude)`, which is the
    order this package uses wherever a pair is passed and the order
    `always_xy=True` expects, so the geodesy step never has to guess which
    way round it is.
    """
    assert record().position == expected


@mark.parametrize(
    "suffix",
    [" {} tide gauge", ", {} (RADAR) tide gauge", ""],
    ids = ["tide-gauge", "sensor", "no-suffix"]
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
    "removed, key, retired",
    [("", "NWLON_8419317", None), ("2022-08-03 00:00:00", "8419317", "2022-08-03")],
    ids = ["operating", "removed"]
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
        ("Hohonu_tide_Bath_ME", "Maine Maritime Museum, Bath, Maine", "ME"),
        ("Hohonu_tide_Machias_radar", "Machias, ME, Hohonu (RADAR) tide gauge", "ME"),
        ("Hohonu_tide_Squamscott_River_Mouth_NH", "Squamscott River Mouth", "NH"),
        ("Greenstream_tide_RI_OBI", "Old Harbor, Block Island, RI", "RI"),
        ("Hohonu_tide_Saugus_MA", "Fox Hill Yacht Club, Saugus, MA", "MA"),
        ("Some_dataset", "A gauge somewhere", None),
        ("Hohonu_tide_Border_ME", "A gauge in New Hampshire", None)
    ],
    ids = [
        "spelled", "title-only", "id-only", "rhode-island",
        "massachusetts", "none", "conflict"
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
        ([{"sensor_type": "Ultrasonic"}], "ultrasonic"),
        ([{"sensor_type": "Radar"}], "radar"),
        ([{"sensor_type": "Radar"}, {"sensor_type": "Ultrasonic"}], "radar"),
        ([], None)
    ],
    ids = ["ultrasonic", "radar", "several", "none"]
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


def test_a_hohonu_page_without_its_data_element_names_the_address(answering: Answering):
    """
    Asserts that a page carrying no `__NEXT_DATA__` element raises an error
    naming the address, rather than failing later on an empty body.
    """
    answering(HohonuStation, hohonu_page(embedded=False))

    with raises(ValueError, match="service.test/asked carries no __NEXT_DATA__"):
        HohonuStation.from_station("hohonu-246")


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
    roster = answering(
        CoopsRoster, coops_listing(("8418150", "ME"))
    )
    station = answering(CoopsStation, coops_station())
    gauge   = answering(HohonuStation, hohonu_page())

    CoopsRoster.from_service()
    CoopsStation.from_identifier("8419317")
    HohonuStation.from_station("hohonu-246")

    assert roster.calls == [{
        "timeout": 60,
        "url": "https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json",
        "params": {"type": "waterlevels"}
    }]
    assert station.calls[0]["params"] == {"expand": "details"}
    assert station.calls[0]["url"].endswith("/stations/8419317.json")
    assert gauge.calls[0]["url"] == "https://dashboard.hohonu.io/station/hohonu-246/x"


def test_hohonu_position_reads_longitude_first(answering: Answering):
    """
    Asserts the dashboard's position takes the same order as every other,
    read through the request path rather than from a constructed model.
    """
    answering(HohonuStation, hohonu_page(latitude=44.154, longitude=-68.6629))

    assert HohonuStation.from_station("hohonu-246").position == (-68.6629, 44.154)


@mark.parametrize(
    "named, navd88",
    [("NAVD88", True), ("MLLW", False), (None, False)],
    ids = ["navd88", "another", "absent"]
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
        (True, False, ["navd88_meters", "qartod_qc_rollup", "time"]),
        (False, True, ["navd88_meters", "time"])
    ],
    ids = ["flagged", "greenstream"]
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
    server = answering(
        ErddapCatalog,
        Answered(
            text = "Dataset ID\nHohonu_tide_Bath_ME\nHohonu_tide_Adams_Point_NH\n"
        ),
        Answered(text=listing)
    )
    carried = ErddapCatalog.from_service()

    assert "sea_surface_height_above_geopotential_datum" in server.calls[0]["url"]
    assert "allDatasets" in server.calls[1]["url"]
    assert [dataset.identifier for dataset in carried.datasets] == [
        "Hohonu_tide_Bath_ME", "Hohonu_tide_Adams_Point_NH"
    ]
    assert [dataset.identifier for dataset in carried.maine] == ["Hohonu_tide_Bath_ME"]


@mark.parametrize(
    "flagged, expected",
    [
        (True, {"qartod_qc_rollup": {flag.value: flag.name for flag in QartodFlag}}),
        (False, {})
    ],
    ids = ["flagged", "unflagged"]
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
    ],
    ids = lambda model: model.__name__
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
    would then rewrite the reference page from the shifted declarations,
    leaving no drift for `repo:audit` to report.
    """
    assert says in record.model_fields[field].description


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


def test_the_session_retries_a_429_as_long_as_the_server_asks():
    """
    Asserts that the session retries a request the server refuses with a
    429, the status ERDDAP answers past the requests it accepts from one
    address, waiting as long as the server's `Retry-After` header asks.
    """
    retry = (
        ErddapRecord.connection()
                    .get_adapter("https://data.neracoos.org").max_retries
    )

    assert retry.is_retry("GET", 429)
    assert retry.respect_retry_after_header


@mark.network
def test_every_flag_column_on_the_erddap_carries_the_declared_flags():
    """
    Asserts that each flag column the NERACOOS ERDDAP publishes for a
    low-cost gauge pairs its codes and names exactly as `QartodFlag` does,
    naming the station and the column of any that differs, run by hand
    before a release to catch the server changing them.
    """
    read = {
        (station, column): pairs
        for station in Catalog.shipped().low_cost[KEY]
        for column, pairs in ErddapVariables.from_dataset(station).flags.items()
    }

    assert read
    assert read == dict.fromkeys(read, {flag.value: flag.name for flag in QartodFlag})
