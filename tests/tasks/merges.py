"""
Pins what the `repo:merges` task reports of a commit beside each open
pull request, running it out of `.mise/tasks/repo/merges` as a `Command`
in a clone of a scratch origin that holds each pull request's head under
`refs/pull/`, behind a stand-in for `gh` that answers the read of the open
pull requests.
"""

from common.hooks import Command, ROOT
from common.tasks import IDENTITY, Placer
from dataclasses  import dataclass
from pathlib      import Path
from pytest       import MonkeyPatch, fixture, mark
from shlex        import join
from subprocess   import check_output

pytestmark = mark.reads()


@dataclass(frozen=True)
class Origin:
    """
    A scratch origin on a base commit, whose `root` holds a working copy
    that writes each commit and the clone the task runs in.
    """

    root: Path

    @property
    def clone(self) -> Path:
        """
        Names the clone of the origin the task runs in.
        """
        return self.root / "clone"

    @property
    def work(self) -> Path:
        """
        Names the working copy that writes each commit.
        """
        return self.root / "work"

    def committed(self, cwd: Path, name: str, text: str) -> str:
        """
        Writes `text` to the file `name` in `cwd` on a new commit.

        Returns:
            The commit's hash.
        """
        (cwd / name).write_text(text, encoding="utf-8")
        self.git(cwd, "add", name)
        self.git(cwd, *IDENTITY, "commit", "--message", name, "--quiet")

        return self.git(cwd, "rev-parse", "HEAD")

    @staticmethod
    def git(cwd: Path, *args: str) -> str:
        """
        Runs `git` in `cwd` and returns what it prints, stripped.
        """
        return check_output(["git", *args], cwd=cwd, text=True).strip()

    def pull(self, name: str, number: int) -> str:
        """
        Pushes a commit changing the file `name` on top of the base as the
        head of the pull request `number`, and returns the line `gh` prints
        for it.
        """
        head = self.committed(self.work, name, "theirs\n")
        self.git(
            self.work,
            "push",
            "--quiet",
            "origin",
            f"{head}:refs/pull/{number}/head"
        )
        self.git(self.work, "reset", "--hard", "--quiet", "HEAD~1")

        return f"{number} {number}/branch {head}"


def answering(placed: Placer, *lines: str):
    """
    Places a stand-in for `gh` printing each of `lines`.
    """
    placed(f"printf '%s\\n' {join(lines)}\n", "gh")


@fixture
def origin(tmp_path: Path) -> Origin:
    """
    Lays out the origin on a base commit holding two files, with a working
    copy on that commit and a clone on a commit of its own changing the
    first file.
    """
    made = Origin(tmp_path)
    made.git(tmp_path, "init", "--bare", "--quiet", "origin.git")
    made.git(tmp_path, "clone", "--quiet", "origin.git", "work")
    made.committed(made.work, "first", "base\n")
    made.committed(made.work, "second", "base\n")
    made.git(made.work, "push", "--quiet", "origin", "HEAD:refs/heads/main")
    made.git(tmp_path, "clone", "--branch", "main", "--quiet", "origin.git", "clone")
    made.committed(made.clone, "first", "ours\n")

    return made


@fixture
def task(monkeypatch: MonkeyPatch) -> Command:
    """
    Reads the task out of its file, naming `HEAD` the way its argument
    defaults.
    """
    monkeypatch.setenv("usage_commit", "HEAD")

    return Command.read(ROOT / ".mise/tasks/repo/merges")


def test_a_commit_the_clone_does_not_hold_fails_the_task(
    monkeypatch : MonkeyPatch,
    origin      : Origin,
    placed      : Placer,
    task        : Command
):
    """
    Asserts that an argument naming no commit fails before `gh` is read.
    """
    monkeypatch.setenv("usage_commit", "absent")
    placed("exit 9\n", "gh")

    assert task.ran(origin.clone).returncode == 128


def test_a_failed_read_of_the_pull_requests_fails_the_task(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that `gh` failing fails the task, so no run reads as finding
    nothing.
    """
    placed("exit 4\n", "gh")

    assert task.ran(origin.clone).returncode == 4


def test_a_head_the_clone_holds_reads_without_a_fetch(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that a second run reads the head the first run fetched, with the
    origin out of reach.
    """
    answering(placed, origin.pull("second", 7))
    task.ran(origin.clone)
    origin.git(origin.clone, "remote", "set-url", "origin", "/nowhere")

    assert task.ran(origin.clone).stdout == "#7 7/branch merges cleanly\n"


def test_a_head_the_origin_cannot_supply_fails_the_task(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that a head neither the clone nor the origin holds fails the
    task, with no line reporting on it.
    """
    answering(placed, f"8 8/branch {'0' * 40}")
    ran = task.ran(origin.clone)

    assert (ran.returncode != 0, ran.stdout) == (True, "")


def test_a_merge_git_refuses_fails_the_task(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that a head sharing no history with the commit exits on the
    status `git` gives, rather than reading as a conflict.
    """
    origin.git(origin.work, "checkout", "--orphan", "other", "--quiet")
    head = origin.committed(origin.work, "third", "other\n")
    origin.git(origin.work, "push", "--quiet", "origin", f"{head}:refs/pull/9/head")
    answering(placed, f"9 9/branch {head}")
    ran = task.ran(origin.clone)

    assert (ran.returncode, ran.stdout) == (128, "")


def test_each_pull_request_reports_how_the_commit_merges_with_it(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts one line per pull request, naming a clean merge and each
    conflicted path, where the clone fetches each head it does not yet hold
    and moves no ref of its own.
    """
    answering(placed, origin.pull("second", 7), origin.pull("first", 8))
    heads = origin.git(origin.clone, "show-ref")

    ran = task.ran(origin.clone)

    assert (ran.returncode, ran.stdout, origin.git(origin.clone, "show-ref")) == (
        0, "#7 7/branch merges cleanly\n#8 8/branch conflicts in first\n", heads
    )


def test_every_conflicted_path_shares_the_pull_request_line(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that a pull request conflicting in two paths names both on its
    line.
    """
    origin.committed(origin.clone, "second", "ours\n")
    origin.committed(origin.work, "first", "theirs\n")
    answering(placed, origin.pull("second", 9))

    assert task.ran(origin.clone).stdout == "#9 9/branch conflicts in first second\n"


def test_every_open_pull_request_is_listed(
    origin : Origin,
    placed : Placer,
    task   : Command
):
    """
    Asserts that the task asks `gh` for up to 1000 open pull requests, since
    its default stops at 30.
    """
    placed('case "$*" in *"--limit 1000"*"--state open"*) ;; *) exit 9 ;; esac\n', "gh")
    ran = task.ran(origin.clone)

    assert (ran.returncode, ran.stdout) == (0, "No pull request is open.\n")


def test_no_open_pull_request_says_so(origin: Origin, placed: Placer, task: Command):
    """
    Asserts the line a run with nothing to merge prints, exiting zero.
    """
    placed("true\n", "gh")
    ran = task.ran(origin.clone)

    assert (ran.returncode, ran.stdout) == (0, "No pull request is open.\n")


def test_the_named_commit_is_the_one_merged(
    monkeypatch : MonkeyPatch,
    origin      : Origin,
    placed      : Placer,
    task        : Command
):
    """
    Asserts that the task merges the commit its argument names rather than
    the clone's own `HEAD`, where the base merges cleanly with every pull
    request.
    """
    monkeypatch.setenv("usage_commit", "HEAD~1")
    answering(placed, origin.pull("first", 8))

    assert task.ran(origin.clone).stdout == "#8 8/branch merges cleanly\n"
