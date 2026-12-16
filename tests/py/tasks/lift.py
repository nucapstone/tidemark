"""
Pins what the lift task prints, tries, and writes for each flag it takes,
loading the task with the lifts it reads posed in memory and the trial and
the write each replaced by a stand-in recording how it was called, so no
case reaches a registry or changes a file.
"""

from common.tasks     import TaskLoader
from datetime         import UTC, datetime, timedelta
from pathlib          import Path
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark, param
from syrupy.assertion import SnapshotAssertion
from time_machine     import TimeMachineFixture
from types            import ModuleType

from tidemark.tooling.repo.lifts import Attempt, Lift, Lifts, Packages, Tools, Trial, Waiting

CYCLOPTS = Lift(
    current = "4.25.2",
    home    = "uv.lock",
    name    = "cyclopts",
    newest  = "5.1.1"
)
PYTHON = Lift(
    current = "3.14.6",
    home    = ".mise/config.toml",
    name    = "python",
    newest  = "3.14.8"
)


@fixture
def lifted(load_task: TaskLoader, monkeypatch: MonkeyPatch) -> tuple[ModuleType, list]:
    """
    Loads the lift task with `Lifts.read` posing the cyclopts and python
    lifts, and with the trial and the write recording each call into the
    list returned beside the task, the trial passing where no pin is held
    back.

    Returns:
        The task, beside the list of `(step, argument)` pairs each stand-in
        records, the write's argument holding its root beside the name of
        each pin it writes.
    """
    called = []
    monkeypatch.setattr(
        Lifts,
        "read",
        classmethod(
            lambda cls: cls(found=(Packages(lifts=(CYCLOPTS,)), Tools(lifts=(PYTHON,))))
        )
    )

    def tried(self: Lifts, logs: Path) -> Trial:
        """
        Records the trial, passing it where the lift holds back no pin.
        """
        called.append(("tried", logs))
        return Trial(
            attempts = (Attempt(held=None, log=logs, passed=len(self.lifts) == 1),)
        )

    monkeypatch.setattr(Lifts, "tried", tried)
    monkeypatch.setattr(
        Lifts,
        "write",
        lambda self, root: called.append(
            ("write", (root, tuple(lift.name for lift in self.lifts)))
        )
    )

    return load_task(".mise/tasks/lock/lift.py"), called


@mark.parametrize(
    "flags, status, steps, written",
    [
        param({}, 0, [], (), id="no flag"),
        param({"write": True}, 0, ["write"], ("cyclopts", "python"), id="write"),
        param({"trial": True}, 1, ["tried"], (), id="a failing trial"),
        param(
            {"trial": True, "hold": ("python",)},
            0,
            ["tried"],
            (),
            id = "a passing trial alone"
        ),
        param(
            {"trial": True, "write": True},
            1,
            ["tried"],
            (),
            id = "a failing trial and write"
        ),
        param(
            {"trial": True, "write": True, "hold": ("python",)},
            0,
            ["tried", "write"],
            ("cyclopts",),
            id = "a passing trial and write"
        )
    ]
)
def test_the_task_tries_or_writes_the_lift_each_flag_names(
    flags   : dict,
    lifted  : tuple[ModuleType, list],
    status  : int,
    steps   : list[str],
    written : tuple[str, ...]
):
    """
    Asserts that the task tries the lift under `--try`, writes it under
    `--write` into the checkout it runs in, leaving each held pin out of the
    write, writes nothing after a failing trial, and exits with the trial's
    status.
    """
    task, called = lifted

    assert task.main(**flags) == status
    assert [step for step, _ in called] == steps
    assert dict(called).get("write", (Path.cwd(), ())) == (Path.cwd(), written)


def test_a_hold_naming_no_pin_in_the_table_stops_the_task(
    capsys : CaptureFixture[str],
    lifted : tuple[ModuleType, list]
):
    """
    Asserts that a `--hold` naming a pin the table does not list exits 2,
    naming the pin, before the task tries or writes the lift.
    """
    assert lifted[0].main(hold=("cyclops",), trial=True, write=True) == 2
    assert lifted[1] == []
    assert capsys.readouterr().err == "The table names no pin cyclops to hold.\n"


@mark.parametrize(
    "posed, hold",
    [
        param(
            Lifts(found=(Packages(lifts=(CYCLOPTS,)),)),
            ("cyclopts",),
            id = "held"
        ),
        param(Lifts(found=()), (), id="current")
    ]
)
def test_the_task_prints_the_table_or_says_every_pin_is_current(
    capsys      : CaptureFixture[str],
    hold        : tuple[str, ...],
    lifted      : tuple[ModuleType, list],
    monkeypatch : MonkeyPatch,
    posed       : Lifts,
    snapshot    : SnapshotAssertion
):
    """
    Asserts that the task prints the table naming each lift, a pin it holds
    back among them, and says every pin stands at its newest release where
    none trails it.
    """
    monkeypatch.setattr(Lifts, "read", classmethod(lambda cls: posed))

    lifted[0].main(hold=hold)

    assert capsys.readouterr().out == snapshot


@mark.parametrize(
    "hold, hint",
    [
        param((), True, id="a lift moving the interpreter"),
        param(("python",), False, id="a lift holding the interpreter back")
    ]
)
def test_the_write_names_the_rebuild_a_moved_interpreter_needs(
    capsys : CaptureFixture[str],
    hint   : bool,
    hold   : tuple[str, ...],
    lifted : tuple[ModuleType, list]
):
    """
    Asserts that a write moving the `python` pin prints the hint the
    `venv` check in `mise doctor project` gives, since `.venv` stays on the
    interpreter it was built on, and that one holding it back prints none.
    """
    lifted[0].main(hold=hold, write=True)

    assert ("mise x -- uv venv --clear" in capsys.readouterr().out) is hint


def test_a_newer_waiting_release_leaves_the_eligible_lift_and_holds_in_place(
    capsys      : CaptureFixture[str],
    lifted      : tuple[ModuleType, list],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the task prints both tables before applying the holds and
    writes only the eligible release.
    """
    later = Waiting(
        eligible=None, pin=CYCLOPTS.model_copy(update={"newest": "5.1.2"})
    )
    monkeypatch.setattr(
        Lifts,
        "read",
        classmethod(
            lambda cls: cls(
                found = (
                    Packages(lifts=(CYCLOPTS,), waiting=(later,)),
                    Tools(lifts=(PYTHON,))
                )
            )
        )
    )

    assert lifted[0].main(hold=("python",), trial=True, write=True) == 0
    out = capsys.readouterr().out
    assert "\n\n Pin " in out
    assert all(
        cell in out
        for cell in ("Days", "Clears", "python", "5.1.1", "5.1.2", "unknown")
    )
    assert lifted[1] == [
        ("tried", Path(".cache/lift")),
        ("write", (Path.cwd(), ("cyclopts",)))
    ]


def test_waiting_alone_reports_once_without_a_trial_or_write(
    capsys       : CaptureFixture[str],
    lifted       : tuple[ModuleType, list],
    monkeypatch  : MonkeyPatch,
    time_machine : TimeMachineFixture
):
    """
    Asserts that the only newer release waits in its own table and never
    reaches a trial or write while it waits.
    """
    now = datetime(2026, 10, 6, 12, tzinfo=UTC)
    time_machine.move_to(now, tick=False)
    release = Waiting.for_pin(
        CYCLOPTS.model_copy(update={"released": now - timedelta(days=1)}),
        timedelta(days=3)
    )
    monkeypatch.setattr(
        Lifts,
        "read",
        classmethod(
            lambda cls: cls(found=(Packages(lifts=(), waiting=(release, release)),))
        )
    )

    assert lifted[0].main(trial=True, write=True) == 0
    out = capsys.readouterr().out
    assert "Every pin" not in out
    assert "Eligible (UTC)" in out
    assert out.count("5.1.1") == 1
    assert [cell.strip() for cell in out.splitlines()[-1].split("|")] == [
        "cyclopts", "uv", "uv.lock", "4.25.2", "5.1.1", "2026-10-08T12:00:00Z"
    ]
    assert lifted[1] == []
