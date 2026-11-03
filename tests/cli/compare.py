"""
Pins the `tidemark compare` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from common.cli import Rebuilding, invoke
from pathlib    import Path
from pytest     import MonkeyPatch, mark

from tidemark.identity.terminal  import relative
from tidemark.matchup.comparison import Comparison


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
@mark.usefixtures("compared")
def test_the_compare_command_exits_on_whether_the_comparison_matches(
    dropped    : int,
    rebuilding : Rebuilding
):
    """
    Asserts that `tidemark compare --check` exits zero when a rebuild
    matches the comparison the package ships and 1 when a gauge has gone
    from it, printing a line for the table that differs.
    """
    shipped = Comparison.shipped()
    rebuilding(
        shipped.model_copy(update={"residuals": shipped.residuals.slice(dropped)})
    )
    result = invoke("compare", "--check")

    assert result.code == dropped
    assert ("residuals holds" in result.output) == bool(dropped)


def test_the_compare_command_refuses_a_rebuild_that_paired_no_pass(
    compared   : Path,
    rebuilding : Rebuilding
):
    """
    Asserts that the command exits 1 where no pass pairs with a gauge's
    level, printing a failure line that names the fetch to run and writing
    nothing, so a rebuild never empties the comparison the package ships.
    """
    shipped = Comparison.shipped()
    before  = (compared / "residuals.parquet").read_bytes()
    rebuilding(shipped.model_copy(update={"residuals": shipped.residuals.clear()}))
    result = invoke("compare")

    assert result.code == 1
    assert result.reported.endswith(
        "holds no pass paired with a gauge's level · mise run data:fetch:swot"
    )
    assert (compared / "residuals.parquet").read_bytes() == before


def test_the_compare_command_writes_only_when_it_is_not_checking(
    compared    : Path,
    monkeypatch : MonkeyPatch,
    rebuilding  : Rebuilding
):
    """
    Asserts that a rebuild writes the comparison it computed and closes on
    `Wrote` beside the folder holding it, over a ledger counting the gauges
    and the readings removed it wrote beside the steps it computed and read
    back, and that the check mode leaves every file as it found it.
    """
    shipped   = Comparison.shipped()
    residuals = shipped.residuals.slice(1)

    rebuilding(shipped.model_copy(update={"residuals": residuals}))
    invoke("compare", "--check")

    assert Comparison.shipped().residuals.equals(shipped.residuals)

    monkeypatch.chdir(compared.parent)
    result = invoke("compare")

    assert result.output.split()[:2] == ["Wrote", relative(compared)]
    assert (
        f"residuals.parquet {len(residuals):,} gauge "
        f"{residuals['passes'].sum():,} passes"
    ) in result.unwrapped
    assert (
        f"screens.parquet {len(shipped.screens):,} screen "
        f"{shipped.screens['removed'].sum():,} readings removed"
    ) in result.unwrapped
    assert result.unwrapped.endswith("Read tidemark.fyi/methods/residuals")
    assert Comparison.shipped().residuals.equals(residuals)
