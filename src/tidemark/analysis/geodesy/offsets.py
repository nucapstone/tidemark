"""
Declares `Offset`, the height above NAVD 88 of the datum a gauge publishes
on, beside its uncertainty and the `Route` that reached it, and `Tie`,
the offsets each route reached for one gauge without a surveyed NAVD 88
tie, of which the station catalog keeps one. `tidemark catalog` and the
`data:catalog` task measure them.
"""

from collections.abc import Sequence
from enum            import StrEnum, auto
from math            import hypot
from operator        import attrgetter
from pydantic        import BaseModel
from typing          import Self

from tidemark.analysis.geodesy.schemas import NgsMark, VdatumConversion


class Route(StrEnum):
    """
    The routes an offset reaches NAVD 88 by.
    """

    AGENCY = auto()
    """
    The altitude the gauge's agency records for the datum, at the accuracy
    it states, for a gauge neither a mark nor VDatum reaches.
    """

    MARK = auto()
    """
    A bench mark whose NGS datasheet carries an adjusted height on NAVD 88,
    beside its height on the gauge's datum on the bench mark sheet CO-OPS
    publishes for the gauge.
    """

    VDATUM = auto()
    """
    NOAA's VDatum, between the gauge's tidal datum and NAVD 88, for a gauge
    no such mark reaches.
    """


class Offset(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The height above NAVD 88 of the datum a gauge publishes on, which a
    height on that datum adds to reach NAVD 88, beside its uncertainty and
    the route that reached it.

    Each uncertainty is a standard deviation in meters, and the two heights
    a mark's offset reads are taken as independent, so their uncertainties
    add as the root of the sum of their squares, as VDatum's estimation of
    its uncertainties combines its own.
    """

    meters: float
    """
    The datum's height above NAVD 88.
    """

    route: Route
    """
    The route that reached the offset.
    """

    uncertainty_m: float
    """
    The offset's uncertainty.
    """

    mark: str | None = None
    """
    The NGS PID of the bench mark a `Route.MARK` offset is measured from.
    """

    @classmethod
    def from_conversion(cls, conversion: VdatumConversion) -> Self | None:
        """
        Reads the offset VDatum gives through `conversion`, the height on
        NAVD 88 of zero on the gauge's datum, at the uncertainty VDatum
        states.

        Returns:
            That offset, or `None` where VDatum's grids do not reach the
            gauge.
        """
        if not conversion.reached:
            return None

        return cls(
            meters        = conversion.height,
            route         = Route.VDATUM,
            uncertainty_m = conversion.uncertainty
        )

    @classmethod
    def from_mark(cls, mark: NgsMark, *, height: float, uncertainty_m: float) -> Self:
        """
        Measures the offset from `mark`, its height on NAVD 88 less
        `height`, its height on the gauge's datum, carrying the tolerance
        NGS gives the first and `uncertainty_m`, the uncertainty of the
        second, each result to the millimeter both heights are given to.
        """
        return cls(
            mark          = mark.pid,
            meters        = round(mark.height - height, 3),
            route         = Route.MARK,
            uncertainty_m = round(hypot(mark.tolerance, uncertainty_m), 3)
        )


class Tie(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The offsets each route reached for one gauge without a surveyed NAVD 88
    tie, of which `chosen` names the one its series reads.
    """

    agency: Offset | None = None
    """
    The offset the gauge's agency states, for a gauge neither a mark nor
    VDatum reaches.
    """

    marks: Sequence[Offset] = ()
    """
    The offset each bench mark gives.
    """

    vdatum: Offset | None = None
    """
    The offset VDatum gives, where its grids reach the gauge.
    """

    @property
    def chosen(self) -> Offset | None:
        """
        Picks the offset the gauge's series reads on NAVD 88 through,
        a mark's wherever one reaches the gauge, the one of smallest
        uncertainty among several, then VDatum's, then the agency's.

        Returns:
            That offset, or `None` where no route reached the gauge.
        """
        return (
            min(self.marks, default=None, key=attrgetter("uncertainty_m"))
            or self.vdatum
            or self.agency
        )

    @property
    def row(self) -> dict[str, object]:
        """
        Writes the offset `chosen` names and VDatum's into the columns the
        station catalog keeps them in, each empty where no route reached it.
        """
        chosen, vdatum = self.chosen, self.vdatum

        return {
            "navd88_offset_m"             : chosen and chosen.meters,
            "navd88_offset_mark"          : chosen and chosen.mark,
            "navd88_offset_route"         : chosen and chosen.route,
            "navd88_offset_uncertainty_m" : chosen and chosen.uncertainty_m,
            "vdatum_offset_m"             : vdatum and vdatum.meters,
            "vdatum_uncertainty_m"        : vdatum and vdatum.uncertainty_m
        }
