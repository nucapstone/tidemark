"""
Pins the graph's contract, covering where the cache lands, the Parquet
adapters Hamilton's cache keeps a polars frame through, which steps a
module declares, which of them a run computes, what a step naming `config`
receives, how a rerun reads a frame back rather than computing it again,
what the cache reports afterwards, how a result breaking its check stops the
run at its own step, and what the shape the site draws from holds, over the
one table the steps build.
"""


from common        import failing
from common.graphs import built
from common.steps  import Coverage, HEIGHT, HeightSchema, MODULE
from gc            import collect
from hamilton.caching.stores.base import search_data_adapter_registry
from hamilton.data_quality.base   import DataValidationError
from importlib      import import_module, reload
from io             import StringIO
from pathlib        import Path
from polars         import DataFrame, Int64, List, lit, read_parquet
from polars.testing import assert_frame_equal
from pydantic       import ValidationError
from pytest         import MonkeyPatch, fixture, mark, param, raises
from sqlite3        import ProgrammingError
from threading      import Thread

from tidemark.identity.schemas  import Terminal
from tidemark.identity.terminal import Item, Screen, Sheet
from tidemark.pipeline.adapters import ParquetReader, ParquetWriter
from tidemark.pipeline.config   import PipelineConfig
from tidemark.pipeline.graph    import Graph, Unflagged, checked
from tidemark.pipeline.runs     import Recorder
from tidemark.pipeline.schemas  import CachedStep
from tidemark.storage.store     import Store


@fixture
def config(data: Store) -> PipelineConfig:
    """
    Builds the settings a test reads, after `data` has pointed the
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
    Graph.over(config, MODULE).compute("saved_samples")
    graph = Graph.over(config, MODULE)
    graph.compute("saved_samples")

    return graph.cached


@mark.parametrize("step", built(failing.__name__).declared)
def test_a_result_breaking_its_check_fails_at_its_own_step(
    config : PipelineConfig,
    step   : str
):
    """
    Asserts that each step `common.failing` declares stops the run at that
    step rather than passing its result to the steps beneath, whether it
    returns a frame the schema rejects, a table holding no sample, or a
    record outside its model, the last at the importance its check is set to
    rather than the warning the plugin defaults to.
    """
    with raises(DataValidationError, match=rf"\[{step}:"):
        Graph.over(config, failing.__name__).compute(step)


@mark.parametrize("step", built().tables)
def test_every_table_the_package_ships_is_checked_against_its_schema(step: str):
    """
    Asserts that each step the package ships returning a table carries the
    validator node the shared check adds, so a frame breaking its schema
    fails at the step that produced it rather than several steps later.
    """
    assert f"{step}_pandera_schema_validator" in built().nodes


def test_a_graph_counts_each_node_it_runs_on_the_bar_it_is_handed(
    config      : PipelineConfig,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a graph handed Hamilton's progress hook runs it beside its
    steps, the bar counting every node the run computes, in the singular for
    a run of one.
    """
    console = Terminal.shipped().console(
        color_system      = "truecolor",
        file              = StringIO(),
        force_interactive = True,
        force_terminal    = True,
        width             = 80
    )
    monkeypatch.setenv("TERM", "xterm-256color")

    with Screen(console=console, errors=console).computing() as hook:
        graph = Graph.over(config, MODULE, progress=hook)
        graph.compute("granules")

    assert graph.adapters == [hook]
    assert "1 of 1 node " in console.file.getvalue()


@mark.usefixtures("data")
def test_a_graph_released_closes_its_cache_connection():
    """
    Asserts that releasing a graph closes the connection its cache opened,
    rather than leaving it to a later collection of the cycle Hamilton's
    cache adapter holds it in, which can run in another test entirely.
    """
    graph = Graph.over(None, MODULE)
    graph.compute()
    connection = graph.driver.cache.metadata_store.connection

    del graph

    with raises(ProgrammingError, match="closed database"):
        connection.execute("select 1")


@mark.usefixtures("data")
def test_a_moved_setting_recomputes_the_step_that_reads_it():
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
            MODULE
        )
        graph.compute("samples_path")

        return {entry.step for entry in graph.cached if entry.recomputed}

    recomputed("FIRST_COLLECTION")

    assert recomputed("FIRST_COLLECTION")  == set()
    assert recomputed("SECOND_COLLECTION") == {"samples_path"}


def test_a_graph_over_no_module_declares_nothing(config: PipelineConfig):
    """
    Asserts that a graph naming no module declares no step, which is the
    graph each module of steps joins as it lands.
    """
    assert Graph(config=config, modules=()).declared == []


@mark.usefixtures("clone")
def test_a_recorded_run_writes_each_table_it_derives_into_its_directory(
    config: PipelineConfig
):
    """
    Asserts that a recorded run writes each table it computed from another
    table into its own directory as Parquet, and no table read straight out
    of the catalog. The saved table reads back as the step returned it with
    each column but a number as text, while the step's own frame keeps each
    gauge's pass numbers as a list.

    With no pass fetched, every gauge's list of pass numbers is empty and no
    gauge is covered by one pass number alone.
    """
    graph     = Graph.over(config, recorded=True)
    results   = graph.compute("counts", "stations")
    directory = graph.recorder.run_directory

    assert [path.name for path in directory.glob("*.parquet")] == ["counts.parquet"]
    assert results["counts"].schema["pass_numbers"] == List(Int64)
    assert_frame_equal(
        read_parquet(directory / "counts.parquet"),
        results["counts"].with_columns(
            pass_numbers       = lit(""),
            single_pass_number = lit("false")
        )
    )


def test_a_ledger_counts_the_steps_a_run_computed_and_the_tables_it_saved(
    config: PipelineConfig
):
    """
    Asserts that the ledger of a run over one step counts that step as
    computed and no table saved, since a graph leaving `recorded` unset
    keeps no record to save into.
    """
    graph = Graph.over(config, MODULE)

    assert graph.ledger(graph.compute("granules")) == Sheet.counts(
        [
            Item(count=1, label="computed", rest=("step",)),
            Item(count=0, label="saved", rest=("table",))
        ]
    )


def test_a_parquet_kept_result_comes_back_as_the_step_produced_it(
    config: PipelineConfig
):
    """
    Asserts that a second run reads back a step kept as Parquet rather than
    computing it again, and that the frame it reads carries the same schema
    and the same values as the first run's.
    """
    graphs = [Graph.over(config, MODULE) for _ in range(2)]

    assert_frame_equal(*(graph.compute("samples")["samples"] for graph in graphs))
    assert "samples" not in graphs[1].executed


@mark.usefixtures("data")
def test_a_step_delegating_to_a_helper_never_serves_a_stale_result(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a step whose body is one call into a helper returns the
    helper's new answer once that helper changes, rather than the result the
    first run kept.

    Hamilton fingerprints a step from that step's own source alone, so a
    delegate's fingerprint never moves when the code it calls does, which is
    why the cache computes every step again unless the step opts in.
    """
    monkeypatch.syspath_prepend(tmp_path)
    helper = tmp_path / "delegated.py"
    helper.write_text("def derive():\n    return 7\n", encoding="utf-8")
    (tmp_path / "delegating.py").write_text(
        '"""A module whose one step delegates to a helper."""\n\n'
        "import delegated\n\n\n"
        "def derived() -> int:\n"
        '    """\n    Returns whatever the helper derives.\n    """\n'
        "    return delegated.derive()\n",
        encoding = "utf-8"
    )

    assert Graph.over(None, "delegating").compute("derived")["derived"] == 7

    helper.write_text("def derive():\n    return 700\n", encoding="utf-8")
    reload(import_module("delegated"))

    assert Graph.over(None, "delegating").compute("derived")["derived"] == 700


@mark.usefixtures("data")
def test_a_step_is_computed_again_when_any_setting_moves():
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
        graph = Graph.over(PipelineConfig(**settings), MODULE)
        graph.compute("samples_path")

        return graph.executed

    executed()

    assert executed()                == []
    assert executed(radius_m = 4321) == ["samples_path"]


@mark.usefixtures("data")
def test_a_step_naming_config_receives_it():
    """
    Asserts that the settings reach a step whose parameter list names
    `config`, so a choice arrives as one field rather than as a literal
    inside the step.
    """
    chosen  = PipelineConfig(collection_short_name="PROBE_COLLECTION")
    results = Graph.over(chosen, MODULE).compute("granules")

    assert results["granules"] == ["PROBE_COLLECTION_000", "PROBE_COLLECTION_001"]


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


def test_a_stand_in_for_a_schema_holds_it_and_passes_every_flag_but_inplace():
    """
    Asserts that the stand-in Hamilton checks a table through holds the
    very pandera schema it wraps, refusing another once built, writes out
    that schema's own text, and validates a table with the `inplace` flag
    Hamilton sends held back.
    """
    schema  = HeightSchema.to_schema()
    wrapped = Unflagged(wrapped=schema)
    table   = DataFrame({"height_m": [1.0], "station": ["NWLON_8418150"]})

    assert (wrapped.wrapped is schema, str(wrapped)) == (True, str(schema))
    assert_frame_equal(wrapped.validate(table, inplace=True), table)
    with raises(ValidationError, match="frozen"):
        wrapped.wrapped = HeightSchema.to_schema()


def test_a_stand_in_for_a_schema_refuses_anything_but_a_pandera_schema():
    """
    Asserts that the stand-in refuses a value of any type but pandera's
    `DataFrameSchema`, such as the model class the schema is built from.
    """
    with raises(ValidationError, match="wrapped"):
        Unflagged(wrapped=HeightSchema)


def test_a_step_carries_the_paragraph_its_docstring_opens_on(config: PipelineConfig):
    """
    Asserts each step brings its own opening paragraph, with the wrapping
    closed up and the full stop dropped, so the drawing takes its words from
    the package.
    """
    named = {step.name: step.says for step in Graph.over(config, MODULE).shape}

    assert named["granules"] == (
        "Lists one granule name per pass, standing in for a fetch whose files "
        "sit under `data/`"
    )


@mark.parametrize(
    "named, saved",
    [
        param((), 8, id="every step"),
        param(("cycles",), 1, id="cycles"),
        param(("stations",), 0, id="stations")
    ]
)
@mark.usefixtures("clone")
def test_a_ledger_counts_each_table_a_recorded_run_saved(
    config : PipelineConfig,
    named  : tuple[str, ...],
    saved  : int
):
    """
    Asserts that the ledger of a recorded run counts each step it computed
    and each table it saved into its own directory, one for each saver the
    graph names over every step and only the savers of the steps a reader
    names, none for a step the run keeps no table of.
    """
    graph  = Graph.over(config, recorded=True)
    counts = {
        item.label: item.count for item in graph.ledger(graph.compute(*named)).items
    }

    assert counts["computed"] == len(named or graph.declared)
    assert counts["saved"] == saved


def test_a_step_returning_a_table_no_schema_names_is_refused():
    """
    Asserts that `checked` refuses a step whose return annotation names no
    schema, naming the step, so a table is never left unchecked for want
    of one.
    """

    def bare() -> DataFrame:
        """
        Builds a table no schema names.
        """
        return DataFrame()

    with raises(TypeError, match="bare returns no table a schema names"):
        checked(bare)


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
    assert Graph(config=config, modules=()).cached == []


def test_compute_hands_a_stand_in_to_every_step_reading_the_step_it_replaces(
    config: PipelineConfig
):
    """
    Asserts that a result handed under a step's name stands in for that
    step, so every step reading it reads the stand-in in place of what the
    step would compute.
    """
    graph  = Graph.over(config, MODULE)
    handed = graph.compute("granules")["granules"][:1]

    assert graph.compute("collected", overrides={"granules": handed})["collected"] == (
        graph.compute("collected")["collected"][:1]
    )


def test_compute_reports_each_result_by_step_name(config: PipelineConfig):
    """
    Asserts that computing the whole graph returns every step the module
    declares and leaves out the nodes the check adds around one.
    """
    graph   = Graph.over(config, MODULE)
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
    `tidemark run stations` does.
    """
    assert list(Graph.over(config, MODULE).compute("granules")) == ["granules"]


def test_declared_leaves_out_the_nodes_the_check_adds(config: PipelineConfig):
    """
    Asserts that the graph names the steps a reader asks for, without the
    unchecked result and the check's own outcome that `@check_output` adds
    beside each checked step.
    """
    assert sorted(Graph.over(config, MODULE).declared) == [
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
    Graph.over(None, MODULE).shape

    assert list(tmp_path.rglob("*")) == []


def test_hamilton_s_cache_keeps_a_polars_frame_through_the_package_s_adapters():
    """
    Asserts that Hamilton's cache, which keeps a result through the
    first writer and the first reader registered under the name a step's
    `@cache(format=...)` gives, keeps a polars frame under `polars_parquet`
    through `ParquetWriter` and reads it back through `ParquetReader`, the
    pair the graph registers as it loads.
    """
    assert search_data_adapter_registry("polars_parquet", DataFrame) == (
        ParquetWriter, ParquetReader
    )


@mark.usefixtures("clone")
def test_only_a_recorded_graph_attaches_a_recorder(config: PipelineConfig):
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


def test_only_a_recorded_graph_saves_the_tables_it_derives(config: PipelineConfig):
    """
    Asserts that a recorded graph saves each table the package derives from
    another table, and that a graph recording nothing saves none.
    """
    assert set(Graph.over(config, recorded=True).saved) == {
        "counts", "crossings", "cycles", "distances",
        "ground_tracks", "heights", "looks", "selection"
    }
    assert Graph.over(config).saved == {}


def test_save_to_polars_parquet_writes_the_frame_under_data(config: PipelineConfig):
    """
    Asserts that the saver writes the frame to the path its own step
    supplies, and that the file reads back with the columns, kinds, and
    values the step built.
    """
    results = Graph.over(config, MODULE).compute(
        "samples",
        "samples_path",
        "saved_samples"
    )

    assert_frame_equal(read_parquet(results["samples_path"]), results["samples"])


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
    graph = Graph.over(config, MODULE)

    assert graph.driver is graph.driver


def test_the_graph_logs_what_it_builds_and_computes(
    config : PipelineConfig,
    logged : list[str]
):
    """
    Asserts that building and computing emit the log lines `--verbose`
    routes to standard error, naming the cache directory and the steps asked
    for.
    """
    Graph.over(config, MODULE).compute("granules")
    written = " ".join(logged)

    assert "Building the graph" in written
    assert "Computing granules" in written


def test_the_report_names_an_empty_cache(config: PipelineConfig):
    """
    Asserts that the report a cache with no run produces names the directory
    rather than printing an empty table.
    """
    assert Graph(config=config, modules=()).report == [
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
        Graph.over(config, MODULE).report
    )


def test_the_samples_schema_carries_the_column_its_base_declares():
    """
    Asserts the samples schema carries the column its base declares beside
    its own, and that the height column states the range it accepts, which
    is read off the declaration rather than off a drawn table, since pandera
    synthesizes no data for a polars schema.
    """
    declared = HeightSchema.to_schema().columns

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
        for variable in Graph.over(config, MODULE).variables
        if variable.is_external_input
    }

    assert inputs == {"config"}


def test_the_shape_comes_back_in_name_order(config: PipelineConfig):
    """
    Asserts the steps come back sorted by name rather than in the order
    Hamilton holds its nodes, which a release of Hamilton is free to change
    and which sets where the site seats the first layer.
    """
    shape = Graph.over(config, MODULE).shape

    assert [step.name for step in shape] == sorted(step.name for step in shape)


def test_the_shape_names_each_step_and_what_it_reads(config: PipelineConfig):
    """
    Asserts the shape holds every step a reader can ask for and no other
    node, resolving a dependency that runs through the nodes Hamilton adds
    around a checked step until it reaches a step a reader names.
    """
    graph = Graph.over(config, MODULE)
    shape = graph.shape
    named = {step.name: step for step in shape}

    assert sorted(named) == sorted(graph.declared)
    assert named["samples"].reads == ("granules",)
    assert named["granules"].reads == ()
    assert all(read in named for step in shape for read in step.reads)


@mark.usefixtures("data")
def test_the_shipped_graph_draws_its_own_steps():
    """
    Asserts the steps the package ships reach the shape, so the site's
    drawing follows the package rather than a list kept beside it.
    """
    assert {step.name: step.reads for step in Graph.over().shape} == {
        "anchors"       : ("catalog",),
        "catalog"       : (),
        "counts"        : ("crossings", "stations"),
        "crossings"     : ("stations", "tracks"),
        "cycles"        : ("tracks",),
        "distances"     : ("crossings",),
        "ground_tracks" : ("distances", "tracks"),
        "heights"       : ("crossings", "nearby", "stations"),
        "looks"         : ("crossings", "cycles"),
        "nearby"        : ("samples", "stations"),
        "samples"       : ("catalog",),
        "selection"     : ("heights", "nearby"),
        "stations"      : ("catalog",),
        "targets"       : ("catalog",),
        "tracks"        : ("catalog",)
    }


def test_the_store_connection_closes_whichever_thread_frees_the_graph(
    config: PipelineConfig
):
    """
    Asserts the connection the driver's metadata store opened is closed once
    the graph is collected on another thread, as a worker in a thread pool
    collects it, where the store's own cleanup closes only that thread's
    connection.
    """
    graph      = Graph.over(config, MODULE)
    connection = graph.driver.cache.metadata_store.connection
    cycle      = [graph]
    cycle.append(cycle)
    del cycle, graph

    collector = Thread(target=collect)
    collector.start()
    collector.join()

    with raises(ProgrammingError):
        connection.execute("select 1")
