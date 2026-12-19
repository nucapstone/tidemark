"""
Pins the weighted median, the single-gauge baseline, and the convergence
curves, covering the weights a pass's spread and its reading's error set,
the interval each states, and how the curves grow with the passes taken.
"""

from numpy        import array, array_equal
from numpy.random import default_rng
from polars       import DataFrame, col
from pytest       import approx

from tidemark.analysis.network.medians import Medians, indexed_median, ranked, weighted_median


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


def test_indexed_median_matches_weighted_median():
    """
    Asserts that pre-sorting values once and accumulating drawn weights by
    rank matches `weighted_median` across ties, skewed weights, and many
    draws.
    """
    values  = array([0.3, 0.1, 0.2, 0.2, 0.5, 0.1, 0.4, 0.2])
    weights = array([0.5, 4.0, 1.0, 2.0, 0.25, 1.5, 3.0, 1.0])
    draws   = default_rng(13).integers(len(values), size=(200, len(values)))
    sorted_vals, sorted_w, ranks = ranked(values, weights)

    assert array_equal(
        indexed_median(draws, ranks, sorted_vals, sorted_w),
        weighted_median(values[draws], weights[draws])
    )


def test_the_baseline_discounts_a_pass_of_large_spread():
    """
    Asserts the pass 5 m off, its spread 50 m, leaves the median at the
    other passes' 0.1 m, inside its interval.
    """
    row = passes().baseline(resamples=200, seed=1).row(0, named=True)

    assert row["passes"] == 30
    assert row["median"] == approx(0.1, abs=0.02)
    assert row["low"] <= row["median"] <= row["high"]


def test_the_baseline_interval_spans_its_coverage():
    """
    Asserts the interval is as wide as `LEVEL` coverage of the median sets.
    """
    row = passes().baseline(resamples=200, seed=1).row(0, named=True)

    assert 0.01 < row["high"] - row["low"] < 0.04


def test_the_baseline_weights_each_pass_by_its_spread_and_reading_error():
    """
    Asserts the passes whose readings err by a meter lose the median to the
    fewer passes read exactly.
    """
    medians = Medians(
        residuals = DataFrame(
            {
                "spread"     : [0.01] * 5,
                "time"       : range(5),
                "station"    : "G",
                "residual"   : [0.0, 0.0, 0.0, 1.0, 1.0],
                "tide_error" : [1.0, 1.0, 1.0, None, None]
            }
        )
    )

    assert medians.baseline(resamples=50, seed=1)["median"][0] == 1.0


def test_the_curves_narrow_as_passes_are_taken():
    """
    Asserts the curves run in time and in random order up to the last pass,
    and the random-order interval narrows from the first pass to the last.
    """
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


def test_the_random_curve_takes_the_median_of_the_orderings():
    """
    Asserts the random-order estimate after one pass is the median of the
    first passes the orderings draw, 1 where 11 of the 20 passes read 1.
    """
    medians = Medians(
        residuals = DataFrame(
            {
                "residual"   : [0.0] * 9 + [1.0] * 11,
                "spread"     : [0.1] * 20,
                "station"    : "G",
                "tide_error" : [0.0] * 20,
                "time"       : range(20)
            }
        )
    )
    first = (
        medians.curves(orderings=401, resamples=5, seed=1)
               .filter((col("order") == "random") & (col("n") == 1))
               .row(0, named=True)
    )

    assert first["estimate"] == 1.0


def test_the_random_curve_weights_each_pass_as_the_baseline_does():
    """
    Asserts every random ordering, once it takes all five passes, reads the
    two passes read exactly over the three whose readings err by a meter.
    """
    medians = Medians(
        residuals = DataFrame(
            {
                "spread"     : [0.01] * 5,
                "time"       : range(5),
                "station"    : "G",
                "residual"   : [0.0, 0.0, 0.0, 1.0, 1.0],
                "tide_error" : [1.0, 1.0, 1.0, None, None]
            }
        )
    )
    last = (
        medians.curves(orderings=5, resamples=5, seed=1)
               .filter((col("order") == "random") & (col("n") == 5))
               .row(0, named=True)
    )

    assert (last["estimate"], last["low"], last["high"]) == (1.0, 1.0, 1.0)


def test_the_time_curve_reads_the_earliest_passes_first():
    """
    Asserts the time-ordered curve's first point is the earliest pass alone,
    its interval drawn from that pass, whatever order the rows arrive in.
    """
    medians = Medians(
        residuals = DataFrame(
            {
                "spread"     : [0.1] * 6,
                "station"    : "G",
                "tide_error" : [0.0] * 6,
                "residual"   : [0.0, 0.0, 0.0, 0.0, 0.0, 1.0],
                "time"       : [5, 4, 3, 2, 1, 0]
            }
        )
    )
    first = (
        medians.curves(orderings=5, resamples=20, seed=1)
               .filter((col("order") == "time") & (col("n") == 1))
               .row(0, named=True)
    )

    assert (first["estimate"], first["low"], first["high"]) == (1.0, 1.0, 1.0)


def test_the_weighted_median_follows_the_heaviest_values():
    """
    Asserts the median moves to a value holding most of the weight, and
    takes the middle value along the last axis where the weights are equal.
    """
    assert weighted_median(array([1.0, 2.0, 3.0]), array([1.0, 1.0, 5.0])) == 3.0
    assert weighted_median(array([[3.0, 1.0, 2.0]]), array([[1.0, 1.0, 1.0]]))[0] == 2.0


def test_the_weighted_median_takes_the_lower_of_two_halves():
    """
    Asserts an even split of the weight takes the lower value.
    """
    assert weighted_median(array([1.0, 2.0]), array([1.0, 1.0])) == 1.0
