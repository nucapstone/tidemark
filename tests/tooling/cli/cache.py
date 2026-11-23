"""
Pins the `tidemark cache` command, covering what it reports after a run,
what it says before one has happened, and the status its check exits with.
"""

from common.cli import invoke
from loguru     import logger
from pytest     import MonkeyPatch, mark, param, raises

from tidemark.analysis.pipeline.graph   import Graph
from tidemark.analysis.pipeline.schemas import Recheck
from tidemark.tooling.cli               import app, terminal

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
    "held, code, printed, failed",
    [
        param({"stations": "a", "tides": "b"}, 0, "", "", id="clean"),
        param(
            {"stations": "a", "tides": "c"},
            1,
            "tides computes a result other than the one the cache keeps under its key",
            "",
            id = "drifted"
        ),
        param(
            {"stations": "a"},
            1,
            "Notice ▌ tides the cache keeps no result under its key to compare",
            "holds no result to compare for 1 of 2 kept steps · tidemark run",
            id = "partial"
        ),
        param(
            {"tides": "c"},
            1,
            "Notice ▌ stations the cache keeps no result under its key to compare "
            "tides computes a result other than the one the cache keeps under its key",
            "holds no result to compare for 1 of 2 kept steps · tidemark run",
            id = "unchecked-and-drifted"
        ),
        param(
            {},
            1,
            "Notice ▌ stations the cache keeps no result under its key to compare "
            "Notice ▌ tides the cache keeps no result under its key to compare",
            "holds no result to compare for 2 of 2 kept steps · tidemark run",
            id = "compared-none"
        )
    ]
)
@mark.usefixtures("data")
def test_cache_check_exits_on_whether_a_result_differs_or_a_step_went_uncompared(
    code        : int,
    failed      : str,
    held        : dict[str, str],
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that `tidemark cache --check` prints each step the graph's
    check could not compare and each line it finds differing, closes on a
    failure line counting the steps it could not compare where there are
    any, and exits 1 where a result differs or a step went uncompared, and
    0 otherwise.
    """
    checked = Recheck(
        computed = frozendict(stations="a", tides="b"),
        held     = frozendict(held)
    )
    monkeypatch.setattr(Graph, "check", lambda self: checked)
    result = invoke("cache", "--check")

    assert (result.code, result.unwrapped) == (code, printed)
    assert result.reported.endswith(failed)
    assert bool(result.reported) == bool(failed)


@mark.parametrize(
    "checked, printed",
    [
        param(
            Recheck(computed=frozendict(tides="b")),
            "Notice ▌ tides the cache keeps no result under its key to compare "
            "Failed ▌ .cache/hamilton holds no result to compare for 1 of 1 kept step "
            "· tidemark run",
            id = "unchecked"
        ),
        param(
            Recheck(
                computed = frozendict(stations="a", tides="b"),
                held     = frozendict(stations="c")
            ),
            "Notice ▌ tides the cache keeps no result under its key to compare "
            "stations computes a result other than the one the cache keeps "
            "under its key "
            "Failed ▌ .cache/hamilton holds no result to compare for 1 of 2 kept steps "
            "· tidemark run",
            id = "unchecked-and-drifted"
        )
    ]
)
@mark.usefixtures("data")
def test_cache_check_closes_on_the_failure_line(
    checked     : Recheck,
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that `tidemark cache --check`, both streams read from one
    console, prints each notice and each line for a result that differs
    above the failure line naming the cache directory and counting the steps
    it could not compare.
    """
    monkeypatch.setattr(Graph, "check", lambda self: checked)
    monkeypatch.chdir(Graph.destination().parent.parent)
    shared = terminal.console(stderr=False, width=80)

    with raises(SystemExit) as exit, shared.capture() as captured:
        try:
            app(["cache", "--check"], console=shared, error_console=shared)
        finally:
            logger.complete()

    assert (exit.value.code, " ".join(captured.get().split())) == (1, printed)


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
