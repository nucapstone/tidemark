"""
Pins `Update`, the run `tidemark update` takes, covering the order its steps
run in, each question it asks beside the default it takes, the `--yes` path
that asks nothing and offers no roll, the step each failure stops it at
with the command that runs that step again, and the status each report exits
with, every command answered by `pytest-subprocess`, so no case reaches a
source, GitHub, or the roll.
"""

from collections.abc   import Callable, Mapping
from datetime          import date
from io                import StringIO
from pathlib           import Path
from pytest            import MonkeyPatch, fixture, mark, param
from pytest_subprocess import FakeProcess
from rich.console      import Console
from rich.prompt       import Confirm
from shlex             import join, split
from sys               import stdin
from typing            import ClassVar

from tidemark.site.identity.terminal         import Screen
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import UsgsLogin
from tidemark.sources.storage.releases       import Pack, Rebuild
from tidemark.tooling.repo.updates           import Outcome, Report, Shell, Stop, Update

type Updating = Callable[..., tuple[Update, list[tuple[str, bool]]]]
FETCH         = Pack.fetch_all()
HEAD          = "4f1c2a9e"
ROLL          = [
    "mise", "run", "--yes", "gha:roll",
    "--", "--closing=shipped.md", "--opening=next.md"
]
TESTS = ("mise run py:affected", "mise run site:affected")


class Held(UsgsLogin):
    """
    A login every source supplies, which a case reads without asking any
    service.
    """

    name: ClassVar[str] = "Held"

    def reported(self) -> str:
        """
        Names the source supplying the login.
        """
        return "the held login"


class Missing(UsgsLogin):
    """
    A login every fetch needs that no source holds, which a case reads
    without asking any service.
    """

    name: ClassVar[str] = "Missing"

    def reported(self) -> str:
        """
        Raises the refusal a missing login meets.

        Raises:
            Refused: Always, naming the task that saves the login.
        """
        raise Refused(
            "No source holds a Missing login",
            kind         = "account",
            registration = "https://example.org",
            task         = "data:login:missing"
        )


@fixture
def updating(fp: FakeProcess) -> Updating:
    """
    Answers every command an update runs through `fp`, and builds the update
    over a screen printing into memory.

    Returns:
        A function registering each command, `failing` naming the commands
        that exit 1 and `printing` what a command prints, `status` the
        lines `git status` prints before a rebuild and `after` the lines it
        prints after one, and `at` the commit the checkout sits at, then
        building the update over `fields`, answering each question with
        `answers` in turn, or with its default once they run out.

        It hands back the update beside each question asked with its
        default, in the order asked.
    """

    def build(
        *,
        after    : str               = "",
        answers  : tuple[bool, ...]  = (),
        at       : str               = "0b1d2e3f",
        failing  : frozenset[str]    = frozenset(),
        printing : Mapping[str, str] = {},
        status   : str               = "",
        **fields : object
    ) -> tuple[Update, list[tuple[str, bool]]]:
        """
        Registers the commands and builds the update.
        """
        for command in [
            *Pack.fetch_all(refresh=bool(fields.get("refresh"))),
            *(record.check for record in Rebuild),
            *(record.rebuild for record in Rebuild),
            "mise run data:pack", "mise run docs:render",
            *TESTS
        ]:
            fp.register(
                split(command),
                occurrences = 2,
                returncode  = int(command in failing),
                stdout      = printing.get(command, "")
            )

        for output in (status, after):
            fp.register(["git", "status", "--porcelain"], stdout=output)

        fp.register(["git", "fetch", "--quiet", "origin", "main"])
        fp.register(["git", "rev-parse", "HEAD"], stdout=f"{at}\n")
        fp.register(["git", "rev-parse", "origin/main"], stdout=f"{HEAD}\n")
        fp.register([*ROLL, "--dry-run"], stdout="publish 1.3.0\n")
        fp.register(["git", "switch", fp.any()])
        fp.register(["git", "add", fp.any()])
        fp.register(["git", "commit", fp.any()])

        asked   = []
        replies = iter(answers)

        def answer(question: str, *, default: bool) -> bool:
            """
            Records `question` beside `default`, and answers with the next
            reply or else the default.
            """
            asked.append((question, default))
            return next(replies, default)

        console = Console(file=StringIO(), width=200)
        update  = Update(
            answer  = answer,
            closing = "shipped.md",
            logins  = fields.pop("logins", (Held,)),
            opening = "next.md",
            screen  = Screen(console=console, errors=console),
            shell   = Shell(),
            **fields
        )

        return update, asked

    return build


CHECKS  = [record.check for record in Rebuild]
REBUILT = [
    Rebuild.COMPARE.rebuild, "mise run data:pack", "mise run docs:render",
    *TESTS
]


def eof(*_: object, **__: object) -> bool:
    """
    Raises `EOFError`, as a prompt does once its input closes.
    """
    raise EOFError


@mark.parametrize(
    ("built", "commands", "asked", "report"),
    [
        param(
            {},
            [*FETCH, *CHECKS, "mise run data:pack", "git fetch"],
            [False],
            Report(),
            id = "unchanged off main's head"
        ),
        param(
            {"after": " M residuals.parquet\n", "failing": {Rebuild.COMPARE.check}},
            [*FETCH, *CHECKS, *REBUILT],
            [False, True, False],
            Report(changed=("residuals.parquet",)),
            id = "rebuilt"
        ),
        param(
            {
                "after"   : " M residuals.parquet\n?? new.json\n",
                "answers" : (False, True, True),
                "failing" : {Rebuild.COMPARE.check}
            },
            [
                *FETCH,
                *CHECKS,
                *REBUILT,
                "git switch", "git add", "git commit"
            ],
            [False, True, False],
            Report(
                branch  = f"update/{date.today()}",
                changed = ("residuals.parquet", "new.json")
            ),
            id = "committed"
        ),
        param(
            {"answers": (False, False), "failing": {Rebuild.COMPARE.check}},
            [*FETCH, *CHECKS],
            [False, True],
            Report(
                stop = Stop(
                    command = Rebuild.COMPARE.rebuild,
                    problem = "differs from the store and was left as it is",
                    step    = "compare"
                )
            ),
            id = "rebuild declined"
        ),
        param(
            {"failing": {Rebuild.COMPARE.check, TESTS[0]}},
            [*FETCH, *CHECKS, *REBUILT[:4]],
            [False, True, False],
            Report(
                stop = Stop(
                    command = TESTS[0],
                    problem = "names pins that moved",
                    step    = "tests"
                )
            ),
            id = "pins moved"
        ),
        param(
            {
                "after"   : " M residuals.parquet\n",
                "answers" : (False, True, True),
                "failing" : {Rebuild.COMPARE.check, TESTS[1]}
            },
            [*FETCH, *CHECKS, *REBUILT],
            [False, True, False, False],
            Report(changed=("residuals.parquet",)),
            id = "pins moved, carried on"
        ),
        param(
            {"failing": {Rebuild.MEASURE.check, Rebuild.MEASURE.rebuild}},
            [*FETCH, *CHECKS, Rebuild.MEASURE.rebuild],
            [False, True],
            Report(
                stop = Stop(
                    command = Rebuild.MEASURE.rebuild,
                    problem = "exited nonzero",
                    step    = "rebuild"
                )
            ),
            id = "rebuild failed"
        ),
        param(
            {"failing": {FETCH[1]}},
            FETCH[:2],
            [False],
            Report(
                stop = Stop(command=FETCH[1], problem="exited nonzero", step="fetch")
            ),
            id = "fetch failed"
        ),
        param(
            {"status": " M pyproject.toml\n"},
            [],
            [],
            Report(
                stop = Stop(
                    command = "tidemark update",
                    problem = "the checkout holds pyproject.toml uncommitted",
                    step    = "checkout"
                )
            ),
            id = "uncommitted"
        ),
        param(
            {"logins": (Held, Missing)},
            [],
            [],
            Report(
                stop = Stop(
                    command = "mise run data:login:missing",
                    problem = "No source holds a Missing login",
                    step    = "login"
                )
            ),
            id = "login missing"
        )
    ]
)
def test_each_step_runs_once_the_one_before_it_succeeds(
    asked    : list[bool],
    built    : dict[str, object],
    commands : list[str],
    fp       : FakeProcess,
    report   : Report,
    updating : Updating
):
    """
    Asserts that an update fetches only once the logins and the checkout
    pass, checks every record once every fetch has run, packs the tars on
    every run, rebuilds only the records that differ before the pack, and
    renders the pages and runs the tests only after a rebuild, and asks at
    each point a choice changes what follows, stopping at the first step
    that fails or that the answer turns down and naming the command that
    runs it again.
    """
    update, questions = updating(**built)

    assert (update.report(), ran(fp), [default for _, default in questions]) == (
        report, commands, asked
    )


@mark.parametrize(
    ("built", "commands"),
    [
        param(
            {"after": " M looks.parquet\n", "failing": {Rebuild.SCHEDULE.check}},
            [*FETCH, *CHECKS, Rebuild.SCHEDULE.rebuild, *REBUILT[1:]],
            id = "rebuilt"
        ),
        param(
            {"at": HEAD},
            [*FETCH, *CHECKS, "mise run data:pack"],
            id = "at main's head"
        ),
        param(
            {"at": HEAD, "refresh": True},
            [*Pack.fetch_all(refresh=True), *CHECKS, "mise run data:pack"],
            id = "refreshed"
        )
    ]
)
def test_yes_asks_nothing_and_offers_no_roll(
    built    : dict[str, object],
    commands : list[str],
    fp       : FakeProcess,
    updating : Updating
):
    """
    Asserts that `--yes` takes every question's default without asking,
    rebuilding what differs and committing nothing, and offers no roll even
    from a checkout of `main`'s head, while `--refresh` asks every source
    for every file again.
    """
    update, questions = updating(yes=True, **built)

    assert (update.report().outcome, ran(fp), questions) == (
        Outcome.CHANGED if "after" in built else Outcome.UNCHANGED,
        commands,
        []
    )


@mark.parametrize(
    ("answers", "report", "returncode", "rolled"),
    [
        param((False, False), Report(), 0, False, id="declined"),
        param((False, True), Report(), 0, True, id="rolled"),
        param(
            (False, True),
            Report(
                stop = Stop(command=join(ROLL), problem="exited nonzero", step="roll")
            ),
            1,
            True,
            id = "roll failed"
        )
    ]
)
def test_a_checkout_of_mains_head_offers_the_roll_below_its_plan(
    answers    : tuple[bool, ...],
    fp         : FakeProcess,
    report     : Report,
    returncode : int,
    rolled     : bool,
    updating   : Updating
):
    """
    Asserts that an update changing nothing from a checkout of `main`'s
    head prints the plan the roll's dry run prints, asks whether to roll
    defaulting to no, and runs the roll only where the answer is yes,
    stopping at the roll where it exits nonzero.
    """
    fp.register(ROLL, returncode=returncode)
    update, questions = updating(answers=answers, at=HEAD)

    assert (
        update.report(),
        [default for _, default in questions],
        "publish 1.3.0" in update.screen.console.file.getvalue(),
        ROLL in fp.calls
    ) == (report, [False, False], True, rolled)


def ran(fp: FakeProcess) -> list[str]:
    """
    Names each command `fp` answered other than a read of `git`, in the
    order the update ran them, a `git` call by its verb alone.
    """
    return [
        " ".join(command[:2] if command[0] == "git" else command)
        for command in fp.calls
        if command[:2] not in (["git", "status"], ["git", "rev-parse"])
    ]


@mark.parametrize(
    ("confirmed", "terminal", "stopped"),
    [
        param(lambda *_, **__: False, True, None, id="answered at the terminal"),
        param(eof, True, "tidemark update --yes", id="input closed"),
        param(eof, False, "tidemark update --yes", id="no terminal")
    ]
)
def test_a_question_reaches_the_terminal_or_stops_the_update(
    confirmed   : Callable[..., bool],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    stopped     : str | None,
    terminal    : bool,
    updating    : Updating
):
    """
    Asserts that a question asked with no `answer` goes to the terminal, and
    that one asked with no terminal attached, or whose input closes, stops
    the update before it fetches, naming `tidemark update --yes`.
    """
    update, _ = updating()
    monkeypatch.setattr(stdin, "isatty", lambda: terminal)
    monkeypatch.setattr(Confirm, "ask", confirmed)

    report = update.model_copy(update={"answer": None}).report()

    assert (report.stop and report.stop.command, bool(ran(fp))) == (
        stopped,
        stopped is None
    )


@mark.parametrize(
    ("report", "status", "shown"),
    [
        param(Report(), 0, "Nothing changed", id="unchanged"),
        param(
            Report(changed=("a.parquet", "b.json")),
            3,
            "Changed: a.parquet b.json Committed nothing.",
            id = "changed"
        ),
        param(
            Report(branch="update/2026-11-13", changed=("a.parquet",)),
            3,
            "Committed to update/2026-11-13.",
            id = "committed"
        ),
        param(
            Report(
                stop = Stop(
                    command = "mise run data:pack",
                    problem = "exited nonzero",
                    step    = "fetch"
                )
            ),
            1,
            "fetch exited nonzero · Run mise run data:pack again.",
            id = "stopped"
        )
    ]
)
def test_each_report_exits_with_its_own_status(report: Report, shown: str, status: int):
    """
    Asserts that a report naming nothing changed exits 0, one listing the
    files that changed exits 3, and one naming the step that stopped the run
    exits 1, each printing what it names.
    """
    console = Console(file=StringIO(), width=200)

    assert (
        report.shown(Screen(console=console, errors=console)),
        shown in " ".join(console.file.getvalue().split())
    ) == (status, True)


def test_the_fetch_list_names_each_command_once_in_the_order_of_the_packs():
    """
    Asserts that `Pack.fetches` names each command a `Pack` fetches through
    once, at the first pack naming it, that `Pack.fetch_all` joins every
    fetch but the SWOT ones into one `mise run` holding a job for each,
    the coastline among them, then runs each SWOT fetch alone, skipping the
    coastline it depends on, and that each record `Rebuild` names checks and
    rebuilds through its own task.
    """
    assert (
        Pack.fetches(),
        Pack.fetch_all(),
        [(record.check, record.rebuild) for record in Rebuild]
    ) == (
        [
            "mise run data:catalog -- --check", "mise run data:fetch:coast",
            "mise run data:fetch:gauges", "mise run data:fetch:geoid",
            "mise run data:fetch:gnss --refresh", "mise run data:fetch:swot --yes",
            "mise run data:fetch:swot l3 --yes"
        ],
        [
            "mise run --jobs=5 data:catalog --check ::: data:fetch:coast ::: "
            "data:fetch:gauges ::: data:fetch:geoid ::: data:fetch:gnss --refresh",
            "mise run --skip-deps data:fetch:swot --yes",
            "mise run --skip-deps data:fetch:swot l3 --yes"
        ],
        [
            (f"mise run data:{name} -- --check", f"mise run data:{name}")
            for name in ("schedule", "compare", "measure")
        ]
    )


@mark.parametrize("refresh", [False, True])
def test_each_pooled_fetch_runs_alone_and_the_coastline_once(refresh: bool):
    """
    Asserts that under either `refresh`, no command `Pack.fetch_all` writes
    names two fetches of a `pooled` tar, and that the coastline's fetch runs
    in exactly one of them.
    """
    commands = [split(command) for command in Pack.fetch_all(refresh=refresh)]
    pooled   = [command for command in commands if "data:fetch:swot" in command]

    assert (
        max(command.count("data:fetch:swot") for command in commands),
        sum(command.count("data:fetch:coast") for command in commands),
        all("--skip-deps" in command for command in pooled)
    ) == (1, 1, True)


@mark.parametrize(
    "fields, words",
    [
        param({}, [], id="drafted"),
        param({"closing": Path("shipped.md")}, ["--closing=shipped.md"], id="closing"),
        param({"opening": Path("next.md")}, ["--opening=next.md"], id="opening"),
        param(
            {"closing": Path("shipped.md"), "opening": Path("next.md")},
            ["--closing=shipped.md", "--opening=next.md"],
            id = "both"
        )
    ]
)
def test_the_roll_names_only_the_descriptions_given(
    fields : dict[str, Path],
    words  : list[str]
):
    """
    Asserts that the roll the update offers names each description file
    given and leaves the rest for the roll to draft.
    """
    console = Console(file=StringIO())
    update  = Update(
        screen = Screen(console=console, errors=console),
        shell  = Shell(),
        **fields
    )

    assert update.roll == ["mise", "run", "--yes", "gha:roll", "--", *words]
