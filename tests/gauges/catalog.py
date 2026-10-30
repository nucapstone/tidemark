"""
Pins the station catalog itself, covering the table the package ships, the
rebuild that reads every service, every gauge and station at once, and the
lines a drift comparison reports.
"""

from collections.abc import Callable, Iterator
from common.series   import saved_levels, utc, whole_month
from common.services     import (
    Answered,
    Answering,
    coops_listing,
    coops_station,
    erddap_dataset,
    erddap_info,
    hohonu_page,
    usgs_feature,
    vdatum_answer
)
from common.tables       import tabulated
from datetime            import date
from importlib.resources import files
from pathlib             import Path
from polars              import DataFrame, List, String, col, concat, read_parquet, when
from polars.testing      import assert_frame_equal
from pytest              import MonkeyPatch, approx, fixture, mark, param
from threading           import Barrier

from tidemark.docs.outputs   import Table
from tidemark.gauges.catalog import Catalog, load_series
from tidemark.gauges.frames  import COOPS, Instant, KEY, NERACOOS, SeriesSchema, StationSchema
from tidemark.gauges.ranges  import Range
from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation,
    UsgsLocations
)
from tidemark.gauges.series     import ErddapSeries, UsgsSeries
from tidemark.gauges.vendors    import Vendor
from tidemark.geodesy.datums    import Datum
from tidemark.geodesy.offsets   import Route
from tidemark.identity.terminal import Item, Notice, Sheet
from tidemark.pipeline.config   import Span


def cell(frame: DataFrame, key: str, name: str) -> object:
    """
    Reads the `name` column of the row `key` identifies, which is the lookup
    a table carrying no index takes.

    Returns:
        That cell's value.
    """
    return frame.filter(col(KEY) == key)[name].item()


def one_station(station: str, **fields: object) -> DataFrame:
    """
    Builds a one-row table the schema accepts, indexed by `station`, with
    `fields` overriding the defaults.

    Returns:
        That table, so a test states only the columns its own assertion
        reads.
    """
    return DataFrame(
        [
            {
                "anchor"    : False,
                "latitude"  : 43.9,
                "longitude" : -69.8,
                "name"      : "Bath",
                "operator"  : "Gulf of Maine Research Institute",
                "source"    : "neracoos",
                "station"   : station,
                **fields
            }
        ]
    )


@fixture
def publishing(monkeypatch: MonkeyPatch) -> Callable[..., None]:
    """
    Hands a test the means to pose what the server holds, without a request
    reaching it.

    Returns:
        A function pointing `ErddapCatalog.from_service` at the datasets
        it is given.
    """
    def point(*datasets: ErddapDataset):
        """
        Points `ErddapCatalog.from_service` at `datasets`.
        """
        monkeypatch.setattr(
            ErddapCatalog,
            "from_service",
            classmethod(lambda cls: ErddapCatalog(datasets=list(datasets)))
        )

    return point


@fixture(scope="module")
def reordered(catalog: Catalog) -> DataFrame:
    """
    Sorts the columns of the table the package ships into reverse
    alphabetical order, a different order from the one the schema declares.
    """
    return catalog.stations.select(sorted(catalog.stations.columns, reverse=True))


@fixture
def rostered(answering: Answering):
    """
    Answers the CO-OPS listing with no station in it, beside the
    single-station response Wells then takes, so a test poses only the
    service whose answer it is about.
    """
    answering(CoopsRoster, coops_listing())
    answering(CoopsStation, coops_station(removed="2022-08-03 00:00:00"))


@mark.parametrize(
    "datum, named, spelled",
    [
        param("MLLW", "'MLLW'", Datum.MLLW, id="another"),
        param(None, "no datum", None, id="absent")
    ]
)
@mark.usefixtures("rostered", "shipped")
def test_assembled_notices_a_gauge_not_on_navd88(
    answering  : Answering,
    datum      : str | None,
    named      : str,
    publishing : Callable,
    spelled    : Datum | None
):
    """
    Asserts that a gauge whose water level sits on some datum other than
    NAVD 88, and a gauge naming none at all, each report it, since every
    height the comparison reads has to share one reference before a
    satellite pass can be matched against a gauge, and that the row records
    the datum in the spelling `Datum` declares, or none.
    """
    answering(
        HohonuStation,
        hohonu_page(
            latitude  = 43.8943,
            longitude = -69.8148,
            sensors   = [{"sensor_type": "Radar"}]
        )
    )
    answering(ErddapVariables, erddap_info(datum=datum))
    publishing(erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME"))
    built = Catalog.assembled()

    assert built.notices == [
        Notice(item="Hohonu_tide_Bath_ME", reason=f"names {named} rather than NAVD 88")
    ]
    assert cell(built.stations, "Hohonu_tide_Bath_ME", "datum") == spelled


@mark.usefixtures("rostered", "shipped")
def test_assembled_adds_a_gauge_the_table_never_carried(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a gauge the ERDDAP publishes and the shipped table has
    never carried joins the rebuilt table with every column no service
    publishes left empty, and that the rebuild names it as mapping to no
    Hohonu station.
    """
    answering(ErddapVariables, erddap_info())
    publishing(erddap_dataset("Hohonu_tide_Castine_ME", "Castine, ME"))
    built = Catalog.assembled()

    assert cell(built.stations, "Hohonu_tide_Castine_ME", "hohonu") is None
    assert built.notices == [
        Notice(item="Hohonu_tide_Castine_ME", reason="no Hohonu station, sensor unread")
    ]


@mark.usefixtures("rostered", "shipped")
def test_assembled_notices_a_gauge_the_two_services_place_apart(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a gauge the dashboard places more than a thousandth of
    a degree from where the ERDDAP does reports both positions, since the
    comparison against a satellite pass rests on the gauge sitting where the
    catalog says it does.
    """
    answering(HohonuStation, hohonu_page(latitude=43.8445, longitude=-69.6409))
    answering(ErddapVariables, erddap_info())

    publishing(
        erddap_dataset(
            identifier = "Hohonu_tide_Boothbay_Harbor_ME",
            latitude   = 43.8423,
            longitude  = -69.64,
            title      = "Boothbay Harbor, ME"
        )
    )

    assert Catalog.assembled().notices == [
        Notice(
            item   = "Hohonu_tide_Boothbay_Harbor_ME",
            reason = "no sensor type from hohonu-169"
        ),
        Notice(
            item   = "Hohonu_tide_Boothbay_Harbor_ME",
            reason = "hohonu-169 places it at 43.8445,-69.6409, not 43.8423,-69.6400"
        )
    ]


@mark.usefixtures("rostered")
def test_assembled_notices_a_supplied_column_the_table_no_longer_carries(
    publishing : Callable,
    shipped    : Path
):
    """
    Asserts that a rebuild says so when the shipped table lacks a column
    no service publishes, rather than silently writing the stakeholder's
    surveyed elevations back as empty.
    """
    publishing()
    read_parquet(shipped).drop("survey_date").write_parquet(shipped)

    assert Catalog.assembled().notices == [
        Notice(
            item   = "survey_date",
            reason = "absent from the shipped table, read as empty"
        )
    ]


@mark.usefixtures("rostered", "shipped")
def test_assembled_sets_aside_a_gauge_no_vendor_is_declared_for(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a gauge whose dataset id opens on a prefix no vendor is
    declared under stays out of the rebuilt table, unread, and is named in
    a notice and in `undeclared`, while the rebuild still writes every gauge
    it can, so a gauge the ERDDAP adds under a vendor the catalog has not
    met leaves the rest of the rebuild standing.
    """
    answering(ErddapVariables, erddap_info())
    publishing(
        erddap_dataset("acme_tide_ME_X", "Somewhere, ME"),
        erddap_dataset("Hohonu_tide_Castine_ME", "Castine, ME")
    )
    built = Catalog.assembled()

    assert built.stations[KEY].to_list() == ["8419317", "Hohonu_tide_Castine_ME"]
    assert built.undeclared == ["acme_tide_ME_X"]
    assert built.notices == [
        Notice(
            item   = "Hohonu_tide_Castine_ME",
            reason = "no Hohonu station, sensor unread"
        ),
        Notice(
            item   = "acme_tide_ME_X",
            reason = (
                "opens on 'acme', which no vendor is declared under, so the table "
                "leaves it out"
            )
        )
    ]


@mark.usefixtures("rostered", "shipped")
def test_assembled_reads_the_catalog_it_is_given(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a rebuild handed a catalog carries that catalog's supplied
    columns forward rather than reading the shipped file again, which is the
    path `tidemark catalog` takes when it compares the live answer against
    the table it already read.
    """
    answering(ErddapVariables, erddap_info())
    answering(HohonuStation, hohonu_page(sensors=[{"sensor_type": "Radar"}]))
    publishing(erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME"))

    carried = Catalog(stations=one_station("Hohonu_tide_Bath_ME", hohonu="hohonu-999"))
    built   = Catalog.assembled(carried)

    assert cell(built.stations, "Hohonu_tide_Bath_ME", "hohonu") == "hohonu-999"


@mark.usefixtures("shipped")
def test_assembled_reads_every_gauge_and_every_station_at_once(
    answering   : Answering,
    monkeypatch : MonkeyPatch,
    publishing  : Callable
):
    """
    Asserts that a rebuild reads the two listings at once, then each gauge
    the ERDDAP lists and each NOAA station at once, each read waiting until
    every other has started before any finishes, and files every one of
    them.
    """
    listed  = Barrier(2, timeout=10)
    met     = Barrier(4, timeout=10)
    reading = Catalog.read_gauge
    asking  = CoopsStation.from_identifier

    def waiting(read: Callable[[], object]) -> Callable[[], object]:
        """
        Hands back `read`, waiting first until the other listing has
        started.
        """
        def waited() -> object:
            """
            Waits for the other listing to start, then reads this one.
            """
            listed.wait()
            return read()

        return waited

    def read_gauge(
        self    : Catalog,
        dataset : ErddapDataset
    ) -> tuple[dict[str, object], list[str]]:
        """
        Waits for every other read to start, then reads the gauge.
        """
        met.wait()
        return reading(self, dataset)

    def from_identifier(identifier: str) -> CoopsStation:
        """
        Waits for every other read to start, then reads the station.
        """
        met.wait()
        return asking(identifier)

    answering(CoopsRoster, coops_listing(("8418150", "ME")))
    answering(
        CoopsStation,
        coops_station(identifier="8418150", name="Portland"),
        coops_station(name="Wells", removed="2022-08-03 00:00:00")
    )
    answering(HohonuStation, hohonu_page(latitude=43.8943, longitude=-69.8148))
    answering(ErddapVariables, erddap_info(), erddap_info())
    publishing(
        erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME"),
        erddap_dataset("Greenstream_tide_ME_BKS", "Verona Bridge, Bucksport, ME")
    )
    monkeypatch.setattr(Catalog, "read_gauge", read_gauge)
    monkeypatch.setattr(CoopsStation, "from_identifier", from_identifier)

    for record in (ErddapCatalog, CoopsRoster):
        monkeypatch.setattr(record, "from_service", waiting(record.from_service))

    assert sorted(Catalog.assembled().stations[KEY]) == [
        "8419317", "Greenstream_tide_ME_BKS", "Hohonu_tide_Bath_ME", "NWLON_8418150"
    ]


@mark.usefixtures("measured", "shipped")
def test_assembled_reconciles_every_service_into_one_table(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a rebuild reads all three services, carries each gauge's
    Hohonu station forward out of the shipped table, reads the sensor off
    the dashboard, files the NOAA stations beside the low-cost gauges, each
    on the datum its own table or attribute names, measures the NAVD 88
    offset of the station whose table lists no NAVD 88 through VDatum where
    no mark reaches it, and notices only the gauge whose sensor type it
    could not read.
    """
    answering(CoopsRoster, coops_listing(("8418150", "ME")))
    answering(
        CoopsStation,
        coops_station(
            datums     = {"MHW": 5.493, "MLLW": 2.607},
            identifier = "8418150",
            latitude   = 43.658,
            longitude  = -70.244,
            name       = "Portland"
        ),
        coops_station(name="Wells", removed="2022-08-03 00:00:00")
    )
    answering(
        HohonuStation,
        hohonu_page(
            latitude  = 43.8943,
            longitude = -69.8148,
            sensors   = [{"sensor_type": "Ultrasonic"}]
        )
    )
    answering(ErddapVariables, erddap_info(), erddap_info())
    publishing(
        erddap_dataset(
            identifier = "Hohonu_tide_Bath_ME",
            title      = "Maine Maritime Museum, Bath, Maine Hohonu tide gauge"
        ),
        erddap_dataset("Greenstream_tide_ME_BKS", "Verona Bridge, Bucksport, ME")
    )
    built = Catalog.assembled()

    assert built.stations[KEY].to_list() == [
        "8419317", "Greenstream_tide_ME_BKS", "Hohonu_tide_Bath_ME", "NWLON_8418150"
    ]
    assert cell(built.stations, "Hohonu_tide_Bath_ME", "sensor") == "ultrasonic"
    assert cell(built.stations, "Hohonu_tide_Bath_ME", "hohonu") == "hohonu-118"
    assert cell(built.stations, "8419317", "retired") == "2022-08-03"
    assert built.stations.select(KEY, "datum").rows() == [
        ("8419317", "navd"),
        ("Greenstream_tide_ME_BKS", "navd"),
        ("Hohonu_tide_Bath_ME", "navd"),
        ("NWLON_8418150", "mllw")
    ]
    assert built.stations.filter(col(KEY) == "NWLON_8418150").select(
        "navd88_offset_m",
        "navd88_offset_route",
        "vdatum_offset_m"
    ).rows() == [(-1.812, Route.VDATUM, -1.812)]
    assert built.notices == [
        Notice(
            item   = "Greenstream_tide_ME_BKS",
            reason = "no Hohonu station, sensor unread"
        )
    ]


@mark.usefixtures("shipped")
def test_assembled_makes_each_read_as_the_track_hands_it_over(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a rebuild hands every station's read to the track it is
    given, the ERDDAP gauges and the NOAA stations together, so a bar counts
    each read as it is made.
    """
    answering(CoopsRoster, coops_listing(("8418150", "ME")))
    answering(
        CoopsStation,
        coops_station(identifier="8418150"),
        coops_station(name="Wells")
    )
    answering(ErddapVariables, erddap_info())
    publishing(
        erddap_dataset("Greenstream_tide_ME_BKS", "Verona Bridge, Bucksport, ME")
    )
    handed = []

    def track(reads: list) -> Iterator:
        """
        Records how many reads the rebuild handed over before making them.
        """
        handed.append(len(reads))
        return iter(reads)

    assert len(Catalog.assembled(track=track).stations) == 3
    assert handed == [3]


def test_drift_compares_tables_whose_columns_arrive_in_different_orders(
    catalog   : Catalog,
    reordered : DataFrame
):
    """
    Asserts that a comparison holds when one table's columns arrive in a
    different order from the other's, which is what `shipped` reading the
    file and `assembled` building from service records produce.
    """
    assert catalog.drift(Catalog(stations=reordered)) == []


def test_drift_is_empty_for_two_equal_tables(catalog: Catalog):
    """
    Asserts that comparing a catalog against itself reports nothing.
    """
    assert catalog.drift(catalog) == []


def test_drift_names_a_cell_filled_on_one_side_only():
    """
    Asserts that a cell the table leaves empty and the services fill is
    reported, the empty side read as `None`.
    """
    live = Catalog(stations=one_station("NWLON_8418150", sensor="radar"))

    assert Catalog(stations=one_station("NWLON_8418150")).drift(live) == [
        "NWLON_8418150 carries sensor as None and reads 'radar'"
    ]


def test_drift_names_a_gauge_left_out_as_undeclared_as_added():
    """
    Asserts that a gauge the live answer left out because no vendor is
    declared under its prefix reads as a station the services add, sorted
    among the stations its table adds, so `tidemark catalog --check` reports
    it and exits 1.
    """
    live = Catalog(
        stations = concat(
            [
                one_station("Greenstream_tide_ME_RKL"),
                one_station("Hohonu_tide_Castine_ME")
            ]
        ),
        undeclared = ["Acme_tide_ME_X"]
    )

    assert Catalog(stations=one_station("Greenstream_tide_ME_RKL")).drift(live) == [
        "Acme_tide_ME_X is on the services and absent from the table",
        "Hohonu_tide_Castine_ME is on the services and absent from the table"
    ]


def test_drift_names_a_station_on_only_one_side():
    """
    Asserts that a station the services add and one they no longer carry
    each get a line of their own, the added station first.
    """
    committed = Catalog(
        stations = one_station("Greenstream_tide_ME_BKS", name="Bucksport")
    )
    live = Catalog(stations=one_station("Greenstream_tide_ME_RKL", name="Rockland"))

    assert committed.drift(live) == [
        "Greenstream_tide_ME_RKL is on the services and absent from the table",
        "Greenstream_tide_ME_BKS is in the table and absent from the services"
    ]


def test_drift_names_the_committed_side_first():
    """
    Asserts that a changed cell reports the station, the column, the value
    this catalog carries, and the value the live one reads, in that order,
    and that a column matching on that station stays out of the report.
    """
    committed = Catalog(
        stations = one_station("NWLON_8418150", name="Portland Harbor", sensor="radar")
    )
    live = Catalog(
        stations = one_station("NWLON_8418150", name="Portland", sensor="radar")
    )

    assert committed.drift(live) == [
        "NWLON_8418150 carries name as 'Portland Harbor' and reads 'Portland'"
    ]


@mark.parametrize(
    "row",
    [
        param(
            lambda: erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME").row,
            id = "erddap"
        ),
        param(lambda: CoopsStation.from_identifier("8419317").row, id="coops")
    ]
)
def test_every_row_key_is_a_column_the_catalog_writes(
    answering : Answering,
    row       : Callable
):
    """
    Asserts that the row each service contributes holds only columns the
    table names, since a key the column list leaves out is dropped when the
    frame is widened rather than raising, so a mistyped key goes unnoticed.
    """
    answering(CoopsStation, coops_station())

    assert set(row()) <= set(StationSchema.columns())


@mark.parametrize(
    "column, committed, live",
    [
        ("navd88_stnd_m", 4.208, 4.21),
        ("mllw_stnd_m", 2.607, 2.61),
        ("datum_epoch", "1983-2001", "2002-2020"),
        ("datum_accepted", "2003-04-17", "2029-01-01")
    ]
)
def test_drift_names_a_revision_of_a_noaa_stations_datums(
    column    : str,
    committed : float | str,
    live      : float | str
):
    """
    Asserts that a revision of the height of NAVD 88 or of mean lower low
    water above a NOAA station's station datum, of its epoch, or of the
    date CO-OPS accepted its datums reads as drift, which is what `tidemark
    catalog --check` reports.
    """
    committed_table = Catalog(
        stations = one_station("NWLON_8418150", **{column: committed})
    )
    live_table = Catalog(stations=one_station("NWLON_8418150", **{column: live}))

    assert committed_table.drift(live_table) == [
        f"NWLON_8418150 carries {column} as {committed!r} and reads {live!r}"
    ]


@mark.parametrize("order", [KEY, "source"], ids=["by key", "smaller share first"])
def test_the_ledger_counts_the_stations_each_service_supplied(
    catalog : Catalog,
    order   : str
):
    """
    Asserts that the ledger `tidemark catalog` closes on counts the stations
    the table holds beside how many each service supplied, the largest share
    first whichever service's rows the table holds first, the name opening
    the table the package ships.
    """
    ordered = Catalog(stations=catalog.stations.sort(order))
    coops   = ordered.stations.filter(col("source") == COOPS).height

    assert ordered.ledger == Sheet.tables(
        [
            Item(
                count = ordered.stations.height,
                label = "stations.parquet",
                link  = Catalog.destination(),
                rest  = (
                    "station",
                    f"{ordered.stations.height - coops} {NERACOOS}, {coops} {COOPS}"
                )
            )
        ]
    )


@mark.parametrize(
    "station, datum",
    [
        ("Hohonu_tide_Bath_ME", "NAVD88"),
        ("NWLON_8413320", "MLLW"),
        ("NWLON_8418150", "NAVD88")
    ]
)
def test_the_positions_name_each_datum_as_the_services_list_it(
    catalog : Catalog,
    datum   : str,
    station : str
):
    """
    Asserts that the positions the site's map reads name each gauge's datum
    as the ERDDAP and the CO-OPS metadata API list it rather than as the
    catalog spells it, Bar Harbor's on mean lower low water among them.
    """
    [gauge] = [gauge for gauge in catalog.positions if gauge["station"] == station]

    assert gauge["datum"] == datum


def test_the_offsets_table_sets_out_each_offset_beside_vdatums(catalog: Catalog):
    """
    Asserts that the table the page on the catalog carries opens on its
    headers and holds one row per gauge the catalog measures an offset for,
    in the order of their keys, with no cell left empty, Bar Harbor's from
    `K 22` beside VDatum's and Camp Ellis's from its agency's altitude,
    which publishes on no tidal datum VDatum converts.
    """
    tabulated(
        headers = (
            "| **Station** | **Gauge** | **Route** | **Offset** | **VDatum** | "
            "**Less VDatum's** |"
        ),
        keys     = ["NWLON_8413320", "USGS_tide_Saco_ME"],
        rendered = catalog.offsets
    )
    assert Table.read(catalog.offsets).rows == [
        [
            "`NWLON_8413320`", "Bar Harbor", "`mark` at `PE0281`",
            "-1.821 ± 0.018", "-1.812 ± 0.117", "-0.009"
        ],
        [
            "`USGS_tide_Saco_ME`", "Saco River at Camp Ellis near Saco, ME", "`agency`",
            "0.000 ± 1.311", "None given", "None given"
        ]
    ]


def test_the_positions_name_each_vendor_as_it_is_declared(vendor: Vendor):
    """
    Asserts that the site reads a gauge's vendor by the name its declaration
    spells rather than by the prefix the table holds.
    """
    [gauge] = Catalog(stations=one_station("x", vendor=vendor.prefix)).positions

    assert gauge["vendor"] == vendor.name


def test_the_positions_name_no_vendor_where_the_table_files_none():
    """
    Asserts that a gauge the table files under no vendor, as it files every
    NOAA station, names none in the positions the site reads.
    """
    [gauge] = Catalog(stations=one_station("NWLON_8418150")).positions

    assert gauge["vendor"] is None


def test_the_positions_read_an_empty_or_blank_text_cell_and_no_datum_as_null():
    """
    Asserts that an empty Hohonu station, a removal date holding only
    spaces, and a datum the row leaves empty are each read as null in the
    positions the site reads. The shipped table holds no such cell, so the
    case builds its own.
    """
    [gauge] = Catalog(stations=one_station("x", hohonu="", retired="  ")).positions

    assert (gauge["datum"], gauge["hohonu"], gauge["retired"]) == (None, None, None)


def test_the_positions_set_out_every_gauge_by_name_with_no_empty_text(catalog: Catalog):
    """
    Asserts that `positions` lists every gauge in the shipped table in the
    order of their names, that each entry carries every column the table
    carries, and that no value in any entry is an empty string.
    """
    positions = catalog.positions

    assert [gauge["name"] for gauge in positions] == (
        catalog.stations["name"]
        .sort()
        .to_list()
    )
    assert [
        (gauge["station"], key)
        for gauge in positions
        for key, value in gauge.items()
        if value == ""
    ] == []
    assert positions[0].keys() == set(StationSchema.columns())


def test_the_series_of_a_usgs_gauge_reads_from_the_location_its_row_names(
    catalog: Catalog
):
    """
    Asserts that a USGS gauge's series reads from the USGS Water Data API at
    the monitoring location its row names, rather than from the ERDDAP.
    """
    assert catalog.series("USGS_tide_Gardiner_ME") == [
        UsgsSeries(station="USGS_tide_Gardiner_ME", usgs_id="USGS-01049505")
    ]


def test_the_series_of_each_gauge_reads_from_the_service_its_row_names(
    catalog: Catalog
):
    """
    Asserts that a NOAA station's series reads from the CO-OPS Data API on
    the datum and with the removal date its row names, every other gauge's
    from the NERACOOS ERDDAP, each named once in the order first given, and
    that naming none builds the series of every gauge the table carries.
    """
    wells, bath, bar_harbor = catalog.series(
        "8419317",
        "Hohonu_tide_Bath_ME",
        "8419317",
        "NWLON_8413320"
    )

    assert bath == ErddapSeries(station="Hohonu_tide_Bath_ME")
    assert (wells.coops_id, wells.datum, wells.retired) == (
        "8419317", Datum.NAVD,
        date(2022, 8, 3)
    )
    assert (bar_harbor.datum, bar_harbor.navd88_stnd_m, bar_harbor.mllw_stnd_m) == (
        Datum.MLLW, None,
        cell(catalog.stations, "NWLON_8413320", "mllw_stnd_m")
    )
    assert [series.station for series in catalog.series()] == list(
        catalog.stations[KEY]
    )


@mark.network
def test_the_shipped_table_still_matches_the_services(catalog: Catalog):
    """
    Asserts that the committed table still matches what the NERACOOS ERDDAP,
    the CO-OPS metadata API, the Hohonu dashboard, and the USGS Water Data
    API report today, which is what `tidemark catalog --check` runs by hand
    before a release.
    """
    assert catalog.drift(Catalog.assembled()) == []


@mark.parametrize("station", ["brown_tide_ME_RLB", "brown_tide_ME_RPL"])
def test_the_shipped_table_holds_the_rockland_gauges_as_brown_university_targets(
    catalog : Catalog,
    station : str
):
    """
    Asserts that both gauges Brown University runs at Rockland reach the
    table under that operator, on NAVD 88, as targets whose sensor elevation
    the comparison estimates rather than as anchors.
    """
    assert catalog.stations.filter(col(KEY) == station).select(
        "operator",
        "datum",
        "anchor"
    ).rows() == [("Brown University", Datum.NAVD, False)]


def test_the_shipped_table_carries_exactly_the_columns_the_catalog_defines(
    catalog: Catalog
):
    """
    Asserts that the committed table's header matches the column order a
    rebuild writes, so a column added to one and not the other is caught
    here rather than by a reader finding it empty.
    """
    assert catalog.stations.columns == StationSchema.columns()


def test_the_shipped_table_narrows_to_the_stations_noaa_numbers(catalog: Catalog):
    """
    Asserts that the stations CO-OPS supplied are exactly the rows carrying
    a NOAA station id, every one of them an anchor.
    """
    assert_frame_equal(
        catalog.coops,
        catalog.stations.filter(col("coops_id").is_not_null() & col("anchor"))
    )


def test_the_shipped_table_separates_the_anchors_from_the_targets(catalog: Catalog):
    """
    Asserts that the shipped table carries both anchors and targets, so the
    comparison has gauges to estimate and anchors to hold them to.
    """
    assert not catalog.low_cost.is_empty()
    assert not catalog.anchors.is_empty()


def test_the_vendors_table_sets_out_every_declared_vendor_in_its_declared_order(
    catalog: Catalog
):
    """
    Asserts that the table the page on the catalog carries opens on
    its headers and holds one row per declared vendor, in the order the
    declaration gives, with no cell left empty.
    """
    tabulated(
        headers =
            "| **Prefix** | **Vendor** | **Its Gauges** | **Gauges in the Table** |",
        keys     = list(Vendor.known()),
        rendered = catalog.vendors
    )


def test_unlisted_names_each_gauge_the_table_does_not_carry(catalog: Catalog):
    """
    Asserts that every name the table carries, a NOAA station's among them,
    passes, and that each name it does not carry is named in the order
    given.
    """
    assert catalog.unlisted("Hohonu_tide_Bath_ME", "NWLON_8418150") == []
    assert catalog.unlisted("Hohonu_tide_Bath_ME", "Nowhere", "Elsewhere") == [
        "Nowhere", "Elsewhere"
    ]


def test_unsurveyed_filters_the_gauges_that_carry_an_elevation(catalog: Catalog):
    """
    Asserts that the unsurveyed subset drops a gauge once its surveyed
    elevation is filled in, rather than passing today only because every
    gauge is unsurveyed.
    """
    surveyed = catalog.stations.with_columns(
        (
            when(col(KEY) == catalog.stations[KEY][0])
            .then(3.21)
            .otherwise(col("sensor_navd88_m"))
            .alias("sensor_navd88_m")
        )
    )

    assert len(catalog.unsurveyed) == len(catalog.stations)
    assert len(Catalog(stations=surveyed).unsurveyed) == len(surveyed) - 1


@mark.parametrize(
    "row",
    [
        param(
            ["`brown`", "[Brown University](https://www.brown.edu/)", "Targets", "2"],
            id = "linked"
        ),
        param(["`greenstream`", "Greenstream", "Targets", "0"], id="unlinked"),
        param(["`usgs`", "[USGS](https://www.usgs.gov/)", "Anchors", "0"], id="anchors")
    ]
)
def test_the_vendors_table_links_each_vendor_and_counts_its_gauges(row: list[str]):
    """
    Asserts that each vendor's row links its name to its home page where it
    has one, names whether its gauges are anchors or targets, and counts the
    gauges the table files under its prefix, none where it files none.
    """
    stations = concat(
        [one_station(f"brown_tide_ME_{place}", vendor="brown") for place in "AB"]
    )

    assert row in Table.read(Catalog(stations=stations).vendors).rows


@mark.usefixtures("stocked")
def test_load_series_reads_the_series_a_fetch_saved_from_the_erddap(
    bath : ErddapSeries,
    june : Span
):
    """
    Asserts that `load_series` returns the frame the series reads for an
    ERDDAP gauge and the span it names.
    """
    assert_frame_equal(load_series(span=june, station=bath.station), bath.frame(june))


@mark.usefixtures("data")
def test_load_series_reads_a_usgs_gauge_from_the_location_its_row_names(june: Span):
    """
    Asserts that `load_series` reads a USGS gauge through the series its
    row's `usgs_id` names, carrying its gage height, its qualifier codes,
    and whether USGS approved each reading.
    """
    series  = UsgsSeries(station="USGS_tide_Gardiner_ME", usgs_id="USGS-01049505")
    covered = Range(end=utc(2025, 6, 3), start=utc(2025, 6, 1))
    series.directory.mkdir(parents=True)
    DataFrame(
        {
            "gage_feet"       : [3.0],
            "last_modified"   : [utc(2025, 6, 1, 0, 8)],
            "navd88_meters"   : [(3.0 - 0.9) * 0.3048],
            "time"            : [utc(2025, 6, 1)],
            "usgs_qualifiers" : [["FORCEINTERPOLATION"]],
            "verified"        : [True]
        },
        schema_overrides = {
            "last_modified"   : Instant,
            "time"            : Instant,
            "usgs_qualifiers" : List(String)
        }
    ).write_parquet(series.ranges.unfinished(covered))
    series.ranges.keep(covered)

    loaded = load_series(span=june, station=series.station)

    assert_frame_equal(loaded, series.frame(june))
    assert loaded.select("gage_feet", "usgs_qualifiers", "verified").rows() == [
        (3.0, ["FORCEINTERPOLATION"], True)
    ]


@mark.parametrize(
    "station, height",
    [("NWLON_8413320", "mllw_stnd_m"), ("NWLON_8418150", "navd88_stnd_m")]
)
@mark.usefixtures("clone")
def test_load_series_reads_a_noaa_station_on_the_datum_its_row_names(
    answering : Answering,
    catalog   : Catalog,
    height    : str,
    station   : str
):
    """
    Asserts that `load_series` reads a NOAA station's heights on the datum
    its row names, NAVD 88 at Portland and mean lower low water at Bar
    Harbor, as each height above the station datum less that datum's height
    the row keeps.
    """
    series = catalog.series(station)[0]
    saved_levels(
        answering,
        whole_month(2025, 6),
        series,
        ("2025-06-01 00:00", 5.0, "v")
    )

    assert load_series(
        span    = Span(date(2025, 6, 1), date(2025, 6, 1)),
        station = station
    )[SeriesSchema.elevations()[series.datum]].to_list() == [
        5.0 - cell(catalog.stations, station, height)
    ]


@mark.parametrize(
    "features, identifier, reason",
    [
        param(
            [usgs_feature(), usgs_feature("USGS-02", site_type="Stream")],
            "USGS-01049505",
            None,
            id = "one tidal location"
        ),
        param(
            [usgs_feature("USGS-02", site_type="Stream")],
            None,
            "matches no single USGS tidal stream or estuary location within a "
            "thousandth of a degree, finding none",
            id = "none"
        ),
        param(
            [usgs_feature("USGS-01"), usgs_feature("USGS-02", site_type="Estuary")],
            None,
            "matches no single USGS tidal stream or estuary location within a "
            "thousandth of a degree, finding USGS-01, USGS-02",
            id = "two"
        )
    ]
)
@mark.usefixtures("rostered", "shipped")
def test_assembled_names_the_one_usgs_location_each_usgs_gauge_reads(
    answering  : Answering,
    features   : list[dict[str, object]],
    identifier : str | None,
    publishing : Callable,
    reason     : str | None
):
    """
    Asserts that a USGS gauge's row names the one monitoring location on a
    tidal stream or an estuary within a thousandth of a degree of it, and
    that a gauge matching none or several leaves `usgs_id` empty beside a
    notice naming what it found.
    """
    answering(ErddapVariables, erddap_info())
    answering(UsgsLocations, Answered(body={"features": features}))
    publishing(erddap_dataset("USGS_tide_Gardiner_ME", "Gardiner, ME USGS"))
    built = Catalog.assembled()

    assert cell(built.stations, "USGS_tide_Gardiner_ME", "usgs_id") == identifier
    assert [
        notice.reason for notice in built.notices if notice.reason.startswith("matches")
    ] == ([reason] if reason else [])


@mark.usefixtures("rostered", "shipped")
def test_assembled_carries_an_unsurveyed_usgs_altitude_as_the_gauges_offset(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a USGS gauge whose monitoring location's altitude no survey
    set, as at Camp Ellis, carries that altitude as its NAVD 88 offset at
    the accuracy USGS states, both in meters, beside no VDatum offset.
    """
    answering(ErddapVariables, erddap_info())
    answering(
        UsgsLocations,
        Answered(
            body = {
                "features": [
                    usgs_feature(
                        "USGS-432742070225401",
                        accuracy  = 4.3,
                        altitude  = 0.0,
                        method    = "Interpolated from Digital Elevation Model",
                        position  = (-70.3817, 43.46163),
                        site_type = "Estuary"
                    )
                ]
            }
        )
    )
    publishing(
        erddap_dataset(
            "USGS_tide_Saco_ME",
            "Saco River at Camp Ellis near Saco, ME USGS",
            latitude  = 43.46163,
            longitude = -70.3817
        )
    )

    assert Catalog.assembled().stations.filter(col(KEY) == "USGS_tide_Saco_ME").select(
        "navd88_offset_m",
        "navd88_offset_route",
        "navd88_offset_uncertainty_m",
        "vdatum_offset_m"
    ).rows() == [(0.0, Route.AGENCY, 4.3 * 0.3048, None)]


@mark.parametrize(
    "measured",
    [param(vdatum_answer("-999999", ""), id="beyond its grids")],
    indirect = True
)
@mark.usefixtures("measured", "shipped")
def test_assembled_notices_a_station_no_route_reaches(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a NOAA station whose datum table lists no NAVD 88, which no
    mark reaches and which sits beyond VDatum's grids, is noticed and keeps
    its NAVD 88 offset empty.
    """
    answering(CoopsRoster, coops_listing())
    answering(
        CoopsStation,
        coops_station(datums={"MLLW": 4.502}, removed="2022-08-03 00:00:00")
    )
    publishing()
    built = Catalog.assembled()

    assert cell(built.stations, "8419317", "navd88_offset_m") is None
    assert built.notices == [
        Notice(
            item   = "8419317",
            reason =
                "lists no NAVD 88 tie, and neither a bench mark nor VDatum reaches it"
        )
    ]


def test_writing_the_shipped_table_back_reproduces_the_table(shipped: Path):
    """
    Asserts that a write reproduces the committed table, so a rebuild that
    reads the same answer from every service leaves `stations.parquet`
    holding what it already held.

    The comparison reads both files back rather than comparing their bytes,
    because Parquet records the library that wrote each file in its footer,
    so the bytes move whenever pyarrow does while the table stands.

    The `shipped` fixture points the catalog at a copy, so the write lands
    on the copy and the comparison reads what the package carries.
    """
    Catalog.shipped().write()

    assert_frame_equal(
        read_parquet(shipped),
        read_parquet(files("tidemark.gauges") / "stations.parquet")
    )


@mark.parametrize(
    "station, offset",
    [
        param(
            "NWLON_8413320",
            (-1.821, Route.MARK, "PE0281", -1.812, 0.117),
            id = "bar harbor"
        ),
        param(
            "USGS_tide_Saco_ME",
            (0.0, Route.AGENCY, None, None, None),
            id = "camp ellis"
        )
    ]
)
def test_the_shipped_table_carries_each_anchors_measured_navd_88_offset(
    catalog : Catalog,
    offset  : tuple[object, ...],
    station : str
):
    """
    Asserts that the shipped table places Bar Harbor's mean lower low water
    1.821 m below NAVD 88 from `K 22`, PID `PE0281`, at 16.305 m on NAVD
    88 and 18.126 m above that datum, beside VDatum's 1.812 m give or take
    0.117 m, and carries Camp Ellis's gage datum at the 0.0 ft USGS records
    for it.
    """
    assert catalog.stations.filter(col(KEY) == station).select(
        "navd88_offset_m",
        "navd88_offset_route",
        "navd88_offset_mark",
        "vdatum_offset_m",
        "vdatum_uncertainty_m"
    ).rows() == [offset]


@mark.usefixtures("clone")
def test_load_series_reads_bar_harbor_on_navd_88_through_its_offset(
    answering : Answering,
    catalog   : Catalog
):
    """
    Asserts that `load_series` reads each of Bar Harbor's heights on NAVD
    88 as its height above mean lower low water plus the NAVD 88 offset the
    catalog measures, beside that height and the one above the station datum
    the Data API publishes.
    """
    saved_levels(
        answering,
        whole_month(2025, 6),
        catalog.series("NWLON_8413320")[0],
        ("2025-06-01 00:00", 5.0, "v")
    )
    loaded = load_series(
        span    = Span(date(2025, 6, 1), date(2025, 6, 1)),
        station = "NWLON_8413320"
    )
    above  = 5.0 - cell(catalog.stations, "NWLON_8413320", "mllw_stnd_m")
    offset = cell(catalog.stations, "NWLON_8413320", "navd88_offset_m")

    assert loaded.select("stnd_meters", "mllw_meters", "navd88_meters").rows() == [
        (5.0, approx(above), approx(above + offset))
    ]


def test_written_puts_the_columns_in_the_order_the_schema_declares(
    reordered: DataFrame
):
    """
    Asserts that the table a write and a comparison read carries the
    schema's column order whatever order the frame arrived in, so the
    committed file stays reviewable as a diff.
    """
    assert Catalog(stations=reordered).written.columns == StationSchema.columns()
