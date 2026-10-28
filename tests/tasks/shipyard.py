"""
Pins that `shipyard:retire` asks before it runs, so a run with no terminal
to answer it deletes nothing on GitHub, and that the pre-push hook starts a
serve through `shipyard:start` and never fails the push.
"""

from common.tasks import Placer
from pytest       import Config, mark, param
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


@mark.parametrize("status", [param(0, id="a start"), param(1, id="a failure")])
def test_the_pre_push_hook_starts_a_serve_and_never_fails_the_push(
    placed       : Placer,
    pytestconfig : Config,
    status       : int
):
    """
    Asserts that the pre-push hook runs `shipyard:start` through mise with
    its extra output left out, and exits 0 whatever that run exits with, so
    a push never waits on it or fails for it.
    """
    called = placed(f'echo "$@" >> "$(dirname "$0")/called"\nexit {status}\n', "mise")

    ran = run(
        [
            pytestconfig.rootpath / ".githooks/pre-push",
            "origin", "git@github.com:nucapstone/tidemark.git"
        ],
        capture_output = True,
        encoding       = "utf-8",
        stdin          = DEVNULL
    )

    assert (ran.returncode, (called / "called").read_text(encoding="utf-8")) == (
        0, "run --quiet shipyard:start\n"
    )
