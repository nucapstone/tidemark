"""
Pins what each run records, covering the revision read from a clone, what
marks that revision dirty, the output a revision refuses, where the recorder
files a run, how the record it stores reads back as the run it holds, and
how Hamilton's viewer reads each table the run saves.
"""

from common.clones   import cloned
from common.granules import revisit
from common.graphs   import built
from datetime        import UTC, datetime
from hamilton.plugins.h_experiments.data_model import NodeMaterializer
from hashlib    import sha256
from importlib  import import_module
from math       import nan
from pathlib    import Path
from polars     import DataFrame, read_parquet_schema
from pydantic   import ValidationError
from pytest     import Config, MonkeyPatch, TempPathFactory, approx, fixture, mark, param, raises
from subprocess import CalledProcessError, check_output
from types      import ModuleType

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.pipeline.runs   import Legible, Recorder, Revision, Run
from tidemark.storage.store   import Store
from tidemark.swot.frames     import Half


@fixture(scope="module")
def viewer(pytestconfig: Config, tmp_path_factory: TempPathFactory) -> ModuleType:
    """
    Records one run of the steps the package ships in a clone of its own,
    holding one pass over the Bar Harbor gauge in two cycles, and imports
    the server behind Hamilton's viewer over that run.

    The server reads every run recorded under the directory
    `HAMILTON_EXPERIMENTS_PATH` names as it is imported, so the variable
    names the clone's `data/runs/` until then.
    """
    root = tmp_path_factory.mktemp("repository")
    cloned(root, pytestconfig.rootpath / ".gitignore")

    with MonkeyPatch.context() as patch:
        patch.setattr(Store, "repository", classmethod(lambda cls: root))
        revisit()
        Graph.over(recorded=True).compute()
        patch.setenv("HAMILTON_EXPERIMENTS_PATH", str(Store().runs))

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
            ["2025-03-04 01:14:00.000000+00:00"],
            id = "an instant"
        )
    ]
)
def test_the_viewer_shows_each_kind_of_column_as_a_run_saves_it(
    shown    : list[object],
    tmp_path : Path,
    values   : list[object],
    viewer   : ModuleType
):
    """
    Asserts that Hamilton's viewer reads each kind of column a saved table
    holds, a number as itself and every other column as the text `Legible`
    writes, a list as its items joined by commas and a gap as empty text.
    """
    saved = tmp_path / "saved.parquet"
    Legible(file=saved).save_data(DataFrame({"column": values}))
    table, _ = viewer.artifact_components(
        NodeMaterializer(
            data_saver   = Legible.__name__,
            path         = str(saved),
            sink         = Legible.name(),
            source_nodes = ["column"]
        )
    )

    assert [row.column for row in table.data] == approx(shown, nan_ok=True)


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
