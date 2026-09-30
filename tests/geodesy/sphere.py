"""
Pins `Position`, covering the direction toward another position, the angle
between the two whether they hold arrays or polars columns, and how that
angle splits along and across a heading.
"""

from math   import pi
from numpy  import array
from polars import lit, select
from pytest import approx, mark

from tidemark.geodesy.sphere import Position


@mark.parametrize(
    ("second", "azimuth"),
    [((45.0, -68.0), 0.0), ((44.0, -67.0), 1.5647), ((43.0, -68.0), pi)]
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
