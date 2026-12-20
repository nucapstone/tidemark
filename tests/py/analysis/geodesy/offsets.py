"""
Pins `Offset` and `Tie`, covering the offset a mark's two heights give and
the uncertainty it carries, the offset VDatum gives and the one it cannot,
which offset a gauge's series reads through, and the columns the station
catalog keeps them in.
"""

from common.services import K22_OFFSET, VDATUM_OFFSET, ngs_mark, vdatum_answer
from pytest          import mark, param
from requests        import Response

from tidemark.analysis.geodesy.offsets import Offset, Route, Tie
from tidemark.analysis.geodesy.schemas import NgsMark, VdatumConversion

# `AGENCY` and `FAR` are offsets by the agency's route and from a mark of larger
# uncertainty than VDatum's.
AGENCY = Offset(meters=0.0, route=Route.AGENCY, uncertainty_m=1.311)
FAR    = Offset(
    mark          = "PE0002",
    meters        = -1.83,
    route         = Route.MARK,
    uncertainty_m = 0.2
)


def test_a_mark_gives_its_navd_88_height_less_its_height_on_the_datum():
    """
    Asserts that `K 22` at Bar Harbor, 16.305 m on NAVD 88 and 18.126 m
    above mean lower low water, puts that datum 1.821 m below NAVD 88,
    carrying the 8.4 mm NGS gives its height and the 1.6 cm of the tidal
    datum as the root of the sum of their squares, 1.8 cm to the millimeter.
    """
    measured = Offset.from_mark(
        NgsMark.model_validate(ngs_mark()),
        height        = 18.126,
        uncertainty_m = 0.016
    )

    assert measured == K22_OFFSET


@mark.parametrize(
    "answered, offset",
    [
        param(vdatum_answer(), VDATUM_OFFSET, id="reached"),
        param(vdatum_answer("-999999", ""), None, id="beyond its grids"),
        param(vdatum_answer(uncertainty=""), None, id="no uncertainty")
    ]
)
def test_vdatum_gives_the_offset_its_conversion_reaches(
    answered : Response,
    offset   : Offset | None
):
    """
    Asserts that VDatum's conversion gives an offset at the uncertainty
    VDatum states, and none where its grids do not reach the gauge.
    """
    conversion = VdatumConversion.model_validate(answered.json())

    assert Offset.from_conversion(conversion) == offset


@mark.parametrize(
    "tie, chosen",
    [
        param(
            Tie(marks=[FAR, K22_OFFSET], vdatum=VDATUM_OFFSET),
            K22_OFFSET,
            id = "the nearer of two marks"
        ),
        param(Tie(marks=[FAR], vdatum=VDATUM_OFFSET), FAR, id="a mark over vdatum"),
        param(
            Tie(agency=AGENCY, vdatum=VDATUM_OFFSET),
            VDATUM_OFFSET,
            id = "vdatum over the agency"
        ),
        param(Tie(agency=AGENCY), AGENCY, id="the agency alone"),
        param(Tie(), None, id="no route")
    ]
)
def test_a_tie_reads_a_mark_first_then_vdatum_then_the_agency(
    chosen : Offset | None,
    tie    : Tie
):
    """
    Asserts that a gauge's series reads through a mark's offset wherever one
    reaches the gauge, whatever VDatum's uncertainty, the mark of smallest
    uncertainty among several, then through VDatum's, then the agency's.
    """
    assert tie.chosen == chosen


@mark.parametrize(
    "tie, row",
    [
        param(
            Tie(marks=[K22_OFFSET], vdatum=VDATUM_OFFSET),
            {
                "navd88_offset_m"             : -1.821,
                "navd88_offset_mark"          : "PE0281",
                "navd88_offset_route"         : Route.MARK,
                "navd88_offset_uncertainty_m" : 0.018,
                "vdatum_offset_m"             : -1.812,
                "vdatum_uncertainty_m"        : 0.117
            },
            id = "a mark beside vdatum"
        ),
        param(
            Tie(agency=AGENCY),
            {
                "navd88_offset_m"             : 0.0,
                "navd88_offset_mark"          : None,
                "navd88_offset_route"         : Route.AGENCY,
                "navd88_offset_uncertainty_m" : 1.311,
                "vdatum_offset_m"             : None,
                "vdatum_uncertainty_m"        : None
            },
            id = "the agency"
        ),
        param(Tie(), dict.fromkeys(Tie().row), id="no route")
    ]
)
def test_a_tie_fills_the_columns_the_catalog_keeps_its_offsets_in(
    row : dict[str, object],
    tie : Tie
):
    """
    Asserts that a tie writes the offset its series reads through and
    VDatum's into the catalog's columns, each empty where no route reached
    it.
    """
    assert tie.row == row
