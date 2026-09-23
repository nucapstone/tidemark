"""
Pins the station catalog itself, covering the table the package ships, the
rebuild that reads every service, and the lines a drift comparison reports.
"""

from collections.abc     import Callable
from common.services     import (
    Recorded,
    coops_listing,
    coops_station,
    erddap_dataset,
    erddap_info,
    hohonu_page
)
from importlib.resources import files
from pandas              import DataFrame, Index, read_parquet
from pandas.api.types    import infer_dtype
from pathlib             import Path
from pytest              import MonkeyPatch, fixture, mark

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import LATITUDE, LONGITUDE, StationSchema
from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation
)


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
                **fields
            }
        ],
        index = Index([station], name="station")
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
def rostered(answering: Callable[..., Recorded]):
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
def test_assembled_notices_a_gauge_not_on_navd88(
    answering  : Callable,
    datum      : str | None,
    named      : str,
    publishing : Callable,
    rostered   : None,
    shipped    : Path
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
        f"Hohonu_tide_Bath_ME names {named} for its water level rather than NAVD88"
    ]


def test_assembled_notices_a_gauge_the_two_services_place_apart(
    answering  : Callable,
    publishing : Callable,
    rostered   : None,
    shipped    : Path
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


def test_assembled_notices_a_supplied_column_the_table_no_longer_carries(
    publishing : Callable,
    rostered   : None,
    shipped    : Path
):
    """
    Asserts that a rebuild says so when the shipped table lacks a column
    no service publishes, rather than silently writing the stakeholder's
    surveyed elevations back as empty.
    """
    publishing()
    read_parquet(shipped).drop(columns=["survey_date"]).to_parquet(shipped)

    assert Catalog.assembled().notices == [
        "survey_date is absent from the shipped table, so every gauge reads it as empty"
    ]


def test_assembled_reads_the_catalog_it_is_given(
    answering  : Callable,
    publishing : Callable,
    rostered   : None,
    shipped    : Path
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

    assert built.stations.loc["Hohonu_tide_Bath_ME", "hohonu"] == "hohonu-999"


def test_assembled_reconciles_every_service_into_one_table(
    answering  : Callable,
    publishing : Callable,
    shipped    : Path
):
    """
    Asserts that a rebuild reads all three services, carries each gauge's
    Hohonu station forward out of the shipped table, reads the sensor off
    the dashboard, files the reference stations beside the low-cost gauges,
    and notices only the gauge whose sensor type it could not read.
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

    assert list(built.stations.index) == [
        "8419317", "Greenstream_tide_ME_BKS", "Hohonu_tide_Bath_ME", "NWLON_8418150"
    ]
    assert built.stations.loc["Hohonu_tide_Bath_ME", "sensor"] == "ultrasonic"
    assert built.stations.loc["Hohonu_tide_Bath_ME", "hohonu"] == "hohonu-118"
    assert built.stations.loc["8419317", "retired"] == "2022-08-03"
    assert built.notices == [
        "Greenstream_tide_ME_BKS maps to no Hohonu station, so its sensor stays unread"
    ]


def test_drift_compares_tables_whose_columns_arrive_in_different_orders():
    """
    Asserts that a comparison holds when one table's columns arrive in
    a different order from the other's, which is what `shipped` reading
    the file and `assembled` building from service records produce, since
    `compare` reads two frames only when they carry the same labels.
    """
    stations  = Catalog.shipped().stations
    reordered = stations[sorted(stations.columns, reverse=True)]

    assert Catalog(stations=stations).drift(Catalog(stations=reordered)) == []


def test_drift_is_empty_for_two_equal_tables():
    """
    Asserts that comparing a catalog against itself reports nothing.
    """
    catalog = Catalog.shipped()

    assert catalog.drift(catalog) == []


def test_drift_names_a_station_on_only_one_side():
    """
    Asserts that a station the services add and one they no longer carry
    each get a line of their own.
    """
    committed = Catalog(
        stations = one_station("Greenstream_tide_ME_BKS", name="Bucksport")
    )
    live = Catalog(stations=one_station("Greenstream_tide_ME_RKL", name="Rockland"))

    assert sorted(committed.drift(live)) == [
        "Greenstream_tide_ME_BKS is in the table and absent from the services",
        "Greenstream_tide_ME_RKL is on the services and absent from the table"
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


def test_every_supplied_column_is_one_the_catalog_writes():
    """
    Asserts that each column a rebuild carries forward is a column the table
    actually holds, so the two lists cannot drift apart unnoticed.
    """
    assert set(StationSchema.supplied()) <= set(StationSchema.columns())


@mark.parametrize(
    "record",
    [
        lambda: erddap_dataset("Hohonu_tide_Bath_ME", "Bath, ME").record,
        lambda: CoopsStation.from_identifier("8419317").record
    ],
    ids = ["erddap", "coops"]
)
def test_every_record_key_is_a_column_the_catalog_writes(
    answering : Callable,
    record    : Callable
):
    """
    Asserts that each service's record contributes only columns the table
    names, since a key the column list leaves out is dropped when the frame
    is widened rather than raising, so a mistyped key goes unnoticed.
    """
    answering(CoopsStation, coops_station())

    assert set(record()) <= {"station", *StationSchema.columns()}


def test_the_shipped_table_carries_exactly_the_columns_the_catalog_defines():
    """
    Asserts that the committed table's header matches the column order a
    rebuild writes, so a column added to one and not the other is caught
    here rather than by a reader finding it empty.
    """
    assert list(Catalog.shipped().stations.columns) == StationSchema.columns()


def test_the_shipped_table_reads_every_identifier_as_text():
    """
    Asserts that the identifier columns come back as text, since a CO-OPS id
    read as a number loses the leading digits that are part of the id.
    """
    catalog   = Catalog.shipped()
    reference = catalog.reference

    assert infer_dtype(reference[reference.source == "coops"].coops_id) == "string"
    assert infer_dtype(catalog.stations.index) == "string"


def test_the_shipped_table_separates_the_anchors_from_the_targets():
    """
    Asserts that the anchors and the targets account for every row between
    them, that each side reads the anchor column the way its name says, that
    both sides carry rows, and that every NOAA station carries the CO-OPS
    station id its record is fetched by.
    """
    catalog   = Catalog.shipped()
    reference = catalog.reference

    assert reference.anchor.all()
    assert not catalog.low_cost.anchor.any()
    assert not catalog.low_cost.empty
    assert not reference[reference.source == "coops"].coops_id.isna().any()
    assert len(catalog.low_cost) + len(reference) == len(catalog.stations)


def test_the_shipped_table_sits_inside_maine():
    """
    Asserts that the table indexes every gauge uniquely and gives each one
    a position inside the box that brackets the Maine coast, which catches a
    transposed or sign-flipped pair rather than proving a gauge is in Maine.
    """
    stations = Catalog.shipped().stations

    assert stations.index.is_unique
    assert not stations[["latitude", "longitude"]].isna().any(axis=None)
    assert stations.latitude.between(*LATITUDE).all()
    assert stations.longitude.between(*LONGITUDE).all()


def test_unsurveyed_filters_the_gauges_that_carry_an_elevation():
    """
    Asserts that the unsurveyed subset drops a gauge once its surveyed
    elevation is filled in, rather than passing today only because every
    gauge is unsurveyed.
    """
    catalog  = Catalog.shipped()
    surveyed = catalog.stations.copy()
    surveyed.loc[surveyed.index[0], "sensor_navd88_m"] = 3.21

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

    assert read_parquet(shipped).equals(
        read_parquet(files("tidemark.gauges") / "stations.parquet")
    )


def test_written_puts_the_columns_in_the_order_the_schema_declares():
    """
    Asserts that the table a write and a comparison read carries the
    schema's column order whatever order the frame arrived in, so the
    committed file stays reviewable as a diff.
    """
    stations  = Catalog.shipped().stations
    reordered = stations[sorted(stations.columns, reverse=True)]

    assert list(Catalog(stations=reordered).written.columns) == StationSchema.columns()


@mark.network
def test_the_shipped_table_still_matches_the_services():
    """
    Asserts that the committed table still matches what the NERACOOS ERDDAP,
    the CO-OPS metadata API, and the Hohonu dashboard report today, which is
    what `tidemark catalog --check` runs by hand before a release.
    """
    assert Catalog.shipped().drift(Catalog.assembled()) == []
