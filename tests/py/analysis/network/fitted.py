"""
Pins the sentence and the table the accuracy page writes from the folds,
covering the median and the largest held-out difference, how many intervals
hold the zero point, and each anchor's row read against its reference.
"""

from polars import DataFrame
from types  import SimpleNamespace

from tidemark.analysis.network.fitted import Accuracy

REFERENCE = 0.5


def accuracy() -> Accuracy:
    """
    Holds three anchors out against a reference of half a meter, the
    held-out elevations 1, 3, and 8 cm from it, the last interval missing
    the reference and the first holding none.
    """
    return Accuracy.model_construct(
        folds = DataFrame(
            {
                "reference"           : [REFERENCE] * 3,
                "baseline_difference" : [0.02, -0.04, 0.1],
                "covered"             : [None, True, False],
                "difference"          : [0.01, -0.03, 0.08],
                "high"                : [
                    REFERENCE + 0.02,
                    REFERENCE + 0.05,
                    REFERENCE + 0.06
                ],
                "low"                 : [
                    REFERENCE - 0.01,
                    REFERENCE - 0.05,
                    REFERENCE + 0.01
                ],
                "passes"              : [1200, 30, 4],
                "station"             : ["B", "A", "C"]
            }
        )
    )


def test_the_sentence_reads_the_median_and_the_largest_difference_in_size():
    """
    Asserts the sentence names the median of the sizes, not their mean, the
    largest, and how many of the intervals that hold a reference cover it.
    """
    assert accuracy().spread == (
        "Holding out each of 3 anchors with the sensors at its place, the "
        "held-out elevation sits a median 3.0 cm from the zero point, at most "
        "8.0 cm, and the zero point falls inside the interval at 1 of 2."
    )


def test_the_table_reads_each_anchor_against_its_reference():
    """
    Asserts the rows follow the anchors' labels, each holding the passes
    with a thousands separator, the difference, the interval's ends less the
    reference, and the baseline's difference, all in centimeters.
    """
    catalog = SimpleNamespace(
        labeled = lambda keys: DataFrame(
            {"label": ["Alpha", "Bravo", "Charlie"], "station": ["A", "B", "C"]}
        )
    )
    cells = [
        [cell.strip() for cell in line.strip("|").split("|")]
        for line in accuracy().anchored(catalog).splitlines()[2:]
    ]

    assert cells == [
        [
            "Alpha", "30", "\N{MINUS SIGN}3.0",
            "\N{MINUS SIGN}5.0", "5.0", "\N{MINUS SIGN}4.0"
        ],
        ["Bravo", "1,200", "1.0", "\N{MINUS SIGN}1.0", "2.0", "2.0"],
        ["Charlie", "4", "8.0", "1.0", "6.0", "10.0"]
    ]
