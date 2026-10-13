"""
Pins the station catalog itself, covering the table the package ships, the
rebuild that reads every service, and the lines a drift comparison reports.
"""

from collections.abc     import Callable
from common.services     import (
    Answering,
    coops_listing,
    coops_station,
    erddap_dataset,
    erddap_info,
    hohonu_page
)
from common.tables       import tabulated
from importlib.resources import files
from pathlib             import Path
from polars              import DataFrame, col, concat, read_parquet, when
from polars.testing      import assert_frame_equal
from pytest              import MonkeyPatch, fixture, mark

from tidemark.docs.outputs   import Table
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY, StationSchema
from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation
)
from tidemark.gauges.vendors import Vendor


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
    "datum, named",
    [("MLLW", "'MLLW'"), (None, "no datum")],
    ids = ["another", "absent"]
)
@mark.usefixtures("rostered", "shipped")
def test_assembled_notices_a_gauge_not_on_navd88(
    answering  : Answering,
    datum      : str | None,
    named      : str,
    publishing : Callable
):
    """
    Asserts that a gauge whose water level sits on some datum other than
    NAVD 88, and a gauge naming none at all, each report it, since every
    height the comparison reads has to share one reference before a
    satellite pass can be matched against a gauge.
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

    assert Catalog.assembled().notices == [
        f"Hohonu_tide_Bath_ME names {named} for its water level rather than NAVD 88"
    ]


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
        "Hohonu_tide_Castine_ME maps to no Hohonu station, so its sensor stays unread"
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
        "Hohonu_tide_Boothbay_Harbor_ME reads no sensor type from hohonu-169",
        "Hohonu_tide_Boothbay_Harbor_ME sits at 43.8423,-69.6400 where hohonu-169 "
        "places it at 43.8445,-69.6409"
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
        "survey_date is absent from the shipped table, so every gauge reads it as empty"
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
        "Hohonu_tide_Castine_ME maps to no Hohonu station, so its sensor stays unread",
        "acme_tide_ME_X opens on 'acme', which no vendor is declared under, so the "
        "table leaves it out"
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
def test_assembled_reconciles_every_service_into_one_table(
    answering  : Answering,
    publishing : Callable
):
    """
    Asserts that a rebuild reads all three services, carries each gauge's
    Hohonu station forward out of the shipped table, reads the sensor off
    the dashboard, files the NOAA stations beside the low-cost gauges, and
    notices only the gauge whose sensor type it could not read.
    """
    answering(CoopsRoster, coops_listing(("8418150", "ME")))
    answering(
        CoopsStation,
        coops_station(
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
    assert built.notices == [
        "Greenstream_tide_ME_BKS maps to no Hohonu station, so its sensor stays unread"
    ]


def test_drift_compares_tables_whose_columns_arrive_in_different_orders():
    """
    Asserts that a comparison holds when one table's columns arrive in a
    different order from the other's, which is what `shipped` reading the
    file and `assembled` building from service records produce.
    """
    stations  = Catalog.shipped().stations
    reordered = stations.select(sorted(stations.columns, reverse=True))

    assert Catalog(stations=stations).drift(Catalog(stations=reordered)) == []


def test_drift_is_empty_for_two_equal_tables():
    """
    Asserts that comparing a catalog against itself reports nothing.
    """
    catalog = Catalog.shipped()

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


@mark.parametrize(
    "row",
    [
        lambda: erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME").row,
        lambda: CoopsStation.from_identifier("8419317").row
    ],
    ids = ["erddap", "coops"]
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


def test_the_positions_flag_each_gauge_the_erddap_publishes():
    """
    Asserts that `positions` flags exactly the gauges `erddap` narrows the
    shipped table to, which are the ones `tidemark fetch gauges` reads.
    """
    catalog = Catalog.shipped()

    assert {gauge["station"] for gauge in catalog.positions if gauge["erddap"]} == set(
        catalog.erddap[KEY]
    )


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


def test_the_positions_read_an_empty_or_blank_text_cell_as_null():
    """
    Asserts that a datum left empty and a removal date holding only spaces
    are each read as null in the positions the site's map reads. The shipped
    table holds no such cell, so the case builds its own.
    """
    [gauge] = Catalog(stations=one_station("x", datum="", retired="  ")).positions

    assert (gauge["datum"], gauge["retired"]) == (None, None)


def test_the_positions_set_out_every_gauge_by_name_with_no_empty_text():
    """
    Asserts that `positions` lists every gauge in the shipped table in the
    order of their names, that the first entry carries the station, the
    name, the position, the operator, and the anchor flag, and that no value
    in any entry is an empty string.
    """
    catalog   = Catalog.shipped()
    positions = catalog.positions

    assert [gauge["name"] for gauge in positions] == (
        catalog.stations["name"]
        .sort()
        .to_list()
    )
    assert all(value != "" for gauge in positions for value in gauge.values())
    assert {
        "anchor", "latitude", "longitude", "name", "operator", "station"
    } <= positions[0].keys()


def test_the_shipped_table_carries_exactly_the_columns_the_catalog_defines():
    """
    Asserts that the committed table's header matches the column order a
    rebuild writes, so a column added to one and not the other is caught
    here rather than by a reader finding it empty.
    """
    assert Catalog.shipped().stations.columns == StationSchema.columns()


def test_the_shipped_table_names_the_gauges_the_erddap_publishes_a_series_for():
    """
    Asserts that the gauges whose series the NERACOOS ERDDAP publishes
    include every low-cost gauge and the USGS gauges at Augusta and Saco.
    """
    catalog = Catalog.shipped()
    served  = set(catalog.erddap[KEY])

    assert set(catalog.low_cost[KEY]) < served
    assert {"USGS_tide_Augusta_ME", "USGS_tide_Saco_ME"} < served


@mark.network
def test_the_shipped_table_still_matches_the_services():
    """
    Asserts that the committed table still matches what the NERACOOS ERDDAP,
    the CO-OPS metadata API, and the Hohonu dashboard report today, which is
    what `tidemark catalog --check` runs by hand before a release.
    """
    assert Catalog.shipped().drift(Catalog.assembled()) == []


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
    ).rows() == [("Brown University", "NAVD88", False)]


def test_the_shipped_table_separates_the_anchors_from_the_targets():
    """
    Asserts that the shipped table carries both anchors and targets, so the
    comparison has gauges to estimate and anchors to hold them to.
    """
    catalog = Catalog.shipped()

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


def test_unsurveyed_filters_the_gauges_that_carry_an_elevation():
    """
    Asserts that the unsurveyed subset drops a gauge once its surveyed
    elevation is filled in, rather than passing today only because every
    gauge is unsurveyed.
    """
    catalog  = Catalog.shipped()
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


def test_written_puts_the_columns_in_the_order_the_schema_declares():
    """
    Asserts that the table a write and a comparison read carries the
    schema's column order whatever order the frame arrived in, so the
    committed file stays reviewable as a diff.
    """
    stations  = Catalog.shipped().stations
    reordered = stations.select(sorted(stations.columns, reverse=True))

    assert Catalog(stations=reordered).written.columns == StationSchema.columns()


@mark.parametrize(
    "row",
    [
        ["`brown`", "[Brown University](https://www.brown.edu/)", "Targets", "2"],
        ["`greenstream`", "Greenstream", "Targets", "0"],
        ["`usgs`", "[USGS](https://www.usgs.gov/)", "Anchors", "0"]
    ],
    ids = ["linked", "unlinked", "anchors"]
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
