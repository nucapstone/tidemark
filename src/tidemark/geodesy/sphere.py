"""
Declares `Position`, a latitude and a longitude on the sphere a SWOT fetch
measures its reach on, which measures the angle to another position, the
direction toward it, and how far along and across a heading it lies, and
reaches the position a given angle away along or across a heading. Beside
it, `to_mercator` and `from_mercator` stretch a latitude as the Mercator
projection of that sphere spaces the parallels, and undo the stretch.
"""

from numpy  import arcsin, arctan2, arctanh, column_stack, concatenate, cos, degrees, ndarray, pi, radians, sin, sqrt
from numpy  import tanh
from polars import Expr
from typing import NamedTuple, Self


class Position(NamedTuple):
    """
    A latitude and a longitude in decimal degrees, each an array or a polars
    column, since numpy's functions return a polars expression when handed
    one.
    """

    latitude  : ndarray | Expr
    longitude : ndarray | Expr

    def across(self, angle: float, heading: ndarray | Expr) -> Self:
        """
        Finds the position `angle` across `heading` from each position, in
        radians, positive to the right of the heading as JPL D-56407 counts
        a cross-track distance, which `track_offsets` reads back.

        Returns:
            The position reached, in decimal degrees.
        """
        return self.toward(angle, heading + pi / 2)

    def azimuth(self, other: Self) -> ndarray | Expr:
        """
        Measures the direction from each position toward the one in `other`,
        clockwise from true north.

        Returns:
            The initial bearing in radians, from -π to π.
        """
        (phi, lam), (psi, mu) = map(radians, self), map(radians, other)

        return arctan2(
            sin(mu - lam) * cos(psi),
            cos(phi) * sin(psi) - sin(phi) * cos(psi) * cos(mu - lam)
        )

    def outlined(self, other: Self) -> ndarray:
        """
        Joins these positions to those of `other` taken in reverse, so the
        outline runs out along this edge and back along the other.

        Returns:
            The longitude and latitude of each point of the outline, one
            row per point.
        """
        return column_stack(
            [
                concatenate([self.longitude, other.longitude[::-1]]),
                concatenate([self.latitude, other.latitude[::-1]])
            ]
        )

    def separation(self, other: Self) -> ndarray | Expr:
        """
        Measures the angle between each position and the one in `other`
        through the haversine formula, which reads the angle from the
        haversines of their differences in latitude and longitude.

        Returns:
            The angle in radians, which the sphere's radius turns into a
            distance in meters.
        """
        (phi, lam), (psi, mu) = map(radians, self), map(radians, other)
        haversine             = (
            sin((psi - phi) / 2) ** 2 + cos(phi) * cos(psi) * sin((mu - lam) / 2) ** 2
        )

        return 2 * arcsin(sqrt(haversine))

    def toward(self, angle: float, azimuth: ndarray | Expr) -> Self:
        """
        Finds the position `angle` away from each position along the great
        circle leaving it at `azimuth`, in radians clockwise from true
        north, through equations (5-5) and (5-6) of Snyder's `Map
        Projections: A Working Manual`, USGS Professional Paper 1395.

        Returns:
            The position reached, in decimal degrees.
        """
        phi, lam = map(radians, self)
        psi      = arcsin(sin(phi) * cos(angle) + cos(phi) * sin(angle) * cos(azimuth))
        shift    = arctan2(
            sin(angle) * sin(azimuth),
            cos(phi) * cos(angle) - sin(phi) * sin(angle) * cos(azimuth)
        )

        return type(self)(degrees(psi), degrees(lam + shift))

    def track_offsets(
        self,
        heading : ndarray | Expr,
        other   : Self
    ) -> tuple[ndarray | Expr, ndarray | Expr]:
        """
        Splits the angle toward `other` into its part along `heading`, in
        radians clockwise from true north, and its part across it, positive
        to the right of the heading as JPL D-56407 counts a cross-track
        distance.

        Returns:
            The angle along the heading and the angle across it, in radians.
        """
        apart = self.separation(other)
        turn  = self.azimuth(other) - heading

        return (
            arctan2(sin(apart) * cos(turn), cos(apart)),
            arcsin(sin(apart) * sin(turn))
        )


def from_mercator(ordinate: ndarray) -> ndarray:
    """
    Recovers the latitude in degrees that `to_mercator` stretched to each
    `ordinate`.
    """
    return degrees(arcsin(tanh(radians(ordinate))))


def to_mercator(latitude: ndarray) -> ndarray:
    """
    Stretches each latitude in degrees as the Mercator projection spaces
    the parallels, through equation (7-2) of Snyder's `Map Projections: A
    Working Manual`, USGS Professional Paper 1395, written as the arctanh
    of the latitude's sine, one of the forms the manual gives beside it. The
    stretch is in degrees, so a degree of it spans as much of the map as a
    degree of longitude.
    """
    return degrees(arctanh(sin(radians(latitude))))
