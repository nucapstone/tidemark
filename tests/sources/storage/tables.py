"""
Pins `moved`, which names what differs between the rows a shipped table and
its rebuild do not share, so a failing check names the rows, the columns,
and how far the values moved, beside `unmatched` across the columns two
frames share.
"""

from polars import DataFrame, Series
from pytest import mark, param

from tidemark.sources.storage.tables import moved, unmatched

SHIPPED = DataFrame(
    {
        "residual" : [0.10, 0.20, 0.30],
        "spread"   : [0.01, 0.02, 0.03],
        "station"  : ["a", "b", "c"]
    }
)


@mark.parametrize(
    "rebuilt, lines",
    [
        param(SHIPPED, [], id="the-same"),
        param(
            SHIPPED.with_columns(
                residual = SHIPPED["residual"] + Series([0.0, 0.004, 0.0]),
                spread   = SHIPPED["spread"] + Series([0.0, 0.0005, 0.0])
            ),
            ["1 rows moved, residual by up to 0.004 and spread by up to 0.0005"],
            id = "values-moved"
        ),
        param(
            SHIPPED.slice(0, 2),
            ["1 rows only in the package, 0 only in a rebuild"],
            id = "a-row-dropped"
        ),
        param(
            SHIPPED.with_columns(station=Series(["a", "b", "d"])),
            ["1 rows only in the package, 1 only in a rebuild"],
            id = "a-key-changed"
        ),
        param(
            SHIPPED.with_columns(rate=SHIPPED["spread"]),
            ["columns only in a rebuild: rate"],
            id = "a-column-added"
        ),
        param(
            SHIPPED.drop("spread").with_columns(
                residual = SHIPPED["residual"] + Series([0.0, 0.0, 0.25])
            ),
            [
                "1 rows moved, residual by up to 0.25",
                "columns only in the package: spread"
            ],
            id = "a-column-dropped-and-a-value-moved"
        )
    ]
)
def test_a_differing_rebuild_names_its_rows_columns_and_movement(
    lines   : list[str],
    rebuilt : DataFrame
):
    """
    Asserts that the rows a shipped table and its rebuild do not share pair
    up on every column outside the floating-point ones, each floating-point
    column that moved named beside its largest change, that a row pairing
    with none is counted on its own side, and that a column one side alone
    holds is named, while two tables holding the same rows name nothing.
    """
    assert moved(rebuilt=rebuilt, shipped=SHIPPED) == lines


def test_unmatched_reads_the_columns_both_frames_share():
    """
    Asserts that the rows of a frame another lacks are read across the
    columns the two share, so a column one alone holds leaves the rows
    matching.
    """
    assert unmatched(SHIPPED, SHIPPED.drop("spread")).is_empty()
