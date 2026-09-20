"""
Pins the graph's contract, covering where the cache lands, which steps a
module declares, which of them a run computes, what a step naming `config`
receives, how a rerun reads a frame back rather than computing it again,
what the cache reports afterwards, how a frame outside its schema fails, and
what the drawing writes.
"""

import pandas as pd

from loguru  import logger
from pathlib import Path
from pytest  import fixture, mark, raises

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import CachedStep, Graph
from tidemark.storage.cache   import Store

STAGES = "common.stages"


@fixture
def config(data: Store) -> PipelineConfig:
    """
    Returns the settings a test reads, built once `data` has pointed the
    `pyproject.toml` and the cache at this test's own directory.
    """
    return PipelineConfig()


def run_twice(config: PipelineConfig) -> list[CachedStep]:
    """
    Computes the saved frame through two graphs over one cache directory,
    which is what a second `tidemark run` does, and returns what the cache
    holds afterwards.

    Args:
        config: The settings every step reads.
    """
    Graph.over(config, STAGES).compute("saved_samples")
    graph = Graph.over(config, STAGES)
    graph.compute("saved_samples")

    return graph.cached


def test_a_frame_outside_its_schema_fails_at_its_own_step(config: PipelineConfig):
    """
    Asserts that a step returning a frame the schema rejects raises rather
    than passing the frame to the steps beneath it.
    """
    with raises(Exception, match="strays"):
        Graph.over(config, "common.malformed").compute("strays")


def test_a_graph_no_step_reads_config_in_passes_no_input(config: PipelineConfig):
    """
    Asserts that a graph whose steps name no `config` is computed with no
    input at all, since Hamilton refuses an input no step declares.
    """
    assert Graph.over(config, "common.malformed").inputs == {}


def test_a_graph_over_no_module_declares_nothing(config: PipelineConfig):
    """
    Asserts that a graph naming no stage module declares no step, which is
    the graph every stage joins as it lands.
    """
    assert Graph(config=config, stages=()).declared == []


@mark.parametrize(
    "alongside, expected",
    [
        ([],                  "version"),
        (["version.parquet"], "version.parquet")
    ]
)
def test_a_kept_result_prefers_the_file_a_saver_wrote(
    data      : Store,
    alongside : list[str],
    expected  : str
):
    """
    Asserts that a fingerprint carrying a file under a saver's suffix, which
    is what Hamilton writes for a step with a cache `format`, resolves to
    that file, since it holds the value while the plain file holds only
    its loader.

    Asserts as well that a fingerprint carrying the plain file alone
    resolves to it, which is where a step with no cache `format` keeps its
    pickled value.
    """
    directory = Graph.destination()
    directory.mkdir(parents=True)

    for name in ["version", *alongside]:
        (directory / name).write_bytes(b"")

    assert CachedStep.recorded(
        {"data_version": "version", "node_name": "samples"},
        directory  = directory,
        recomputed = False
    ).path.name == expected


def test_a_moved_setting_recomputes_the_step_that_reads_it(data: Store):
    """
    Asserts that a step reading `config` is computed again once a setting it
    reads moves, and reused while the settings stand, so a threshold changed
    on the command line reaches the results.
    """
    def recomputed(collection: str) -> set[str]:
        """
        Computes the path step under `collection` and returns the steps the
        run computed again.
        """
        graph = Graph.over(
            PipelineConfig(collection_short_name=collection),
            STAGES
        )
        graph.compute("samples_path")

        return {entry.step for entry in graph.cached if entry.recomputed}

    recomputed("FIRST_COLLECTION")

    assert recomputed("FIRST_COLLECTION")  == set()
    assert recomputed("SECOND_COLLECTION") == {"samples_path"}


def test_a_rerun_recomputes_only_what_the_disabled_fetch_forces(config: PipelineConfig):
    """
    Asserts that a second run reads the validated frame and the saved file
    back from the cache, computing again only the step reading the fetch,
    whose caching is disabled so `data/` stays the one copy of a fetched
    file.
    """
    recomputed = {entry.step for entry in run_twice(config) if entry.recomputed}

    assert "samples_raw"   in recomputed
    assert "samples"       not in recomputed
    assert "saved_samples" not in recomputed


def test_a_step_naming_config_receives_it(config: PipelineConfig):
    """
    Asserts that the settings reach a step whose parameter list names
    `config`, so a choice arrives as one field rather than as a literal
    inside the step.
    """
    chosen  = PipelineConfig(collection_short_name="PROBE_COLLECTION")
    results = Graph.over(chosen, STAGES).compute("granules")

    assert results["granules"] == ["PROBE_COLLECTION_000", "PROBE_COLLECTION_001"]


def test_cached_names_the_file_each_step_kept(config: PipelineConfig):
    """
    Asserts that every entry the cache reports points at a file that exists
    under the cache directory, which is the step-to-file map `tidemark
    cache` prints.
    """
    kept = run_twice(config)

    assert kept
    for entry in kept:
        assert entry.path.is_file()
        assert entry.path.parent == Graph.destination()

    assert {entry.step: entry.path.suffix for entry in kept}["samples"] == ".parquet"


def test_cached_reports_nothing_before_a_run(config: PipelineConfig):
    """
    Asserts that a cache no run has written reports no entry rather than
    raising.
    """
    assert Graph(config=config, stages=()).cached == []


def test_compute_reports_each_result_by_step_name(config: PipelineConfig):
    """
    Asserts that computing the whole graph returns every step the module
    declares and leaves out the nodes the check adds around one.
    """
    graph   = Graph.over(config, STAGES)
    results = graph.compute()

    assert sorted(results)                == sorted(graph.declared)
    assert isinstance(results["samples"], pd.DataFrame)


def test_compute_runs_only_the_steps_it_is_given(config: PipelineConfig):
    """
    Asserts that naming a step computes that step alone, which is what
    `tidemark run granules` does.
    """
    assert list(Graph.over(config, STAGES).compute("granules")) == ["granules"]


def test_declared_leaves_out_the_nodes_the_check_adds(config: PipelineConfig):
    """
    Asserts that the graph names the steps a reader asks for, without the
    unchecked result and the check's own outcome that `@check_output` adds
    beside each checked step.
    """
    assert sorted(Graph.over(config, STAGES).declared) == [
        "granules", "samples", "samples_path", "saved_samples"
    ]


def test_draw_creates_the_directory_it_writes_into(
    config   : PipelineConfig,
    tmp_path : Path
):
    """
    Asserts that the drawing creates a missing parent directory rather than
    raising, so a fresh clone draws the figure before `docs/figures/` holds
    one.
    """
    drawn = Graph(config=config, stages=()).draw(tmp_path / "absent" / "graph.png")

    assert drawn.is_file()


def test_draw_writes_the_steps_as_a_png(config: PipelineConfig, tmp_path: Path):
    """
    Asserts that the drawing writes a PNG of the steps the graph declares,
    laying Hamilton's own description out through the Graphviz libraries
    pygraphviz's wheel carries rather than a system install.
    """
    drawn = Graph.over(config, STAGES).draw(tmp_path / "figures" / "pipeline.png")

    assert drawn.is_file()
    assert drawn.read_bytes().startswith(b"\x89PNG")


def test_save_to_parquet_writes_the_frame_under_data(config: PipelineConfig):
    """
    Asserts that the saver writes the frame to the path its own step
    supplies, which needs the `packaging` dependency that Hamilton's pandas
    plugin imports without declaring.
    """
    results = Graph.over(config, STAGES).compute("samples_path", "saved_samples")
    written = Path(results["samples_path"])

    assert written.is_file()
    assert list(pd.read_parquet(written).columns) == ["height_m", "station"]


def test_the_cache_sits_beside_the_data_root(data: Store):
    """
    Asserts that the cache directory is `.cache/hamilton/` beside the
    repository's `data/` rather than beneath the working directory.
    """
    assert Graph.destination() == data.root.parent / ".cache" / "hamilton"


def test_the_driver_is_built_once(config: PipelineConfig):
    """
    Asserts that reading the driver twice returns the one object, since
    building it opens the metadata store.
    """
    graph = Graph.over(config, STAGES)

    assert graph.driver is graph.driver


def test_the_graph_records_what_it_builds_and_computes(config: PipelineConfig):
    """
    Asserts that building and computing emit the records `--verbose` routes
    to standard error, naming the cache directory and the steps asked for.
    """
    records = []
    logger.remove()
    logger.add(records.append, level="DEBUG")

    Graph.over(config, STAGES).compute("granules")
    logger.remove()
    written = " ".join(str(record) for record in records)

    assert "Building the graph" in written
    assert "Computing granules" in written


def test_the_report_names_an_empty_cache(config: PipelineConfig):
    """
    Asserts that the report a cache with no run produces names the directory
    rather than printing an empty table.
    """
    assert Graph(config=config, stages=()).report == [
        f"The cache at {Graph.destination()} holds no run yet."
    ]


def test_the_report_names_nothing_where_a_rerun_reuses_every_step(
    config: PipelineConfig
):
    """
    Asserts that the report says nothing was recomputed where a second run
    read every declared step back, since the one step it computed again is a
    node the report leaves out.
    """
    run_twice(config)

    assert "Recomputed by the most recent run: nothing" in "\n".join(
        Graph.over(config, STAGES).report
    )


def test_the_settings_reach_the_graph_as_one_input(config: PipelineConfig):
    """
    Asserts that the settings reach the steps as the single `config` input
    rather than as one input per field, so a step reads every choice under
    one name.
    """
    graph  = Graph.over(config, STAGES)
    inputs = {
        variable.name
        for variable in graph.driver.list_available_variables()
        if variable.is_external_input
    }

    assert inputs       == {"config"}
    assert graph.inputs == {"config": config}


def test_unknown_names_each_step_the_graph_does_not_declare(config: PipelineConfig):
    """
    Asserts that a name the graph declares no step for is reported and a
    name it does declare is not, which is what `tidemark run` prints before
    it refuses to compute.
    """
    graph = Graph.over(config, STAGES)

    assert graph.unknown("granules") == []
    assert graph.unknown("granules", "nope") == [
        "nope is not a step this graph declares",
        "The graph declares granules, saved_samples, samples, samples_path"
    ]
