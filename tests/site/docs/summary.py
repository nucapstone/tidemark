"""
Pins `Summary`, covering the median anchor offset each offset is read
against, the counts and the table the findings summary page writes from the
comparison, and the sentences they stand in.
"""

from polars import DataFrame, col
from pytest import fixture, mark
from types  import SimpleNamespace

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.site.docs.outputs           import Table
from tidemark.site.docs.summary           import Summary
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


@fixture(scope="module")
def summary(catalog: Catalog) -> Summary:
    """
    Reads the summary of the comparison the package ships once for every
    case.
    """
    return Summary.read(catalog, Comparison.shipped())


@fixture
def shaped(catalog: Catalog) -> Summary:
    """
    Reads a summary of five gauges, two anchors one of which sets its datum
    aside, and three targets, one within the goal in offset and in spread,
    its offset exactly the goal above the median anchor offset and its
    spread exactly the goal, one within it in offset alone, and one outside
    it in offset though within it in spread, the median anchor offset below
    zero.
    """
    gauges = DataFrame(
        {
            "anchor"    : [True, True, False, False, False],
            "label"     : ["Alpha", "Bravo", "Charlie", "Delta", "Echo"],
            "mad"       : [2.0, 3.0, 5.0, 7.5, 4.0],
            "median"    : [-2.0, 99.0, 3.0, -2.5, 10.0],
            "uncertain" : [False, True, False, False, False],
            KEY         : ["a", "b", "c", "d", "e"]
        }
    )

    return Summary.read(catalog, SimpleNamespace(named=lambda _: gauges))


def test_the_anchors_sentence_states_the_median_and_names_the_anchor_it_leaves_out(
    shaped: Summary
):
    """
    Asserts the anchors sentence reads the median anchor offset below the
    gauges where it is negative, counts the anchors the median is over,
    names the anchor whose datum is uncertain, and counts the anchors within
    the goal in offset and in spread over the figure that draws them.
    """
    assert shaped.anchors == (
        "SWOT reads 2.0 cm below the gauges at the median anchor offset, the "
        "median over the 1 anchors whose datum the comparison trusts, leaving out "
        "Bravo, whose datum is uncertain. Of the 1 anchors, 1 sit within 5 cm of "
        "the median anchor offset, 1 of them with a median absolute deviation "
        "within 5 cm too, each offset drawn on [Offsets and Spreads]"
        "(offsets.md#every-gauge-s-offset) against zero rather than against the "
        "median anchor offset."
    )


def test_the_conclusion_counts_the_targets_within_the_goal_in_both(shaped: Summary):
    """
    Asserts the conclusion counts the targets holding both their offset and
    their deviation within the goal against those outside it on one or both,
    and cites the protocol that sets the goal.
    """
    assert shaped.concluded == (
        "1 of the 3 targets hold both their offset less the median anchor offset "
        "and their median absolute deviation within 5 cm, the bar the survey "
        "protocol is designed to hold the total vertical uncertainty "
        "under[^baranes2026], and the other 2 fall outside it on one or both."
    )


def test_the_middle_is_the_median_over_the_anchors_whose_datum_is_trusted(
    catalog : Catalog,
    summary : Summary
):
    """
    Asserts the median anchor offset is the median, in centimeters, of the
    median residual of every anchor the comparison does not mark uncertain,
    which leaves out the anchor whose datum reaches past its spread.
    """
    anchors = Comparison.shipped().residuals.filter(col("anchor") & ~col("uncertain"))

    assert summary.middle == anchors["median"].median() * 100
    assert anchors.height < Comparison.shipped().residuals.filter("anchor").height


def test_the_targets_sentence_counts_the_offsets_and_the_spreads_within_the_goal(
    shaped: Summary
):
    """
    Asserts the targets sentence counts the targets within the goal in
    offset, where the offset of exactly the goal counts, and how many of
    those hold their deviation within it too.
    """
    assert shaped.targets.split("\n\n", 1)[0] == (
        "Of the 3 targets, 2 sit within 5 cm of the median anchor offset, 1 of "
        "them with a median absolute deviation within 5 cm too, each offset drawn "
        "on [Offsets and Spreads](offsets.md#every-gauge-s-offset) against zero "
        "rather than against the median anchor offset."
    )


@mark.parametrize(
    "anchored, sentence",
    [
        (True, "SWOT reads 2.0 cm above the gauges at the median anchor offset"),
        (False, "SWOT reads 2.0 cm below the gauges at the median anchor offset")
    ]
)
def test_the_anchors_sentence_reads_the_sign_of_the_median(
    anchored : bool,
    sentence : str,
    shaped   : Summary
):
    """
    Asserts the anchors sentence says above where the median anchor offset
    is zero or more and below where it is less than zero.
    """
    moved = shaped.model_copy(update={"middle": 2.0 if anchored else -2.0})

    assert moved.anchors.startswith(sentence)


def test_the_targets_table_lists_each_target_by_label_beside_its_offset_and_spread(
    summary: Summary
):
    """
    Asserts the table holds one row for each target in the order of its
    label, each linking to the offsets page opened on the gauge, its offset
    less the median anchor offset and its deviation in centimeters to a
    tenth with a true minus sign, then whether each falls within the goal.
    """
    table   = Table.read(summary.targets.split("\n\n", 1)[1])
    shipped = Comparison.shipped().residuals.filter(~col("anchor"))
    figures = {
        station: (median * 100 - summary.middle, mad * 100)
        for station, median, mad in shipped.select(KEY, "median", "mad").iter_rows()
    }
    rows = {
        label: station
        for station, label in (
            summary.gauges.filter(~col("anchor"))
                   .select(KEY, "label")
                   .iter_rows()
        )
    }

    assert table.headers == [
        "Gauge", "Offset Less Median", "MAD", "Offset Within 5 cm", "MAD Within 5 cm"
    ]
    assert table.rows == [
        [
            f"[{label}](offsets.md?gauge={station})",
            Comparison.said(figures[station][0]),
            Comparison.said(figures[station][1]),
            "Yes" if abs(figures[station][0]) <= 5 else "No",
            "Yes" if figures[station][1] <= 5 else "No"
        ]
        for label, station in sorted(rows.items())
    ]
