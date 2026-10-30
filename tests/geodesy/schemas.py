"""
Pins the records NGS's Data Explorer and NOAA's VDatum answer with, covering
the request each sends, the blank attribute and the unreached height each
reads as empty, and the tolerance a mark's order and class carry.
"""

from common.granules import BAR_HARBOR
from common.services import Answered, Answering, ngs_mark, vdatum_answer
from pytest          import approx, mark, param

from tidemark.geodesy.datums  import Datum
from tidemark.geodesy.schemas import NgsMark, NgsMarks, VdatumConversion


@mark.parametrize(
    "fields",
    [
        param({"vertical_class": "1"}, id="a class ngs gives no tolerance"),
        param({"source": "POSTED"}, id="a posted height"),
        param({"datum": "NGVD 29"}, id="another datum"),
        param({"height": " ", "vertical_order": " "}, id="no height")
    ]
)
def test_a_mark_without_an_adjusted_navd_88_height_of_class_0_carries_no_tolerance(
    fields: dict[str, str]
):
    """
    Asserts that a mark whose height is not an adjusted one on NAVD 88, or
    whose order and class NGS gives no tolerance for, carries none, a single
    space reading as an attribute the datasheet carries none of.
    """
    assert NgsMark.model_validate(ngs_mark(**fields)).tolerance is None


@mark.parametrize(
    "order, grade, tolerance",
    [(*graded, tolerance) for graded, tolerance in NgsMark.tolerances.items()],
    ids = [f"order {order}" for order, _ in NgsMark.tolerances]
)
def test_an_adjusted_navd_88_height_of_class_0_carries_the_tolerance_ngs_gives_it(
    grade     : str,
    order     : str,
    tolerance : float
):
    """
    Asserts that an adjusted height on NAVD 88 of each order of class 0
    carries the tolerance page 16 of NGS's datasheet documentation gives it.
    """
    found = NgsMark.model_validate(ngs_mark(vertical_class=grade, vertical_order=order))

    assert found.tolerance == tolerance


def test_ngs_marks_asks_for_every_pid_in_one_request_and_keys_the_tolerated_ones(
    answering: Answering
):
    """
    Asserts that the marks are asked for in one request naming every PID
    joined by commas, and that only a mark carrying a tolerance is keyed by
    its PID, as a second order class 1 mark at Bar Harbor, `AI8315`, is not.
    """
    answering(
        NgsMarks,
        Answered(
            body = [ngs_mark(), ngs_mark("AI8315", height="3.276", vertical_class="1")]
        )
    )
    assert list(NgsMarks.from_pids(["PE0281", "AI8315"]).tolerated) == ["PE0281"]
    assert answering.calls(NgsMarks) == [
        {
            "timeout" : 60,
            "url"     : f"{NgsMarks.service}/pid",
            "params"  : {"pid": "PE0281,AI8315"}
        }
    ]


def test_ngs_marks_asks_nothing_for_no_pid(answering: Answering):
    """
    Asserts that no request is sent where no PID is given, since the service
    refuses an empty one.
    """
    answering(NgsMarks)

    assert NgsMarks.from_pids([]).marks == []
    assert answering.calls(NgsMarks) == []


def test_vdatum_asks_for_the_height_on_navd_88_of_zero_on_a_datum(answering: Answering):
    """
    Asserts that VDatum is asked to convert zero on the datum at the
    position, in NAD83(2011) in and out, onto NAVD 88, and that its answer
    reads as the height and its uncertainty in meters.
    """
    answering(VdatumConversion, vdatum_answer())
    conversion = VdatumConversion.from_datum(
        Datum.MLLW,
        latitude  = BAR_HARBOR.latitude,
        longitude = BAR_HARBOR.longitude
    )

    assert (conversion.height, conversion.uncertainty) == (-1.812, 0.117)
    assert answering.calls(VdatumConversion)[0]["params"] == {
        "region"    : "contiguous",
        "s_h_frame" : "NAD83_2011",
        "s_v_frame" : "MLLW",
        "s_x"       : f"{BAR_HARBOR.longitude}",
        "s_y"       : f"{BAR_HARBOR.latitude}",
        "s_z"       : "0",
        "t_h_frame" : "NAD83_2011",
        "t_v_frame" : "NAVD88"
    }


def test_vdatum_reads_a_position_its_grids_do_not_reach_as_no_height(
    answering: Answering
):
    """
    Asserts that the `-999999` and the empty uncertainty VDatum answers a
    position outside its grids with read as no height and no uncertainty.
    """
    answering(VdatumConversion, vdatum_answer("-999999", ""))
    conversion = VdatumConversion.from_datum(Datum.MLLW, latitude=40.0, longitude=-60.0)

    assert (conversion.height, conversion.uncertainty) == (None, None)


@mark.network
def test_k_22_carries_the_adjusted_navd_88_height_ngs_publishes():
    """
    Asserts that NGS's Data Explorer gives `K 22`, PID `PE0281` at Bar
    Harbor, the height of 16.305 m on NAVD 88 an adjustment of second order,
    class 0 leveling set, at the 8.4 mm tolerance NGS gives that class.
    """
    (found,) = NgsMarks.from_pids(["PE0281"]).marks

    assert (found.height, found.source, found.tolerance) == (16.305, "ADJUSTED", 0.0084)


@mark.network
def test_vdatum_gives_mean_lower_low_water_at_bar_harbor_its_published_height():
    """
    Asserts that VDatum puts mean lower low water at the Bar Harbor gauge,
    8413320, 1.812 m below NAVD 88 at an uncertainty of 0.117 m.
    """
    conversion = VdatumConversion.from_datum(
        Datum.MLLW,
        latitude  = BAR_HARBOR.latitude,
        longitude = BAR_HARBOR.longitude
    )

    assert (conversion.height, conversion.uncertainty) == (approx(-1.812), 0.117)
