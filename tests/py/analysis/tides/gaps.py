"""
Pins how far the tide's reading misses across each length of stretch the
anchors hide, covering the summary of the stretches and the error it sets on
a reading across a gap shorter, between, and longer than those measured.
"""

from polars import DataFrame
from pytest import approx, mark, param

from tidemark.analysis.tides.gaps import Gaps


def measured() -> Gaps:
    """
    Summarizes stretches of one and two hours hidden at two anchors, the
    tide's reading missing by 1 and 3 cm across the shorter and by 4 cm
    across the longer.
    """
    return Gaps.measured(
        [
            DataFrame(
                {
                    "station"     : "NWLON_8418150",
                    "gap_hours"   : [1.0, 1.0],
                    "gap_minutes" : [60.0, 80.0],
                    "line_miss"   : [0.1, 0.1],
                    "miss"        : [0.01, 0.03]
                }
            ),
            DataFrame(
                {
                    "station"     : "NWLON_8413320",
                    "gap_hours"   : [2.0],
                    "gap_minutes" : [130.0],
                    "line_miss"   : [0.5],
                    "miss"        : [0.04]
                }
            )
        ]
    )


def test_no_anchor_leaves_every_reading_without_an_error():
    """
    Asserts that stretches hidden at no anchor set no error on any reading.
    """
    errored = Gaps.measured([]).errored(DataFrame({"gap_minutes": [60.0]}))

    assert errored["tide_error"].to_list() == [None]


@mark.parametrize(
    "gap, error",
    [
        param(30.0, 0.05 ** 0.5 / 10, id="shorter than the shortest"),
        param(100.0, (0.05 ** 0.5 / 10 + 0.04) / 2, id="between"),
        param(130.0, 0.04, id="the longest"),
        param(131.0, None, id="past the longest")
    ]
)
def test_a_reading_takes_the_miss_measured_across_its_gap(
    error : float | None,
    gap   : float
):
    """
    Asserts that a reading across a gap shorter than any measured takes the
    shortest's miss, one between two takes the miss interpolated linearly
    between them, and one past the longest takes none.
    """
    errored = measured().errored(DataFrame({"gap_minutes": [gap]}))

    assert errored["tide_error"].item() == (None if error is None else approx(error))


def test_the_stretches_summarize_by_their_length():
    """
    Asserts that each length counts its stretches and anchors, the
    mean minutes between the readings left on either side, and the
    root-mean-square miss of the tide's reading and of the line.
    """
    assert measured().frame.to_dicts() == [
        {
            "anchors"     : 1,
            "gap_hours"   : 1.0,
            "gap_minutes" : 70.0,
            "line_rmsd"   : approx(0.1),
            "rmsd"        : approx(0.05 ** 0.5 / 10),
            "trials"      : 2
        },
        {
            "anchors"     : 1,
            "gap_hours"   : 2.0,
            "gap_minutes" : 130.0,
            "line_rmsd"   : approx(0.5),
            "rmsd"        : approx(0.04),
            "trials"      : 1
        }
    ]
