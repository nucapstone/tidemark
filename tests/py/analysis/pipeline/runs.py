"""
Pins what each run records, covering the revision read from a clone, what
marks that revision dirty, the output a revision refuses, where the recorder
files a run, how the record it stores reads back as the run it holds, which
saved tables the record names, which columns of a saved table stay numbers,
and how Hamilton's viewer reads each table the run saves.
"""

from collections.abc import Callable
from common.clones   import RecordedRun
from common.columns  import holdings, kinds
from common.graphs   import built
from datetime        import UTC, datetime, timedelta
from decimal         import Decimal
from hamilton.plugins.h_experiments.data_model import NodeMaterializer
from hashlib    import sha256
from importlib  import import_module
from math       import nan
from pathlib    import Path
from polars     import Array, DataFrame, Expr, Int128, Int64, Map, Series, String, UInt128, read_parquet
from polars     import read_parquet_schema, selectors
from pydantic   import ValidationError
from pytest     import MonkeyPatch, approx, fixture, mark, param, raises
from subprocess import CalledProcessError, check_output
from types      import ModuleType

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.analysis.pipeline.runs   import Legible, Recorder, Revision, Run
from tidemark.sources.storage.store    import Store
from tidemark.sources.swot.frames      import Half

pytestmark = [mark.reads("src/tidemark"), mark.usefixtures("shelved")]

# The tide and measured tables, which the recorded run leaves without a row
UNFIT       = {"constituents", "gaps", "modeled", "outages", "references", "shortened"}
UNHEADED    = {"heads"}
UNMEASURED  = {"departures", "jumps", "spreads"}
UNNETWORKED = {"baseline", "curves", "fits", "folds"}
UNPAIRED    = {"hourly"}
UNWARMED    = {"correction", "sensitivity", "sizes"}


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


@mark.parametrize("table", sorted(UNMEASURED))
def test_the_recorded_run_measures_no_departure_at_two_passes(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's two passes over one gauge, fewer than
    the `min_passes` a departure rests on, leave each measured table without
    a row, which the recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


@mark.parametrize("table", sorted(UNFIT))
def test_the_recorded_run_fits_no_tide_over_two_days(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's gauge, whose readings span less than
    the spring-neap cycle a tide fit reads, leaves each tide table without a
    row, which the recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


@mark.parametrize("table", sorted(UNNETWORKED))
def test_the_recorded_run_fits_no_network_from_one_gauge(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's one gauge, with no gauge at another
    place for the network fit to hold out, leaves each network table without
    a row, which the recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


@mark.parametrize("table", sorted(UNHEADED))
def test_the_recorded_run_reads_no_head_at_a_gauge_the_setting_leaves_out(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's one gauge, which `PipelineConfig.heads`
    names no head for, leaves the heads table without a row, which the
    recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


@mark.parametrize("table", sorted(UNPAIRED))
def test_the_recorded_run_sets_no_gauge_beside_a_neighbor(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's one gauge, which no entry of
    `neighbors.toml` sets beside a neighbor, leaves the hourly table without
    a row, which the recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


@mark.parametrize("table", sorted(UNWARMED))
def test_the_recorded_run_fits_no_air_temperature_away_from_machias(
    table        : str,
    recorded_run : RecordedRun
):
    """
    Asserts that the recorded run's one gauge, which is neither Machias
    series, leaves each air temperature table without a row, which the
    recorder leaves out of the run's record.
    """
    assert recorded_run.results[table].height == 0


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
        ),
        param(
            Series([{"left": 214, "right": None}, None], dtype=Map(String, Int64)),
            ['{"key":"left","value":"214"}, {"key":"right","value":""}', ""],
            id = "a map with a gap"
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
    as text, a list or an array as its items joined by commas, a map as
    its entries, a struct as JSON, a gap as empty text, and the rest as
    `Legible.text` names.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(DataFrame({"column": values}))

    assert viewed(saved) == approx(shown, nan_ok=True)


@mark.parametrize("holding", holdings())
@mark.parametrize("column", kinds())
def test_the_viewer_shows_every_kind_of_column_polars_declares_as_its_file_holds_it(
    column   : Series,
    holding  : Expr,
    tmp_path : Path,
    viewed   : Callable[[Path], list[object]]
):
    """
    Asserts that Hamilton's viewer reads each kind of column polars
    declares, bare or held in a list, an array, a map, or a struct, with a
    gap in its first row, showing every value as the table `Legible` saved
    holds it and a missing number as NaN.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(column.to_frame().select(holding))

    assert viewed(saved) == approx(
        (
            read_parquet(saved)
            .with_columns(selectors.numeric().fill_null(nan))
            .to_series()
            .to_list()
        ),
        nan_ok = True
    )


@mark.parametrize("column", kinds())
def test_a_run_saves_only_floats_and_integers_no_wider_than_64_bits_as_numbers(
    column   : Series,
    tmp_path : Path
):
    """
    Asserts that `Legible` keeps the kind of each column of floats or of
    integers no wider than 64 bits in the table it saves, and writes every
    other kind as text.
    """
    saved = tmp_path / "saved.parquet"
    kind  = column.dtype
    Legible(file=saved).save_data(column.to_frame())

    assert read_parquet_schema(saved)["column"] == (
        kind
        if kind.is_float() or (kind.is_integer() and kind not in {Int128, UInt128})
        else String
    )


@mark.parametrize(
    "table",
    sorted(
        set(built(recorded=True).saved) & set(built().defaults)
        - UNFIT - UNHEADED - UNMEASURED - UNNETWORKED - UNPAIRED - UNWARMED
    )
)
def test_the_viewer_shows_every_table_a_run_saves(table: str, viewer: ModuleType):
    """
    Asserts that Hamilton's viewer reads each table a recorded run naming no
    step saves as the run's record names it, showing every column the saved
    file holds.
    """
    [run]    = viewer.runs
    [saved]  = [entry for entry in run.materialized if entry.source_nodes == [table]]
    shown, _ = viewer.artifact_components(saved)

    assert [column.field for column in shown.columns] == [
        "index",
        *read_parquet_schema(saved.path)
    ]


@mark.usefixtures("clone")
def test_recorder_leaves_the_working_directory_and_failed_saves_alone():
    """
    No hook changes the process directory or reads the result of a failed
    saver.
    """
    recorder = Recorder(Run.from_settings(PipelineConfig()))
    before   = Path.cwd()
    tags     = {"hamilton.data_saver": True}
    recorder.run_before_node_execution(node_tags=tags)
    assert Path.cwd() == before
    recorder.run_after_node_execution(
        node_kwargs = {},
        node_tags   = tags,
        result      = None,
        error       = OSError(),
        success     = False
    )
    assert recorder.materializers == []
    assert Path.cwd() == before
