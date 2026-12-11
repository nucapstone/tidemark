"""
Pins the `tidemark run` command, covering what it computes, what it reports,
what it records under `data/runs/`, and how it answers a name the graph
declares no step for.
"""

from common.cli    import invoke
from common.graphs import built
from hamilton.plugins.h_experiments.cache      import JsonCache
from hamilton.plugins.h_experiments.data_model import RunMetadata
from importlib import import_module
from pytest    import MonkeyPatch, Subtests, mark, param
from re        import search

from tidemark.analysis.pipeline.graph import Graph
from tidemark.analysis.pipeline.runs  import Recorder, Revision, Run
from tidemark.site.identity.terminal  import relative
from tidemark.sources.storage.store   import Store

pytestmark = [mark.reads(), mark.usefixtures("shelved")]


def records(store: Store) -> list[RunMetadata]:
    """
    Reads back every run recorded under `data/runs/` through the reader
    Hamilton's viewer uses.

    Returns:
        Hamilton's own record of each run, in the order the store keeps
        them.
    """
    cache = JsonCache(str(store.runs))

    return [RunMetadata.model_validate_json(cache.read(key)) for key in cache.keys()]


@mark.usefixtures("clone")
def test_a_config_flag_reaches_the_graph(monkeypatch: MonkeyPatch):
    """
    Asserts that `--radius-m`, which cyclopts renders flat from the
    `radius_m` field, sets the value on the settings `tidemark run` builds
    its graph with.
    """
    received = []

    class Recording(Graph):
        """
        Records the settings `tidemark run` built its graph with.
        """

        def model_post_init(self, context: object):
            """
            Keeps the settings this graph was built with.
            """
            received.append(self.config)

    monkeypatch.setattr(import_module("tidemark.tooling.cli.run"), "Graph", Recording)

    assert invoke("run", "stations", "--radius-m", "99").code == 0

    assert received[0].radius_m == 99


@mark.usefixtures("shore")
def test_each_run_keeps_a_record_of_its_own(clone: Store, subtests: Subtests):
    """
    Asserts that a second run adds a record beside the first rather than
    replacing it, each holding the settings its own run read, so two runs
    compare without either being repeated.
    """
    for radius in ["99", "100"]:
        with subtests.test(radius=radius):
            assert invoke("run", "--radius-m", radius).code == 0

    assert {record.config["settings"]["radius_m"] for record in records(clone)} == {
        100, 99
    }


@mark.parametrize(
    "named",
    [param((), id="naming-no-step"), param(("stations",), id="naming-stations")]
)
@mark.usefixtures("clone", "shore")
def test_run_closes_on_a_ledger_counting_only_the_steps_it_names(
    named: tuple[str, ...]
):
    """
    Asserts that a run closes on a ledger whose computed steps count every
    step it was asked for, every step a run computes by default where a
    reader names none, so the ledger leaves out both the nodes Hamilton
    files around a checked step and the upstream steps a named one pulled
    in behind it, above the page that explains the record and the task that
    opens it.
    """
    result   = invoke("run", *named)
    reported = search(r"computed (\d+) step", result.unwrapped)

    assert result.code == 0
    assert reported
    assert int(reported[1]) == len(named or Graph.over().defaults)
    assert result.unwrapped.endswith(
        "Read tidemark.fyi/methods/graph Next mise run data:browse"
    )


@mark.usefixtures("clone", "shore")
def test_a_rerun_closes_on_a_ledger_counting_the_steps_it_read_back():
    """
    Asserts that a second run computes only the steps every run computes,
    the catalog and the snapshot of each directory the steps read, and
    counts every other step it was asked for as read back.
    """
    graph = built()

    assert invoke("run").code == 0
    result = invoke("run")

    assert result.code == 0
    assert search(r"computed (\d+) step", result.unwrapped)[1] == str(
        len(set(graph.defaults) - graph.reused)
    )
    assert search(r"read back (\d+) step", result.unwrapped)[1] == str(
        len(graph.reused & set(graph.defaults))
    )


def test_run_closes_on_the_directory_it_recorded_into(
    clone       : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a run closes on `Recorded` beside the directory it recorded
    the run into.
    """
    monkeypatch.chdir(clone.root.parent)

    assert invoke("run", "stations").output.split()[:2] == [
        "Recorded",
        *map(relative, (clone.runs / "tidemark").iterdir())
    ]


@mark.usefixtures("shore")
def test_run_records_its_settings_and_revision(clone: Store):
    """
    Asserts that `tidemark run` records the settings it was given and
    the revision its clone has checked out, read back through the reader
    Hamilton's viewer uses, and that the clone stays clean afterwards, since
    the repository's `.gitignore` covers `data/` and `.cache/`, which are
    all a run writes.
    """
    assert invoke("run", "--radius-m", "99").code == 0

    [record] = records(clone)
    recorded = Run.model_validate(record.config)

    assert record.experiment == Recorder.experiment
    assert record.success
    assert recorded.settings.radius_m == 99
    assert recorded.revision == Revision.checked_out()
    assert not recorded.revision.dirty


@mark.parametrize(
    "flag, complaint",
    [
        ("--radius-m=-5",               "greater than or equal to 0"),
        ("--quality-flag=excellent",    "'bad', 'degraded', 'good' or 'suspect'"),
        ("--collection-short-name=a b", "String should match pattern")
    ],
    ids = ["bound", "closed-set", "shape"]
)
@mark.usefixtures("data")
def test_a_value_a_setting_refuses_is_reported_on_the_command_line(
    complaint : str,
    flag      : str
):
    """
    Asserts that a value outside what a field accepts exits nonzero naming
    what the field refused, so the bound, the closed set, and the shape each
    field declares reach the command line rather than only the model.
    """
    result = invoke("run", flag)

    assert result.code != 0
    assert complaint in result.reported


def test_run_refuses_a_name_the_graph_declares_no_step_for(data: Store):
    """
    Asserts that a mistyped name is reported as a failure line over the
    steps the graph does declare, and that the run exits 1 without computing
    or recording anything.
    """
    result = invoke("run", "stationz")

    assert result.code == 1
    assert result.reported == (
        "Failed ▌ stationz not a step · tidemark run STEP "
        f"Steps {' '.join(Graph.over().declared)}"
    )
    assert not data.runs.exists()
