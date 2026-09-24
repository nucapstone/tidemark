"""
Pins the graph's contract, covering where the cache lands, which steps a
module declares, which of them a run computes, what a step naming `config`
receives, how a rerun reads a frame back rather than computing it again,
what the cache reports afterwards, how a frame outside its schema fails,
how a record outside its model fails, and what the shape the site draws from
holds, over the one table the stages build and over tables drawn from the
schema itself.
"""


from common.stages              import Coverage, HEIGHT, SampleSchema
from hamilton.data_quality.base import DataValidationError
from importlib      import import_module, reload
from loguru         import logger
from pathlib        import Path
from polars         import DataFrame, read_parquet
from polars.testing import assert_frame_equal
from pytest         import MonkeyPatch, fixture, mark, param, raises

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import CachedStep, Graph, summary_of
from tidemark.pipeline.runs   import Recorder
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
    with raises(DataValidationError, match="strays"):
        Graph.over(config, "common.failing").compute("strays")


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

    assert CachedStep(
        data_version = "version",
        directory    = directory,
        node_name    = "samples",
        recomputed   = False
    ).path.name == expected


def test_a_graph_over_no_module_declares_nothing(config: PipelineConfig):
    """
    Asserts that a graph naming no stage module declares no step, which is
    the graph every stage joins as it lands.
    """
    assert Graph(config=config, stages=()).declared == []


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


def test_a_parquet_kept_result_comes_back_as_the_step_produced_it(
    config: PipelineConfig
):
    """
    Asserts that a step kept as Parquet returns the same schema and the same
    values on a second run, which is what lets a kept result be read back as
    a file rather than as a pickle.
    """
    def computed() -> DataFrame:
        return Graph.over(config, STAGES).compute("samples")["samples"]

    assert_frame_equal(computed(), computed())


def test_a_record_outside_its_model_fails_at_its_own_step(config: PipelineConfig):
    """
    Asserts that a step whose record breaks the model it is checked against
    stops the run at that step, which is the importance the check is set to
    rather than the warning the plugin defaults to.
    """
    with raises(DataValidationError, match="granules"):
        Graph.over(config, "common.failing").compute("miscounted")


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


def test_a_step_carries_the_paragraph_its_docstring_opens_on(config: PipelineConfig):
    """
    Asserts each step brings its own opening paragraph, with the wrapping
    closed up and the full stop dropped, so the drawing takes its words from
    the package.
    """
    named = {step.name: step.says for step in Graph.over(config, STAGES).shape}

    assert named["granules"] == (
        "Returns one granule name per pass, standing in for a fetch whose "
        "files sit under `data/`"
    )
    assert "\n" not in named["samples"]


def test_a_step_delegating_to_a_helper_never_serves_a_stale_result(
    data        : Store,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a step whose body is one call into a helper returns the
    helper's new answer once that helper changes, rather than the result the
    first run kept.

    Hamilton fingerprints a step from that step's own source alone, so a
    delegate's fingerprint never moves when the code it calls does, which is
    why every step the package ships sets its caching to recompute.
    """
    monkeypatch.syspath_prepend(tmp_path)
    helper = tmp_path / "delegated.py"
    helper.write_text("def derive():\n    return 7\n", encoding="utf-8")
    (tmp_path / "delegating.py").write_text(
        '"""A stage whose one step delegates to a helper."""\n\n'
        "import delegated\n\n"
        "from hamilton.function_modifiers import cache\n\n\n"
        '@cache(behavior="recompute")\n'
        "def derived() -> int:\n"
        '    """\n    Returns whatever the helper derives.\n    """\n'
        "    return delegated.derive()\n",
        encoding = "utf-8"
    )

    assert Graph.over(None, "delegating").compute("derived")["derived"] == 7

    helper.write_text("def derive():\n    return 700\n", encoding="utf-8")
    reload(import_module("delegated"))

    assert Graph.over(None, "delegating").compute("derived")["derived"] == 700


def test_a_step_is_computed_again_when_any_setting_moves(data: Store):
    """
    Asserts that a step re-executes once a setting it never reads moves,
    since the settings arrive as one input whose fingerprint covers every
    field rather than as one input per field.
    """
    def executed(**settings: object) -> list[str]:
        """
        Computes the path step under `settings` and returns the steps the
        run computed rather than read back.
        """
        graph = Graph.over(PipelineConfig(**settings), STAGES)
        graph.compute("samples_path")

        return graph.executed

    executed()

    assert executed()                == []
    assert executed(radius_m = 4321) == ["samples_path"]


def test_a_step_is_named_by_what_it_returns(config: PipelineConfig):
    """
    Asserts a step annotated as a frame is a table and a step returning
    anything else is an object, each read from the annotation alone.

    Whether a step reads any other step is left to `reads`, so a step
    computing a path from the settings is not named for where it sits.
    """
    named = {step.name: step.kind for step in Graph.over(config, STAGES).shape}

    assert named["samples"] == "table"
    assert named["granules"] == "object"
    assert named["samples_path"] == "object"


def test_a_step_naming_config_receives_it(config: PipelineConfig):
    """
    Asserts that the settings reach a step whose parameter list names
    `config`, so a choice arrives as one field rather than as a literal
    inside the step.
    """
    chosen  = PipelineConfig(collection_short_name="PROBE_COLLECTION")
    results = Graph.over(chosen, STAGES).compute("granules")

    assert results["granules"] == ["PROBE_COLLECTION_000", "PROBE_COLLECTION_001"]


def test_a_step_reading_a_setting_beside_a_result_names_only_the_result(
    config: PipelineConfig
):
    """
    Asserts that a step whose parameters name the settings and an earlier
    step reads only that step, since the settings arrive as an input rather
    than as a step a reader can ask for.
    """
    named = {step.name: step.reads for step in Graph.over(config, STAGES).shape}

    assert named["collected"] == ("granules",)


def test_a_summary_names_no_record_where_the_graph_keeps_none(config: PipelineConfig):
    """
    Asserts that a graph leaving `recorded` unset tallies a run without
    naming a record, since it keeps none.
    """
    graph = Graph.over(config, STAGES)

    assert "recorded" not in graph.summary(graph.compute("granules"))


def test_a_summary_names_the_run_a_recorded_graph_recorded(
    clone  : Store,
    config : PipelineConfig
):
    """
    Asserts that the line a recorded graph tallies a run with ends on that
    run's own directory, named for the identifier Hamilton's tracker gave
    the run.
    """
    graph   = Graph.over(config, recorded=True)
    summary = graph.summary(graph.compute("stations"))

    assert summary.startswith("Returned 1 of the graph's steps")
    assert summary.endswith(f"recorded under {graph.recorder.run_directory}")


def test_a_table_holding_no_sample_fails_at_its_own_step(config: PipelineConfig):
    """
    Asserts that an empty table stops the run at the step that produced it,
    which is what a search matching nothing would otherwise carry into every
    stage beneath as silently as a full one.
    """
    with raises(DataValidationError, match="unmatched"):
        Graph.over(config, "common.failing").compute("unmatched")


def test_cached_names_the_file_each_step_kept(config: PipelineConfig):
    """
    Asserts that every entry the cache reports points at a file that exists
    under the cache directory, which is the step-to-file map `tidemark
    cache` prints.
    """
    kept = run_twice(config)

    assert kept
    assert all(entry.path.is_file() for entry in kept)
    assert all(entry.path.parent == Graph.destination() for entry in kept)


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
    assert isinstance(results["samples"], DataFrame)
    assert results["coverage"] == Coverage(
        collection = config.collection_short_name,
        granules   = len(results["collected"])
    )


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
        "collected", "coverage", "granules", "samples", "samples_path", "saved_samples"
    ]


def test_describing_the_graph_opens_no_cache(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Asserts reading the shape writes nothing, because naming the steps is
    a question about the modules rather than about a run, and the `--check`
    pass of the render task promises to write nothing.

    Args:
        monkeypatch : Points the cache at a directory of this test's own.
        tmp_path    : The directory the cache would land in.
    """
    monkeypatch.setattr(
        Graph,
        "destination",
        classmethod(lambda cls: tmp_path / "hamilton")
    )
    Graph.over(None, STAGES).shape

    assert list(tmp_path.rglob("*")) == []


def test_only_a_recorded_graph_attaches_a_recorder(
    clone  : Store,
    config : PipelineConfig
):
    """
    Asserts that a graph leaving `recorded` unset holds no recorder and
    runs no hook beside its steps, whereas a recorded graph runs its one
    `Recorder`.
    """
    recorded = Graph.over(config, recorded=True)

    assert Graph.over(config).recorder is None
    assert Graph.over(config).adapters == []
    assert recorded.adapters == [recorded.recorder]
    assert isinstance(recorded.recorder, Recorder)


def test_save_to_parquet_writes_the_frame_under_data(config: PipelineConfig):
    """
    Asserts that the saver writes the frame to the path its own step
    supplies, which needs the `packaging` dependency that Hamilton's pandas
    plugin imports without declaring.
    """
    results = Graph.over(config, STAGES).compute("samples_path", "saved_samples")
    written = Path(results["samples_path"])

    assert written.is_file()
    assert read_parquet(written).columns == ["height_m", "station"]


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

    try:
        Graph.over(config, STAGES).compute("granules")
    finally:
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

    assert "Computed by the most recent run: nothing" in "\n".join(
        Graph.over(config, STAGES).report
    )


@mark.parametrize(
    ("docstring", "expected"),
    [
        param(
            "Returns a frame per pass, i.e. one per granule.",
            "Returns a frame per pass, i.e. one per granule",
            id = "an abbreviation inside the summary"
        ),
        param(
            "Returns the rows.\n\nAnd a second paragraph nobody asked for.",
            "Returns the rows",
            id = "a second paragraph"
        ),
        param(
            "Returns one thing.\nWrapped onto a second line.",
            "Returns one thing. Wrapped onto a second line",
            id = "a summary the formatter wrapped"
        ),
        param(None, "", id="a node no author wrote a docstring for")
    ]
)
def test_a_summary_is_cut_at_the_paragraph_rather_than_the_full_stop(
    docstring : str | None,
    expected  : str
):
    """
    Asserts the summary is cut at the blank line the formatter leaves rather
    than at the first full stop, which an abbreviation inside the sentence
    would otherwise cut it at.

    Args:
        docstring : The docstring Hamilton holds for the node.
        expected  : The line the drawing shows for it.
    """
    assert summary_of(docstring) == expected


def test_the_samples_schema_carries_the_column_its_base_declares():
    """
    Asserts the samples schema carries the column its base declares beside
    its own, and that the height column states the range it accepts, which
    is read off the declaration rather than off a drawn table, since pandera
    synthesizes no data for a polars schema.
    """
    declared = SampleSchema.to_schema().columns

    assert set(declared) == {"height_m", "station"}
    assert [check.name for check in declared["height_m"].checks] == ["in_range"]
    assert declared["height_m"].checks[0].statistics == {
        "include_max" : True,
        "include_min" : True,
        "max_value"   : HEIGHT[1],
        "min_value"   : HEIGHT[0]
    }


def test_the_settings_reach_the_graph_as_one_input(config: PipelineConfig):
    """
    Asserts that the settings reach the steps as the single `config` input
    rather than as one input per field, so a step reads every choice under
    one name.
    """
    inputs = {
        variable.name
        for variable in Graph.over(config, STAGES).variables
        if variable.is_external_input
    }

    assert inputs == {"config"}


def test_the_shape_comes_back_in_name_order(config: PipelineConfig):
    """
    Asserts the steps come back sorted by name rather than in the order
    Hamilton holds its nodes, which a release of Hamilton is free to change
    and which sets where the site seats the first layer.
    """
    shape = Graph.over(config, STAGES).shape

    assert [step.name for step in shape] == sorted(step.name for step in shape)


def test_the_shape_names_each_step_and_what_it_reads(config: PipelineConfig):
    """
    Asserts the shape holds every step a reader can ask for and no other
    node, resolving a dependency that runs through the nodes Hamilton adds
    around a checked step until it reaches a step a reader names.
    """
    graph = Graph.over(config, STAGES)
    shape = graph.shape
    named = {step.name: step for step in shape}

    assert sorted(named) == sorted(graph.declared)
    assert named["samples"].reads == ("granules",)
    assert named["granules"].reads == ()
    assert all(read in named for step in shape for read in step.reads)


def test_the_shipped_graph_draws_its_own_steps(data: Store):
    """
    Asserts the steps the package ships reach the shape, so the site's
    drawing follows the package rather than a list kept beside it.

    Args:
        data: Points the cache and the manifest at this test's own
              directory.
    """
    shape = Graph.over().shape

    assert [step.name for step in shape] == [
        "anchors", "catalog", "stations", "targets"
    ]
    assert {step.name for step in shape if not step.reads} == {"catalog"}
    assert all(step.reads == ("catalog",) for step in shape if step.name != "catalog")
