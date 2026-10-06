"""
Pins the `tidemark run` command, covering what it computes, what it reports,
what it records under `data/runs/`, and how it answers a name the graph
declares no step for.
"""

from common.cli import invoke
from hamilton.plugins.h_experiments.cache      import JsonCache
from hamilton.plugins.h_experiments.data_model import RunMetadata
from importlib import import_module
from pytest    import CaptureFixture, MonkeyPatch, mark, param
from re        import search

from tidemark.pipeline.graph import Graph
from tidemark.pipeline.runs  import Recorder, Revision, Run
from tidemark.storage.store  import Store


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

    monkeypatch.setattr(import_module("tidemark.cli.run"), "Graph", Recording)

    assert invoke("run", "stations", "--radius-m", "99").code == 0

    assert received[0].radius_m == 99


def test_each_run_keeps_a_record_of_its_own(clone: Store):
    """
    Asserts that a second run adds a record beside the first rather than
    replacing it, each holding the settings its own run read, so two runs
    compare without either being repeated.
    """
    for radius in ["99", "100"]:
        assert invoke("run", "--radius-m", radius).code == 0

    assert {record.config["settings"]["radius_m"] for record in records(clone)} == {
        100, 99
    }


@mark.usefixtures("clone")
def test_run_computes_every_step_by_default():
    """
    Asserts that naming no step computes every step the graph declares, the
    station catalog and the pass schedule among them.
    """
    result = invoke("run")

    assert result.code == 0
    assert result.output.strip().startswith(
        f"Returned {len(Graph.over().declared)} of the graph's steps"
    )


@mark.parametrize(
    "named",
    [param((), id="naming-no-step"), param(("stations",), id="naming-stations")]
)
@mark.usefixtures("clone")
def test_run_counts_only_the_steps_it_names(named: tuple[str, ...]):
    """
    Asserts that the steps computed and the steps read back together account
    for every step returned, whether a reader names one or names none, so
    the summary leaves out both the nodes Hamilton files around a checked
    step and the upstream steps a named one pulled in behind it.
    """
    reported = search(
        r"Returned (\d+) of the graph's steps, computing (\d+) and reading (\d+)",
        invoke("run", *named).output
    )

    assert reported
    assert int(reported[2]) + int(reported[3]) == int(reported[1])


@mark.usefixtures("clone")
def test_run_computes_the_steps_it_is_given():
    """
    Asserts that `tidemark run` computes the steps named on the command line
    and reports where their results were written.
    """
    result = invoke("run", "stations")

    assert result.code == 0
    assert result.output.strip().startswith("Returned 1 of the graph's steps")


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


def test_run_refuses_a_name_the_graph_declares_no_step_for(
    capsys : CaptureFixture,
    data   : Store
):
    """
    Asserts that a mistyped name is reported beside the steps the graph
    does declare, and that the run exits 1 without computing or recording
    anything.
    """
    assert invoke("run", "stationz").code == 1
    printed = capsys.readouterr().out

    assert "stationz is not a step this graph declares" in printed
    assert "anchors" in printed
    assert not data.runs.exists()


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
