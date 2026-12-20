"""
Pins `Position`, covering the direction toward another position, the angle
between the two whether they hold arrays or polars columns, how that angle
splits along and across a heading, where each position lies on the unit
sphere, and the wrap of an angle to the half turn either side of zero.
"""

from math   import pi
from numpy  import array
from polars import Float64, LazyFrame, col, lit, select
from pytest import MonkeyPatch, approx, mark, param

from tidemark.analysis.geodesy.sphere import Position, wrapped


@mark.parametrize(
    ("second", "azimuth"),
    [
        param((45.0, -68.0), 0.0, id="due-north"),
        param((44.0, -67.0), 1.5647, id="east-on-the-same-parallel"),
        param((43.0, -68.0), pi, id="due-south")
    ]
)
def test_an_azimuth_turns_clockwise_from_true_north(
    azimuth : float,
    second  : tuple[float, float]
):
    """
    Asserts that a position due north of another lies at 0 from it, one on
    the same parallel to the east a little under a quarter turn, since the
    great circle toward it leaves heading slightly north of east, and one
    due south half a turn.
    """
    assert Position(44.0, -68.0).azimuth(Position(*second)) == approx(azimuth, abs=1e-4)


def test_a_degree_of_latitude_spans_the_radius_times_pi_over_180():
    """
    Asserts that the angle between two positions one degree of latitude
    apart on a meridian is one degree, whether the positions are arrays or
    polars columns, so a reach and a crossing measure distance alike.
    """
    first  = Position(array([44.0]), array([-68.0]))
    second = Position(array([45.0]), array([-68.0]))

    assert first.separation(second).tolist() == approx([pi / 180])
    assert select(
        Position(lit(44.0), lit(-68.0)).separation(Position(lit(45.0), lit(-68.0)))
    ).item() == approx(pi / 180)


def test_outlined_runs_out_along_one_edge_and_back_along_the_other():
    """
    Asserts that an outline joins one edge's positions in order to the
    other's in reverse, as longitude and latitude pairs.
    """
    near = Position(array([44.0, 44.1]), array([-68.0, -68.0]))
    far  = Position(array([44.0, 44.1]), array([-67.9, -67.9]))

    assert near.outlined(far).tolist() == [
        [-68.0, 44.0],
        [-68.0, 44.1],
        [-67.9, 44.1],
        [-67.9, 44.0]
    ]


@mark.parametrize(("longitude", "side"), [(-67.9, 1), (-68.1, -1)])
def test_a_position_abeam_a_heading_lies_across_it_on_its_own_side(
    longitude : float,
    side      : int
):
    """
    Asserts that a position due east of another, seen along a heading due
    north, lies wholly across the heading on its right and one due west on
    its left, the sign JPL D-56407 gives a cross-track distance.
    """
    start         = Position(44.0, -68.0)
    other         = Position(44.0, longitude)
    along, across = start.track_offsets(0.0, other)

    assert along == approx(0.0, abs=1e-5)
    assert across == approx(side * start.separation(other), rel=1e-4)


@mark.parametrize("azimuth", [0.3, 2.9, -2.0])
def test_toward_reaches_the_position_at_that_angle_and_azimuth(azimuth: float):
    """
    Asserts that the position `toward` reaches lies the given angle from the
    start along the given azimuth, whichever quadrant the azimuth falls in,
    for arrays and polars columns alike.
    """
    start   = Position(array([44.0]), array([-68.0]))
    reached = start.toward(0.01, azimuth)

    assert start.separation(reached).tolist() == approx([0.01])
    assert start.azimuth(reached).tolist() == approx([azimuth], abs=1e-9)
    assert select(
        Position(lit(44.0), lit(-68.0)).toward(0.01, lit(azimuth)).latitude
    ).item() == approx(reached.latitude.item())


@mark.parametrize(("angle", "side"), [(0.01, 1), (-0.01, -1)])
def test_a_position_across_a_heading_lies_on_the_side_its_sign_names(
    angle : float,
    side  : int
):
    """
    Asserts that the position a positive angle across a heading reaches
    lies that angle to the right, and a negative angle to the left, as
    `track_offsets` reads it back.
    """
    start         = Position(44.0, -68.0)
    along, across = start.track_offsets(0.3, start.across(angle, 0.3))

    assert (along, across) == approx((0.0, side * 0.01), abs=1e-9)


def test_roundoff_beyond_both_inverse_sine_limits(monkeypatch: MonkeyPatch):
    """
    A one-ulp overshoot at either pole or cross-track extreme stays finite.
    """
    from numpy import inf, nextafter, sin
    from tidemark.analysis.geodesy import sphere

    monkeypatch.setattr(sphere, "sin", lambda value: sin(value) * nextafter(1.0, inf))
    poles = Position(array([90.0, -90.0]), array([0.0, 0.0]))
    assert poles.toward(0.0, array([0.0, 0.0])).latitude == approx([90.0, -90.0])
    start     = Position(array([0.0, 0.0]), array([0.0, 0.0]))
    _, across = start.track_offsets(
        array([0.0, 0.0]),
        Position(start.latitude, poles.latitude)
    )
    assert across == approx([pi / 2, -pi / 2])


@mark.parametrize(
    ("latitude", "longitude", "vector"),
    [
        param(0.0, 0.0, (1.0, 0.0, 0.0), id="the prime meridian"),
        param(0.0, 90.0, (0.0, 1.0, 0.0), id="90 degrees east"),
        param(90.0, 0.0, (0.0, 0.0, 1.0), id="the north pole")
    ]
)
def test_each_position_lies_on_the_unit_sphere_along_its_own_axis(
    latitude  : float,
    longitude : float,
    vector    : tuple[float, float, float]
):
    """
    Asserts that a position on the equator at the prime meridian, one at 90
    degrees east, and the north pole each lie one unit along the axis named
    for it.
    """
    assert Position(latitude, longitude).vectors[0] == approx(
        vector,
        abs = 1e-12
    )


@mark.parametrize(
    "difference, wrapped_to",
    [param(350.0, -10.0, id="past a half turn"), param(-190.0, 170.0, id="under one")]
)
def test_an_angle_wraps_to_a_half_turn(difference: float, wrapped_to: float):
    """
    Asserts that an angle wraps to the half turn either side of zero.
    """
    assert select(wrapped(lit(difference))).item() == approx(wrapped_to)


def test_the_angle_between_two_columns_stays_within_polars():
    """
    Asserts that the angle between two columns reads through polars' own
    functions, so the samples beside every gauge never cross into Python.
    """
    columns = Position(col("latitude"), col("longitude"))
    frame   = LazyFrame(schema=dict.fromkeys(columns._fields, Float64))

    assert "python_udf" not in frame.select(columns.separation(columns)).explain()
