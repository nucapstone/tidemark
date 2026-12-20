"""
Pins the commands the bump task runs, running it through `mise run`, which
reads its `--major` and `--patch` flags against the task's usage spec,
behind stand-ins for `uv` and `git` that print each call they receive, so no
case moves the checkout's version. The commands are compared against a plain
snapshot under `fixtures/bump/`, so a change to what the task runs reads as
a diff.
"""

from common.repo      import ROOT
from common.tasks     import Placer
from pytest           import mark, param
from subprocess       import run
from syrupy.assertion import SnapshotAssertion

pytestmark = mark.reads(".mise")


@mark.parametrize(
    "words, status",
    [
        param([], 0, id="written"),
        param([], 1, id="refused"),
        param(["--major"], 0, id="major"),
        param(["--patch"], 0, id="patch"),
        param(["--patch", "--major"], 0, id="later-flag"),
        param(["--release"], 0, id="release")
    ]
)
def test_the_bump_runs_the_commands_its_snapshot_holds(
    placed   : Placer,
    snapshot : SnapshotAssertion,
    status   : int,
    words    : list[str]
):
    """
    Asserts that the bump runs exactly the commands its snapshot holds, one
    per line, and exits with the status of the version write, so a write
    `uv` refuses stops the task before the diff. The snapshots pin the
    write of the next minor version with `--no-locked`, which lets `uv.lock`
    change, the write of the next major or patch version in its place under
    `--major` or `--patch`, the later of the two flags where both are given,
    and the diff of the two files it writes.
    """
    placed(f'echo "${{0##*/}} $*"\nexit {status}\n', "git", "uv")

    bumped = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "repo:bump", *words],
        capture_output = True,
        cwd            = ROOT,
        text           = True
    )

    assert (bumped.returncode, bumped.stdout) == (status, snapshot)
