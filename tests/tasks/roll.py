"""
Pins the `gh` commands the rollover task sends and the body each
write carries, loading the task with every `gh` command answered by
`pytest-subprocess` and every read of a commit's `packs.json` by `pinning`,
so no test reaches GitHub or `git`. The commands a rollover, a dry run, and
a rollover finishing an earlier run's work send are compared against a plain
snapshot under `fixtures/roll/`, so a change to what the task sends GitHub
reads as a diff.
"""

from collections.abc   import Callable, Collection, Iterable, Mapping, Sequence
from common.hooks      import ROOT
from common.releases   import PIECED, tarred, uploaded
from common.tasks      import Drafter, HEAD, Header, Lister, Pinner, TaskLoader, transcribed
from contextlib        import AbstractContextManager, nullcontext
from datetime          import timedelta
from json              import dumps, loads
from pathlib           import Path
from pytest            import CaptureFixture, FixtureRequest, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from shlex             import join
from shutil            import copyfile
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from sys               import executable
from task_io           import GhCall, ListedRelease
from types             import ModuleType

from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Pack, Packs, Pin, Release
from tidemark.sources.storage.store      import Fingerprint, Store
from tidemark.tooling.repo.replays       import Check, Checked, Replay

pytestmark    = mark.reads(".mise")
type Answerer = Callable[..., list[str]]
type Roller   = Callable[..., None]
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
    "number"      : 5,
    "title"       : "0.5"
}
PINNED = (*(pack.asset for pack in Pack), Release.notice)
"""
The files `packs.json` pins where every tar is whole.
"""
ATTACHED = (*PINNED, Release.site)
"""
The files a draft carries once `gha:attach` has put the pinned files and
the site on it.
"""
LISTED = [
    "gh", "run", "list", "--commit", HEAD, "--json", "conclusion,status,workflowName"
]
MOVED      = "0b1d2e3f"
PUBLISH    = ["gh", "release", "edit", "0.4.0", "--draft=false", "--target", HEAD]
PUBLISHING = (
    f"wait for 🌊 CI, 🌊 Draft, 🌊 Pages on {HEAD}, check the tars packs.json pins "
    "against its parts.json, put the files it pins and the site on 0.4.0 through "
    f"gha:attach, replay 0.4.0 from the files it carries, publish it at {HEAD}, and "
    "deploy the site again"
)
REDEPLOY = [
    "gh", "workflow", "run", "pages.yml",
    "--ref", "main", "--raw-field", "published=0.4.0"
]
READY = [
    f"ready: {len(PINNED)} of the {len(PINNED)} files packs.json on {HEAD} pins "
    "to the draft differ there, each kept in .cache/releases/",
    f"ready: the runs on {HEAD}: 🌊 CI passed, 🌊 Draft passed, 🌊 Pages passed"
]
TIDINGS = f"{'#' * 3} 🌊 Tidings"
"""
The header every drafted description sets over its bullets.
"""
OPENS    = "  The release that opens."
RELEASED = {
    "description" : "The fourth release.\n",
    "number"      : 4,
    "title"       : "0.4"
}
RUNS = (
    {"conclusion": "", "status": "in_progress", "workflowName": "🌊 Pages"},
    {"conclusion": "success", "status": "completed", "workflowName": "🌊 CI"},
    {"conclusion": "skipped", "status": "completed", "workflowName": "🌊 Draft"},
    {"conclusion": "success", "status": "completed", "workflowName": "🌊 Pages"},
    {"conclusion": "failure", "status": "completed", "workflowName": "Tests"}
)
"""
The runs `gh run list` lists on `HEAD`, newest first, every watched one
finished, each but `🌊 Pages` once, and a run no release waits on failed.
"""
SHIPPED    = "  The release that shipped."
UNSMOOTHED = Pack.SWOT_UNSMOOTHED.asset

DRAFTED = {
    "closing" : f"The 0.4 release of *Tidemark*.\n\n{TIDINGS}\n\n- Load the gauges\n",
    "opening" : f"The 0.5 release of *Tidemark*.\n\n{TIDINGS}\n\n- Item 99\n"
}
FINISHED = (RUNS[1:],) * 2
"""
The runs each read before `gha:attach` lists, the one `Preflight` makes and
the one the rollover waits on.
"""
INSTALLS = (
    ["mise", "install", "--quiet"],
    ["mise", "x", "--", "uv", "sync", "--quiet"],
    ["mise", "run", "site:install"]
)
"""
The installs `Matching.ran` runs in its clone, in turn.
"""

HELD    = {64: RELEASED, 99: None}
RESUMED = {"milestones": (RELEASED, NEXT), "moved": (99,), "releases": (False,)}


@fixture
def answered(
    drafted     : Drafter,
    fp          : FakeProcess,
    headed      : Header,
    listed      : Lister,
    monkeypatch : MonkeyPatch,
    pinning     : Pinner,
    roll        : ModuleType
) -> Answerer:
    """
    Answers every command the rollover sends through `fp`, where the open
    issues and pull requests are `ITEMS`, issue 99 and pull request 64,
    each in the milestone `HELD` gives it until an earlier run moved it, the
    items closed in the released milestone are `MERGED`, and the milestone
    the rollover opens is number 5. The rollover reads the runs again with
    no pause between reads, and the check of the tars `packs.json` pins runs
    no clone.

    Returns:
        A function that registers those answers beside the open milestones,
        the releases carrying `0.4.0`, and the items an earlier run already
        moved into the next milestone, and returns the list each body a
        write sends lands in, in the order sent.
    """
    monkeypatch.setattr(roll.Runs, "pause", timedelta(0))

    def answer(
        *,
        after      : tuple[tuple[bool, ...], Mapping[str, Mapping]] | None = None,
        attached   : Mapping[str, Mapping] = frozendict.fromkeys(ATTACHED, {}),
        attaching  : int               = 0,
        failing    : Iterable[Checked] = (),
        heads      : tuple[str, ...]   = (HEAD,) * 5,
        items      : tuple[dict, ...]  = (),
        kept       : Sequence[str] | None     = None,
        milestones : tuple[dict, ...]         = (RELEASED,),
        moved      : tuple[int, ...]          = (),
        pinned     : Sequence[str]            = PINNED,
        pinned_at  : tuple[str, ...]          = (HEAD,),
        releases   : tuple[bool, ...]         = (True,),
        replaying  : Iterable[Checked]        = (),
        reread     : tuple[bool, ...] | None  = None,
        runs       : Sequence[Sequence[dict]] = FINISHED
    ) -> list[str]:
        """
        Registers the answer to each read and each write the rollover sends,
        the open milestones answered alike to the read ahead of `gha:attach`
        and the read after it, and the releases answered as `releases`
        gives them to the second, or alike where it gives none, and to
        the read after the replay as `after` gives them beside the files
        the draft then carries, or as the second where it gives none, each
        release given by whether it is a draft and carrying no file ahead
        of `gha:attach` and after it each file `attached` names, uploaded
        with the digest `uploaded` lists for its name or with the digest and
        the state a case gives it, beside the run of `gha:attach`, exiting
        with `attaching`, and the commits each read of `main`'s head gives
        in turn from `heads`. The commit each of `pinned_at` names pins
        `pinned`, each kept in the release cache, or those `kept` names,
        each read of the runs on `HEAD` lists the next of `runs`, each check
        of the tars `Matching.read` runs passes but those `failing` names,
        and each check of the replay `Matching.replayed` runs passes but
        those `replaying` names, each printing a line naming a gauge.
        """
        pinning(*pinned, heads=pinned_at, kept=kept)
        for method, checked, failed in (
            ("read", roll.Matching.checked, failing),
            ("replayed", tuple(Replay.checks), replaying)
        ):
            monkeypatch.setattr(roll.Matching, method, checks(checked, failed))
        listed(
            "issues?milestone=4&state=closed",
            [item | {"milestone": RELEASED} for item in MERGED]
        )

        uploading = (reread or releases, attached)
        sent      = []
        for drafts, carried in ((releases, {}), uploading, after or uploading):
            drafted(
                assets = [uploaded(name, **asset) for name, asset in carried.items()],
                drafts     = drafts,
                milestones = milestones
            )
        headed(*heads)
        for listing in runs:
            fp.register(LISTED, stdout=dumps(list(listing)))
        fp.register(["gh", "workflow", "run", "ci.yml", "--ref", "main"])
        fp.register(["mise", "run", "--yes", "gha:attach"], returncode=attaching)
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
            stdout         = dumps(NEXT)
        )
        for path in [*(f"issues/{number}" for number in ITEMS), "milestones/4"]:
            fp.register(
                GhCall.api(path, "--silent", body={}, method="PATCH").argv,
                stdin_callable = sent.append
            )

        return sent

    return answer


@fixture
def checking(fp: FakeProcess, monkeypatch: MonkeyPatch) -> Callable[[bool], None]:
    """
    Makes the function pointing the compare and measure checks at Python
    programs this interpreter runs, which `fp` lets through, since
    pytest-subprocess 1.6.0 fakes an asyncio process with a pipe transport
    Python 3.15 cannot finalize. The measure check passes, and the compare
    check prints `Hohonu_tide_Bath_ME holds other readings` to stderr and
    fails where it is told to.

    Returns:
        The function taking whether the compare check fails.
    """
    def pointing(failing: bool):
        """
        Points both checks at their programs and lets each through `fp`.
        """
        checks = {
            **Replay.checks,
            Checked.COMPARE : (
                executable, "-c",
                "from sys import exit, stderr\n"
                "print('Hohonu_tide_Bath_ME holds other readings', file=stderr)\n"
                f"exit({int(failing)})\n"
            ),
            Checked.MEASURE : (executable, "-c", "pass")
        }
        monkeypatch.setattr(Replay, "checks", checks)

        for name in (Checked.COMPARE, Checked.MEASURE):
            fp.pass_command(list(checks[name]))

    return pointing


@fixture
def cloning(data: Store, fp: FakeProcess, monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Answers the clone of the checkout at `HEAD` that `Matching.ran` makes
    under `tmp_path`, as the sweep's scratch directory, creating its working
    tree, and its installs of the toolchain, the locked packages, and the
    site's packages, through `fp`, with `Store` rooted at `tmp_path` by
    `data`.
    """
    monkeypatch.setenv("HOOKS_SCRATCH_DIR", str(tmp_path))
    fp.register(
        ["git", "clone", "--quiet", "--shared", ".", fp.any()],
        callback = lambda process: Path(process.args[-1]).mkdir(parents=True)
    )
    fp.register(
        ["git", "-C", fp.any(max=1, min=1), "checkout", "--quiet", "--detach", HEAD]
    )
    for step in INSTALLS:
        fp.register(step)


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


def checks(checked: Iterable[Checked], failing: Collection[Checked]) -> classmethod:
    """
    Stands in for a constructor of `Matching` that runs no clone, its checks
    each of `checked`, passing but those `failing` names, each printing a
    line naming a gauge.
    """
    return classmethod(
        lambda cls, *_: cls(
            checks = tuple(
                Check(
                    command = join(Replay.checks[name]),
                    lines   = [f"Hohonu_tide_Bath_ME fails {name}"],
                    passed  = name not in failing
                )
                for name in checked
            )
        )
    )


def opened(numbers: Iterable[int]) -> tuple[dict, ...]:
    """
    Lists an open issue in the released milestone for each of `numbers`,
    titled for its number.
    """
    return tuple(
        {
            "milestone" : RELEASED,
            "number"    : number,
            "title"     : f"Open {number}",
            "labels"    : []
        }
        for number in numbers
    )


@mark.parametrize(
    "sent, words",
    [
        param({}, [], id="sent"),
        param(
            {"milestones": (RELEASED | {"due_on": "2026-10-22T00:00:00Z"},)},
            [],
            id = "dated"
        ),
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
    `main` heads, the runs on that commit read before the plan and again
    before the upload, the run of `gha:attach`, the draft read again and
    `main`'s head read again, both read once more after the replay, the
    draft published at that commit in one `gh release edit`, `🌊 Pages` run
    on `main` for the release, the milestone opened with no due date, even
    where the released one carries one, each item moved into it by number,
    and the released milestone closed by number, as well as a dry run's
    reads alone, a second run that skips each step an earlier run took,
    whether it stopped after publishing, after opening the next milestone
    and moving one item, or after moving every item, and the milestone
    `--next` names opened in place of the next minor release's.
    """
    rolled(*words)

    assert transcribed(fp.calls, sent) == snapshot


def test_a_change_fixes_or_tooling_files_takes_no_theme(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller
):
    """
    Asserts that an open issue carrying a label `.github/release.yml` files
    under `🦞 Fixes` or `⛵ Tooling` leaves the count of changes that take a
    tiding, so four themes stand for four such changes beside two that take
    none, where six would need five themes.
    """
    answered(
        items = opened(range(70, 73)) + tuple(
            issue | {"labels": [{"name": label}]}
            for issue, label in zip(opened((73, 74)), ["🦞 bug", "⛵ tooling"])
        )
    )
    descriptions["opening"].write_text(
        f"The release that opens.\n\n{TIDINGS}\n\n"
        + "".join(f"- The theme numbered {theme}\n" for theme in range(4)),
        encoding = "utf-8"
    )

    rolled("--dry-run")

    assert not writes(fp.calls)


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
def test_a_rollover_without_a_release_or_a_later_milestone_sends_nothing(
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
    released milestone's version, or `--next` names a version no later than
    the released milestone's or takes a form other than a major and a minor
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
            {"pinned_at": ()},
            f"{HEAD} pins no release files in packs.json. Run mise run data:pack, "
            "then merge the packs.json it writes.",
            id = "no record"
        ),
        param(
            {"kept": PINNED[1:]},
            f".cache/releases/ lacks {PINNED[0]}, which packs.json on {HEAD} pins. "
            "Run mise run data:pack from a checkout of that commit on the machine "
            "holding the data it was packed from.",
            id = "uncached"
        ),
        param(
            {
                "runs": (
                    (
                        {
                            "conclusion"   : "failure",
                            "status"       : "completed",
                            "workflowName" : "🌊 Draft"
                        },
                        *RUNS
                    ),
                )
            },
            f"the runs on {HEAD}: 🌊 CI passed, 🌊 Draft failed, 🌊 Pages in progress. "
            "Run gh run rerun on each that failed, or merge a fix to main.",
            id = "failed"
        )
    ]
)
@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_each_condition_a_later_step_needs_refuses_before_any_wait(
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
    before it waits on anything, a `packs.json` at `main`'s head, each file
    it pins that the draft lacks kept in `.cache/releases/`, and no run the
    release waits on failed there, and that one not holding prints its line
    with the command that settles it and stops a run and a dry run alike
    before `gha:attach` runs or GitHub is written.
    """
    answered(**state)

    with raises(SystemExit, match="Each refused line above names a condition"):
        rolled(*words)

    assert (
        f"refused: {refused}" in capsys.readouterr().out,
        [command for command in fp.calls if "gha:attach" in command],
        writes(fp.calls)
    ) == (True, [], [])


def test_a_draft_past_six_themes_shows_with_the_plan_and_refuses_on_the_next_run(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller
):
    """
    Asserts that the dry run drafting an opening description of seven
    bullets prints it beneath the plan, and that the run after it, reading
    the file unchanged, stops before it writes to GitHub. `fp` keeps each
    answer past its first read, so the second run reads the same ones.
    """
    fp.keep_last_process(True)
    answered(
        items = opened(range(70, 76))
    )
    descriptions["opening"].unlink()
    rolled("--dry-run")

    with raises(SystemExit, match="7 bullets .*, more than the 6 themes"):
        rolled("--dry-run")

    assert ("  - Open 75" in capsys.readouterr().out, writes(fp.calls)) == (True, [])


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
    "themes, told, expectation",
    [
        param(4, 4, nullcontext(), id="four-of-four"),
        param(
            4,
            5,
            raises(SystemExit, match="4 bullets .*, fewer than the 5 themes a mile"),
            id = "four-of-five"
        ),
        param(5, 5, nullcontext(), id="five"),
        param(6, 5, nullcontext(), id="six"),
        param(
            7,
            5,
            raises(SystemExit, match="7 bullets .*, more than the 6 themes"),
            id = "seven"
        )
    ]
)
def test_a_description_holds_five_or_six_themes_or_fewer_below_five_changes(
    answered     : Answerer,
    descriptions : dict[str, Path],
    expectation  : AbstractContextManager,
    fp           : FakeProcess,
    rolled       : Roller,
    themes       : int,
    told         : int
):
    """
    Asserts that the opening description's Tidings header carries five or
    six bullets where the open issues hold five or more changes that take a
    tiding, and six or fewer otherwise, and that a description past either
    bound stops the rollover before it writes to GitHub. The open issues are
    issue 99 beside one more for each change `told` counts past it.
    """
    answered(
        items = opened(range(70, 69 + told))
    )
    descriptions["opening"].write_text(
        f"The release that opens.\n\n{TIDINGS}\n\n"
        + "".join(f"- The theme numbered {theme}\n" for theme in range(themes)),
        encoding = "utf-8"
    )

    with expectation:
        rolled("--dry-run")

    assert not writes(fp.calls)


@mark.parametrize(
    "tidings",
    [
        param(
            f"{TIDINGS}\n\n* One\n* Two\n* Three\n\n+ Four\n+ Five\n",
            id = "asterisk-and-plus"
        ),
        param(
            f"{TIDINGS} \n\n" + "".join(f"- Theme {n}\n" for n in range(5)),
            id = "header-trailing-space"
        ),
        param(
            f"{TIDINGS}\n\n- One\n- Two\n\n```text\n# A hash line\n```\n\n"
            "- Three\n- Four\n- Five\n",
            id = "hash-in-fence"
        ),
        param(
            f"{TIDINGS}\n\n"
            + "".join(f"- Theme {n}\n" for n in range(6))
            + "  - A detail of the last theme\n\n"
            + f"{'#' * 3} 🦞 Fixes\n\n- A fix\n",
            id = "nested-and-next-header"
        )
    ]
)
def test_only_the_top_level_bullets_under_the_tidings_header_count_as_themes(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller,
    tidings      : str
):
    """
    Asserts that the themes of a description are the top-level list items
    CommonMark reads under its Tidings header, whatever bullet marks them
    or space follows the header, up to the next header, and that neither a
    nested item nor a hash line inside a fenced block changes the count, so
    each description stands for the five changes the open issues hold.
    """
    answered(
        items = opened(range(70, 74))
    )
    descriptions["opening"].write_text(
        f"The release that opens.\n\n{tidings}",
        encoding = "utf-8"
    )

    rolled("--dry-run")

    assert not writes(fp.calls)


def test_a_milestone_github_refuses_to_open_moves_nothing(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller,
    subtests : Subtests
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


    for command in fp.calls:
        with subtests.test(command=command):
            assert "PATCH" not in command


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


@mark.parametrize(
    "state, words, plan",
    [
        param(
            {},
            [],
            [
                PUBLISHING, "open 0.5 with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "fresh"
        ),
        param(
            RESUMED,
            [],
            [
                "0.4.0 is published, deploy the site again",
                "0.5 is open as milestone 5",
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
                    PUBLISHING, "open 1.0 with {opening}:",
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
                PUBLISHING, "open 0.10 with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.10: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "next-two-digit-minor"
        ),
        param(
            {},
            ["--next", "0.4.1"],
            [
                PUBLISHING, "open 0.4.1 with {opening}:",
                OPENS, "move 2 open issues and pull requests into 0.4.1: #99, #64",
                "close 0.4 with {closing}:", SHIPPED
            ],
            id = "next-patch"
        ),
        *(
            param(
                RESUMED | {"milestones": (RELEASED, NEXT | {"title": "1.0"})},
                ["--next", given],
                [
                    "0.4.0 is published, deploy the site again",
                    "1.0 is open as milestone 5",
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
    it opens with its description, the number of each item it moves, and the
    milestone it closes with its description, naming each step an earlier
    run already took, and the milestone `--next` names in place of the next
    minor release's, ordered by version rather than as text, with a patch
    as well or with a patch of zero left out of its title, an earlier run
    having opened it or not.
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
        items = opened(numbers)
    )
    rolled("--dry-run")

    out = capsys.readouterr().out
    assert ("refused:" in out, f"move {moving}" in out.splitlines()) == (False, True)


@mark.parametrize(
    "pinned, carried, differing",
    [
        param(PINNED, {}, list(ATTACHED), id="nothing carried"),
        param(PINNED, dict.fromkeys(ATTACHED, {}), [], id="every file"),
        param(
            PINNED,
            dict.fromkeys(ATTACHED, {}) | {"gnss.tar.zst": {"state": "starter"}},
            ["gnss.tar.zst"],
            id = "an upload cut short"
        ),
        param(
            PINNED,
            dict.fromkeys(ATTACHED, {}) | {
                "coops.tar.zst"  : {"digest": "sha256:0000"},
                "erddap.tar.zst" : {"digest": None}
            },
            ["coops.tar.zst", "erddap.tar.zst"],
            id = "another digest or none"
        ),
        param(
            PINNED,
            dict.fromkeys(ATTACHED, {}) | {Release.site: {"state": "starter"}},
            [Release.site],
            id = "the site cut short"
        ),
        param(
            PIECED,
            dict.fromkeys((*PIECED, UNSMOOTHED, f"{UNSMOOTHED}.3", Release.site), {}),
            [UNSMOOTHED, f"{UNSMOOTHED}.3"],
            id = "a tar whole and a piece past the count"
        )
    ]
)
def test_the_shipment_names_each_file_its_draft_and_the_record_hold_otherwise(
    carried   : dict[str, dict],
    differing : list[str],
    pinned    : tuple[str, ...],
    pinning   : Pinner,
    roll      : ModuleType
):
    """
    Asserts that the shipment names each file of a tar the draft carries
    that `packs.json` does not pin, then each pinned file the draft lacks,
    carries cut short, or lists under another digest or none, then the site
    where the draft lacks it whole, and none where the draft carries every
    one.
    """
    shipment = roll.Shipment(
        draft = ListedRelease(
            assets   = [uploaded(name, **asset) for name, asset in carried.items()],
            draft    = True,
            html_url = "u",
            tag_name = "0.4.0"
        ),
        milestones = [],
        released   = roll.Milestone.model_validate(RELEASED)
    )

    assert shipment.differing(pinning(*pinned)) == differing


def test_a_refused_run_names_the_descriptions_it_drafted(
    answered     : Answerer,
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a run a condition refuses still names each description it
    drafted, so the run it points at never sends them unread.
    """
    answered(pinned_at=())
    for path in descriptions.values():
        path.unlink()

    with raises(SystemExit) as refusal:
        rolled()

    assert (
        f"It drafted {descriptions['closing']} and {descriptions['opening']}, shown "
            "above, to review before running again."
        in str(refusal.value)
    )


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
    load_task    : TaskLoader,
    subtests     : Subtests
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


    for line in (1, 2):
        with subtests.test(line=line):
            assert f"{descriptions['closing']}:{line}:" in printed


@mark.parametrize(
    "state",
    [
        param({}, id="whole"),
        param(
            {
                "attached" : frozendict.fromkeys((*PIECED, Release.site), {}),
                "pinned"   : PIECED
            },
            id = "in pieces"
        ),
        param(
            {"attached": frozendict.fromkeys((*ATTACHED, "notes.txt"), {})},
            id = "beside a file of no tar"
        )
    ]
)
def test_the_rollover_publishes_the_draft_at_the_commit_it_read_in_one_step(
    answered : Answerer,
    fp       : FakeProcess,
    rolled   : Roller,
    state    : dict
):
    """
    Asserts that the rollover publishes the draft at `main`'s head, in one
    `gh release edit` naming the commit as its target, once `gha:attach`
    leaves it carrying every file the `packs.json` there pins under its
    digest, whole or in pieces, and the site, beside a file of no tar, and
    `main` heads the same commit after the run as before it, then runs `🌊
    Pages` on `main` for the release it published, leaving the release cache
    holding no file that `packs.json` leaves out.
    """
    answered(**state)
    earlier = Release.cache() / ("0" * 64)
    earlier.write_bytes(b"earlier")

    rolled()

    assert (fp.calls.index(REDEPLOY), earlier.exists()) == (
        fp.calls.index(PUBLISH) + 1,
        False
    )


@mark.parametrize(
    "runs, printed",
    [
        param(
            (RUNS[2:], RUNS[2:], RUNS[2:], RUNS[1:]),
            ["started 🌊 CI on main", "waiting on 🌊 CI"],
            id = "starting 🌊 CI"
        ),
        param(
            (RUNS[1:], RUNS, RUNS, RUNS, RUNS[1:]),
            ["waiting on 🌊 Pages", "waiting on 🌊 Pages"],
            id = "a run in progress"
        )
    ]
)
def test_the_rollover_waits_for_each_run_it_watches_before_it_attaches(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    fp       : FakeProcess,
    rolled   : Roller,
    runs     : tuple[tuple[dict, ...], ...],
    printed  : list[str]
):
    """
    Asserts that the rollover starts `🌊 CI` on `main` where it has not run
    on `main`'s head, since no push to `main` starts it, and reads the runs
    again until each it watches has finished, printing which it waits on
    before each pause, then runs `gha:attach` and publishes.
    """
    answered(heads=(HEAD,) * (len(runs) + 3), runs=runs)

    rolled()

    assert (
        [line for line in capsys.readouterr().out.splitlines() if line in printed],
        ["gh", "workflow", "run", "ci.yml", "--ref", "main"] in fp.calls,
        PUBLISH in fp.calls
    ) == (printed, "started 🌊 CI on main" in printed, True)


@mark.parametrize(
    "state, refusal",
    [
        param(
            {
                "runs": (
                    RUNS[1:],
                    (
                        {
                            "conclusion"   : "cancelled",
                            "status"       : "completed",
                            "workflowName" : "🌊 Pages"
                        },
                        *RUNS[1:]
                    )
                )
            },
            f"🌊 Pages failed on {HEAD}",
            id = "a run failing meanwhile"
        ),
        param(
            {"heads": (HEAD, HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED}, so",
            id = "main moved while waiting"
        ),
        param(
            {"runs": (RUNS[2:],) * 2, "heads": (HEAD, HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED}, so",
            id = "main moved before 🌊 CI ran"
        ),
        param(
            {
                "runs": (
                    RUNS[1:],
                    RUNS,
                    (
                        {
                            "conclusion"   : "failure",
                            "status"       : "completed",
                            "workflowName" : "🌊 Draft"
                        },
                        *RUNS
                    )
                )
            },
            f"🌊 Draft failed on {HEAD}, so",
            id = "a run failing while another runs"
        ),
        param({"attaching": 1}, "mise run gha:attach failed", id="attach failing"),
        param(
            {"reread": (False,)},
            "0.4.0 was published while the files went up",
            id = "published meanwhile"
        ),
        param(
            {"attached": frozendict.fromkeys(ATTACHED[1:], {})},
            f"0.4.0 and packs.json on {HEAD} differ in catalog.tar.zst",
            id = "a tar missing"
        ),
        param(
            {
                "attached": frozendict.fromkeys(ATTACHED, {}) | {
                    "coops.tar.zst" : {"state": "starter"},
                    "gnss.tar.zst"  : {"digest": "sha256:0000"}
                }
            },
            f"0.4.0 and packs.json on {HEAD} differ in coops.tar.zst, gnss.tar.zst",
            id = "an upload cut short or another digest"
        ),
        param(
            {"attached": frozendict.fromkeys(PINNED, {})},
            f"0.4.0 and packs.json on {HEAD} differ in {Release.site}",
            id = "the site missing"
        ),
        param(
            {
                "attached" : frozendict.fromkeys(
                    (*PIECED, f"{UNSMOOTHED}.3", Release.site),
                    {}
                ),
                "pinned"   : PIECED
            },
            f"0.4.0 and packs.json on {HEAD} differ in {UNSMOOTHED}.3",
            id = "a piece past a count that shrank"
        ),
        param(
            {"heads": (HEAD, HEAD, HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED} while the files went up",
            id = "main moved while the files went up"
        ),
        param(
            {
                "after": (
                    (True,),
                    frozendict.fromkeys(ATTACHED, {}) | {
                        "coops.tar.zst" : {"digest": "sha256:0000"},
                        "gnss.tar.zst"  : {"state": "starter"}
                    }
                )
            },
            "coops.tar.zst, gnss.tar.zst changed on 0.4.0 after the replay read it",
            id = "a file replaced after the replay"
        ),
        param(
            {"after": ((True,), frozendict.fromkeys((*ATTACHED, "notes.txt"), {}))},
            "notes.txt changed on 0.4.0 after the replay read it",
            id = "a file added after the replay"
        ),
        param(
            {"after": ((True,), frozendict.fromkeys(ATTACHED[1:], {}))},
            "catalog.tar.zst changed on 0.4.0 after the replay read it",
            id = "a file removed after the replay"
        ),
        param(
            {"heads": (HEAD,) * 4 + (MOVED,)},
            f"main moved from {HEAD} to {MOVED} after the replay",
            id = "main moved after the replay"
        ),
        param(
            {"after": ((False,), frozendict.fromkeys(ATTACHED, {}))},
            "0.4.0 was published after the replay",
            id = "published after the replay"
        )
    ]
)
def test_the_rollover_publishes_nothing_until_the_draft_carries_every_pinned_file(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    refusal      : str,
    rolled       : Roller,
    state        : dict
):
    """
    Asserts that the rollover stops before it publishes or writes anything
    else where a run it waits on fails, `main` moves while it waits, even
    before `🌊 CI` runs on the commit it read, or `gha:attach` fails, where
    the release is published while it runs, or where the draft and the
    `packs.json` on `main`'s head then differ, as a file missing, one an
    upload cut short, one listing another digest, the site missing, or a
    piece past a count that shrank, naming each, or `main` heads another
    commit after the upload than before it, and where a file of the draft is
    replaced, added, or removed, `main` moves, or the release is published
    after the replay read them, naming the command to run again.
    """
    answered(**state)

    with raises(SystemExit, match=refusal) as stopped:
        rolled()

    assert (
        f"Run mise run gha:roll -- --closing={descriptions['closing']} "
        f"--opening={descriptions['opening']} --next=0.5 again"
    ) in str(stopped.value)
    assert not writes(fp.calls)


@mark.parametrize(
    "failing",
    [
        param((Checked.COMPARE,), id="compare"),
        param((Checked.COMPARE, Checked.MEASURE), id="compare and measure")
    ]
)
def test_tars_holding_readings_other_than_their_pins_reach_no_draft(
    answered : Answerer,
    failing  : tuple[Checked, ...],
    fp       : FakeProcess,
    rolled   : Roller
):
    """
    Asserts that the rollover stops before `gha:attach` puts anything on
    the draft and before any write to GitHub where a check of the tars
    `packs.json` pins fails, naming each failing check and each line it
    printed, which names each gauge whose readings differ.
    """
    answered(failing=failing)

    with raises(SystemExit) as stopped:
        rolled()

    assert (
        str(stopped.value).split(f"\nThe tars packs.json on {HEAD} pins hold")[0],
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls)
    ) == (
        "\n".join(
            f"{join(Replay.checks[name])} failed:\n  Hohonu_tide_Bath_ME fails {name}"
            for name in failing
        ),
        False,
        []
    )


@mark.parametrize(
    "replaying",
    [
        param((Checked.RENDER,), id="render"),
        param((Checked.SCHEDULE, Checked.SNAPSHOTS), id="schedule and snapshots")
    ]
)
def test_a_draft_whose_replay_fails_a_check_is_not_published(
    answered  : Answerer,
    fp        : FakeProcess,
    replaying : tuple[Checked, ...],
    rolled    : Roller
):
    """
    Asserts that the rollover publishes nothing and sends no other write
    once `gha:attach` has run where a check of the replay of the draft
    fails, naming each failing check beside each line it printed.
    """
    answered(replaying=replaying)

    with raises(SystemExit) as stopped:
        rolled()

    assert (
        str(stopped.value).split(f"\nThe replay of 0.4.0 at {HEAD} failed")[0],
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls)
    ) == (
        "\n".join(
            f"{join(Replay.checks[name])} failed:\n  Hohonu_tide_Bath_ME fails {name}"
            for name in replaying
        ),
        True,
        []
    )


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


@mark.usefixtures("cloning", "pins")
def test_a_tar_cut_short_stops_the_check_before_any_check_runs(
    fp       : FakeProcess,
    roll     : ModuleType,
    tmp_path : Path
):
    """
    Asserts that the check of a release's tars raises `Unseeded`, naming the
    release and the tar, where a tar `packs.json` pins ends early, and runs
    neither `data:compare --check` nor `data:measure --check`.
    """
    store   = tmp_path / "store"
    reading = store / "erddap" / "Hohonu_tide_Bath_ME" / "readings.parquet"
    reading.parent.mkdir(parents=True)
    reading.write_bytes(b"revised")
    (tar,) = tarred(
        Pack.ERDDAP,
        store / "erddap",
        directory = tmp_path / "packed",
        root      = store
    )
    tar.write_bytes(tar.read_bytes()[:-8])
    Release.cache().mkdir(parents=True)
    copyfile(tar, Release.cache() / (digest := Fingerprint.digest(tar)))
    packs = Packs(
        assets = frozendict(
            {tar.name: Pin(digest=f"sha256:{digest}", size=tar.stat().st_size)}
        ),
        parts = "0" * 64
    )

    with raises(Unseeded, match=f"^0.4.0 carries no whole {Pack.ERDDAP.asset}$"):
        roll.Matching.read(HEAD, packs, "0.4.0")

    assert [call for call in fp.calls if call[:2] == ["mise", "run"]] == []


def test_a_tar_the_check_cannot_read_reaches_no_draft(
    answered    : Answerer,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that the rollover stops before `gha:attach` and before any write
    to GitHub where the check of the tars `packs.json` pins cannot read one,
    naming why.
    """
    answered()

    def unread(cls: type, *_: object):
        """
        Raises as a tar cut short raises.
        """
        raise Unseeded("0.4.0 carries no whole erddap.tar.zst")

    monkeypatch.setattr(roll.Matching, "read", classmethod(unread))

    with raises(SystemExit, match="0.4.0 carries no whole erddap.tar.zst, so"):
        rolled()

    assert (["mise", "run", "--yes", "gha:attach"] in fp.calls, writes(fp.calls)) == (
        False,
        []
    )


@mark.usefixtures("cloning")
def test_the_check_of_a_release_s_tars_seeds_every_pack_at_once(
    checking : Callable[[bool], None],
    gathered : Callable[[int, str, type], None],
    roll     : ModuleType
):
    """
    Asserts that the check of a release's tars moves every pack's tars
    into the clone at once before it runs `data:compare --check` and
    `data:measure --check`.
    """
    checking(False)
    gathered(len(Pack), "seeded", roll.Matching)

    assert roll.Matching.read(
        HEAD,
        Packs(assets=frozendict(), parts="0" * 64),
        "0.4.0"
    ).failed == []


def test_the_files_kept_for_the_draft_leave_out_those_an_earlier_release_carries(
    pinning : Pinner,
    roll    : ModuleType
):
    """
    Asserts that the count of files `packs.json` pins to the draft leaves
    out each file it pins to an earlier release.
    """
    pinning(*PINNED, earlier={PINNED[0]: "0.3.0"})
    shipment = roll.Shipment(
        draft = ListedRelease(
            assets   = [],
            draft    = True,
            html_url = "u",
            tag_name = "0.4.0"
        ),
        milestones = [],
        released   = roll.Milestone.model_validate(RELEASED)
    )

    assert roll.Preflight.kept(HEAD, shipment).found == (
        f"{len(PINNED) - 1} of the {len(PINNED) - 1} files packs.json on {HEAD} "
        "pins to the draft differ there, each kept in .cache/releases/"
    )


def test_the_rollover_publishes_nothing_once_its_patience_runs_out(
    answered    : Answerer,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that a run still in progress on `main`'s head once
    `Runs.patience` has passed stops the rollover before `gha:attach`,
    naming the run and the time it waited.
    """
    monkeypatch.setattr(roll.Runs, "patience", timedelta(0))
    answered(runs=(RUNS[1:], RUNS, RUNS))

    with raises(
        SystemExit,
        match = f"🌊 Pages had not finished on {HEAD} within 0:00:00"
    ):
        rolled()

    assert (
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls)
    ) == (False, [])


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


@mark.parametrize("cached", [param(True, id="cached"), param(False, id="drafted")])
@mark.usefixtures("cloning", "pins")
def test_the_tars_a_commit_pins_are_checked_in_a_clone_of_that_commit(
    cached   : bool,
    checking : Callable[[bool], None],
    fp       : FakeProcess,
    roll     : ModuleType,
    tmp_path : Path
):
    """
    Asserts that the check of a release's tars clones the checkout at the
    commit it publishes, installs the clone's toolchain and its packages
    but not the site's, moves each tar `packs.json` pins into the clone's
    `data/` from the release cache or, where the cache lacks it, the draft,
    and runs there the `data:compare --check` and `data:measure --check`
    a replay runs, reading each line either prints to stderr, in a scratch
    directory left for the sweep.
    """
    store   = tmp_path / "store"
    reading = store / "erddap" / "Hohonu_tide_Bath_ME" / "readings.parquet"
    reading.parent.mkdir(parents=True)
    reading.write_bytes(b"revised")
    (tar,) = tarred(
        Pack.ERDDAP,
        store / "erddap",
        directory = tmp_path / "packed",
        root      = store
    )
    Release.cache().mkdir(parents=True)
    digest = Fingerprint.digest(tar)
    if cached:
        copyfile(tar, Release.cache() / digest)
    else:
        fp.register(
            [
                "gh", "release", "download", "0.4.0",
                "--output", "-", "--pattern", tar.name,
                fp.any()
            ],
            stdout = tar.read_bytes()
        )
    packs = Packs(
        assets = frozendict(
            {tar.name: Pin(digest=f"sha256:{digest}", size=tar.stat().st_size)}
        ),
        parts = "0" * 64
    )
    checking(True)

    assert (
        roll.Matching.read(HEAD, packs, "0.4.0").failed,
        [call for call in fp.calls if list(call) in INSTALLS],
        (
            next(tmp_path.glob("tidemark-roll.*.junk"))
            / "repo"
            / "data"
            / reading.relative_to(store)
        ).read_bytes()
    ) == (
        [
            Check(
                command = join(Replay.checks[Checked.COMPARE]),
                lines   = ["Hohonu_tide_Bath_ME holds other readings"],
                passed  = False
            )
        ],
        list(INSTALLS[:-1]),
        b"revised"
    )


@mark.parametrize(
    "earlier",
    [param(None, id="carried by the draft"), param("0.3.0", id="carried earlier")]
)
@mark.usefixtures("cloning", "pins")
def test_the_replay_of_a_draft_downloads_each_piece_and_runs_every_check(
    earlier     : str | None,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that the replay of a draft downloads each piece `packs.json`
    pins from the release carrying it, the draft or an earlier release,
    as that release lists it, even where the release cache keeps a file
    under the piece's digest, moves it into a clone of the commit it
    publishes with the site's packages installed, and runs there every check
    `Replay.checks` names, a failing one among them.
    """
    store   = tmp_path / "store"
    reading = store / "erddap" / "Hohonu_tide_Bath_ME" / "readings.parquet"
    reading.parent.mkdir(parents=True)
    reading.write_bytes(b"served")
    (tar,) = tarred(
        Pack.ERDDAP,
        store / "erddap",
        directory = tmp_path / "packed",
        root      = store
    )
    digest = Fingerprint.digest(tar)
    listed = {"digest": f"sha256:{digest}", "name": tar.name, "state": "uploaded"}
    Release.cache().mkdir(parents=True)
    (Release.cache() / digest).write_bytes(b"kept")
    if earlier:
        fp.register(
            [
                "gh", "release", "view",
                earlier, "--json", "assets,publishedAt,tagName",
                fp.any()
            ],
            stdout = dumps(
                {
                    "publishedAt" : "2026-10-01T00:00:00Z",
                    "tagName"     : earlier,
                    "assets"      : [listed]
                }
            )
        )
    download = [
        "gh", "release", "download",
        earlier or "0.4.0",
        "--output", "-", "--pattern", tar.name, "--repo",
        Release.repository()
    ]
    fp.register(download, stdout=tar.read_bytes())
    checks = {
        name: (executable, "-c", f"exit({int(name == Checked.SNAPSHOTS)})")
        for name in Checked
    }
    monkeypatch.setattr(Replay, "checks", checks)
    for command in checks.values():
        fp.pass_command(list(command))
    shipment = roll.Shipment(
        draft = ListedRelease(
            assets   = [] if earlier else [listed],
            draft    = True,
            html_url = "u",
            tag_name = "0.4.0"
        ),
        milestones = [],
        released   = roll.Milestone.model_validate(RELEASED)
    )
    packs = Packs(
        assets = frozendict(
            {
                tar.name: Pin(
                    digest  = f"sha256:{digest}",
                    release = earlier,
                    size    = tar.stat().st_size
                )
            }
        ),
        parts = "0" * 64
    )

    assert (
        [
            check.command
            for check in roll.Matching.replayed(HEAD, packs, shipment).failed
        ],
        download in fp.calls,
        [call for call in fp.calls if list(call) in INSTALLS],
        (
            next(tmp_path.glob("tidemark-roll.*.junk"))
            / "repo"
            / "data"
            / reading.relative_to(store)
        ).read_bytes()
    ) == ([join(checks[Checked.SNAPSHOTS])], True, list(INSTALLS), b"served")


def writes(calls: list[list[str]]) -> list[list[str]]:
    """
    Keeps each command among `calls` that writes to GitHub.
    """
    return [
        command
        for command in calls
        if {"--method", "edit", "workflow"} & set(command)
    ]
