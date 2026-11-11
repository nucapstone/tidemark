"""
Pins the bins the spreads count each sample in, covering the bin each
`Condition` names a sample's value by and the edges `labeled` names each
bin by.
"""

from polars import DataFrame, col
from pytest import mark, param

from tidemark.analysis.matchup.frames import Condition, labeled


@mark.parametrize(
    ("condition", "named"),
    [
        param(Condition.ALL, "all", id="all"),
        param(Condition.BASELINE, "PID0", id="baseline"),
        param(Condition.COAST, "[1000.0, 2000.0)", id="coast"),
        param(Condition.CROSS_TRACK, "[20.0, 30.0)", id="cross-track"),
        param(Condition.NEAREST, "[1.0, 3.0)", id="nearest")
    ]
)
def test_each_condition_names_the_bin_a_sample_falls_in(
    condition : Condition,
    named     : str
):
    """
    Asserts that `all` names every sample's bin by itself, the processing
    baseline by the sample's own, and each distance and time by the edges of
    the bin holding it.
    """
    frame = DataFrame(
        {
            "baseline"        : ["PID0"],
            "coast"           : [1500.0],
            "cross_track"     : [25.0],
            "nearest_minutes" : [2.0]
        }
    )

    assert frame.select(bin=condition.binned)["bin"].to_list() == [named]


def test_labeled_names_each_bin_by_its_edges():
    """
    Asserts that each value takes its bin's edges as its name, an open edge
    written as an infinity, and that a missing value takes no bin.
    """
    frame = DataFrame({"x": [0.5, 1.5, 7.0, None]})
    bins  = col("x").bin_intervals([1, 6], include_intervals=True, labels=False)

    assert frame.select(bin=labeled(bins))["bin"].to_list() == [
        "[-inf, 1.0)", "[1.0, 6.0)", "[6.0, inf)", None
    ]
