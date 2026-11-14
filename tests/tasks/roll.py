"""
Pins the `gh` commands the rollover task sends and the body each
write carries, loading the task with every `gh` command answered by
`pytest-subprocess`, so no test reaches GitHub. The commands a rollover, a
dry run, and a rollover finishing an earlier run's work send are compared
against a plain snapshot under `fixtures/roll/`, so a change to what the
task sends GitHub reads as a diff.
"""

from collections.abc   import Callable, Mapping
from common.hooks      import ROOT
from common.releases   import PIECED, packed, uploaded
from common.tasks      import Drafter, HEAD, Header, Lister, TaskLoader, transcribed
from json              import dumps, loads
from pathlib           import Path
from pytest            import CaptureFixture, FixtureRequest, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from task_io           import GhCall, ListedRelease
from types             import ModuleType

from tidemark.sources.credentials.logins import EarthdataLogin, LOGINS, Login
from tidemark.sources.storage.releases   import Pack, Release
from tidemark.sources.storage.store      import Store

type Answerer = Callable[..., list[str]]
type Roller   = Callable[..., None]
ATTACHED      = (*(pack.asset for pack in Pack), Release.notice, Release.site)
ITEMS         = [99, 64]
MERGED        = [
    {
        "number"       : 61,
        "title"        : "[60] Unmerged",
        "labels"       : [],
        "pull_request" : {"merged_at": None}
    },
    {
        "number"       : 62,
        "title"        : "[58] Load the gauges",
        "labels"       : [{"name": "🛟 gauges"}],
        "pull_request" : {"merged_at": "2026-10-14T12:00:00Z"}
    },
    {
        "number"       : 63,
        "title"        : "[59] Repair the loader",
        "labels"       : [{"name": "🦞 bug"}],
        "pull_request" : {"merged_at": "2026-10-14T12:00:00Z"}
    },
    {
        "number"       : 65,
        "title"        : "[56] Pin the runner",
        "labels"       : [{"name": "⛵ tooling"}],
        "pull_request" : {"merged_at": "2026-10-14T12:00:00Z"}
    },
    {"number": 57, "title": "Closed as an issue", "labels": []}
]
NEXT = {
    "description" : "The release that opens.\n",
    "due_on"      : "2026-10-22T00:00:00Z",
    "number"      : 5,
    "title"       : "0.5"
}
PUBLISH    = ["gh", "release", "edit", "0.4.0", "--draft=false"]
PUBLISHING = (
    "put the week's data on 0.4.0 through gha:attach, publish it, and deploy the "
    "site again"
)
REDEPLOY = [
    "gh", "workflow", "run", "pages.yml",
    "--ref", "main", "--raw-field", "published=0.4.0"
]
READY = [
    *(f"ready: {kind.name} is saved" for kind in LOGINS),
    "ready: the checkout holds nothing uncommitted",
    f"ready: the checkout is at {HEAD}, where main heads {HEAD}",
    f"ready: the check suite on {HEAD} passed",
    "ready: the machine holds 32,768 MiB of memory, where mise run data:measure -- "
    "--check holds 12,894 MiB"
]
TIDINGS = f"{'#' * 3} 🌊 Tidings"
"""
The header every drafted description sets over its bullets.
"""
OPENS    = "  The release that opens."
RELEASED = {
    "description" : "The fourth release.\n",
    "due_on"      : "2026-10-15T00:00:00Z",
    "number"      : 4,
    "title"       : "0.4"
}
RUNS = [
    {"conclusion": "success", "name": "Tests"},
    {"conclusion": "skipped", "name": "Site"}
]
SHIPPED    = "  The release that shipped."
UNSMOOTHED = Pack.SWOT_UNSMOOTHED.asset

DRAFTED = {
    "closing" : f"The 0.4 release of *Tidemark*.\n\n{TIDINGS}\n\n- Load the gauges\n",
    "opening" : f"The 0.5 release of *Tidemark*.\n\n{TIDINGS}\n\n- Item 99\n"
}
HELD    = {64: RELEASED, 99: None}
RESUMED = {"milestones": (RELEASED, NEXT), "moved": (99,), "releases": (False,)}


def refused(login: Login) -> str:
    """
    Refuses `login` as `Login.reported` does where no source holds a login
    every fetch needs.

    Raises:
        Refused: Always, naming the service.
    """
    raise login.refused(f"No {login.name} login is saved.")


def saved(login: Login) -> str:
    """
    Names `login` as saved, as `Login.reported` names a login a source
    holds.
    """
    return f"{login.name} is saved"


@fixture
def answered(
    data        : Store,
    drafted     : Drafter,
    fp          : FakeProcess,
    headed      : Header,
    listed      : Lister,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType
) -> Answerer:
    """
    Answers every command the rollover sends through `fp`, where the open
    issues and pull requests are `ITEMS`, issue 99 and pull request 64,
    each in the milestone `HELD` gives it until an earlier run moved it, the
    items closed in the released milestone are `MERGED`, and the milestone
    the rollover opens is number 5. Each condition `Preflight` checks holds
    unless a case says otherwise, the machine holding 32 GiB.

    Returns:
        A function that registers those answers beside the open milestones,
        the releases carrying `0.4.0`, the items an earlier run already
        moved into the next milestone, and the due date GitHub reads the
        opened milestone as, and returns the list each body a write sends
        lands in, in the order sent.
    """

    def answer(
        *,
        attached    : Mapping[str, Mapping] = frozendict.fromkeys(ATTACHED, {}),
        at          : str              = HEAD,
        attaching   : int              = 0,
        due_on      : str              = "2026-10-22T00:00:00Z",
        failing     : tuple[str, ...]  = (),
        heads       : tuple[str, str]  = (HEAD, HEAD),
        holding     : tuple[str, ...]  = ATTACHED,
        items       : tuple[dict, ...] = (),
        memory      : int              = 32 * 2**30,
        milestones  : tuple[dict, ...] = (RELEASED,),
        moved       : tuple[int, ...]  = (),
        refresh     : bool             = False,
        releases    : tuple[bool, ...] = (True,),
        reread      : tuple[bool, ...] | None = None,
        runs        : tuple[dict, ...]        = tuple(RUNS),
        uncommitted : str = ""
    ) -> list[str]:
        """
        Registers the answer to each read and each write the rollover sends,
        the open milestones answered alike to the read ahead of `gha:attach`
        and the read after it, and the releases answered as `releases` gives
        them to the first and as `reread` gives them to the second, or alike
        where it gives none, each release given by whether it is a draft
        and carrying no file ahead of `gha:attach` and after it each file
        `attached` names, uploaded with the digest of the file of its name
        among those `holding` names in `data/packs/`, or with the digest and
        the state a case gives it, as `packed` and `uploaded` write them,
        beside the run of `gha:attach`, under `--refresh` where `refresh` is
        set, exiting with `attaching` and the commits `heads` gives `main`
        before and after it. Ahead of them sit the answers `Preflight`
        reads, each login read as saved, or refused where `failing` names
        its task, the checkout at `at` holding `uncommitted`, the check runs
        `runs` on `main`'s head, `items` open beside `ITEMS`, and `memory`
        bytes.
        """
        packed(data, *holding)
        for kind in LOGINS:
            monkeypatch.setattr(
                kind,
                "reported",
                refused if kind.task in failing else saved
            )
        fp.register(["git", "status", "--porcelain"], stdout=uncommitted)
        fp.register(["git", "rev-parse", "HEAD"], stdout=f"{at}\n")
        listed(f"commits/{heads[0]}/check-runs", {"check_runs": list(runs)})
        listed(
            "issues?milestone=4&state=closed",
            [item | {"milestone": RELEASED} for item in MERGED]
        )
        monkeypatch.setattr(
            roll,
            "sysconf",
            {"SC_PAGE_SIZE": 4096, "SC_PHYS_PAGES": memory // 4096}.get
        )

        sent = []
        for drafts, carried in ((releases, {}), (reread or releases, attached)):
            drafted(
                assets = [uploaded(name, **asset) for name, asset in carried.items()],
                drafts     = drafts,
                milestones = milestones
            )
        headed(*heads)
        fp.register(
            ["mise", "run", "--yes", "gha:attach", *(["--refresh"] if refresh else [])],
            returncode = attaching
        )
        listed(
            "issues?state=open",
            [
                {
                    "milestone" : NEXT if number in moved else HELD[number],
                    "number"    : number,
                    "title"     : f"Item {number}",
                    "labels"    : []
                } | ({"pull_request": {"merged_at": None}} if number == 64 else {})
                for number in ITEMS
            ] + list(items)
        )
        fp.register(PUBLISH)
        fp.register(REDEPLOY)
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
    the reads of the open milestones, the releases, and the open issues and
    pull requests, the released milestone's closed items, then the commit
    `main` heads, the check of each login, the checkout's status and commit,
    the check runs on that commit, the run of `gha:attach`, the draft read
    again and `main`'s head read again, the draft published, `🌊 Pages` run
    on `main` for the release, the milestone opened at noon UTC a week after
    the released one's due date, each item moved into it by number, and
    the released milestone closed by number, as well as a dry run's reads
    alone, a second run that skips each step an earlier run took, whether
    it stopped after publishing, after opening the next milestone and moving
    one item, or after moving every item, and the milestone `--next` names
    opened in place of the next minor release's.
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
            {"milestones": (RELEASED, NEXT | {"title": "Backlog"})},
            [],
            "Milestone Backlog is titled outside the version form a milestone "
            "takes, such as 1.3",
            id = "unversioned"
        ),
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
    Asserts that the rollover sends no write where no milestone is open,
    an open one is titled outside the version form, no release carries the
    released milestone's version, the next milestone has no date, the next
    milestone an earlier run opened is due on a day other than the one
    this run would give it, or `--next` names a version no later than the
    released milestone's or takes a form other than a major and a minor
    version or one with a patch as well.
    """
    answered(**state)

    with raises(SystemExit, match=refusal):
        rolled(*words)

    assert not writes(fp.calls)


@mark.parametrize(
    "state, refused",
    [
        param(
            {"failing": ("data:login:earthdata",)},
            "No NASA Earthdata login is saved. Run `mise run data:login:earthdata` "
            "to save a new login, or register a free account at "
            f"{EarthdataLogin.registration}.",
            id = "login"
        ),
        param(
            {"uncommitted": " M README.md\n"},
            "the checkout holds uncommitted changes. Commit or set aside each change "
            "git status names.",
            id = "uncommitted"
        ),
        param(
            {"at": "0b1d2e3f"},
            f"the checkout is at 0b1d2e3f, where main heads {HEAD}. Run git switch "
            "--detach origin/main.",
            id = "off-main"
        ),
        *(
            param(
                {"runs": (*RUNS, {"conclusion": conclusion, "name": "Lint"})},
                f"the check suite on {HEAD} has not passed: Lint. Run gh run list "
                f"--commit {HEAD}, then wait for each run it lists or rerun it with gh "
                "run rerun.",
                id = f"check-{conclusion}"
            )
            for conclusion in ("failure", None)
        ),
        param(
            {"runs": ()},
            f"no check ran on {HEAD}. Run gh run list --commit {HEAD}",
            id = "no-checks"
        ),
        param(
            {"memory": 8 * 2**30},
            "the machine holds 8,192 MiB of memory, where mise run data:measure -- "
            "--check holds 12,894 MiB. Run the rollover on a machine holding more "
            "memory.",
            id = "memory"
        )
    ]
)
@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_each_condition_a_later_step_needs_refuses_before_any_fetch(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    fp       : FakeProcess,
    refused  : str,
    rolled   : Roller,
    state    : dict,
    words    : list[str]
):
    """
    Asserts that the rollover checks each condition a later step needs
    before any fetch, the logins, a clean checkout at `main`'s head with
    every check run on it passed, and the memory the heaviest check holds,
    and that one not holding prints its line with the command that settles
    it and stops a run and a dry run alike before `gha:attach` runs or
    GitHub is written.
    """
    answered(**state)

    with raises(SystemExit, match="Each refused line above names a condition"):
        rolled(*words)

    assert (
        f"refused: {refused}" in capsys.readouterr().out,
        [command for command in fp.calls if "gha:attach" in command],
        writes(fp.calls)
    ) == (True, [], [])


def test_a_refused_run_names_the_descriptions_it_drafted(
    answered     : Answerer,
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a run a condition refuses still names each description it
    drafted, so the run it points at never sends them unread.
    """
    answered(memory=8 * 2**30)
    for path in descriptions.values():
        path.unlink()

    with raises(SystemExit) as refusal:
        rolled()

    assert (
        f"It drafted {descriptions['closing']} and {descriptions['opening']}, shown "
            "above, to review before running again."
        in str(refusal.value)
    )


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
def test_a_description_file_not_yet_written_is_drafted_and_waits_for_approval(
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    missing      : tuple[str, ...],
    rolled       : Roller
):
    """
    Asserts that each description file that does not exist yet is drafted,
    the closing one from the pull requests merged into the released
    milestone and the opening one from the open issues, each leaving out
    what carries a label of the Fixes or the Tooling category, an unmerged
    pull request, and the issue number a title opens on, while a file
    already written stands as the override it is, and that the run then
    stops before it writes to GitHub, so a draft is approved before it is
    sent.
    """
    for option in missing:
        descriptions[option].unlink()

    with raises(SystemExit, match="Drafted .*, shown above, so mise run gha:roll sent"):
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
        } | {option: DRAFTED[option] for option in missing},
        []
    )


@mark.usefixtures("sent")
def test_a_dry_run_drafts_each_description_under_the_cache(
    capsys : CaptureFixture[str],
    data   : Store,
    fp     : FakeProcess,
    roll   : ModuleType
):
    """
    Asserts that a dry run naming no description file drafts both into the
    folder `.cache/roll/` keeps for the released milestone and prints each
    beneath the line sending it, writing nothing to GitHub.
    """
    roll.app(["--dry-run"], result_action="return_value")
    folder = Store.cache("roll") / "0.4"

    assert (
        {name: (folder / f"{name}.md").read_text(encoding="utf-8") for name in DRAFTED},
        "  - Load the gauges" in capsys.readouterr().out,
        writes(fp.calls)
    ) == (DRAFTED, True, [])


def test_a_rollover_under_refresh_names_the_refresh_in_the_command_to_run_again(
    answered     : Answerer,
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a rollover under `--refresh` whose `gha:attach` fails names
    the command to run again with `--refresh` after its other options.
    """
    answered(attaching=1, refresh=True)

    with raises(SystemExit, match="mise run gha:attach failed") as stopped:
        rolled("--refresh")

    assert (
        f"Run mise run gha:roll -- --closing={descriptions['closing']} "
        f"--opening={descriptions['opening']} --due=2026-10-22 --next=0.5 --refresh "
        "again"
    ) in str(stopped.value)


@mark.parametrize(
    "state, words, plan",
    [
        param(
            {},
            [],
            [
                PUBLISHING, "open 0.5, due 2026-10-22, with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "fresh"
        ),
        param(
            {},
            ["--due", "2026-10-29"],
            [
                PUBLISHING, "open 0.5, due 2026-10-29, with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "a-week-with-no-release"
        ),
        param(
            {"milestones": (RELEASED | {"due_on": None},)},
            ["--due", "2026-10-29"],
            [
                PUBLISHING, "open 0.5, due 2026-10-29, with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "undated-with-due"
        ),
        param(
            RESUMED,
            [],
            [
                "0.4.0 is published, deploy the site again",
                "0.5 is open as milestone 5, due 2026-10-22",
                "move 1 open issues and pull requests into 0.5: #64",
                "close 0.4 with {closing}:",
                SHIPPED
            ],
            id = "resumed"
        ),
        *(
            param(
                {},
                ["--next", given],
                [
                    PUBLISHING, "open 1.0, due 2026-10-22, with {opening}:",
                    OPENS, "move 2 open issues and pull requests into 1.0: #99, #64",
                    "close 0.4 with {closing}:", SHIPPED
                ],
                id = f"next-{given}"
            )
            for given in ["1.0", "1.0.0"]
        ),
        param(
            {},
            ["--next", "0.10"],
            [
                PUBLISHING, "open 0.10, due 2026-10-22, with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.10: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "next-two-digit-minor"
        ),
        param(
            {},
            ["--next", "0.4.1"],
            [
                PUBLISHING, "open 0.4.1, due 2026-10-22, with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.4.1: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "next-patch"
        ),
        param(
            {},
            ["--refresh"],
            [
                PUBLISHING.replace("gha:attach", "gha:attach --refresh"),
                "open 0.5, due 2026-10-22, with {opening}:", OPENS,
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}:",
                SHIPPED
            ],
            id = "refresh"
        ),
        *(
            param(
                RESUMED | {"milestones": (RELEASED, NEXT | {"title": "1.0"})},
                ["--next", given],
                [
                    "0.4.0 is published, deploy the site again",
                    "1.0 is open as milestone 5, due 2026-10-22",
                    "move 1 open issues and pull requests into 1.0: #64",
                    "close 0.4 with {closing}:",
                    SHIPPED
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
        *(() if plan[0].endswith("published, deploy the site again") else READY),
        *(line.format(**descriptions) for line in plan)
    ]


@mark.parametrize(
    "state, numbers, moving",
    [
        param(
            {},
            (70,),
            "3 open issues and pull requests into 0.5: #99, #64, #70",
            id = "one"
        ),
        param(
            {},
            (70, 71),
            "4 open issues and pull requests into 0.5: #99, #64, #70, #71",
            id = "two"
        ),
        param(
            RESUMED,
            (70,),
            "2 open issues and pull requests into 0.5: #64, #70",
            id = "published"
        )
    ]
)
def test_open_issues_in_the_released_milestone_pass_and_the_plan_moves_each(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    moving   : str,
    numbers  : tuple[int, ...],
    rolled   : Roller,
    state    : dict
):
    """
    Asserts that open issues left in the released milestone refuse nothing,
    whether the draft is unpublished or published, and that the plan's move
    line names each of them beside the other open items.
    """
    answered(
        **state,
        items = tuple(
            {
                "milestone" : RELEASED,
                "number"    : number,
                "title"     : f"Open {number}",
                "labels"    : []
            }
            for number in numbers
        )
    )
    rolled("--dry-run")

    out = capsys.readouterr().out
    assert ("refused:" in out, f"move {moving}" in out.splitlines()) == (False, True)


@mark.parametrize(
    "draft, differing",
    [
        param(None, list(ATTACHED), id="no draft"),
        param({}, [], id="every file the pack holds"),
        param(
            {"gnss.tar.zst": {"state": "starter"}},
            ["gnss.tar.zst"],
            id = "an upload cut short"
        ),
        param(
            {
                "coops.tar.zst"  : {"digest": "sha256:0000"},
                "erddap.tar.zst" : {"digest": None}
            },
            ["coops.tar.zst", "erddap.tar.zst"],
            id = "another digest or none"
        )
    ]
)
def test_the_shipment_names_each_file_its_draft_and_the_pack_hold_otherwise(
    data      : Store,
    differing : list[str],
    draft     : dict[str, dict] | None,
    roll      : ModuleType
):
    """
    Asserts that the shipment names every file `data/packs/` holds where no
    draft remains, none where the draft carries each one uploaded with its
    digest, and each file an upload cut short left as `starter` or whose
    listed digest is another or none.
    """
    packed(data, *ATTACHED)

    shipment = roll.Shipment(
        draft = None if draft is None else ListedRelease(
            assets   = [uploaded(name, **draft.get(name, {})) for name in ATTACHED],
            draft    = True,
            html_url = "u",
            tag_name = "0.4.0"
        ),
        milestones = [],
        released   = roll.Milestone.model_validate(RELEASED)
    )

    assert shipment.differing == differing


@mark.parametrize(
    "assets, holding, noticed",
    [
        param({}, (Release.notice,), False, id="draft carrying none"),
        param({Release.notice: {}}, (), False, id="pack holding none"),
        param(
            {Release.notice: {"digest": "sha256:0000"}},
            (Release.notice,),
            False,
            id = "another digest"
        ),
        param({Release.notice: {}}, (Release.notice,), True, id="the pack's own")
    ]
)
def test_the_shipment_reads_whether_the_draft_carries_the_pack_s_notice(
    assets  : dict[str, dict],
    data    : Store,
    holding : tuple[str, ...],
    noticed : bool,
    roll    : ModuleType
):
    """
    Asserts that the draft counts as carrying the notice only where the pack
    holds one and the draft lists its digest.
    """
    packed(data, *holding)

    shipment = roll.Shipment(
        draft = ListedRelease(
            assets   = [uploaded(name, **asset) for name, asset in assets.items()],
            draft    = True,
            html_url = "u",
            tag_name = "0.4.0"
        ),
        milestones = [],
        released   = roll.Milestone.model_validate(RELEASED)
    )

    assert shipment.noticed is noticed


@mark.parametrize(
    "later, released, version",
    [
        param("0.10", "0.9", "0.9.0", id="minor"),
        param("1.0.10", "1.0.9", "1.0.9", id="patch")
    ]
)
def test_the_released_milestone_is_the_open_one_of_the_lowest_version(
    answered   : Answerer,
    capsys     : CaptureFixture[str],
    later      : str,
    listed     : Lister,
    milestoned : Lister,
    released   : str,
    rolled     : Roller,
    version    : str
):
    """
    Asserts that the rollover reads the open milestone of the lowest version
    as the released one, comparing each part of the version as a number, so
    `0.9` ships ahead of `0.10` and `1.0.9` ahead of `1.0.10`, and publishes
    the release its title pads to three parts. The listing is registered
    ahead of the defaults, so it is the first answer the task reads.
    """
    milestoned(
        [NEXT | {"number": 10, "title": later}, RELEASED | {"title": released}]
    )
    listed(
        "releases",
        [
            {
                "draft"    : True,
                "html_url" : "u",
                "tag_name" : version,
                "assets"   : []
            }
        ]
    )
    answered()

    rolled("--dry-run")

    assert capsys.readouterr().out.splitlines()[len(READY)] == PUBLISHING.replace(
        "0.4.0",
        version
    )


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


@mark.parametrize(
    "state",
    [
        param({}, id="whole"),
        param(
            {
                "attached" : frozendict.fromkeys((*PIECED, Release.site), {}),
                "holding"  : PIECED
            },
            id = "in pieces"
        ),
        param(
            {"attached": frozendict.fromkeys((*ATTACHED, "notes.txt"), {})},
            id = "beside a file of no tar"
        )
    ]
)
def test_the_rollover_publishes_a_draft_holding_every_tar_from_mains_head(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller,
    state    : dict
):
    """
    Asserts that the rollover publishes the draft once `gha:attach`
    leaves it holding, for every tar a `Pack` names, exactly the files
    `data/packs/` holds, whole or in pieces, each uploaded with the digest
    of the file there, beside a file of no tar, and `main` heads the same
    commit after the run as before it, then runs `🌊 Pages` on `main` for
    the release it published.
    """
    answered(**state)

    rolled()

    assert fp.calls.index(REDEPLOY) == fp.calls.index(PUBLISH) + 1


@mark.parametrize(
    "state, refusal",
    [
        param({"attaching": 1}, "mise run gha:attach failed", id="attach failing"),
        param(
            {"reread": (False,)},
            "0.4.0 was published while the data were packed",
            id = "published meanwhile"
        ),
        param(
            {"attached": frozendict.fromkeys(ATTACHED[1:], {})},
            "0.4.0 and data/packs/ differ in catalog.tar.zst",
            id = "a tar missing"
        ),
        param(
            {
                "attached": frozendict.fromkeys(ATTACHED, {}) | {
                    "coops.tar.zst" : {"state": "starter"},
                    "gnss.tar.zst"  : {"state": "starter"}
                }
            },
            "0.4.0 and data/packs/ differ in coops.tar.zst, gnss.tar.zst",
            id = "an upload cut short"
        ),
        param(
            {"attached": frozendict.fromkeys(ATTACHED[:-1], {})},
            f"0.4.0 and data/packs/ differ in {Release.site}",
            id = "the site missing"
        ),
        param(
            {
                "attached": frozendict.fromkeys(ATTACHED, {}) | {
                    Release.site: {"state": "starter"}
                }
            },
            f"0.4.0 and data/packs/ differ in {Release.site}",
            id = "the site cut short"
        ),
        param(
            {
                "attached": frozendict.fromkeys(ATTACHED, {}) | {
                    "erddap.tar.zst" : {"digest": "sha256:0000"},
                    "geoid.tar.zst"  : {"digest": None}
                }
            },
            "0.4.0 and data/packs/ differ in erddap.tar.zst, geoid.tar.zst",
            id = "another digest or none"
        ),
        param(
            {
                "attached" : frozendict.fromkeys((*PIECED, f"{UNSMOOTHED}.3"), {}),
                "holding"  : PIECED
            },
            f"0.4.0 and data/packs/ differ in {UNSMOOTHED}.3",
            id = "a piece past a count that shrank"
        ),
        param(
            {"holding": PIECED},
            f"0.4.0 and data/packs/ differ in {UNSMOOTHED}, {UNSMOOTHED}.1, "
            f"{UNSMOOTHED}.2",
            id = "a tar whole where the pack holds pieces"
        ),
        param(
            {"heads": (HEAD, "0b1d2e3f")},
            f"main moved from {HEAD} to 0b1d2e3f after the data were packed",
            id = "main moved"
        )
    ]
)
def test_the_rollover_publishes_nothing_until_the_draft_holds_every_tar_from_mains_head(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    refusal      : str,
    rolled       : Roller,
    state        : dict
):
    """
    Asserts that the rollover stops before it publishes or writes anything
    else where `gha:attach` fails, the release is published while it runs,
    the draft and `data/packs/` then hold a tar's files otherwise, as one
    missing, one an upload cut short, one listing another digest or none,
    a piece past a count that shrank, or the tar whole where the pack holds
    pieces, naming each, or `main` heads another commit after the run than
    before it, naming the command to run again.
    """
    answered(**state)

    with raises(SystemExit, match=refusal) as stopped:
        rolled()

    assert (
        f"Run mise run gha:roll -- --closing={descriptions['closing']} "
        f"--opening={descriptions['opening']} --due=2026-10-22 --next=0.5 again"
    ) in str(stopped.value)
    assert not writes(fp.calls)


def test_a_run_after_the_dry_run_sends_the_drafts_it_approved(
    data : Store,
    roll : ModuleType,
    sent : list[str]
):
    """
    Asserts that a run naming no description file, once a dry run drafted
    both under `.cache/roll/`, sends them as they stand there, so the
    approval of the dry run's plan stands for the text sent.
    """
    folder = Store.cache("roll") / "0.4"
    folder.mkdir(parents=True)
    for name, text in DRAFTED.items():
        (folder / f"{name}.md").write_text(text, encoding="utf-8")

    roll.app([], result_action="return_value")

    assert [
        loads(body)["description"] for body in sent if "description" in loads(body)
    ] == [DRAFTED["opening"], DRAFTED["closing"]]


def test_the_rollover_stops_at_its_confirm_prompt_without_a_terminal():
    """
    Asserts that `mise run gha:roll` asks for confirmation before the task
    runs, so a run with no terminal to answer it exits 1 naming the prompt.
    The prompt stops the run before the task reads GitHub or the checkout.
    """
    ran = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "gha:roll"],
        capture_output = True,
        cwd            = ROOT,
        stdin          = DEVNULL,
        text           = True
    )

    assert (ran.returncode, "requires confirmation" in ran.stderr) == (1, True)


def test_the_rollover_under_refresh_runs_attach_under_refresh(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller
):
    """
    Asserts that the rollover's `--refresh` runs `gha:attach --refresh`, so
    every fetch asks its source for every file again, before it publishes.
    """
    answered(refresh=True)

    rolled("--refresh")

    assert (
        ["mise", "run", "--yes", "gha:attach", "--refresh"] in fp.calls,
        PUBLISH in fp.calls
    ) == (True, True)


def writes(calls: list[list[str]]) -> list[list[str]]:
    """
    Keeps each command among `calls` that writes to GitHub.
    """
    return [
        command
        for command in calls
        if {"--method", "edit", "workflow"} & set(command)
    ]
