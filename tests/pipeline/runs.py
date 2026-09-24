"""
Pins what each run records, covering the revision read from a clone, what
marks that revision dirty, the output a revision refuses, where the recorder
files a run, and how the record it stores reads back as the run it holds.
"""

from hashlib    import sha256
from pydantic   import ValidationError
from pytest     import mark, param, raises
from subprocess import CalledProcessError, check_output

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.runs   import Recorder, Revision, Run
from tidemark.storage.cache   import Store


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


def test_the_record_reads_back_as_the_run_it_holds(clone: Store):
    """
    Asserts that what the recorder stores in place of Hamilton's
    configuration reads back as the run it was given, leaving out the
    setting derived from the others.
    """
    held     = Run.from_settings(PipelineConfig(radius_m=99))
    recorder = Recorder(held)
    recorder.run_after_graph_construction(config={}, graph=None)

    assert "search" not in recorder.config["settings"]
    assert Run.model_validate(recorder.config) == held


def test_the_recorder_files_each_run_in_the_tidemark_experiment(clone: Store):
    """
    Asserts that a recorder opens the directory of its own run beneath the
    `tidemark` experiment under `data/runs/`.
    """
    recorder = Recorder(Run.from_settings(PipelineConfig()))

    assert recorder.run_directory.parent == clone.runs / Recorder.experiment
    assert recorder.run_directory.is_dir()
