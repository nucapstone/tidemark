"""
Pins the ledger the air temperature fit adds to the one `tidemark compare`
closes on, and what the temperature page sets out from the fit the package
ships.
"""

from common.series import utc
from datetime      import timedelta
from numpy         import arange, cos, pi
from polars        import DataFrame, col, lit
from pytest        import fixture

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.fitted import Temperature
from tidemark.site.docs.outputs           import Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


@fixture(scope="module")
def temperature() -> Temperature:
    """
    Reads the air temperature fit the package ships once for every case that
    only reads it.
    """
    return Temperature.shipped()


def test_an_empty_value_writes_an_empty_cell(temperature: Temperature):
    """
    Asserts that a cell and an interval the table holds no value for are
    written empty.
    """
    assert temperature.cell("share", {"share": None}) == ""
    assert temperature.spanned("share", {"share": None}) == ""


def test_machias_reads_against_the_radar_beside_it(
    catalog     : Catalog,
    temperature : Temperature
):
    """
    Asserts that the Machias sentences read the air term and the share
    of the ultrasonic gauge against the radar rather than against a NOAA
    station.
    """
    [direct] = temperature.sensitivity.filter(
        col("term") == "air",
        col("air_station") != col("reference")
    ).iter_rows(named=True)
    [share] = temperature.correction.filter(
        col(KEY) == direct[KEY],
        col("reference") == direct["reference"]
    )["fitted_share"]

    sentence = temperature.direct(catalog)

    air = Temperature.said(direct["coefficient"] * 1000, 2)

    assert f"changes by {air} mm" in sentence
    assert f"a share of {Temperature.said(share, 2)}," in sentence


def test_the_control_names_the_radar_s_station_and_each_share_above_zero(
    catalog     : Catalog,
    temperature : Temperature
):
    """
    Asserts that the check on the route names the NOAA station the radar
    pairs with, and names no gauge once no share's interval lies wholly
    above 0.
    """
    lowered = temperature.model_copy(
        update = {
            "correction": temperature.correction.with_columns(
                fitted_share_low = col("fitted_share_low").clip(upper_bound=0)
            )
        }
    )

    assert "Cutler Farris Wharf" in temperature.control(catalog)
    assert lowered.control(catalog).endswith(
        "lies wholly above 0 at no gauge among the gauges against a NOAA station."
    )


def test_the_control_reads_the_radar_s_row_of_the_network_table(
    catalog     : Catalog,
    temperature : Temperature
):
    """
    Asserts that the check on the route gives the distance and the seasonal
    size at the passes that the network table's row for the radar at Machias
    holds, so a value written under the wrong header in either fails.
    """
    _, text = temperature.network(catalog).split("\n\n")
    [radar] = [row for row in Table.read(text).rows if row[0] == "Machias, radar"]
    control = temperature.control(catalog)

    assert f", {radar[2]} km away," in control
    assert f"span {radar[6]} cm at the passes" in control


def test_the_ledger_counts_each_gauge_and_the_paired_readings_once():
    """
    Asserts that the ledger `tidemark compare` closes on names each table's
    file, its rows, what one row is, and a count read from it, one gauge in
    the singular and the paired readings counted once across both rows of
    the sizes.
    """
    hours = 5 * 24
    built = Warming(
        air_station = "NWLON_8411060",
        paired      = DataFrame(
            {
                "air_celsius"   : 10 + 5 * cos(2 * pi * (arange(hours) % 24) / 24),
                "difference"    : 0.001 * cos(2 * pi * arange(hours) / 12.42),
                "navd88_meters" : [0.0] * hours,
                "sensor_navd88" : 5.0,
                "time"          : [
                    utc(2025, 6, 1) + timedelta(hours=hour) for hour in range(hours)
                ]
            }
        ),
        reference = "Hohonu_tide_Machias_radar",
        screened  = 0,
        station   = "Hohonu_tide_Machias_ultrasonic"
    )
    config = PipelineConfig(resamples=20)
    tables = Temperature(
        correction  = built.correction(config),
        sensitivity = built.sensitivity(config).with_columns(
            reference_distance_m = lit(0.0),
            sensor               = lit("ultrasonic")
        ),
        sizes = built.sizes([utc(2025, 6, 2, 12)])
    )

    assert [(item.label, item.count, item.rest) for item in tables.ledger.items] == [
        ("correction.parquet", 1, ("gauge and reference", "1 gauge")),
        ("sensitivity.parquet", 6, ("term, gauge, and reference", "1 gauge")),
        ("sizes.parquet", 2, ("gauge, reference, and instants", "120 readings"))
    ]


def test_the_limits_name_each_station_under_its_catalog_sensor(
    catalog     : Catalog,
    temperature : Temperature
):
    """
    Asserts that the limits name each NOAA station a gauge pairs with under
    the water level sensor the station catalog names there.
    """
    sentence = temperature.acoustic(catalog)
    stations = catalog.stations.filter(
        col(KEY).is_in(
            temperature.sensitivity.filter(col("air_station") == col("reference"))[
                "reference"
            ]
        )
    )

    for sensor, name in stations.select("sensor", "name").iter_rows():
        assert sensor in sentence
        assert name.removesuffix(", ME") in sentence


def test_the_network_table_lists_each_gauge_against_its_noaa_station_by_label(
    catalog     : Catalog,
    temperature : Temperature
):
    """
    Asserts that the network table holds one row for each gauge against
    a NOAA station in the order of the gauge's label, leaving out the
    ultrasonic gauge against the radar, and leaves the share empty at each
    gauge the correction table holds no row for.
    """
    caption, text = temperature.network(catalog).split("\n\n")
    table         = Table.read(text)
    noaa          = temperature.sensitivity.filter(
        col("term") == "air",
        col("air_station") == col("reference")
    )
    labels = catalog.labeled([*noaa[KEY], *noaa["reference"]])
    shared = set(
        catalog.labeled(
            temperature.correction.filter(
                col(KEY).is_in(noaa[KEY]),
                col("reference").is_in(noaa["reference"])
            )[KEY]
        )["label"]
    )

    assert caption.startswith("Each low-cost gauge against its nearest NOAA station")
    assert table.headers == [
        "Gauge", "Station", "Distance", "Air", "Interval",
        "Daily", "Seasonal", "Share", "Interval"
    ]
    assert [row[0] for row in table.rows] == sorted(
        labels.filter(col(KEY).is_in(noaa[KEY]))["label"]
    )
    assert {row[0] for row in table.rows if row[7]} == shared
