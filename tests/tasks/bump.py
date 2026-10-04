"""
Pins what the bump task writes into `CITATION.cff` and which commands it
runs, loading it over a scratch citation with every `uv` and `gh` command
answered by `pytest-subprocess`. The commands are compared against a plain
snapshot under `fixtures/bump/`, so a change to what the task runs reads as
a diff.
"""

from collections.abc   import Callable
from common.tasks      import TaskLoader
from json              import dumps
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark, raises
from pytest_subprocess import FakeProcess
from shlex             import join
from subprocess        import CalledProcessError
from syrupy.assertion  import SnapshotAssertion
from types             import ModuleType

type BumpLoader = Callable[[str], ModuleType]


@fixture
def bump(
    fp          : FakeProcess,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> BumpLoader:
    """
    Writes a scratch `CITATION.cff` at version `0.2.0` and enters its
    directory, with every `uv` and `gh` command the task runs answered by
    `fp`. The dry run answers with `0.3.0`, and the version write answers
    with success.

    Returns:
        A loader taking the text the milestone listing answers with, which
        imports the bump task against those answers.
    """
    (tmp_path / "CITATION.cff").write_text(
        'cff-version     : 1.2.0\ndate-released   : "2026-10-01"\n'
        "references:\n  - title   : Tidemark\n    version : 0.1.0\n"
        "title           : Tidemark\nversion         : 0.2.0\n",
        encoding = "utf-8"
    )
    monkeypatch.chdir(tmp_path)

    def load(due_on: str) -> ModuleType:
        """
        Registers the stdout each command returns, then imports the task
        from the worktree root.
        """
        fp.register(
            ["uv", "version", "--bump", "minor", "--dry-run", fp.any()],
            stdout = dumps({"package_name": "tidemark", "version": "0.3.0"})
        )
        fp.register(["gh", "api", fp.any()], stdout=due_on)
        fp.register(["uv", "version", "0.3.0", "--no-locked"])
        return load_task(".mise/tasks/repo/bump.py")

    return load


@mark.parametrize(
    "returncode, failure, match",
    [
        (0, SystemExit, "No open milestone named 0.3 has a due date"),
        (1, CalledProcessError, None)
    ],
    ids = ["no-milestone", "failed-read"]
)
def test_a_bump_that_reads_no_due_date_leaves_every_file_as_it_was(
    bump       : BumpLoader,
    failure    : type[BaseException],
    fp         : FakeProcess,
    match      : str | None,
    returncode : int,
    tmp_path   : Path
):
    """
    Asserts that a bump writes neither the citation nor the manifest when
    it reads no due date. Where the listing holds no open milestone of that
    name with a due date, the task exits naming the milestone, and where
    `gh` fails to read the listing, its error is raised. Each answer is
    registered before the loader's, so it is the first one the task reads.
    """
    fp.register(["gh", "api", fp.any()], returncode=returncode)
    cited = (tmp_path / "CITATION.cff").read_text(encoding="utf-8")

    with raises(failure, match=match):
        bump("").Release.next().apply()

    assert (tmp_path / "CITATION.cff").read_text(encoding="utf-8") == cited
    assert fp.call_count(["uv", "version", "0.3.0", "--no-locked"]) == 0


@mark.parametrize("line", ["date-released", "version"])
def test_a_citation_missing_a_line_the_bump_rewrites_leaves_every_file_as_it_was(
    bump     : BumpLoader,
    fp       : FakeProcess,
    line     : str,
    tmp_path : Path
):
    """
    Asserts that a citation without its top-level `date-released` or
    `version` line stops the bump before the citation or the manifest
    is written, naming `CITATION.cff`. The indented `version` under
    `references` stays in place, so the case without the top-level one also
    shows that an indented line is never taken for it.
    """
    path  = tmp_path / "CITATION.cff"
    cited = "".join(
        row for row in path.read_text(encoding="utf-8").splitlines(keepends=True)
        if not row.startswith(line)
    )
    path.write_text(cited, encoding="utf-8")

    with raises(SystemExit, match="CITATION.cff must hold"):
        bump("2026-10-08T00:00:00Z\n").Release.next().apply()

    assert path.read_text(encoding="utf-8") == cited
    assert fp.call_count(["uv", "version", "0.3.0", "--no-locked"]) == 0


def test_a_failed_version_write_leaves_the_citation_on_the_new_version(
    bump     : BumpLoader,
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that the citation takes the new version before the manifest
    does, so a failed version write leaves the citation where a rerun writes
    it again. The failing answer is registered before the loader's, so it is
    the first one the task reads.
    """
    fp.register(["uv", "version", "0.3.0", "--no-locked"], returncode=1)

    with raises(CalledProcessError):
        bump("2026-10-08T00:00:00Z\n").Release.next().apply()

    assert "version         : 0.3.0\n" in (tmp_path / "CITATION.cff").read_text(
        encoding = "utf-8"
    )


def test_the_bump_runs_the_commands_its_snapshot_holds(
    bump     : BumpLoader,
    fp       : FakeProcess,
    snapshot : SnapshotAssertion
):
    """
    Asserts that the bump runs exactly the commands its snapshot holds, one
    per line. The snapshot pins the dry run naming the next minor version,
    the read of that release's milestone, and the write of that version into
    the manifest with `--no-locked`, which lets `uv.lock` change.
    """
    bump("2026-10-08T00:00:00Z\n").Release.next().apply()

    assert "".join(f"{join(command)}\n" for command in fp.calls) == snapshot


def test_the_citation_takes_the_version_and_the_day_its_release_ships(
    bump     : BumpLoader,
    tmp_path : Path
):
    """
    Asserts that the citation takes the version the dry run named beside the
    due date of the milestone named for its line, with every other line left
    as it stood.
    """
    bump("2026-10-08T00:00:00Z\n").Release.next().apply()

    assert (tmp_path / "CITATION.cff").read_text(encoding="utf-8") == (
        'cff-version     : 1.2.0\ndate-released   : "2026-10-08"\n'
        "references:\n  - title   : Tidemark\n    version : 0.1.0\n"
        "title           : Tidemark\nversion         : 0.3.0\n"
    )
