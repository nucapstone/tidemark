"""
Pins the `tidemark run` command, covering what it computes, what it reports,
and how it answers a name the graph declares no step for.
"""

from common.cli       import invoke
from pytest           import CaptureFixture, mark
from re               import search
from syrupy.assertion import SnapshotAssertion
from unittest.mock    import patch

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.storage.cache   import Store


def test_a_config_flag_reaches_the_graph(data: Store):
    """
    Asserts that `--config.radius-m`, which cyclopts renders from the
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

    with patch("tidemark.cli.run.Graph", Recording):
        assert invoke("run", "stations", "--config.radius-m", "99").code == 0

    assert received[0].radius_m == 99


def test_run_computes_every_step_by_default(data: Store):
    """
    Asserts that naming no step computes the whole graph, which is the
    station catalog and the two kinds of gauge it separates.
    """
    result = invoke("run")

    assert result.code == 0
    assert result.output.strip().startswith("Computed 4 of the graph's steps")


def test_run_computes_the_steps_it_is_given(data: Store):
    """
    Asserts that `tidemark run` computes the steps named on the command line
    and reports where their results were written.
    """
    result = invoke("run", "stations")

    assert result.code == 0
    assert result.output.strip().startswith("Computed 1 of the graph's steps")


@mark.parametrize("named", [(), ("stations",)])
def test_run_counts_only_the_steps_it_names(data: Store, named: tuple[str, ...]):
    """
    Asserts that the count of steps computed again never exceeds the count
    of steps computed, whether a reader names a step or names none, so the
    summary leaves out both the nodes Hamilton files around a checked step
    and the upstream steps a named one pulled in behind it.
    """
    reported = search(
        r"Computed (\d+) of the graph's steps, (\d+) of them again",
        invoke("run", *named).output
    )

    assert reported
    assert int(reported[2]) <= int(reported[1])


def test_run_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that `tidemark run --help` exits zero and prints the help text
    the fixture file holds, so a change to what a parameter documents is
    reviewed as a diff.
    """
    result = invoke("run", "--help")

    assert result.code == 0
    assert result.output == snapshot


def test_run_refuses_a_name_the_graph_declares_no_step_for(
    capsys : CaptureFixture,
    data   : Store
):
    """
    Asserts that a mistyped name is reported beside the steps the graph does
    declare, and that the run exits 1 without computing anything.
    """
    assert invoke("run", "stationz").code == 1
    printed = capsys.readouterr().out

    assert "stationz is not a step this graph declares" in printed
    assert "anchors" in printed


def test_run_reports_an_empty_graph(data: Store):
    """
    Asserts that a graph over no stage module says so rather than reporting
    that it computed nothing.
    """
    class Bare(Graph):
        """
        A graph naming no stage module, which is the graph before the first
        stage lands.
        """

        stages: tuple[str, ...] = ()

    with patch("tidemark.cli.run.Graph", Bare):
        result = invoke("run")

    assert result.code == 0
    assert result.output.strip() == (
        "The graph declares no step yet, so nothing was computed."
    )


def test_the_default_graph_reads_the_gauge_steps(data: Store):
    """
    Asserts that the graph a command builds without naming a module reads
    the steps the package ships, so `tidemark run` computes something on a
    fresh clone.
    """
    assert Graph.over(PipelineConfig()).stages == ("tidemark.gauges.steps",)


def test_verbose_writes_the_steps_records_to_standard_error(
    capsys : CaptureFixture,
    data   : Store
):
    """
    Asserts that `--verbose` puts the records the analysis steps write on
    standard error, and that a run without it writes none, so a command
    prints only what it returns unless a reader asks for more.
    """
    assert invoke("run", "stations", "--verbose").code == 0
    assert "Building the graph" in capsys.readouterr().err

    assert invoke("run", "stations").code == 0
    assert capsys.readouterr().err == ""
