"""
Pins `moved`, which names what differs between the rows a shipped table and
its rebuild do not share, so a failing check names the rows, the columns,
and how far the values moved, beside `unmatched` across the columns two
frames share.
"""

from polars import DataFrame, Float32, Series, col
from pytest import mark, param

from tidemark.sources.storage.tables import Tables, moved, same_rows, unmatched

SHIPPED = DataFrame(
    {
        "residual" : [0.10, 0.20, 0.30],
        "spread"   : [0.01, 0.02, 0.03],
        "station"  : ["a", "b", "c"]
    }
)


def test_only_the_named_quantity_can_move_within_its_limit():
    """
    Asserts that only the column a limit names may differ, up to the limit
    inclusive, with rows paired by key in any order.
    """
    first  = SHIPPED.with_columns(residual=Series([0.0, 0.2, 0.3]))
    live   = first.with_columns(residual=Series([0.25, 0.2, 0.3])).reverse()
    result = Tables.compare(
        first,
        live,
        limits = {"residual": (0.25, 0.0)},
        unique = ["station"]
    )
    assert result.passed
    assert not result.exact
    assert result.max_deltas == {"residual": 0.25}
    assert not Tables.compare(first, live, unique=["station"]).passed
    assert not Tables.compare(
        first,
        live,
        limits = {"spread": (0.25, 0.0)},
        unique = ["station"]
    ).passed
    assert not Tables.compare(
        first,
        live,
        limits = {"residual": (0.249, 0.0)},
        unique = ["station"]
    ).passed
    assert not Tables.compare(first, live, limits={"residual": (0.25, 0.0)}).passed


@mark.parametrize(
    "rebuilt",
    [
        param(SHIPPED.with_columns(station=Series(["a", "a", "c"])), id="duplicate"),
        param(SHIPPED.with_columns(station=Series(["a", "b", "d"])), id="other-key"),
        param(SHIPPED.with_columns(col("residual").cast(Float32)), id="dtype"),
        param(SHIPPED.drop("spread"), id="missing-column"),
        param(SHIPPED.head(2), id="missing-row")
    ]
)
def test_a_bound_cannot_excuse_a_structural_change(rebuilt: DataFrame):
    """
    Asserts that no limit passes a change of keys, types, columns, or rows,
    and that a duplicated key fails even where both sides carry it.
    """
    for left, right in [(SHIPPED, rebuilt), (rebuilt, SHIPPED)]:
        assert not Tables.compare(
            left,
            right,
            limits = {"residual": (1.0, 0.0)},
            unique = ["station"]
        ).passed
    if rebuilt["station"].n_unique() < len(rebuilt):
        assert not Tables.compare(rebuilt, rebuilt, unique=["station"]).passed


@mark.parametrize(
    ("before", "after"),
    [
        param(float("inf"), -float("inf"), id="infinity-sign"),
        param(float("inf"), 0.0, id="infinity"),
        param(float("nan"), 0.0, id="not-a-number"),
        param(None, 0.0, id="missing"),
        param(None, float("nan"), id="missing-versus-nan")
    ]
)
def test_a_bound_preserves_missingness_and_signs(
    before : float | None,
    after  : float | None
):
    """
    Asserts that no limit passes a change of sign, infinity, or missing
    value, with a second row keeping the column floating-point where the
    first is empty.
    """
    left, right = (
        DataFrame({"id": [1, 2], "value": [value, 2.0]}) for value in (before, after)
    )
    assert Tables.compare(left, left.reverse(), unique=["id"]).exact
    assert not Tables.compare(
        left,
        right,
        limits = {"value": (1.0, 1.0)},
        unique = ["id"]
    ).passed


@mark.parametrize("unique", [param(["id"], id="keyed"), param([], id="keyless")])
def test_a_zero_of_either_sign_reads_as_the_same_value(unique: list[str]):
    """
    Asserts that a zero and its negative match exactly, with or without a
    key, as the row match behind the exact check counts them.
    """
    left, right = (DataFrame({"id": [1], "value": [value]}) for value in (0.0, -0.0))
    assert same_rows(left, right)
    assert Tables.compare(left, right, unique=unique).exact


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
