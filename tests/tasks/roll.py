"""
Pins the `gh` commands the rollover task sends and the body each
write carries, loading the task with every `gh` command answered by
`pytest-subprocess`, so no test reaches GitHub. The commands a rollover, a
dry run, and a rollover finishing an earlier run's work send are compared
against a plain snapshot under `fixtures/roll/`, so a change to what the
task sends GitHub reads as a diff.
"""

from collections.abc   import Callable
from common.hooks      import ROOT
from common.tasks      import Lister, TaskLoader, transcribed
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, FixtureRequest, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from task_io           import GhCall
from types             import ModuleType

type Answerer = Callable[..., list[str]]
type Roller   = Callable[..., None]
ITEMS         = [99, 64]
NEXT          = {
    "description" : "The release that opens.\n",
    "due_on"      : "2026-10-22T00:00:00Z",
    "number"      : 5,
    "title"       : "0.5"
}
RELEASED = {
    "description" : "The fourth release.\n",
    "due_on"      : "2026-10-15T00:00:00Z",
    "number"      : 4,
    "title"       : "0.4"
}

HELD    = {64: RELEASED, 99: None}
RESUMED = {"milestones": (RELEASED, NEXT), "moved": (99,), "releases": (False,)}


@fixture
def answered(fp: FakeProcess, listed: Lister) -> Answerer:
    """
    Answers every command the rollover sends through `fp`, where the open
    issues and pull requests are `ITEMS`, each in the milestone `HELD` gives
    it until an earlier run moved it, and the milestone the rollover opens
    is number 5.

    Returns:
        A function that registers those answers beside the open milestones,
        the releases carrying `0.4.0`, the items an earlier run already
        moved into the next milestone, and the due date GitHub reads the
        opened milestone as, and returns the list each body a write sends
        lands in, in the order sent.
    """

    def answer(
        *,
        due_on     : str              = "2026-10-22T00:00:00Z",
        milestones : tuple[dict, ...] = (RELEASED,),
        moved      : tuple[int, ...]  = (),
        releases   : tuple[bool, ...] = (True,)
    ) -> list[str]:
        """
        Registers the answer to each read and each write the rollover sends,
        each release given by whether it is a draft.
        """
        sent = []
        listed("milestones", list(milestones))
        listed(
            "releases",
            [
                {"draft": draft, "html_url": "u", "tag_name": "0.4.0"}
                for draft in releases
            ]
        )
        listed(
            "issues?state=open",
            [
                {
                    "milestone" : NEXT if number in moved else HELD[number],
                    "number"    : number
                }
                for number in ITEMS
            ]
        )
        fp.register(["gh", "release", "edit", "0.4.0", "--draft=false"])
        fp.register(
            GhCall.api("milestones", body={}, method="POST").argv,
            stdin_callable = sent.append,
            stdout         = dumps(NEXT | {"due_on": due_on})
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
def rolled(descriptions: dict[str, Path], roll: ModuleType) -> Roller:
    """
    Runs the rollover's command line over the two description files.

    Returns:
        A function that runs it with the words it is given ahead of each
        description file's option, without the exit cyclopts makes once the
        command returns.
    """

    def launch(*words: str):
        """
        Runs the rollover's command line with `words`.
        """
        roll.app(
            [*words, *(f"--{option}={path}" for option, path in descriptions.items())],
            result_action = "return_value"
        )

    return launch


@fixture
def sent(answered: Answerer, request: FixtureRequest) -> list[str]:
    """
    Registers every answer `answered` gives, from the state a case hands
    this fixture through `indirect` and from the defaults otherwise.

    Returns:
        The list each body a write sends lands in, in the order sent.
    """
    return answered(**getattr(request, "param", {}))


def test_a_due_date_github_reads_as_another_day_stops_before_anything_moves(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller
):
    """
    Asserts that the rollover moves no item and closes nothing where GitHub
    reads the opened milestone's due date as a day other than the one sent.
    """
    answered(due_on="2026-10-21T00:00:00Z")

    with raises(SystemExit, match="as 2026-10-21 rather than 2026-10-22"):
        rolled()

    assert not any("PATCH" in command for command in fp.calls)


@mark.parametrize(
    "sent, words",
    [
        param({}, [], id="sent"),
        param({}, ["--dry-run"], id="dry-run"),
        param({"releases": (False,)}, [], id="published"),
        param(RESUMED, [], id="opened"),
        param(RESUMED | {"moved": tuple(ITEMS)}, [], id="closing"),
        param({}, ["--next", "1.0"], id="next")
    ],
    indirect = ["sent"]
)
def test_the_rollover_sends_the_gh_commands_its_snapshot_holds(
    fp       : FakeProcess,
    rolled   : Roller,
    sent     : list[str],
    snapshot : SnapshotAssertion,
    words    : list[str]
):
    """
    Asserts that the rollover sends exactly the commands its snapshot holds,
    one per line, each write beside the body it carries. The snapshots pin
    the reads of the open milestones, the releases, and the open issues
    and pull requests, then the draft published, the milestone opened at
    noon UTC a week after the released one's due date, each item moved into
    it by number, and the released milestone closed by number, as well as
    a dry run's reads alone, a second run that skips each step an earlier
    run took, whether it stopped after publishing, after opening the next
    milestone and moving one item, or after moving every item, and the
    milestone `--next` names opened in place of the next minor release's.
    """
    rolled(*words)

    assert transcribed(fp.calls, sent) == snapshot


def test_a_milestone_github_refuses_to_open_moves_nothing(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller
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
        rolled()

    assert not any("PATCH" in command for command in fp.calls)


@mark.parametrize(
    "state, words, refusal",
    [
        param({"milestones": ()}, [], "No milestone is open", id="none-open"),
        param({"releases": ()}, [], "No release carries 0.4.0", id="no-release"),
        param(
            {"milestones": (RELEASED | {"due_on": None},)},
            [],
            "Milestone 0.4 has no due date",
            id = "undated"
        ),
        param(
            {"milestones": (RELEASED, NEXT | {"due_on": "2026-10-29T00:00:00Z"})},
            [],
            "Milestone 0.5 is open due 2026-10-29 rather than 2026-10-22",
            id = "opened-another-day"
        ),
        *(
            param(
                {},
                ["--next", title],
                f"--next {escape(title)} names no later version than milestone 0.4",
                id = f"next-{title}"
            )
            for title in ["0.3", "0.4", "0.4.0"]
        ),
        *(
            param(
                {},
                ["--next", title],
                f"--next {escape(title)} is not a major and a minor version, such as "
                "1.0, or one with a patch as well, such as 1.0.1",
                id = f"next-{title}"
            )
            for title in ["1", "1.0rc1", "1.0.post1", "1.0+local", "1.0.0.0"]
        )
    ]
)
def test_a_rollover_without_a_release_a_date_or_a_later_milestone_sends_nothing(
    answered : Answerer,
    fp       : FakeProcess,
    refusal  : str,
    rolled   : Roller,
    state    : dict,
    words    : list[str]
):
    """
    Asserts that the rollover sends no write where no milestone is open, no
    release carries the released milestone's version, the next milestone has
    no date, the next milestone an earlier run opened is due on a day other
    than the one this run would give it, or `--next` names a version no
    later than the released milestone's or takes a form other than a major
    and a minor version or one with a patch as well.
    """
    answered(**state)

    with raises(SystemExit, match=refusal):
        rolled(*words)

    assert not writes(fp.calls)


@mark.usefixtures("sent")
def test_the_next_milestone_takes_its_title_as_one_word(rolled: Roller):
    """
    Asserts that `--next` reads the title as one word rather than as the
    keys of `Version`'s constructor, so `--next.version` stops the rollover
    with the status 2 cyclopts gives a usage error. The run is a dry run
    with every `gh` command answered, so a parse that accepted it would
    print its plan and send nothing.
    """
    with raises(SystemExit) as stopped:
        rolled("--dry-run", "--next.version", "1.0")

    assert stopped.value.code == 2


@mark.parametrize("option", ["closing", "opening"])
@mark.parametrize(
    "text",
    [
        param("", id="empty"),
        param(" \n\n", id="blank"),
        param("The release \N{EM DASH} that shipped.\n", id="lint-failing")
    ]
)
@mark.usefixtures("sent")
def test_a_description_the_lint_fails_or_that_holds_nothing_sends_nothing(
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    option       : str,
    rolled       : Roller,
    text         : str
):
    """
    Asserts that either description file, where it holds no text or fails
    `drafts:lint`, stops the rollover before it writes to GitHub, since an
    empty description sent to GitHub blanks the milestone's.
    """
    descriptions[option].write_text(text, encoding="utf-8")

    with raises(SystemExit, match="fails drafts:lint or holds no text"):
        rolled()

    assert not writes(fp.calls)


@mark.parametrize(
    "missing",
    [
        param(("closing",), id="closing"),
        param(("opening",), id="opening"),
        param(("closing", "opening"), id="both")
    ]
)
@mark.usefixtures("sent")
def test_a_description_file_not_yet_written_takes_the_released_one(
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    missing      : tuple[str, ...],
    rolled       : Roller
):
    """
    Asserts that each description file that does not exist yet is written
    from the released milestone's live description, leaving a file already
    written as it stands, and that the run then stops before it writes to
    GitHub, so a seed is rewritten before it is sent.
    """
    for option in missing:
        descriptions[option].unlink()

    with raises(SystemExit, match="Wrote milestone 0.4's description into"):
        rolled()

    assert (
        {option: path.read_text(
            encoding = "utf-8"
        ) for option, path in descriptions.items()},
        writes(fp.calls)
    ) == (
        {
            "closing" : "The release that shipped.\n",
            "opening" : "The release that opens.\n"
        } | dict.fromkeys(missing, RELEASED["description"]),
        []
    )


@mark.parametrize(
    "state, words, plan",
    [
        param(
            {},
            [],
            [
                "publish 0.4.0", "open 0.5, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "fresh"
        ),
        param(
            {},
            ["--due", "2026-10-29"],
            [
                "publish 0.4.0", "open 0.5, due 2026-10-29, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "a-week-with-no-release"
        ),
        param(
            {"milestones": (RELEASED | {"due_on": None},)},
            ["--due", "2026-10-29"],
            [
                "publish 0.4.0", "open 0.5, due 2026-10-29, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "undated-with-due"
        ),
        param(
            RESUMED,
            [],
            [
                "0.4.0 is published", "0.5 is open as milestone 5, due 2026-10-22",
                "move 1 open issues and pull requests into 0.5: #64",
                "close 0.4 with {closing}"
            ],
            id = "resumed"
        ),
        *(
            param(
                {},
                ["--next", given],
                [
                    "publish 0.4.0", "open 1.0, due 2026-10-22, with {opening}",
                    "move 2 open issues and pull requests into 1.0: #99, #64",
                    "close 0.4 with {closing}"
                ],
                id = f"next-{given}"
            )
            for given in ["1.0", "1.0.0"]
        ),
        param(
            {},
            ["--next", "0.10"],
            [
                "publish 0.4.0", "open 0.10, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.10: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "next-two-digit-minor"
        ),
        param(
            {},
            ["--next", "0.4.1"],
            [
                "publish 0.4.0", "open 0.4.1, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.4.1: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "next-patch"
        ),
        *(
            param(
                RESUMED | {"milestones": (RELEASED, NEXT | {"title": "1.0"})},
                ["--next", given],
                [
                    "0.4.0 is published", "1.0 is open as milestone 5, due 2026-10-22",
                    "move 1 open issues and pull requests into 1.0: #64",
                    "close 0.4 with {closing}"
                ],
                id = f"next-{given}-resumed"
            )
            for given in ["1.0", "1.0.0"]
        )
    ]
)
def test_the_plan_names_each_change_the_rollover_sends(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    plan         : list[str],
    rolled       : Roller,
    state        : dict,
    words        : list[str]
):
    """
    Asserts that a dry run prints the release it publishes, the milestone
    it opens with its due date and description, the number of each item it
    moves, and the milestone it closes with its description, naming each
    step an earlier run already took, the date `--due` gives in place of
    a week after the released one, a released milestone with no due date
    included, and the milestone `--next` names in place of the next minor
    release's, ordered by version rather than as text, with a patch as well
    or with a patch of zero left out of its title, an earlier run having
    opened it or not.
    """
    answered(**state)
    rolled("--dry-run", *words)

    assert capsys.readouterr().out.splitlines() == [
        line.format(**descriptions) for line in plan
    ]


@mark.parametrize(
    "title, version, successor",
    [
        param("0.4", "0.4.0", "0.5", id="minor"),
        param("0.9", "0.9.0", "0.10", id="two-digit-minor"),
        param("1.0", "1.0.0", "1.1", id="major"),
        param("1.0.1", "1.0.1", "1.1", id="patch")
    ]
)
def test_a_milestone_names_the_release_it_ships_and_the_next_minor_line(
    roll      : ModuleType,
    successor : str,
    title     : str,
    version   : str
):
    """
    Asserts that the release a milestone ships is its title padded to
    three parts, so a title naming a patch ships that patch, and that the
    milestone after it is named for the next minor release.
    """
    milestone = roll.Milestone.model_validate(RELEASED | {"title": title})

    assert (milestone.version, milestone.successor) == (version, successor)


@mark.parametrize(
    "later, released, version",
    [
        param("0.10", "0.9", "0.9.0", id="minor"),
        param("1.0.10", "1.0.9", "1.0.9", id="patch")
    ]
)
def test_the_released_milestone_is_the_open_one_of_the_lowest_version(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    later    : str,
    listed   : Lister,
    released : str,
    rolled   : Roller,
    version  : str
):
    """
    Asserts that the rollover reads the open milestone of the lowest version
    as the released one, comparing each part of the version as a number, so
    `0.9` ships ahead of `0.10` and `1.0.9` ahead of `1.0.10`, and publishes
    the release its title pads to three parts. The listing is registered
    ahead of the defaults, so it is the first answer the task reads.
    """
    listed(
        "milestones",
        [NEXT | {"number": 10, "title": later}, RELEASED | {"title": released}]
    )
    listed("releases", [{"draft": True, "html_url": "u", "tag_name": version}])
    answered()

    rolled("--dry-run")

    assert capsys.readouterr().out.splitlines()[0] == f"publish {version}"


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


@mark.usefixtures("sent")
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


def writes(calls: list[list[str]]) -> list[list[str]]:
    """
    Keeps each command among `calls` that writes to GitHub.
    """
    return [command for command in calls if "--method" in command or "edit" in command]
