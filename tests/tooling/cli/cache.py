"""
Pins the `tidemark cache` command, covering what it reports after a run,
what it says before one has happened, and the status its check exits with.
"""

from common.cli import invoke
from pytest     import MonkeyPatch, mark, param

from tidemark.analysis.pipeline.graph import Graph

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
    "drifted, code",
    [
        param([], 0, id="clean"),
        param(["stations computes a result other than ..."], 1, id="drifted")
    ]
)
@mark.usefixtures("data")
def test_cache_check_exits_on_whether_a_kept_result_differs(
    code        : int,
    drifted     : list[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark cache --check` prints each line the graph's check
    finds and exits 1 where it finds any, and 0 where it finds none.
    """
    monkeypatch.setattr(Graph, "check", lambda self: drifted)
    result = invoke("cache", "--check")

    assert result.code == code
    assert result.unwrapped.endswith("\n".join(drifted))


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
