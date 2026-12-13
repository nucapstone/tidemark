"""
Pins the `tidemark tune` command, covering the tables it writes and the
folder it closes on.
"""

from common.cli import Rebuilding, invoke
from pathlib    import Path
from polars     import read_parquet
from pytest     import MonkeyPatch, mark

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.analysis.scores.tuning   import Tuning
from tidemark.site.identity.terminal   import relative

pytestmark = mark.reads("pyproject.toml")


def test_the_tune_command_reads_the_sweep_under_the_settings_it_is_given(
    monkeypatch : MonkeyPatch,
    rebuilding  : Rebuilding,
    tuned       : Path
):
    """
    Asserts that `tidemark tune` builds its graph on the settings the
    command line gives, so it reads back a sweep `tidemark run sweep`
    computed with Unsmoothed samples kept past the default reach.
    """
    rebuilding(Tuning.shipped())
    built = []
    over  = Graph.over.__func__
    monkeypatch.setattr(
        Graph,
        "over",
        classmethod(
            lambda cls, config=None, **given: built.append(config) or over(
                cls,
                config,
                **given
            )
        )
    )
    monkeypatch.chdir(tuned.parent)

    assert invoke("tune", "--unsmoothed-reach-m", "50000").code == 0
    assert [config.unsmoothed_reach_m for config in built] == [50_000]
    assert PipelineConfig().unsmoothed_reach_m < 50_000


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
