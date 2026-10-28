"""
Pins that `shipyard:retire` asks before it runs, so a run with no
terminal to answer it deletes nothing on GitHub, that the pre-push hook
starts a serve through `shipyard:start` and never fails the push, that
`shipyard:serve` exits naming why the shipyard refused to serve, and that
`shipyard:stop` exits with the status of the command it runs.
"""

from common.tasks import Placer
from pytest       import Config, MonkeyPatch, mark, param, raises
from runpy        import run_path
from subprocess   import DEVNULL, run

from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Shipyard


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


@mark.parametrize(
    "refused",
    [
        param(Unready("The machine lacks podman."), id="a refusal"),
        param(
            ExceptionGroup(
                "unhandled errors in a TaskGroup",
                [Unready("The machine lacks podman.")]
            ),
            id = "a refusal from inside the serve's task group"
        )
    ]
)
def test_serving_exits_naming_why_the_shipyard_refused(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    refused      : Exception
):
    """
    Asserts that `shipyard:serve` exits naming why the shipyard refused to
    serve, whether the refusal reaches the task alone or inside the group
    the task group of the serve's loop raises.
    """

    def read(cls: type[Shipyard]) -> Shipyard:
        """
        Refuses as a shipyard not ready to serve refuses.
        """
        raise refused

    monkeypatch.setattr(Shipyard, "read", classmethod(read))

    with raises(SystemExit) as exited:
        run_path(
            str(pytestconfig.rootpath / ".mise/tasks/shipyard/serve.py"),
            run_name = "__main__"
        )
    assert exited.value.code == "The machine lacks podman."


@mark.parametrize("status", [param(0, id="a removal"), param(3, id="a failed removal")])
def test_stopping_runs_the_command_given_and_exits_with_its_status(
    capsys       : CaptureFixture,
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    status       : int
):
    """
    Asserts that `shipyard:stop` runs the command given after it, here where
    no serve serves, and exits with that command's status.
    """
    command = ["git", "-C", "/bare", "worktree", "remove", "../worktrees/12-gone"]
    fp.register(command, returncode=status)
    monkeypatch.setattr("sys.argv", ["stop.py", *command])

    with raises(SystemExit) as exited:
        run_path(
            str(pytestconfig.rootpath / ".mise/tasks/shipyard/stop.py"),
            run_name = "__main__"
        )
    assert (exited.value.code, list(fp.calls), capsys.readouterr().out) == (
        status,
        [command],
        "No shipyard:serve serves on this machine.\n"
    )
