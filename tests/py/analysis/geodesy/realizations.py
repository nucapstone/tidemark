"""
Pins `FrameChange` and `decimal_year`, covering the EPSG route PROJ takes
from ITRF2014 to NAD83(2011), the columns the change adds, how the change
depends on the instant a height was measured and on its position across a
gauge's reach, the heights NGS's HTDP gives at two NOAA stations, the drift
of ITRF2020 through NAD83(2011), and the epoch each instant reads as.
"""

from common.geodesy import ground
from datetime       import UTC, datetime
from numpy          import array, concatenate, pi
from polars         import DataFrame, col
from polars.testing import assert_series_equal
from pytest         import approx, mark, param

from tidemark.analysis.geodesy.realizations import FrameChange, decimal_year
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import PipelineConfig
from tidemark.sources.swot.schemas          import Reach


def portland(*instants: datetime) -> DataFrame:
    """
    Places a height of zero above the ITRF2014 ellipsoid at the NOAA station
    in Portland, 8418150, at each of `instants`.

    Returns:
        One row for each instant.
    """
    return ground(43.658054, -70.24416, *instants)


def test_the_change_adds_the_nad83_height_and_the_shift_it_made():
    """
    Asserts that the change keeps every column it was given and adds
    `height_nad83` beside `frame_shift`, the difference between the two
    heights, which at Portland raises a height by more than a meter.
    """
    moved = FrameChange().to_nad83(
        portland(datetime(2024, 7, 2, tzinfo=UTC)).with_columns(height_itrf2014=2.0)
    )

    assert moved.columns == [
        "height_itrf2014", "latitude", "longitude",
        "time", "height_nad83", "frame_shift"
    ]
    assert_series_equal(
        moved["frame_shift"],
        (moved["height_nad83"] - moved["height_itrf2014"]).alias("frame_shift")
    )
    assert moved["frame_shift"].item() == approx(1.164, abs=0.002)


def test_the_change_depends_on_the_instant_a_height_was_measured():
    """
    Asserts that the same point measured two years apart moves by amounts
    that differ by more than a millimeter, since the transformation carries
    a rate for each of its parameters, so a change that ignored the instant
    would fail here.
    """
    shifts = FrameChange().to_nad83(
        portland(datetime(2023, 7, 2, tzinfo=UTC), datetime(2025, 7, 2, tzinfo=UTC))
    )["frame_shift"]

    assert abs(shifts[1] - shifts[0]) > 0.001


@mark.parametrize(
    ("meters", "shift", "within"),
    [
        param(PipelineConfig().radius_m, 0.0012, 0.0002, id="radius"),
        param(PipelineConfig().reach_m, 0.012, 0.0005, id="reach")
    ]
)
def test_the_change_differs_across_a_gauges_reach(
    meters : float,
    shift  : float,
    within : float
):
    """
    Asserts that the shift at a point southeast of Portland, 8418150, in the
    middle of 2024 sits 1.2 mm above the shift at the station at the default
    `radius_m` and 12 mm above it at the default `reach_m`, the figures
    `FrameChange.to_nad83` gives for reading each sample at its own position
    rather than at its gauge's.
    """
    station = Position(array([43.658054]), array([-70.24416]))
    reached = station.toward(meters / Reach.RADIUS, 3 * pi / 4)
    shifts  = FrameChange().heights(
        epoch     = array([2024.5, 2024.5]),
        height    = array([0.0, 0.0]),
        latitude  = concatenate([station.latitude, reached.latitude]),
        longitude = concatenate([station.longitude, reached.longitude])
    )

    assert shifts[1] - shifts[0] == approx(shift, abs=within)


def test_the_change_takes_the_ngs_transformation_between_the_frames():
    """
    Asserts that PROJ moves a height between the default frames through
    EPSG:8970, the transformation NGS publishes, rather than any other
    route PROJ might rank first on another machine.
    """
    assert "ITRF2014 to NAD83(2011) (1)" in FrameChange().transformer.description


@mark.parametrize(
    ("instant", "epoch"),
    [
        param(datetime(2025, 1, 1, tzinfo=UTC), 2025.0, id="the-start-of-a-year"),
        param(
            datetime(2024, 7, 2, tzinfo=UTC),
            2024.5,
            id = "halfway-through-a-leap-year"
        ),
        param(
            datetime(2025, 7, 2, 12, tzinfo=UTC),
            2025.5,
            id = "halfway-through-a-common-year"
        )
    ]
)
def test_each_instant_reads_as_its_decimal_year(epoch: float, instant: datetime):
    """
    Asserts that an instant reads as its year plus the share of that year
    elapsed, counting a leap year's 366 days and a common year's 365.
    """
    assert DataFrame({"time": [instant]}).select(
        decimal_year(col("time"))
    ).item() == approx(epoch)


@mark.parametrize(
    ("latitude", "longitude", "instant", "transformed"),
    [
        param(
            43.658054,
            -70.24416,
            datetime(2023, 7, 2, tzinfo=UTC),
            1.165,
            id = "portland-2023"
        ),
        param(
            43.658054,
            -70.24416,
            datetime(2025, 7, 2, tzinfo=UTC),
            1.163,
            id = "portland-2025"
        ),
        param(
            44.90461,
            -66.98289,
            datetime(2023, 7, 2, tzinfo=UTC),
            1.134,
            id = "eastport-2023"
        ),
        param(
            44.90461,
            -66.98289,
            datetime(2025, 7, 2, tzinfo=UTC),
            1.132,
            id = "eastport-2025"
        )
    ]
)
def test_the_change_matches_htdp_at_the_noaa_stations(
    instant     : datetime,
    latitude    : float,
    longitude   : float,
    transformed : float
):
    """
    Asserts that a height of zero above the ITRF2014 ellipsoid at the NOAA
    stations in Portland, 8418150, and Eastport, 8410140, moves to the
    height NGS's HTDP 3.6.0 gives in NAD83(2011), within the millimeter
    HTDP rounds to. Each value is HTDP's answer to its web form's
    option to transform individual points between reference frames, at
    https://geodesy.noaa.gov/TOOLS/Htdp/Htdp_transform.shtml, with the input
    and output dates both set to the instant, so HTDP's velocity model moves
    nothing between them.
    """
    assert FrameChange().to_nad83(
        ground(latitude, longitude, instant)
    )["height_nad83"].item() == approx(
        transformed,
        abs = 0.001
    )


@mark.parametrize(
    ("instant", "transformed"),
    [
        param(datetime(2010, 1, 1, tzinfo=UTC), 1.174, id="portland-2010"),
        param(datetime(2020, 1, 1, tzinfo=UTC), 1.168, id="portland-2020")
    ]
)
def test_the_change_from_itrf2020_matches_htdp_a_decade_apart(
    instant     : datetime,
    transformed : float
):
    """
    Asserts that a height of zero above the ITRF2020 ellipsoid at the NOAA
    station in Portland, 8418150, moves to the height HTDP 3.6.0 gives in
    NAD83(2011) at the start of 2010 and of 2020, within the millimeter HTDP
    rounds to, with the input and output dates set as in the ITRF2014 case.
    The ten years between the two pin the drift `MidasTable.to_reference`
    adds to an IGS20 rate to within 0.2 mm a year, twice the 0.1 mm a year
    their rounding allows.
    """
    point = DataFrame(
        {
            "height_itrf2014" : [0.0],
            "latitude"        : [43.658054],
            "longitude"       : [-70.24416],
            "time"            : [instant]
        }
    )

    assert FrameChange(source="EPSG:9989").to_nad83(
        point
    )["height_nad83"].item() == approx(
        transformed,
        abs = 0.001
    )


def test_the_drift_of_itrf2020_through_nad83_matches_htdp_at_portland():
    """
    Asserts that a point held still in ITRF2020 at the NOAA station in
    Portland, 8418150, sinks through NAD83(2011) by 0.6 mm a year, the rate
    the two HTDP 3.6.0 heights above give between 2010 and 2020, within 0.2
    mm a year, twice the 0.1 mm a year their rounding allows.
    """
    assert FrameChange(source="EPSG:9989").drift(
        latitude  = array([43.658054]),
        longitude = array([-70.24416])
    ).item() == approx(-0.0006, abs=0.0002)


def test_the_drift_rounds_the_change_in_height_to_a_micrometer_a_year():
    """
    Pins the drift at Boothbay Harbor, Kennebunkport, and Port Clyde, where
    the transformed heights differ by nanometers across machines. Rounding
    each height before subtracting would give a different rate at Boothbay
    Harbor.
    """
    drift = FrameChange(source="EPSG:9989").drift(
        latitude  = array([43.8423, 43.3496, 43.9286]),
        longitude = array([-69.64, -70.4733, -69.2603])
    )

    assert drift.tolist() == [-0.000667, -0.000658, -0.000667]
