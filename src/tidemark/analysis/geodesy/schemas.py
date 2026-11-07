"""
Holds one typed record per response the National Geodetic Survey's Data
Explorer and NOAA's VDatum answer with, meaning `NgsMarks`, the bench marks
a list of PIDs names, and `VdatumConversion`, one height VDatum converts
between two vertical datums. `tidemark catalog` and the `data:catalog` task
read both when they measure the NAVD 88 offset of a gauge without a surveyed
NAVD 88 tie.
"""

from collections.abc import Collection
from pydantic        import Field, field_validator
from requests        import Response
from typing          import ClassVar, Self

from tidemark.analysis.geodesy.datums  import Datum
from tidemark.sources.services.schemas import Fetched, Retrieved


class NgsMark(Retrieved):
    """
    One bench mark as NGS's Data Explorer API
    describes it, the attributes of its datasheet that
    https://geodesy.noaa.gov/web_services/data-explorer.shtml documents,
    each written as text and as a single space where the datasheet carries
    none.

    NGS's documentation of the datasheet, at
    https://www.ngs.noaa.gov/DATASHEET/dsdata.pdf, gives a height's vertical
    order and class as the only measure of its accuracy, and on its page 16
    gives a tolerance for the three orders of class 0 alone, 2.0 mm for the
    first, 8.4 mm for the second, and 12.0 mm for the third.
    """

    # `tolerances` holds those three tolerances in meters, keyed by the order and
    # the class the API writes for each.
    tolerances: ClassVar[frozendict[tuple[str, str], float]] = frozendict(
        {("1", "0"): 0.002, ("2", "0"): 0.0084, ("3", "0"): 0.012}
    )

    pid: str
    """
    The permanent identifier NGS files the mark under, such as `PE0281`.
    """

    datum: str | None = Field(validation_alias="vertDatum")
    """
    The vertical datum `height` sits on, such as `NAVD 88`.
    """

    height: float | None = Field(validation_alias="orthoHt")
    """
    The mark's orthometric height in meters above `datum`.
    """

    source: str | None = Field(validation_alias="vertSource")
    """
    How NGS set `height`, `ADJUSTED` for a height a least squares
    adjustment of leveling gave.
    """

    vertical_class: str | None = Field(validation_alias="vertClass")
    """
    The class of the leveling behind `height`, such as `0`.
    """

    vertical_order: str | None = Field(validation_alias="vertOrder")
    """
    The order of the leveling behind `height`, such as `2` for second
    order.
    """

    @property
    def tolerance(self) -> float | None:
        """
        Reads the tolerance in meters of an adjusted height on NAVD 88, as
        `tolerances` gives it for the mark's order and class.

        Returns:
            That tolerance, or `None` where NGS adjusted no NAVD 88 height
            for the mark or gives no tolerance for its order and class.
        """
        if self.source != "ADJUSTED" or self.datum != "NAVD 88":
            return None

        return self.tolerances.get((self.vertical_order, self.vertical_class))

    @field_validator(
        "datum",
        "height",
        "source",
        "vertical_class",
        "vertical_order",
        mode = "before"
    )
    @classmethod
    def blank(cls, given: str) -> str | None:
        """
        Reads the single space the API writes for an attribute the datasheet
        carries none of as `None`.
        """
        return given.strip() or None


class VdatumConversion(Fetched):
    """
    One height NOAA's VDatum converts between two vertical datums at
    one position, through the web service its API guide documents at
    https://vdatum.noaa.gov/docs/services.html.

    The service answers the converted height as `t_z` beside its vertical
    uncertainty, a standard deviation as VDatum's estimation of its
    uncertainties at https://vdatum.noaa.gov/docs/est_uncertainties.html
    defines it, and writes `t_z` as `-999999` and the uncertainty as an
    empty string where its grids do not reach the position.
    """

    service: ClassVar[str] = "https://vdatum.noaa.gov/vdatumweb/api/convert"

    uncertainty: float | None
    """
    The vertical uncertainty of the conversion in meters.
    """

    height: float | None = Field(validation_alias="t_z")
    """
    The converted height in meters on the target datum.
    """

    @classmethod
    def converted(cls, **params: str) -> Self:
        """
        Asks the service for the conversion `params` describe, each
        parameter as the API guide spells it, inside the conterminous United
        States.

        Returns:
            The conversion the service answers with.
        """
        return cls.fetched("", region="contiguous", **params)

    @classmethod
    def from_datum(cls, datum: Datum, *, latitude: float, longitude: float) -> Self:
        """
        Asks the service for the height on NAVD 88 of zero on `datum` at
        `latitude` and `longitude`, in NAD83(2011) in and out, the frame
        NAVD 88 heights are read against through GEOID18, the geoid the
        service reads by default.

        Returns:
            The conversion, whose `height` is the height of `datum` above
            NAVD 88 there.
        """
        return cls.converted(
            s_h_frame = "NAD83_2011",
            s_v_frame = datum.listed,
            s_x       = f"{longitude}",
            s_y       = f"{latitude}",
            s_z       = "0",
            t_h_frame = "NAD83_2011",
            t_v_frame = Datum.NAVD.listed
        )

    @property
    def reached(self) -> bool:
        """
        Reads whether VDatum's grids reached the position, which gives the
        conversion a height and an uncertainty.
        """
        return self.height is not None and self.uncertainty is not None

    @field_validator("height", "uncertainty", mode="before")
    @classmethod
    def unreached(cls, given: str) -> str | None:
        """
        Reads the `-999999` and the empty string the service writes where
        its grids do not reach the position as `None`.
        """
        return None if given in {"", "-999999"} else given


class NgsMarks(Fetched):
    """
    The bench marks one request to NGS's Data Explorer names by their PIDs,
    which its PID service answers as a JSON list in one response.
    """

    service: ClassVar[str] = "https://geodesy.noaa.gov/api/nde"

    marks: list[NgsMark]
    """
    Every mark the service found, one for each PID it holds a datasheet for.
    """

    @property
    def tolerated(self) -> frozendict[str, NgsMark]:
        """
        Keys each mark carrying an adjusted NAVD 88 height of an order and
        class NGS gives a tolerance for by its PID.
        """
        return frozendict(
            (mark.pid, mark) for mark in self.marks if mark.tolerance is not None
        )

    @classmethod
    def from_pids(cls, pids: Collection[str]) -> Self:
        """
        Asks the PID service for every mark `pids` names, joined by commas
        as the service documents, and asks nothing where `pids` names none,
        which the service refuses.

        Returns:
            The record holding each mark the service found.
        """
        if not pids:
            return cls(marks=[])

        return cls.fetched("/pid", pid=",".join(pids))

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the list the service answers with as the record's `marks`.
        """
        return {"marks": response.json()}
