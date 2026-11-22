"""
Pins the graph's contract, covering where the cache lands, the Parquet
adapters Hamilton's cache keeps a polars frame through, which steps a
module declares, which of them a run computes, what a step naming `config`
receives, how a rerun reads a frame back rather than computing it again and
when it computes one again, what the cache reports afterwards and what its
check finds, how a result breaking its check stops the run at its own step,
and what the shape the site draws from holds, over the one table the steps
build.
"""


from collections.abc import Callable, Mapping
from common          import failing
from common.granules import whole
from common.graphs   import built
from common.steps    import Coverage, HEIGHT, HeightSchema, MODULE
from gc              import collect
from hamilton.caching.stores.base import search_data_adapter_registry
from hamilton.data_quality.base   import DataValidationError
from importlib      import import_module, reload
from io             import StringIO
from pathlib        import Path
from polars         import DataFrame, Int64, List, lit, read_parquet
from polars.testing import assert_frame_equal
from pydantic       import ValidationError
from pytest         import MonkeyPatch, Subtests, fixture, mark, param, raises
from sqlite3        import ProgrammingError
from threading      import Thread

from tidemark.analysis.pipeline.adapters import ParquetReader, ParquetWriter
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.pipeline.graph    import Graph, Unflagged, checked
from tidemark.analysis.pipeline.runs     import Recorder
from tidemark.analysis.pipeline.schemas  import CachedStep, Recheck
from tidemark.site.identity.schemas      import Terminal
from tidemark.site.identity.terminal     import Item, Screen, Sheet
from tidemark.sources.storage.store      import Store
from tidemark.sources.swot.schemas       import Subset

pytestmark = [mark.reads("src/tidemark"), mark.usefixtures("shelved")]


@fixture
def config(data: Store) -> PipelineConfig:
    """
    Builds the settings a test reads, after `data` has pointed the
    `pyproject.toml` and the cache at this test's own directory.
    """
    return PipelineConfig()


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


@mark.parametrize(
    "computed, read",
    [param(1, 0, id="first-run"), param(0, 1, id="rerun")]
)
def test_a_ledger_counts_the_steps_a_run_computed_and_read_back(
    computed : int,
    config   : PipelineConfig,
    read     : int
):
    """
    Asserts that the ledger of a run over one step counts that step as
    computed on the first run and as read back on a rerun, counting no table
    saved where a graph leaving `recorded` unset keeps no record to save
    into.
    """
    if read:
        Graph.over(config, MODULE).compute("samples")

    graph = Graph.over(config, MODULE)

    assert graph.ledger(graph.compute("samples")) == Sheet.counts(
        [
            Item(count=computed, label="computed", rest=("step",)),
            Item(count=read, label="read back", rest=("step",))
        ]
    )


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
def test_a_step_delegating_to_a_helper_never_serves_a_stale_result(
    modules: Callable[[Mapping[str, str]], Path]
):
    """
    Asserts that a step whose body is one call into a helper of its own
    package is read back while the helper stands and returns the helper's
    new answer once it changes, rather than the result the first run kept.

    Hamilton versions a step from that step's own source alone, so the key
    `StepCache` files a result under covers every file of the package the
    step's module belongs to as well.
    """
    modules(
        {
            "delegation/delegated.py"  : "def derive():\n    return 7\n",
            "delegation/delegating.py" : (
                "from delegation import delegated\n\n\n"
                "def derived() -> int:\n"
                "    return delegated.derive()\n"
            )
        }
    )

    def derived() -> tuple[int, list[str]]:
        """
        Computes the delegating step through a graph of its own.

        Returns:
            What the step returned beside the steps the run computed.
        """
        graph = Graph.over(None, "delegation.delegating")

        return graph.compute("derived")["derived"], graph.executed

    assert derived() == (7, ["derived"])
    assert derived() == (7, [])

    modules({"delegation/delegated.py": "def derive():\n    return 700\n"})
    reload(import_module("delegation.delegated"))

    assert derived() == (700, ["derived"])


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


def test_a_graph_over_no_module_declares_nothing(config: PipelineConfig):
    """
    Asserts that a graph naming no module declares no step, which is the
    graph each module of steps joins as it lands.
    """
    assert Graph(config=config, modules=()).declared == []


@mark.parametrize(
    "held, written",
    [param(None, 214, id="kept"), param(214, 242, id="rewritten")]
)
@mark.usefixtures("data")
def test_a_rerun_computes_only_the_catalog_and_the_snapshots_it_reads(
    held    : int | None,
    written : int
):
    """
    Asserts that a rerun over nothing changed computes the catalog and the
    snapshot of the parts and reads back every step beneath them, whereas a
    part the fetch keeps in the meantime, or one it writes again under the
    same name with other bytes, computes again each step reading the parts.
    """
    def executed() -> set[str]:
        """
        Computes the counts through a graph of its own.

        Returns:
            The steps a reader can ask for among those the run computed.
        """
        graph = Graph.over()
        graph.compute("counts")

        return set(graph.executed) & set(graph.declared)

    part = Subset.over().directory / "pass-214.nc"
    part.parent.mkdir(parents=True)

    if held:
        whole(part, pass_number=held)

    assert executed() == {
        "catalog", "counts", "crossings", "parts", "stations", "tracks"
    }
    assert executed() == {"catalog", "parts"}

    whole(part, pass_number=written)

    assert executed() == {"catalog", "counts", "crossings", "parts", "tracks"}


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


def test_a_rerun_recomputes_only_the_fetch_every_run_computes(config: PipelineConfig):
    """
    Asserts that a second run reads the validated frame and the path back
    from the cache, computing again only the step standing for the snapshot
    of a fetch, which every run computes so the key of each step beneath it
    covers what the fetch holds, and the saver, since Hamilton gives a saver
    a fingerprint it never checks against the file it wrote.
    """
    assert {entry.step for entry in run_twice(config) if entry.recomputed} == {
        "granules", "saved_samples"
    }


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


def test_an_empty_cache_variable_leaves_the_cache_beside_the_data_root(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `HAMILTON_CACHE_DIR` set to an empty string names no
    directory, so the cache stays at `.cache/hamilton/` beside `data/`.
    """
    monkeypatch.setenv("HAMILTON_CACHE_DIR", "")

    assert Graph.destination() == data.root.parent / ".cache" / "hamilton"


@mark.parametrize(
    "named, saved",
    [
        param((), 22, id="every step"),
        param(("cycles",), 1, id="cycles"),
        param(("stations",), 0, id="stations")
    ]
)
@mark.usefixtures("clone", "shore")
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


def test_cached_names_the_file_each_step_kept(
    config   : PipelineConfig,
    subtests : Subtests
):
    """
    Asserts that every entry the cache reports points at a file that exists
    under the cache directory, which is the step-to-file map `tidemark
    cache` prints.
    """
    kept = run_twice(config)

    assert kept

    for entry in kept:
        with subtests.test(path=entry.path.name):
            assert entry.path.is_file()
            assert entry.path.parent == Graph.destination()


def test_cached_reports_nothing_before_a_run(config: PipelineConfig):
    """
    Asserts that a cache no run has written reports no entry rather than
    raising.
    """
    assert Graph(config=config, modules=()).cached == []


@mark.usefixtures("data")
def test_checking_leaves_a_result_kept_under_other_settings_unchecked():
    """
    Asserts that the check computes under the settings it is given and names
    as unchecked the one step whose result the cache keeps under others
    alone, finding no result that differs and comparing none.
    """
    Graph.over(PipelineConfig(collection_short_name="OTHER"), MODULE).compute("samples")
    found = Graph.over(PipelineConfig(), MODULE).check()

    assert [notice.item for notice in found.unchecked] == ["samples"]
    assert (found.differing, found.compared_none) == ([], True)


def test_checking_a_cache_holding_no_run_checks_nothing(config: PipelineConfig):
    """
    Asserts that the check over a cache no run has written finds nothing
    to compare and computes no step, so it does not fail as a check that
    compared none of the kept steps.
    """
    graph = Graph.over(config, MODULE)
    found = graph.check()

    assert found == Recheck()
    assert not found.compared_none
    assert graph.driver.cache.run_ids == []


def test_checking_finds_a_kept_result_its_step_no_longer_computes(
    config  : PipelineConfig,
    modules : Callable[[Mapping[str, str]], Path]
):
    """
    Asserts that the check computes each kept step again and names the one
    whose kept result reads differently from what it computes under the same
    key, here a step reading a file no key covers, and that the check leaves
    the cache's record of runs and every file the cache holds as they stood.
    """
    modules(
        {
            "read.txt"   : "first",
            "unkeyed.py" : (
                "from pathlib import Path\n\n\n"
                "def text() -> str:\n"
                "    return (Path(__file__).parent / 'read.txt').read_text()\n"
            )
        }
    )
    Graph.over(config, "unkeyed").compute("text")
    graph = Graph.over(config, "unkeyed")
    runs  = graph.driver.cache.metadata_store.get_run_ids()
    files = sorted(Graph.destination().rglob("*"))

    assert graph.check().differing == []

    modules({"read.txt": "second"})

    assert graph.check().differing == [
        "text computes a result other than the one the cache keeps under its key"
    ]
    assert graph.driver.cache.metadata_store.get_run_ids() == runs
    assert sorted(Graph.destination().rglob("*")) == files


def test_checking_names_a_kept_step_whose_key_changed_as_unchecked(
    config  : PipelineConfig,
    modules : Callable[[Mapping[str, str]], Path]
):
    """
    Asserts that once a change to its module gives a kept step a key the
    cache does not hold, the check names that step as unchecked rather than
    passing it, and reads as having compared none of the kept steps.
    """
    source = "def text() -> str:\n    return 'kept'\n"
    modules({"rekeyed.py": source})
    Graph.over(config, "rekeyed").compute("text")
    graph = Graph.over(config, "rekeyed")

    before = graph.check()

    assert (before.unchecked, before.compared_none) == ([], False)

    modules({"rekeyed.py": f"{source}\n\ndef other() -> str:\n    return 'added'\n"})
    found = graph.check()

    assert [notice.item for notice in found.unchecked] == ["text"]
    assert (found.differing, found.compared_none) == ([], True)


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
        monkeypatch: Points the cache at a directory of this test's own.
        tmp_path: The directory the cache would land in.
    """
    monkeypatch.setattr(
        Graph,
        "destination",
        classmethod(lambda cls: tmp_path / "hamilton")
    )
    Graph.over(None, MODULE).shape

    assert list(tmp_path.rglob("*")) == []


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


def test_only_a_recorded_graph_saves_the_tables_it_derives(config: PipelineConfig):
    """
    Asserts that a recorded graph saves each table the package derives from
    another table, and that a graph recording nothing saves none.
    """
    assert set(Graph.over(config, recorded=True).saved) == {
        "coasts", "constituents", "counts", "crossings", "cycles", "departures",
        "distances", "gaps", "ground_tracks", "heights", "hourly", "jumps",
        "looks", "outages", "pairs", "references", "residuals",
        "screens", "selection", "shortened", "spreads", "traces"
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


def test_the_cache_sits_where_its_variable_names(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `HAMILTON_CACHE_DIR`, where set, names the cache directory
    in place of `.cache/hamilton/`, as a replay sets it for each check.
    """
    monkeypatch.setenv("HAMILTON_CACHE_DIR", str(tmp_path / "compare"))

    assert Graph.destination() == tmp_path / "compare"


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


@mark.usefixtures("data")
def test_the_report_marks_a_checked_step_computed_where_its_unchecked_result_ran():
    """
    Asserts that the cache marks a checked step as computed where the most
    recent run computed the node holding its result before the check and
    read the checked result back, as a setting the step reads but whose
    result it leaves alone has it do.
    """
    Graph.over(PipelineConfig(), MODULE).compute("coverage")
    graph = Graph.over(PipelineConfig(min_samples=7), MODULE)
    graph.compute("coverage")

    assert {entry.step: entry.standing for entry in graph.cached}["coverage"] == (
        "computed"
    )


@mark.usefixtures("data")
def test_the_report_says_where_no_step_the_cache_holds_is_read_back():
    """
    Asserts that the report over a cache holding only steps every run
    computes names the directory and says no step keeps a result, rather
    than printing an empty table.
    """
    Graph.over().compute("catalog")

    assert Graph.over().report == [
        f"Cache: {Graph.destination()}",
        "", "No step the cache holds keeps a result a later run reads back."
    ]


def test_the_report_names_an_empty_cache(config: PipelineConfig):
    """
    Asserts that the report a cache with no run produces names the directory
    rather than printing an empty table.
    """
    assert Graph(config=config, modules=()).report == [
        f"The cache at {Graph.destination()} holds no run yet."
    ]


@mark.parametrize("runs, said", [param(1, "computed"), param(2, "kept")])
def test_the_report_marks_whether_the_most_recent_run_computed_each_kept_step(
    config : PipelineConfig,
    runs   : int,
    said   : str
):
    """
    Asserts that the report names each kept step beside `computed` after
    the run that computed it and beside `kept` after a rerun read every
    one of them back, leaving out the fetch and the saver, which every run
    computes.
    """
    for _ in range(runs):
        Graph.over(config, MODULE).compute("saved_samples")

    heading, *rows = Graph.over(config, MODULE).report

    assert heading == f"Cache: {Graph.destination()}"
    assert [row.split()[0] for row in rows] == ["samples", "samples_path"]
    assert {row.split()[-1] for row in rows} == {said}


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


def test_the_shape_names_each_step_and_what_it_reads(
    config   : PipelineConfig,
    subtests : Subtests
):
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

    for step in shape:
        with subtests.test(step=step.name):
            assert set(step.reads) - set(named) == set()


@mark.usefixtures("data")
def test_the_shipped_graph_draws_its_own_steps():
    """
    Asserts the steps the package ships reach the shape, so the site's
    drawing follows the package rather than a list kept beside it.
    """
    assert {step.name: step.reads for step in Graph.over().shape} == {
        "anchors"       : ("catalog",),
        "catalog"       : (),
        "checks"        : ("harmonics", "heights", "ratings", "series", "stations"),
        "coasts"        : ("samples", "stations"),
        "constituents"  : ("pairings",),
        "counts"        : ("crossings", "stations"),
        "crossings"     : ("stations", "tracks"),
        "cycles"        : ("tracks",),
        "departures"    : ("measurements",),
        "distances"     : ("crossings",),
        "gaps"          : ("pairings",),
        "geoid"         : (),
        "gnss"          : (),
        "ground_tracks" : ("distances", "tracks"),
        "harmonics"     : (),
        "heights"       : ("crossings", "geoid", "gnss", "samples", "stations"),
        "hourly"        : ("neighbors", "pairs", "series"),
        "jumps"         : ("measurements",),
        "looks"         : ("crossings", "cycles"),
        "measurements"  : (
            "pairs", "ratings", "residuals", "samples", "series", "stations"
        ),
        "neighbors"     : (),
        "outages"       : ("pairings",),
        "pairings"      : ("heights", "ratings", "series", "stations"),
        "pairs"         : ("pairings",),
        "parts"         : ("catalog",),
        "ratings"       : (),
        "references"    : ("checks",),
        "residuals"     : ("pairs", "ratings", "stations"),
        "samples"       : ("catalog",),
        "screens"       : ("pairings",),
        "selection"     : ("heights", "samples", "stations"),
        "series"        : ("catalog",),
        "shortened"     : ("checks",),
        "spreads"       : ("measurements",),
        "stations"      : ("catalog",),
        "targets"       : ("catalog",),
        "traces"        : ("ground_tracks", "heights", "pairs"),
        "tracks"        : ("parts",)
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
