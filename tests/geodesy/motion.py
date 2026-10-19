"""
Pins `MidasTable`, covering the columns it reads out of NGL's table, the
station it chooses for each gauge and the fallback beyond the radius, the
land motion it adds to a height, and the table its fetch keeps, replaces,
and dates.
"""

from common.services import Answered, Answering
from datetime        import UTC, date, datetime
from numpy           import array, degrees
from polars          import DataFrame
from pytest          import approx, fixture, mark, raises

from tidemark.gauges.schemas       import Fetched
from tidemark.geodesy.geoid        import GeoidGrid
from tidemark.geodesy.motion       import MidasTable
from tidemark.geodesy.realizations import FrameChange
from tidemark.pipeline.config      import PipelineConfig
from tidemark.storage.store        import Store
from tidemark.swot.schemas         import Reach


def line(
    *,
    latitude  : float,
    longitude : float,
    sigma     : float,
    span      : float,
    station   : str,
    up        : float
) -> str:
    """
    Writes one line of NGL's table, its twenty-seven columns separated by
    runs of spaces, with every column the table reads set from the arguments
    and every other column zero.
    """
    columns     = ["0"] * 27
    columns[0]  = station
    columns[1]  = "MIDAS5"
    columns[4]  = f"{span}"
    columns[10] = f"{up}"
    columns[13] = f"{sigma}"
    columns[24] = f"{latitude}"
    columns[25] = f"{longitude}"

    return "  ".join(columns)


def north(kilometers: float) -> float:
    """
    Converts a distance due north into the degrees of latitude it spans on
    the sphere `Reach` measures on.
    """
    return float(degrees(kilometers * 1000 / Reach.RADIUS))


@fixture
def table(data: Store) -> MidasTable:
    """
    Writes a table under `data/gnss/` around a gauge at 44 degrees north and
    69 degrees west, holding:

    - `NEAR`, 5 km north over 10 years, at a rate of 1 mm a year known to
      0.8 mm a year
    - `SURE`, 20 km north over 15 years, at 2 mm a year known to 0.4 mm
    - `BRIEF`, 1 km north over 2 years, known to 0.1 mm a year
    - `PAST`, 30 km north over 20 years, known to 0.1 mm a year
    - `WIDE`, 34 km south of a second gauge at 43 degrees north, the
      nearest beyond the radius from it, written as 291 degrees, the same
      meridian as 69 degrees west, so the read folds it back within 180
    - `WIDER`, 40 km south of that second gauge

    Returns:
        The table, read from that directory.
    """
    table = MidasTable()

    table.directory.mkdir(parents=True)
    table.path.write_text(
        "\n".join(
            [
                line(
                    longitude = -69.0,
                    sigma     = 0.0008,
                    span      = 10.0,
                    station   = "NEAR",
                    latitude  = 44.0 + north(5),
                    up        = 0.001
                ),
                line(
                    longitude = -69.0,
                    sigma     = 0.0004,
                    span      = 15.0,
                    station   = "SURE",
                    latitude  = 44.0 + north(20),
                    up        = 0.002
                ),
                line(
                    longitude = -69.0,
                    sigma     = 0.0001,
                    span      = 2.0,
                    station   = "BRIEF",
                    latitude  = 44.0 + north(1),
                    up        = 0.003
                ),
                line(
                    longitude = -69.0,
                    sigma     = 0.0001,
                    span      = 20.0,
                    station   = "PAST",
                    latitude  = 44.0 + north(30),
                    up        = 0.004
                ),
                line(
                    longitude = 291.0,
                    sigma     = 0.0009,
                    span      = 12.0,
                    station   = "WIDE",
                    latitude  = 43.0 - north(34),
                    up        = 0.005
                ),
                line(
                    longitude = -69.0,
                    sigma     = 0.0002,
                    span      = 12.0,
                    station   = "WIDER",
                    latitude  = 43.0 - north(40),
                    up        = 0.006
                )
            ]
        )
        + "\n",
        encoding = "utf-8"
    )

    return table


def test_a_wider_radius_lets_a_more_certain_station_in(table: MidasTable):
    """
    Asserts that the radius setting decides which stations compete, so at 35
    km the gauge at 44 degrees north reads `PAST`, more certain than `SURE`,
    where at the default it reads `SURE`.
    """
    assert table.chosen(
        PipelineConfig(gnss_radius_m=35_000),
        DataFrame({"latitude": [44.0], "longitude": [-69.0]})
    )["gnss_station"].item() == "PAST"


@mark.parametrize(
    ("latitude", "station", "kilometers"),
    [(44.0, "SURE", 20.0), (43.0, "WIDE", 34.0)],
    ids = ["the-least-uncertain-inside-the-radius", "the-nearest-beyond-it"]
)
def test_each_gauge_reads_the_station_the_rule_chooses(
    kilometers : float,
    latitude   : float,
    station    : str,
    table      : MidasTable
):
    """
    Asserts that the gauge with stations inside 25 km reads `SURE`, the
    least uncertain of them, over the nearer `NEAR`, the briefer `BRIEF`,
    and the more certain `PAST` beyond the radius, and that the gauge with
    none inside reads `WIDE`, the nearest beyond it, over the more certain
    `WIDER`.
    """
    chosen = table.chosen(
        PipelineConfig(),
        DataFrame({"latitude": [latitude], "longitude": [-69.0]})
    ).row(0, named=True)

    assert chosen["gnss_station"] == station
    assert chosen["gnss_distance_m"] == approx(kilometers * 1000, rel=1e-6)


def test_every_pass_at_a_gauge_reads_one_station_by_its_own_instant(table: MidasTable):
    """
    Asserts that two passes at one gauge read the same station and rate,
    each moving by the years between its own instant and `GeoidGrid.EPOCH`,
    so a pass ten years on moves twice as far as one five years on.
    """
    frame = DataFrame(
        {
            "height_navd88" : [1.0, 1.0],
            "latitude"      : [44.0, 44.0],
            "longitude"     : [-69.0, -69.0],
            "time"          : [
                datetime(2015, 1, 1, tzinfo=UTC),
                datetime(2020, 1, 1, tzinfo=UTC)
            ]
        }
    )
    moved = table.to_reference(PipelineConfig(), frame)

    assert moved["gnss_station"].n_unique() == 1
    assert moved["land_shift"][1] == approx(2 * moved["land_shift"][0])


def test_the_land_shift_reads_the_station_rate_in_nad83_since_the_geoid_epoch(
    table: MidasTable
):
    """
    Asserts that a pass's height on NAVD 88 measured ten years after
    `GeoidGrid.EPOCH` moves by ten years of the chosen station's rate in
    NAD83(2011), meaning its IGS20 rate beside the drift of ITRF2020 through
    NAD83(2011) there, and that rising land lowers the height the way a
    gauge on that land reads the same water.
    """
    frame = DataFrame(
        {
            "height_navd88" : [1.0],
            "latitude"      : [44.0],
            "longitude"     : [-69.0],
            "time"          : [datetime(2020, 1, 1, tzinfo=UTC)]
        }
    )
    drift = FrameChange(source="EPSG:9989").drift(
        latitude  = array([44.0]),
        longitude = array([-69.0])
    ).item()
    moved = table.to_reference(PipelineConfig(), frame).row(0, named=True)

    assert moved["rate_up_nad83"] == approx(0.002 + drift)
    assert moved["land_shift"] == approx(-(0.002 + drift) * (2020.0 - GeoidGrid.EPOCH))
    assert moved["height_navd88_2010"] == approx(1.0 + moved["land_shift"])


def test_the_table_reads_each_station_with_its_longitude_within_180_degrees(
    table: MidasTable
):
    """
    Asserts that each line reads as its station, span, rate, uncertainty,
    and position, with a longitude written as 291 degrees east read back as
    69 degrees west.
    """
    read = table.read()

    assert read["gnss_station"].to_list() == [
        "NEAR", "SURE", "BRIEF", "PAST", "WIDE", "WIDER"
    ]
    assert read.row(0, named=True) == {
        "gnss_latitude"  : approx(44.0 + north(5)),
        "gnss_longitude" : approx(-69.0),
        "gnss_station"   : "NEAR",
        "rate_up"        : approx(0.001),
        "rate_up_sigma"  : approx(0.0008),
        "span_years"     : approx(10.0)
    }
    assert read["gnss_longitude"][4] == approx(-69.0)


@mark.usefixtures("data")
def test_a_missing_table_names_the_task_that_fetches_it():
    """
    Asserts that reading the table before it is fetched raises
    `FileNotFoundError` naming `mise run data:fetch:gnss`.
    """
    with raises(FileNotFoundError, match="mise run data:fetch:gnss"):
        MidasTable().read()


@mark.usefixtures("data")
def test_fetch_writes_the_table_and_records_the_day_ngl_wrote_it(answering: Answering):
    """
    Asserts that a fetch writes the bytes NGL's server answers with and
    records the day its `Last-Modified` header names, leaving no `.part`
    file behind.
    """
    answering(
        Fetched,
        Answered(
            content = b"table",
            headers = {"Last-Modified": "Wed, 14 Oct 2026 04:55:19 GMT"}
        )
    )
    table = MidasTable()

    assert table.fetch() == f"Fetched NGL's table of 2026-10-14 into {table.path}"
    assert table.path.read_bytes() == b"table"
    assert sorted(path.name for path in table.directory.iterdir()) == [
        "manifest.json", "midas.IGS.txt"
    ]
    assert MidasTable.recorded(table.directory).published == date(2026, 10, 14)


@mark.usefixtures("data")
def test_fetching_again_keeps_the_table_unless_asked_to_refresh(answering: Answering):
    """
    Asserts that a second fetch keeps the table without a request, where the
    stand-in holds two answers alone, and that a refresh replaces it with
    the newer table and its newer day.
    """
    answering(
        Fetched,
        Answered(
            content = b"old",
            headers = {"Last-Modified": "Wed, 07 Oct 2026 04:55:19 GMT"}
        ),
        Answered(
            content = b"new",
            headers = {"Last-Modified": "Wed, 14 Oct 2026 04:55:19 GMT"}
        )
    )
    table = MidasTable()
    table.fetch()

    assert table.fetch() == f"Kept NGL's table of 2026-10-07 in place at {table.path}"
    assert table.path.read_bytes() == b"old"

    table.fetch(refresh=True)

    assert table.path.read_bytes() == b"new"
    assert MidasTable.recorded(table.directory).published == date(2026, 10, 14)


@mark.usefixtures("data")
def test_the_rule_reads_the_nearer_of_two_equal_stations_for_each_gauge():
    """
    Asserts that of two equally uncertain stations inside the radius a gauge
    reads the nearer, `SPAN`, whose series spans exactly `gnss_span_years`,
    over `PEER`, which sorts first by name, and that a second gauge on the
    same parallel reads its own station, `EAST`, in the same call.
    """
    table = MidasTable()

    table.directory.mkdir(parents=True)
    table.path.write_text(
        "\n".join(
            [
                line(
                    latitude  = 44.0 + north(10),
                    longitude = -69.0,
                    sigma     = 0.0004,
                    span      = 2.5,
                    station   = "SPAN",
                    up        = 0.0
                ),
                line(
                    latitude  = 44.0 + north(15),
                    longitude = -69.0,
                    sigma     = 0.0004,
                    span      = 9.0,
                    station   = "PEER",
                    up        = 0.0
                ),
                line(
                    latitude  = 44.0,
                    longitude = -68.0,
                    sigma     = 0.0004,
                    span      = 9.0,
                    station   = "EAST",
                    up        = 0.0
                )
            ]
        )
        + "\n",
        encoding = "utf-8"
    )

    assert table.chosen(
        PipelineConfig(),
        DataFrame({"latitude": [44.0, 44.0], "longitude": [-69.0, -68.0]})
    ).sort("longitude")["gnss_station"].to_list() == ["SPAN", "EAST"]


@mark.usefixtures("data")
def test_a_table_lost_after_its_manifest_is_fetched_again(answering: Answering):
    """
    Asserts that a fetch finding the manifest but no table, as an
    interrupted fetch leaves them, downloads the table again rather than
    reporting it kept.
    """
    answering(
        Fetched,
        Answered(
            content = b"old",
            headers = {"Last-Modified": "Wed, 07 Oct 2026 04:55:19 GMT"}
        ),
        Answered(
            content = b"new",
            headers = {"Last-Modified": "Wed, 14 Oct 2026 04:55:19 GMT"}
        )
    )
    table = MidasTable()
    table.fetch()
    table.path.unlink()

    assert table.fetch() == f"Fetched NGL's table of 2026-10-14 into {table.path}"
    assert table.path.read_bytes() == b"new"


@mark.usefixtures("data")
def test_a_longitude_written_below_180_degrees_west_reads_as_east():
    """
    Asserts that a longitude NGL's table writes below -180 degrees, the form
    every station in the eastern hemisphere takes there, such as -229.156 at
    Darwin's `00NA`, reads back as 130.844 degrees east.
    """
    table = MidasTable()

    table.directory.mkdir(parents=True)
    table.path.write_text(
        line(
            latitude  = -12.4666,
            longitude = -229.156,
            sigma     = 0.0009,
            span      = 10.5,
            station   = "00NA",
            up        = -0.0007
        )
        + "\n",
        encoding = "utf-8"
    )

    assert table.read()["gnss_longitude"].item() == approx(130.844)
