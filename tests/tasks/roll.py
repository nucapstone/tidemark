"""
Pins the `gh` commands the rollover task sends and the body each
write carries, loading the task with every `gh` command answered by
`pytest-subprocess`, so no test reaches GitHub. The commands a rollover and
a dry run send are compared against a plain snapshot under `fixtures/roll/`,
so a change to what the task sends GitHub reads as a diff.
"""

from collections.abc   import Callable
from common.hooks      import ROOT
from common.tasks      import Lister, TaskLoader, transcribed
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from task_io           import GhCall
from types             import ModuleType

type Answerer = Callable[..., list[str]]
ITEMS         = [99, 64]
RELEASED      = {"due_on": "2026-10-15T00:00:00Z", "number": 4, "title": "0.4"}


@fixture
def answered(fp: FakeProcess, listed: Lister) -> Answerer:
    """
    Answers every command the rollover sends through `fp`, where the latest
    published release is `0.4.0`, the open issues and pull requests are
    `ITEMS`, and the milestone the rollover opens is number 5.

    Returns:
        A function that registers those answers beside the open milestones
        it is given and the due date GitHub reads the opened milestone as,
        and returns the list each body a write sends lands in, in the order
        sent.
    """

    def answer(
        *,
        due_on     : str              = "2026-10-22T00:00:00Z",
        milestones : tuple[dict, ...] = (RELEASED,)
    ) -> list[str]:
        """
        Registers the answer to each read and each write the rollover sends.
        """
        sent = []
        fp.register(
            ["gh", "release", "view", "--json", "publishedAt,tagName"],
            stdout = dumps({"publishedAt": "2026-10-15T20:00:00Z", "tagName": "0.4.0"})
        )
        listed("milestones", list(milestones))
        listed("issues?state=open", [{"number": number} for number in ITEMS])
        fp.register(
            GhCall.api("milestones", body={}, method="POST").argv,
            stdin_callable = sent.append,
            stdout         = dumps({"due_on": due_on, "number": 5, "title": "0.5"})
        )
        for path in [*(f"issues/{number}" for number in ITEMS), "milestones/4"]:
            fp.register(
                GhCall.api(path, "--silent", body={}, method="PATCH").argv,
                stdin_callable = sent.append
            )

        return sent

    return answer


@fixture
def descriptions(tmp_path: Path) -> dict[str, Path]:
    """
    Writes the description the released milestone closes with and the one
    the next milestone opens with into `tmp_path`.

    Returns:
        Each file, keyed by the option of the task that names it.
    """
    written = {
        "closing" : tmp_path / "shipped.md",
        "opening" : tmp_path / "next.md"
    }
    written["closing"].write_text("The release that shipped.\n", encoding="utf-8")
    written["opening"].write_text("The release that opens.\n", encoding="utf-8")
    return written


@fixture
def roll(load_task: TaskLoader) -> ModuleType:
    """
    Loads the rollover task as a module.
    """
    return load_task(".mise/tasks/gha/roll.py")


@fixture
def sent(answered: Answerer) -> list[str]:
    """
    Registers every answer `answered` gives with its defaults.

    Returns:
        The list each body a write sends lands in, in the order sent.
    """
    return answered()


@mark.parametrize("dry_run", [param(False, id="sent"), param(True, id="dry-run")])
def test_the_rollover_sends_the_gh_commands_its_snapshot_holds(
    descriptions : dict[str, Path],
    dry_run      : bool,
    fp           : FakeProcess,
    roll         : ModuleType,
    sent         : list[str],
    snapshot     : SnapshotAssertion
):
    """
    Asserts that the rollover sends exactly the commands its snapshot holds,
    one per line, each write beside the body it carries. The snapshots
    pin the reads of the latest release, the open milestones, and the open
    issues and pull requests, then the milestone opened at noon UTC a week
    after the released one's due date, each item moved into it by number,
    and the released milestone closed by number, and a dry run's reads
    alone.
    """
    roll.main(**descriptions, dry_run=dry_run)

    assert transcribed(fp.calls, sent) == snapshot


def test_a_due_date_github_reads_as_another_day_stops_before_anything_moves(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    roll         : ModuleType
):
    """
    Asserts that the rollover moves no item and closes nothing where GitHub
    reads the opened milestone's due date as a day other than the one sent.
    """
    answered(due_on="2026-10-21T00:00:00Z")

    with raises(SystemExit, match="as 2026-10-21 rather than 2026-10-22"):
        roll.main(**descriptions)

    assert not any("PATCH" in command for command in fp.calls)


@mark.parametrize(
    "milestones",
    [
        param((), id="closed"),
        param((RELEASED | {"due_on": None},), id="undated"),
        param((RELEASED | {"title": "0.3"},), id="another-line")
    ]
)
def test_a_rollover_without_the_released_line_s_dated_milestone_sends_nothing(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    milestones   : tuple[dict, ...],
    roll         : ModuleType
):
    """
    Asserts that the rollover sends no write where no open milestone named
    for the latest release's minor line carries a due date, which holds once
    the rollover has closed it.
    """
    answered(milestones=milestones)

    with raises(SystemExit, match="No open milestone named 0.4 has a due date"):
        roll.main(**descriptions)

    assert not any("--method" in command for command in fp.calls)


@mark.parametrize("option", ["closing", "opening"])
@mark.parametrize(
    "text",
    [
        param(None, id="missing"),
        param("", id="empty"),
        param(" \n\n", id="blank"),
        param("The release \N{EM DASH} that shipped.\n", id="lint-failing")
    ]
)
def test_a_description_the_lint_fails_or_that_holds_nothing_sends_nothing(
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    option       : str,
    roll         : ModuleType,
    text         : str | None
):
    """
    Asserts that either description file, where it is missing, holds no
    text, or fails `drafts:lint`, stops the rollover before it reads GitHub,
    since a write sent from a file never written blanks the milestone's
    description.
    """
    described = descriptions[option]
    if text is None:
        described.unlink()
    else:
        described.write_text(text, encoding="utf-8")

    with raises(SystemExit, match="fails drafts:lint or holds no text"):
        roll.main(**descriptions)

    assert not fp.calls


@mark.usefixtures("sent")
def test_the_plan_names_each_change_the_rollover_sends(
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    roll         : ModuleType
):
    """
    Asserts that a dry run prints the milestone it opens with its due date
    and description, the number of each item it moves, and the milestone it
    closes with its description.
    """
    roll.main(**descriptions, dry_run=True)

    assert capsys.readouterr().out.splitlines() == [
        f"open 0.5, due 2026-10-22, with {descriptions['opening']}",
        "move 2 open issues and pull requests into 0.5: #99, #64",
        f"close 0.4 with {descriptions['closing']}"
    ]


@mark.parametrize(
    "released, title",
    [
        param("0.4", "0.5", id="next-minor"),
        param("0.9", "0.10", id="two-digit-minor"),
        param("1.0", "1.1", id="next-major-line")
    ]
)
def test_the_next_milestone_takes_the_next_minor_line_a_week_later(
    released : str,
    roll     : ModuleType,
    title    : str
):
    """
    Asserts that the next milestone is named for the minor release after the
    released one and dated a week after the released one's due date.
    """
    description = roll.Description(path=Path("a.md"), text="A release.\n")
    rollover    = roll.Rollover(
        closing  = description,
        items    = [],
        opening  = description,
        released = RELEASED | {"title": released}
    )

    assert (rollover.title, str(rollover.due)) == (title, "2026-10-22")


def test_a_milestone_github_refuses_to_open_moves_nothing(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    roll         : ModuleType
):
    """
    Asserts that a milestone GitHub refuses to open, as one already opened
    by hand, stops the rollover before it moves an item or closes the
    released milestone. The refusal is registered before the defaults, so it
    is the first answer the task reads.
    """
    fp.register(GhCall.api("milestones", body={}, method="POST").argv, returncode=1)
    answered()

    with raises(CalledProcessError):
        roll.main(**descriptions)

    assert not any("PATCH" in command for command in fp.calls)


def test_each_finding_a_description_fails_on_is_printed(
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    load_task    : TaskLoader
):
    """
    Asserts that a description the lint fails names each finding on standard
    error, so the refusal says which line to rewrite. The task loads inside
    the test, so the `stderr` it imports is the stream `capsys` reads.
    """
    descriptions["closing"].write_text(
        "The release \N{EM DASH} that shipped.\nThe week \N{EM DASH} that closed.\n",
        encoding = "utf-8"
    )

    with raises(SystemExit):
        load_task(".mise/tasks/gha/roll.py").main(**descriptions)

    printed = capsys.readouterr().err

    assert all(f"{descriptions['closing']}:{line}:" in printed for line in (1, 2))


def test_the_rollover_stops_at_its_confirm_prompt_without_a_terminal():
    """
    Asserts that `mise run gha:roll` asks for confirmation before the task
    runs, so a run with no terminal to answer it exits 1 naming the prompt.
    The run names no description, so the task would stop on its usage before
    reaching GitHub even without the prompt.
    """
    ran = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "gha:roll"],
        capture_output = True,
        cwd            = ROOT,
        stdin          = DEVNULL,
        text           = True
    )

    assert (ran.returncode, "requires confirmation" in ran.stderr) == (1, True)

