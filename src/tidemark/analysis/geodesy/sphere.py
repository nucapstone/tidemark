"""
Declares `Position`, a latitude and a longitude on the sphere a SWOT fetch
measures its reach on. It measures the angle to another position, the
direction toward it, and how far along and across a heading it lies, reaches
the position a given angle away along or across a heading, and places each
position on the unit sphere. Beside it, `wrapped` reads any angle as the
half turn either side of zero.
"""

import numpy

from numpy  import arcsin, arctan2, column_stack, concatenate, cos, degrees, ndarray, pi, radians, sin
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

    @property
    def vectors(self) -> ndarray:
        """
        Places each position on the unit sphere, its first axis through the
        equator at the prime meridian, its second through the equator at 90
        degrees east, and its third through the north pole.

        Returns:
            One row for each position, holding its three coordinates.
        """
        phi, lam = map(radians, self)

        return column_stack([cos(phi) * cos(lam), cos(phi) * sin(lam), sin(phi)])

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

        Columns are measured through `Expr` methods, which a lazy frame
        runs without calling into Python for each row, and arrays through
        `numpy`.

        Returns:
            The angle in radians, which the sphere's radius turns into a
            distance in meters.
        """
        math = Expr if isinstance(self.latitude, Expr) else numpy
        (phi, lam), (psi, mu) = map(math.radians, self), map(math.radians, other)
        haversine             = (
            math.sin((psi - phi) / 2) ** 2
            + math.cos(phi) * math.cos(psi) * math.sin((mu - lam) / 2) ** 2
        )

        return 2 * math.arcsin(math.sqrt(haversine.clip(0, 1)))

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
        psi      = arcsin(
            (sin(phi) * cos(angle) + cos(phi) * sin(angle) * cos(azimuth)).clip(-1, 1)
        )
        shift = arctan2(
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
            arcsin((sin(apart) * sin(turn)).clip(-1, 1))
        )


def wrapped(degrees: ndarray | Expr) -> ndarray | Expr:
    """
    Reads each angle in `degrees`, an array or a polars column, as the half
    turn either side of zero.
    """
    return (degrees + 180) % 360 - 180
