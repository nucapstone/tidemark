"""
Pins that `shipyard:retire` asks before it runs, so a run with no terminal
to answer it deletes nothing on GitHub.
"""

from common.tasks import Placer
from pytest       import mark
from subprocess   import DEVNULL, run


@mark.usefixtures("audited")
def test_retiring_asks_before_it_runs(placed: Placer):
    """
    Asserts that mise refuses to run the task where no terminal can answer
    its confirm prompt, before the script reaches `gh`.
    """
    called = placed('echo "$@" >> "$(dirname "$0")/called"\n', "gh")

    ran = run(
        ["mise", "run", "shipyard:retire"],
        capture_output = True,
        encoding       = "utf-8",
        stdin          = DEVNULL
    )

    assert (ran.returncode != 0, "requires confirmation" in ran.stderr) == (True, True)
    assert not (called / "called").exists()
