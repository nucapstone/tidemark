"""
Pins the records the graph reports about its steps, meaning the file a
cached result resolves to, and what the site's drawing shows for a step,
covering what it returns, the steps it reads, its one-line summary, and the
process it declares, with each setting beside its default and each function
by its qualified name.
"""

from common.steps          import MODULE
from functools             import cached_property
from hamilton.htypes       import Parallelizable
from inspect               import getmodule, getsource
from pandera.typing.polars import DataFrame as Checked
from pathlib               import Path
from polars                import DataFrame
from pytest                import mark, param, raises
from re     import findall
from types  import SimpleNamespace
from typing import get_args, get_type_hints

from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.analysis.pipeline.graph   import Graph
from tidemark.analysis.pipeline.schemas import CachedStep, DeclaredStep, Operation, Process, Setting, Split
from tidemark.sources.gauges.frames     import StationSchema
from tidemark.sources.storage.store     import Snapshot
from tidemark.tooling.cli               import app


class Holder:
    """
    Holds a method, a property, and a cached property for the naming tests.
    """

    @property
    def held(self) -> int:
        """
        Reads one.
        """
        return 1

    @cached_property
    def kept(self) -> int:
        """
        Reads two.
        """
        return 2

    def method(self):
        """
        Does nothing.
        """


def flat(operations: tuple[Operation | Split, ...]) -> list[Operation]:
    """
    Lists every operation of a process in order, each inside a split's
    branches as well as outside one.
    """
    return [
        each
        for operation in operations
        for each in (
            [inner for branch in operation.branches for inner in flat(
                operations = branch.operations
            )]
            if isinstance(operation, Split) else [operation]
        )
    ]


@mark.parametrize(
    "alongside, expected",
    [
        param([], "version", id="the-plain-file-alone"),
        param(["version.parquet"], "version.parquet", id="beside-a-saved-file")
    ]
)
def test_a_kept_result_prefers_the_file_a_saver_wrote(
    alongside : list[str],
    expected  : str,
    tmp_path  : Path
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
    for name in ["version", *alongside]:
        (tmp_path / name).touch()

    assert CachedStep(
        data_version = "version",
        directory    = tmp_path,
        node_name    = "samples",
        recomputed   = False
    ).path.name == expected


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
        param(None, "", id="a step no author wrote a docstring for")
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
        docstring: The docstring Hamilton holds for the step.
        expected: The line the drawing shows for it.
    """
    assert DeclaredStep.summarized(docstring) == expected


@mark.usefixtures("data")
def test_a_step_is_named_by_what_it_returns():
    """
    Asserts a step annotated as a frame is a table and a step returning
    anything else is an object, each read from the annotation alone.

    Whether a step reads any other step is left to `reads`, so a step
    computing a path from the settings is not named for where it sits.
    """
    named = {step.name: step.kind for step in Graph.over(None, MODULE).shape}

    assert named["samples"] == "table"
    assert named["granules"] == "object"
    assert named["samples_path"] == "object"


@mark.parametrize(
    "annotation, kind",
    [
        param(DataFrame, "table", id="a-frame"),
        param(Checked[StationSchema], "table", id="a-frame-annotated-with-its-schema"),
        param(Parallelizable[DataFrame], "table", id="a-frame-per-item"),
        param(
            Parallelizable[Checked[StationSchema]],
            "table",
            id = "a-checked-frame-per-item"
        ),
        param(DataFrame | None, "object", id="optional-frame"),
        param(list[str], "object", id="a-list"),
        param(str, "object", id="a-path-as-text")
    ]
)
def test_a_step_is_read_as_a_table_through_every_wrapper_a_frame_takes(
    annotation : object,
    kind       : str
):
    """
    Asserts that `returned` reads a step as returning a table wherever its
    annotation holds a frame, including a frame a pandera schema annotates
    and one computed once per item, and as returning an object for anything
    else, including a frame that may be `None`.
    """
    assert DeclaredStep.returned(SimpleNamespace(type=annotation)) == kind


@mark.parametrize(
    "runs, expected",
    [
        param(Holder.method, "Holder.method", id="a-method"),
        param(Holder.held, "Holder.held", id="a-property"),
        param(Holder.kept, "Holder.kept", id="a-cached-property"),
        param(Snapshot.of, "Snapshot.of", id="a-classmethod"),
        param("Samples.nearby", "Samples.nearby", id="a-name-already-written")
    ]
)
def test_an_operation_names_each_function_it_runs_by_its_qualified_name(
    runs     : object,
    expected : str
):
    """
    Asserts an operation keeps each function, method, or property it is
    handed as the qualified name a reader looks it up by, and keeps a name
    already written as it stands, so a record read back from JSON reads
    the same.

    Args:
        runs: What the operation is handed.
        expected: The name it keeps.
    """
    assert Operation(runs=(runs,)).runs == (expected,)


@mark.parametrize("name", ["radius_m", "surfaces", "reduction", "gap_hours"])
def test_a_setting_carries_the_default_its_field_declares(name: str):
    """
    Asserts a setting an operation names carries the default
    `PipelineConfig` declares for the field, written as JSON writes it,
    whatever the `pyproject.toml` of the clone sets, since the drawing
    states each default rather than one run's setting.

    Args:
        name: The field the operation names.
    """
    defaults = PipelineConfig.model_construct().model_dump(mode="json")

    assert Operation(settings=(name,)).settings == (
        Setting(default=defaults[name], name=name),
    )


def test_a_declared_step_reads_back_from_what_it_writes():
    """
    Asserts every step the package ships validates back into the record it
    was dumped from, so the names of the functions it runs stay names and
    each setting written beside its default is read whole rather than as a
    field's name.
    """
    shape = Graph.over().shape

    assert [DeclaredStep.model_validate(step.model_dump()) for step in shape] == shape


def test_a_process_set_on_a_step_hands_the_step_back_carrying_it():
    """
    Asserts a process taken as a decorator hands back the very function it
    decorates, carrying the process as `process`, so Hamilton reads the step
    as it stood.
    """
    def step() -> int:
        """
        Returns one.
        """
        return 1

    process = Process(summary="Returns one.")

    assert process(step) is step
    assert step.process is process


@mark.usefixtures("data")
def test_a_step_declaring_no_process_carries_none():
    """
    Asserts a step whose function carries no process is described with none,
    so a module of steps written before any process reads as it did.
    """
    assert all(step.process is None for step in Graph.over(None, MODULE).shape)


def test_a_setting_no_field_declares_stops_the_module_naming_it():
    """
    Asserts an operation naming a setting `PipelineConfig` declares no field
    for is refused as it is built, which is as the module of steps loads.
    """
    with raises(KeyError, match="radius_km"):
        Operation(settings=("radius_km",))


def test_each_snapshot_step_names_the_fetch_writing_what_it_reads():
    """
    Asserts each step taking a snapshot of a directory a fetch writes names
    at least one `tidemark fetch` subcommand the command line registers, and
    no other step names one, so the drawing sets a fetch ahead of exactly
    the steps reading what it writes.
    """
    fetches = {f"tidemark fetch {name}" for name in app["fetch"] if not name.startswith(
        "-"
    )}
    graph = Graph.over()

    for step in graph.shape:
        returned = get_type_hints(graph.nodes[step.name].originating_functions[0])
        snapshot = any(
            getattr(each, "__pydantic_generic_metadata__", {}).get("origin") is Snapshot
            for each in (returned["return"], *get_args(returned["return"]))
        )

        assert bool(step.process.fetched) == snapshot, step.name
        assert set(step.process.fetched) <= fetches, step.name


def test_every_function_an_operation_names_is_its_step_or_its_modules():
    """
    Asserts each undotted name an operation runs is its own step or a
    function the step's module holds, so a misspelled name such as `tracez`
    fails here rather than reaching the drawing.
    """
    graph   = Graph.over()
    unknown = [
        (step.name, name)
        for step in graph.shape
        if step.process
        for operation in flat(step.process.operations)
        for name in operation.runs
        if "."   not in name
        and name     != step.name
        and not hasattr(
            getmodule(graph.nodes[step.name].originating_functions[0]),
            name
        )
    ]

    assert unknown == []


def test_every_operation_names_the_function_running_it():
    """
    Asserts every operation of every step the package ships, inside a split
    as well as outside one, names at least one function it runs.
    """
    unnamed = [
        (step.name, operation.does)
        for step in Graph.over().shape
        if step.process
        for operation in flat(step.process.operations)
        if not operation.runs
    ]

    assert unnamed == []


def test_every_setting_a_step_reads_is_named_by_its_process():
    """
    Asserts each `PipelineConfig` field a step's own source reads through
    `config.<field>` is named by one of its operations, so the card never
    leaves out a setting the step's code reads.
    """
    graph   = Graph.over()
    unnamed = [
        (step.name, field)
        for step in graph.shape
        if step.process
        for field in set(
            findall(
                r"\bconfig\.(\w+)",
                getsource(graph.nodes[step.name].originating_functions[0])
            )
        ) & PipelineConfig.model_fields.keys()
        if field not in {
            setting.name
            for operation in flat(step.process.operations)
            for setting in operation.settings
        }
    ]

    assert unnamed == []


def test_every_step_the_package_ships_declares_its_process():
    """
    Asserts every step the package ships declares the process the site's
    drawing opens it into, each with a summary.
    """
    assert all(step.process and step.process.summary for step in Graph.over().shape)
