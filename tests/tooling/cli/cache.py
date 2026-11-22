"""
Pins the `tidemark cache` command, covering what it reports after a run,
what it says before one has happened, and the status its check exits with.
"""

from common.cli import invoke
from pytest     import MonkeyPatch, mark, param

from tidemark.analysis.pipeline.graph   import Graph
from tidemark.analysis.pipeline.schemas import Recheck

pytestmark = [mark.reads(), mark.usefixtures("shelved")]


@mark.usefixtures("clone")
def test_cache_leaves_out_the_nodes_the_check_adds():
    """
    Asserts that the report names the steps a reader asked for without the
    unchecked result and the check's own outcome Hamilton files beside each
    one.
    """
    assert invoke("run", "stations").code == 0
    output = invoke("cache").output

    assert "stations_raw" not in output
    assert "pandera"      not in output


@mark.usefixtures("clone")
def test_cache_names_each_kept_step_beside_whether_the_last_run_computed_it():
    """
    Asserts that `tidemark cache` names the cache directory and each step
    a later run reads back beside whether the most recent run computed it,
    leaving out the catalog, which every run computes.
    """
    assert invoke("run", "stations").code == 0
    computed = invoke("cache")

    assert invoke("run", "stations").code == 0
    kept = invoke("cache")

    assert (computed.code, kept.code) == (0, 0)
    assert "Cache:" in computed.output
    assert "catalog" not in computed.output
    assert "stations" in computed.unwrapped
    assert computed.unwrapped.endswith("computed")
    assert kept.unwrapped.endswith("kept")


@mark.parametrize(
    "held, code, printed",
    [
        param({"stations": "a", "tides": "b"}, 0, "", id="clean"),
        param(
            {"stations": "a", "tides": "c"},
            1,
            "tides computes a result other than the one the cache keeps under its key",
            id = "drifted"
        ),
        param(
            {"stations": "a"},
            0,
            "Notice ▌ tides the cache keeps no result under its key to compare",
            id = "unchecked"
        ),
        param(
            {"tides": "c"},
            1,
            "Notice ▌ stations the cache keeps no result under its key to compare "
            "tides computes a result other than the one the cache keeps under its key",
            id = "unchecked-and-drifted"
        ),
        param(
            {},
            1,
            "Notice ▌ stations the cache keeps no result under its key to compare "
            "Notice ▌ tides the cache keeps no result under its key to compare",
            id = "compared-none"
        )
    ]
)
@mark.usefixtures("data")
def test_cache_check_exits_on_whether_a_result_differs_or_none_was_compared(
    code        : int,
    held        : dict[str, str],
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that `tidemark cache --check` prints each step the graph's check
    could not compare and each line it finds differing, and exits 1 where a
    result differs or it compared none of the kept steps, and 0 otherwise.
    """
    checked = Recheck(
        computed = frozendict(stations="a", tides="b"),
        held     = frozendict(held)
    )
    monkeypatch.setattr(Graph, "check", lambda self: checked)
    result = invoke("cache", "--check")

    assert (result.code, result.unwrapped) == (code, printed)


@mark.usefixtures("clone")
def test_cache_check_finds_nothing_after_a_run():
    """
    Asserts that `tidemark cache --check` computes every kept step again and
    exits zero after a run, since each kept result reads the same.
    """
    assert invoke("run", "stations").code == 0
    assert invoke("cache", "--check").code == 0


@mark.usefixtures("data")
def test_cache_reports_no_run_before_one_has_happened():
    """
    Asserts that `tidemark cache` names the cache directory and says it
    holds no run rather than failing on an empty metadata store.
    """
    result = invoke("cache")

    assert result.code == 0
    assert "holds no run yet" in result.unwrapped
