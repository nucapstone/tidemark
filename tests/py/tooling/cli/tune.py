"""
Pins the `tidemark tune` command, covering the tables it writes and the
folder it closes on.
"""

from common.cli import Rebuilding, invoke
from pathlib    import Path
from polars     import read_parquet
from pytest     import MonkeyPatch, mark

from tidemark.analysis.scores.tuning import Tuning
from tidemark.site.identity.terminal import relative

pytestmark = mark.reads("pyproject.toml")


def test_the_tune_command_writes_the_tables_and_closes_on_their_folder(
    monkeypatch : MonkeyPatch,
    rebuilding  : Rebuilding,
    tuned       : Path
):
    """
    Asserts that `tidemark tune` writes the tables a rebuild computes into
    the package's folder and closes on `Wrote` beside that folder, above the
    page that explains them.
    """
    live = Tuning.shipped()
    rebuilding(live.model_copy(update={"transfers": live.transfers.head(1)}))
    monkeypatch.chdir(tuned.parent)
    result = invoke("tune")

    assert result.code == 0
    assert result.output.split()[:2] == ["Wrote", relative(tuned)]
    assert result.unwrapped.endswith("Read tidemark.fyi/methods/tuning")
    assert read_parquet(tuned / "transfers.parquet").equals(live.transfers.head(1))
