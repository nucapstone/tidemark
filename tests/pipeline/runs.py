"""
Pins what each run records, covering the revision read from a clone, what
marks that revision dirty, the output a revision refuses, where the recorder
files a run, how the record it stores reads back as the run it holds, which
saved tables the record names, which columns of a saved table stay numbers,
and how Hamilton's viewer reads each table the run saves.
"""

from collections.abc import Callable
from common.classes  import descendants
from common.clones   import RecordedRun
from common.graphs   import built
from datetime        import UTC, date, datetime, time, timedelta
from decimal         import Decimal
from hamilton.plugins.h_experiments.data_model import NodeMaterializer
from hashlib    import sha256
from importlib  import import_module
from math       import nan
from pathlib    import Path
from polars     import Array, DataFrame, DataType, Enum, Expr, Extension, Int128, Int64, List, Object, Series, String
from polars     import Struct, UInt128, Unknown, col, concat_list, read_parquet, read_parquet_schema, selectors, struct
from pydantic   import ValidationError
from pytest     import MonkeyPatch, approx, fixture, mark, param, raises
from subprocess import CalledProcessError, check_output
from types      import ModuleType, NoneType

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.pipeline.runs   import Legible, Recorder, Revision, Run
from tidemark.storage.store   import Store
from tidemark.swot.frames     import Half


def kinds() -> list[object]:
    """
    Pairs a value with each kind of column polars declares a class for that
    no other class extends, each built bare, beside an `Enum` holding that
    value, each case named for its class.

    Left out are `Object`, which Parquet holds no column of, `Unknown`,
    which stands for a kind polars has yet to infer, `Extension`, the base
    of a kind another library registers, and `Array`, `List`, and `Struct`,
    which a case holds its column in.
    """
    values = {
        NoneType  : None,
        bool      : True,
        date      : date(2025, 3, 4),
        datetime  : datetime(2025, 3, 4, 1, 14),
        Decimal   : Decimal(214),
        bytes     : b"\xff",
        float     : 0.5,
        int       : 1,
        str       : "left",
        time      : time(1, 14),
        timedelta : timedelta(minutes=52)
    }

    return [
        param(kind, values[kind.to_python()], id=type(kind).__name__)
        for kind in (
            Enum(["left"]),
            *(
                kind()
                for kind in descendants(DataType)
                if not kind.__subclasses__()
                and kind not in {Array, Enum, Extension, List, Object, Struct, Unknown}
            )
        )
    ]


@fixture(scope="module")
def viewed(viewer: ModuleType) -> Callable[[Path], list[object]]:
    """
    Reads through Hamilton's viewer a table `Legible` saved.

    Returns:
        A function returning the values the viewer shows in `column`, the
        one column of the table saved at the path it is given.
    """
    def shown(saved: Path) -> list[object]:
        """
        Reads the table saved at `saved` through the viewer.
        """
        table, _ = viewer.artifact_components(
            NodeMaterializer(
                data_saver   = Legible.__name__,
                path         = str(saved),
                sink         = Legible.name(),
                source_nodes = ["column"]
            )
        )

        return [row.column for row in table.data]

    return shown


@fixture(scope="module")
def viewer(recorded_run: RecordedRun) -> ModuleType:
    """
    Imports the server behind Hamilton's viewer over the run `recorded_run`
    records.

    The server reads every run recorded under the directory
    `HAMILTON_EXPERIMENTS_PATH` names as it is imported, so the variable
    names the clone's `data/runs/` until then.
    """
    with MonkeyPatch.context() as patch:
        patch.setenv("HAMILTON_EXPERIMENTS_PATH", str(recorded_run.runs))

        return import_module("hamilton.plugins.h_experiments.server")


def test_a_clean_clone_reads_as_its_commit_and_its_lockfile(clone: Store):
    """
    Asserts that a revision read from an unchanged clone names the commit
    git reports for it, carries the SHA-256 digest of its `uv.lock`, and is
    not dirty.
    """
    root     = clone.root.parent
    revision = Revision.checked_out()

    assert revision.commit == check_output(
        ["git", "log", "-1", "--format=%H"],
        cwd  = root,
        text = True
    ).strip()
    assert revision.lockfile == sha256((root / "uv.lock").read_bytes()).hexdigest()
    assert not revision.dirty


@mark.parametrize(
    "path, dirty",
    [
        param("notes.md",               True,  id="an untracked file"),
        param("uv.lock",                True,  id="a changed tracked file"),
        param("data/runs/json_cache",   False, id="a file under data"),
        param(".cache/hamilton/record", False, id="a file under the cache")
    ]
)
def test_a_revision_is_dirty_wherever_git_reports_a_change(
    clone : Store,
    dirty : bool,
    path  : str
):
    """
    Asserts that a file git does not track and a change to a file it does
    each mark the revision dirty, whereas a file under a directory the
    repository's `.gitignore` covers leaves it clean, and those directories
    hold everything a run writes.
    """
    written = clone.root.parent / path
    written.parent.mkdir(exist_ok=True, parents=True)
    written.write_text("changed\n", encoding="utf-8")

    assert Revision.checked_out().dirty is dirty


def test_a_revision_outside_a_clone_stops_on_the_error_git_reports(data: Store):
    """
    Asserts that reading a revision where no git clone holds the data root
    raises the error git exits with, rather than recording a run with no
    commit.
    """
    (data.root.parent / "uv.lock").write_text("version = 1\n", encoding="utf-8")

    with raises(CalledProcessError):
        Revision.checked_out()


@mark.parametrize(
    "commit",
    [
        param("fatal: not a git repository", id="an error message"),
        param("",                            id="nothing at all")
    ]
)
def test_a_revision_refuses_output_that_holds_no_hash(commit: str):
    """
    Asserts that a commit holding anything but hexadecimal digits is
    refused, so a record never carries what git printed in place of a hash.
    """
    with raises(ValidationError):
        Revision(commit=commit, dirty=False, lockfile="0" * 64)


def test_a_revision_takes_what_git_prints_without_its_line_break():
    """
    Asserts that a commit arriving with the line break `git rev-parse`
    prints after it is kept without that line break.
    """
    assert Revision(
        commit   = "c0ffee\n",
        dirty    = False,
        lockfile = "0" * 64
    ).commit == "c0ffee"


@mark.usefixtures("clone")
def test_the_record_reads_back_as_the_run_it_holds():
    """
    Asserts that what the recorder stores in place of Hamilton's
    configuration reads back as the run it was given.
    """
    held     = Run.from_settings(PipelineConfig(radius_m=99))
    recorder = Recorder(held)
    recorder.run_after_graph_construction(config={}, graph=None)

    assert Run.model_validate(recorder.config) == held


def test_the_recorder_files_each_run_in_the_tidemark_experiment(clone: Store):
    """
    Asserts that a recorder opens the directory of its own run beneath the
    `tidemark` experiment under `data/runs/`.
    """
    recorder = Recorder(Run.from_settings(PipelineConfig()))

    assert recorder.run_directory.parent == clone.runs / Recorder.experiment
    assert recorder.run_directory.is_dir()


@mark.usefixtures("clone")
def test_the_record_leaves_out_each_saved_table_holding_no_row():
    """
    Asserts that a run over a clone that fetched no pass names the counts in
    its record, which hold a row for every gauge, and leaves out the cycles,
    which hold none, while writing both into the run's directory.
    """
    graph = Graph.over(recorded=True)
    graph.compute("counts", "cycles")

    assert [entry.source_nodes for entry in graph.recorder.materializers] == [
        ["counts"]
    ]
    assert {
        path.name for path in graph.recorder.run_directory.glob("*.parquet")
    } == {"counts.parquet", "cycles.parquet"}


@mark.usefixtures("clone")
def test_the_record_reads_only_what_a_saver_reports_of_a_table_holding_no_row():
    """
    Asserts that a step whose own result reads as a saver's report of a
    table holding no row leaves the record's saved tables as they stand.
    """
    recorder = Recorder(Run.from_settings(PipelineConfig()))
    recorder.run_after_node_execution(
        node_kwargs = {},
        node_name   = "looks",
        node_tags   = {},
        result      = {"dataframe_metadata": {"rows": 0}}
    )

    assert recorder.materializers == []


@mark.parametrize(
    "values, shown",
    [
        param([[214, 242], []],  ["214, 242", ""],  id="a list"),
        param(["left", None],    ["left", ""],      id="text with a gap"),
        param([None, Half.LEFT], ["", "left"],      id="a category with a gap"),
        param(
            [True, False, None],
            ["true", "false", ""],
            id = "a truth value with a gap"
        ),
        param([0.5, None],       [0.5, nan],        id="a number with a gap"),
        param(
            [datetime(2025, 3, 4, 1, 14, tzinfo=UTC)],
            ["2025-03-04T01:14:00.000000+00:00"],
            id = "an instant"
        ),
        param([timedelta(minutes=52)], ["PT52M"], id="a duration"),
        param([b"\xff", None],        ["ff", ""], id="bytes with a gap"),
        param([None, Decimal("2.5")],  ["", "2.5"], id="a decimal with a gap first"),
        param([2**70], ["1180591620717411303424"], id="an integer wider than 64 bits"),
        param(
            Series([[214, None], None], dtype=Array(Int64, 2)),
            ["214, ", ""],
            id = "an array holding a gap"
        ),
        param(
            [{"pass_number": 214, "seen": None}, None],
            ['{"pass_number":"214","seen":""}', ""],
            id = "a struct with a gap"
        )
    ]
)
def test_the_viewer_shows_each_kind_of_column_in_the_form_a_run_saves_it(
    shown    : list[object],
    tmp_path : Path,
    values   : list[object] | Series,
    viewed   : Callable[[Path], list[object]]
):
    """
    Asserts that Hamilton's viewer shows each column a saved table holds
    in the form `Legible` writes, a number as itself and every other kind
    as text, a list or an array as its items joined by commas, a struct as
    JSON, a gap as empty text, and the rest as `Legible.text` names.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(DataFrame({"column": values}))

    assert viewed(saved) == approx(shown, nan_ok=True)


@mark.parametrize(
    "holding",
    [
        param(col("column"),                                     id="bare"),
        param(concat_list("column", "column"),                   id="in a list"),
        param(concat_list("column", "column").list.to_array(2), id="in an array"),
        param(struct("column"),                                  id="in a struct"),
        param(
            struct(struct("column")),
            id = "in a struct in a struct"
        ),
        param(
            concat_list(struct("column"), struct("column")),
            id = "in a list of structs"
        ),
        param(
            struct(concat_list("column", "column")),
            id = "in a list in a struct"
        )
    ]
)
@mark.parametrize("kind, value", kinds())
def test_the_viewer_shows_every_kind_of_column_polars_declares_as_its_file_holds_it(
    holding  : Expr,
    kind     : DataType,
    tmp_path : Path,
    value    : object,
    viewed   : Callable[[Path], list[object]]
):
    """
    Asserts that Hamilton's viewer reads each kind of column polars
    declares, bare or held in a list, an array, or a struct, with a gap in
    its first row, showing every value as the table `Legible` saved holds it
    and a missing number as NaN.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(
        DataFrame({"column": Series([None, value], dtype=kind)}).select(holding)
    )

    assert viewed(saved) == approx(
        (
            read_parquet(saved)
            .with_columns(selectors.numeric().fill_null(nan))
            .to_series()
            .to_list()
        ),
        nan_ok = True
    )


@mark.parametrize("kind, value", kinds())
def test_a_run_saves_only_floats_and_integers_no_wider_than_64_bits_as_numbers(
    kind     : DataType,
    tmp_path : Path,
    value    : object
):
    """
    Asserts that `Legible` keeps the kind of each column of floats or of
    integers no wider than 64 bits in the table it saves, and writes every
    other kind as text.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(
        DataFrame({"column": Series([None, value], dtype=kind)})
    )

    assert read_parquet_schema(saved)["column"] == (
        kind
        if kind.is_float() or (kind.is_integer() and kind not in {Int128, UInt128})
        else String
    )


@mark.parametrize("table", built(recorded=True).saved)
def test_the_viewer_shows_every_table_a_run_saves(table: str, viewer: ModuleType):
    """
    Asserts that Hamilton's viewer reads each table a recorded run saves as
    the run's record names it, showing every column the saved file holds.
    """
    [run]    = viewer.runs
    [saved]  = [entry for entry in run.materialized if entry.source_nodes == [table]]
    shown, _ = viewer.artifact_components(saved)

    assert [column.field for column in shown.columns] == [
        "index",
        *read_parquet_schema(saved.path)
    ]
