"""
Pins `Summary`, covering the anchors' held-out elevations, the targets'
fitted elevations beside their intervals, the counts and the table the
findings summary page writes from the network fit, and the sentences they
stand in.
"""

from polars import DataFrame, col
from pytest import fixture
from types  import SimpleNamespace

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.site.docs.outputs           import Table
from tidemark.site.docs.summary           import Summary
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


@fixture(scope="module")
def accuracy() -> Accuracy:
    """
    Reads the network fit the package ships once for every case.
    """
    return Accuracy.shipped()


@fixture
def shaped() -> Summary:
    """
    Reads a summary of two anchors and five targets, one target within the
    goal of its elevation on both ends, one with an end exactly the goal
    away, one with an end past it, one the fit holds no row for, and one no
    anchor reaches.
    """
    named = DataFrame(
        {
            "anchor" : [True, True, False, False, False, False, False],
            "label"  : [
                "Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"
            ],
            KEY      : ["a", "b", "c", "d", "e", "f", "g"]
        }
    )
    folds = DataFrame(
        {
            "covered"    : [True, False],
            "difference" : [0.02, -0.07],
            "high"       : [0.03, 0.01],
            "low"        : [-0.01, -0.08],
            "reference"  : [0.0, 0.0],
            KEY          : ["a", "b"]
        }
    )
    fits = DataFrame(
        {
            "elevation" : [1.0, 2.0, 3.0, float("nan")],
            "high"      : [1.02, 2.05, 3.06, float("nan")],
            "low"       : [0.98, 1.95, 2.9, float("nan")],
            "placed"    : [True, True, True, False],
            KEY         : ["c", "d", "e", "g"]
        }
    )

    return Summary.read(
        SimpleNamespace(fits=fits, folds=folds),
        None,
        SimpleNamespace(named=lambda _: named),
        SimpleNamespace(drawn=["f"])
    )


@fixture(scope="module")
def summary(accuracy: Accuracy, catalog: Catalog) -> Summary:
    """
    Reads the summary of the network fit the package ships once for every
    case.
    """
    return Summary.read(
        accuracy,
        catalog,
        Comparison.shipped(),
        Neighbors.shipped()
    )


def test_the_conclusion_counts_the_targets_within_the_goal(shaped: Summary):
    """
    Asserts the conclusion counts the targets holding their interval within
    the goal against the rest, how many of the rest have no elevation,
    cites the protocol that sets the goal, and states that surveyed target
    elevations are unavailable so survey accuracy rests on the anchors page.
    """
    assert shaped.concluded == (
        "2 of the 5 targets hold both ends of the 95% interval of their elevation "
        "within 5 cm of it, the bar the survey protocol is designed to hold the "
        "total vertical uncertainty under[^baranes2026], and the other 3 do not, "
        "2 of them with no elevation to give. Field-surveyed sensor elevations "
        "for these targets are not available to compare against, so direct "
        "accuracy against surveys rests on [Held-Out Accuracy at the Anchors]"
        "(accuracy.md)."
    )


def test_the_counted_sentence_gives_each_missing_target_its_own_reason(shaped: Summary):
    """
    Asserts a target the fit holds no row for, whose gauge the site draws
    against no neighbor, is not said to read the brook.
    """
    other = shaped.targets.with_columns(drawn=False)

    assert Summary(anchors=shaped.anchors, targets=other).counted.endswith(
        ", and holds no pass to fit over Foxtrot, and holds no elevation for "
        "Golf, which no anchor reaches through the passes it shares with others."
    )


def test_the_counted_sentence_names_the_target_the_fit_leaves_out(shaped: Summary):
    """
    Asserts the sentence counts the targets the fit holds an elevation for
    and those whose interval sits within the goal, an end exactly the goal
    away counting, and names the target with no row and where its page
    traces why.
    """
    assert shaped.counted == (
        "The fit sets 3 of the 5 targets' elevations, 2 of them with the "
        "ends of the 95% interval within 5 cm of the elevation, and leaves out "
        "Foxtrot, whose gauge reads the brook rather than the harbor, as [The "
        "Brook Against the Harbor](statistics.md#the-brook-against-the-harbor) "
        "sets out, so no pass over it enters the fit, and holds no elevation for "
        "Golf, which no anchor reaches through the passes it shares with others."
    )


def test_the_held_sentence_states_each_anchors_difference_and_how_many_hold(
    shaped: Summary
):
    """
    Asserts the first sentence counts the anchors, and the second gives each
    held-out elevation less the zero point in centimeters, with a true minus
    sign, ahead of the anchor it is read at, the anchors joined as a list,
    counts those within the goal, and counts the zero points inside their
    95% intervals.
    """
    assert shaped.held == (
        "The network fit holds 2 anchors and reads each from its own passes with "
        "the sensors at its place held out. The held-out elevation less the zero "
        "point comes to 2.0 cm at Alpha and \N{MINUS SIGN}7.0 cm at Bravo, with "
        "1 of 2 within 5 cm, and the zero point falls inside the 95% interval at "
        "1 of 2, as [Held-Out Accuracy at the Anchors](accuracy.md) tabulates."
    )


def test_the_shipped_summary_reads_each_figure_from_the_fit(
    accuracy : Accuracy,
    summary  : Summary
):
    """
    Asserts every anchor's held-out difference and every target's elevation
    in the summary are the fit's own, in centimeters, and that each anchor
    the folds hold out appears once.
    """
    assert summary.anchors.height == accuracy.folds.height
    assert sorted(summary.anchors["difference"].round(6).to_list()) == sorted(
        (accuracy.folds["difference"] * 100).round(6).to_list()
    )
    assert sorted(summary.fitted["elevation"].round(6).to_list()) == sorted(
        (
            accuracy.fits.filter(~col("anchor"))["elevation"].drop_nulls() * 100
        ).round(6).to_list()
    )


def test_the_table_lists_each_target_with_a_dash_where_the_fit_holds_no_row(
    shaped: Summary
):
    """
    Asserts the table holds one row for each target in the order of its
    label, each linking to the offsets page opened on the gauge, its
    elevation and the ends of its interval in centimeters to a tenth, then
    whether they sit within the goal, with a dash for the target with no
    row.
    """
    table = Table.read(shaped.table)

    assert table.headers == ["Gauge", "Elevation", "Low", "High", "Within 5 cm"]
    assert table.rows == [
        ["[Charlie](offsets.md?gauge=c)", "100.0", "98.0", "102.0", "Yes"],
        ["[Delta](offsets.md?gauge=d)", "200.0", "195.0", "205.0", "Yes"],
        ["[Echo](offsets.md?gauge=e)", "300.0", "290.0", "306.0", "No"],
        ["[Foxtrot](offsets.md?gauge=f)", "—", "—", "—", "No"],
        ["[Golf](offsets.md?gauge=g)", "—", "—", "—", "No"]
    ]
