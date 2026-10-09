"""
Pins the commands the bump task runs, behind stand-ins for `uv` and `git`
that print each call they receive, so no case moves the checkout's version.
The commands are compared against a plain snapshot under `fixtures/bump/`,
so a change to what the task runs reads as a diff.
"""

from common.hooks     import Command, ROOT
from common.tasks     import Placer
from pathlib          import Path
from pytest           import mark, param
from syrupy.assertion import SnapshotAssertion


@mark.parametrize("status", [param(0, id="written"), param(1, id="refused")])
def test_the_bump_runs_the_commands_its_snapshot_holds(
    placed   : Placer,
    snapshot : SnapshotAssertion,
    status   : int,
    tmp_path : Path
):
    """
    Asserts that the bump runs exactly the commands its snapshot holds, one
    per line, and exits with the status of the version write, so a write
    `uv` refuses stops the task before the diff. The snapshots pin the
    write of the next minor version with `--no-locked`, which lets `uv.lock`
    change, and the diff of the two files it writes.
    """
    placed(f'echo "${{0##*/}} $*"\nexit {status}\n', "git", "uv")
    bumped = Command.read(ROOT / ".mise/tasks/repo/bump").ran(tmp_path)

    assert (bumped.returncode, bumped.stdout) == (status, snapshot)
