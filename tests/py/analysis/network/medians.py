"""
Pins the weighted median, the single-gauge baseline, and the convergence
curves, covering the weights a pass's spread and its reading's error set,
the interval each states, and how the curves grow with the passes taken.
"""

from numpy        import array
from numpy.random import default_rng
from polars       import DataFrame, col
from pytest       import approx

from tidemark.analysis.network.medians import Medians, weighted_median


def passes(count: int = 30) -> Medians:
    """
    Builds one gauge's residuals about 0.1 m, the first pass far off and
    weighted by a spread that discounts it.
    """
    return Medians(
        residuals = DataFrame(
            {
                "station"    : "G",
                "time"       : range(count),
                "residual"   : [5.0, *default_rng(3).normal(0.1, 0.02, count - 1)],
                "spread"     : [50.0, *[0.05] * (count - 1)],
                "tide_error" : [None, *[0.01] * (count - 1)]
            }
        )
    )


def test_the_baseline_discounts_a_pass_of_large_spread():
    row = passes().baseline(resamples=200, seed=1).row(0, named=True)

    assert row["passes"] == 30
    assert row["median"] == approx(0.1, abs=0.02)
    assert row["low"] <= row["median"] <= row["high"]


def test_the_curves_narrow_as_passes_are_taken():
    curves = passes(12).curves(orderings=20, resamples=50, seed=1)
    widths = (
        (
            curves.filter(col("order") == "random")
                  .sort("n")
                  .select(width=col("high") - col("low"))
        )["width"]
    )

    assert curves["n"].max() == 12
    assert (
        curves["order"].unique()
                       .sort()
                       .to_list()
    ) == ["random", "time"]
    assert widths[-1] < widths[0]


def test_the_weighted_median_follows_the_heaviest_values():
    assert weighted_median(array([1.0, 2.0, 3.0]), array([1.0, 1.0, 5.0])) == 3.0
    assert weighted_median(array([[3.0, 1.0, 2.0]]), array([[1.0, 1.0, 1.0]]))[0] == 2.0
