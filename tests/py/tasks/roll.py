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
from common.releases   import PIECED, uploaded
from common.repo       import ROOT
from common.tasks      import Drafter, HEAD, Header, Lister, Pinner, Siter, TaskLoader, transcribed
from contextlib        import nullcontext
from datetime          import UTC, datetime, timedelta
from hashlib           import sha256
from io                import StringIO
from json              import dumps, loads
from pathlib           import Path
from pydantic          import BaseModel
from pytest            import CaptureFixture, FixtureRequest, MonkeyPatch, Subtests, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape, findall
from shlex             import join
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from sys               import executable
from task_io           import GhCall, ListedRelease
from threading         import Event
from time_machine      import TimeMachineFixture
from types             import ModuleType
from unittest.mock     import MagicMock

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Pack, Packed, Packs, Release, Tar
from tidemark.sources.storage.store    import Fingerprint, Store
from tidemark.sources.swot.samples     import Restaged
from tidemark.tooling.repo.replays     import Check, Checked, Replay
from tidemark.tooling.repo.tree        import Tree

pytestmark    = mark.reads(".mise")
type Answerer = Callable[..., list[str]]
type Records  = tuple[Path, Path]
type Roller   = Callable[..., None]
ITEMS         = [99, 64]
LOCKS         = (".mise/mise.lock", "docs/bun.lock", "uv.lock")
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
CHECKING   = "check 0.4.0 over this checkout"
FIELDS     = "conclusion,databaseId,status,workflowName"
MOVED      = "0b1d2e3f"
PUBLISH    = ["gh", "release", "edit", "0.4.0", "--draft=false", "--target", HEAD]
PUBLISHING = (
    f"watch 🌊 Draft and 🌊 Pages on {HEAD} while every check of site:replay runs "
    "over this checkout's data/ with an empty Hamilton cache and parts of the "
    "samples table are staged again, unless a recorded proof read the same inputs, "
    "put the files packs.json pins and the site on 0.4.0 through gha:attach, "
    f"publish it at {HEAD}, and deploy the site again"
)
REDEPLOY = [
    "gh", "workflow", "run", "pages.yml",
    "--ref", "main", "--raw-field", "published=0.4.0"
]

LISTED = ["gh", "run", "list", "--commit", HEAD, "--json", FIELDS]

READY = [
    f"ready: {len(PINNED)} of the {len(PINNED)} files packs.json on {HEAD} pins "
    "to the draft differ there, each kept in .cache/releases/",
    f"ready: data/ holds the files of each tar packs.json on {HEAD} pins",
    f"ready: the checkout heads {HEAD} and holds no change",
    "ready: src/tidemark/site/citations/tables/licenses.toml lists the terms of each "
    "source site.tar holds",
    f"ready: 🌊 Draft skipped on {HEAD}",
    f"ready: 🌊 Pages passed on {HEAD}",
    "ready: the latest 🌊 CI on main passed",
    f"ready: run 3 of 🌊 Pages on {HEAD} keeps its site"
]
DESCRIBED = [
    "ready: {closing} passes drafts:lint", "ready: {opening} passes drafts:lint"
]
PUBLISHABLE = "0.4.0 can publish"
TIDINGS     = f"{'#' * 3} 🌊 Tidings"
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
    {
        "conclusion"   : "",
        "databaseId"   : 5,
        "status"       : "in_progress",
        "workflowName" : "🌊 Pages"
    },
    {
        "conclusion"   : "skipped",
        "databaseId"   : 4,
        "status"       : "completed",
        "workflowName" : "🌊 Draft"
    },
    {
        "conclusion"   : "success",
        "databaseId"   : 3,
        "status"       : "completed",
        "workflowName" : "🌊 Pages"
    },
    {
        "conclusion"   : "failure",
        "databaseId"   : 2,
        "status"       : "completed",
        "workflowName" : "Tests"
    }
)
"""
The runs `gh run list` lists on `HEAD`, newest first, every watched one
finished, each but `🌊 Pages` once, and a run no release waits on failed.
"""
TESTED = (
    {
        "conclusion"   : "success",
        "databaseId"   : 1,
        "status"       : "completed",
        "workflowName" : "🌊 CI"
    },
)
"""
The latest run of `🌊 CI` on `main`, which passed.
"""
SHIPPED    = "  The release that shipped."
UNSMOOTHED = Pack.SWOT_UNSMOOTHED.asset
WATCH      = ["gh", "run", "watch", "5", "--exit-status"]

DRAFTED = {
    "closing" : f"The 0.4 release of *Tidemark*.\n\n{TIDINGS}\n\n- Load the gauges\n",
    "opening" : f"The 0.5 release of *Tidemark*.\n\n{TIDINGS}\n\n- Item 99\n"
}
FINISHED = (RUNS[1:],) * 2
TESTS    = [
    "gh", "run", "list", "--workflow", "ci.yml", "--branch",
    "main", "--limit", "1", "--json", FIELDS
]
"""
The runs each read before `gha:attach` lists, the one `Preflight` makes and
the one the rollover watches.
"""

HELD    = {64: RELEASED, 99: None}
RESUMED = {"milestones": (RELEASED, NEXT), "moved": (99,), "releases": (False,)}

PART = Restaged(name="a.nc", sampling="0" * 64, stamp={"part": "1" * 64})
"""
The part every proof the stand-in for `Matching.read` runs stages again.
"""

TAR = Tar(cycle="012", pack=Pack.SWOT_EXPERT)
"""
The tar `fingerprinted` records, one cycle's tar of a SWOT pack.
"""


@fixture
def answered(
    data        : Store,
    drafted     : Drafter,
    fp          : FakeProcess,
    headed      : Header,
    listed      : Lister,
    monkeypatch : MonkeyPatch,
    pinning     : Pinner,
    roll        : ModuleType,
    sited       : Siter
) -> Answerer:
    """
    Answers every command the rollover sends through `fp`, where the open
    issues and pull requests are `ITEMS`, issue 99 and pull request 64,
    each in the milestone `HELD` gives it until an earlier run moved it, the
    items closed in the released milestone are `MERGED`, and the milestone
    the rollover opens is number 5. The checks `Matching.read` runs read no
    checkout, the records of what each tar was packed from are read from no
    `data/`, and each of `LOCKS`, the lockfiles a proof reads, sits in the
    test's own folder holding its own path.

    Returns:
        A function that registers those answers beside the open milestones,
        the releases carrying `0.4.0`, and the items an earlier run already
        moved into the next milestone, and returns the list each body a
        write sends lands in, in the order sent.
    """

    def answer(
        *,
        attached   : Mapping[str, Mapping] = frozendict.fromkeys(ATTACHED, {}),
        attaching  : int               = 0,
        built      : Sequence[int]     = (3,),
        checked    : bool              = False,
        checkout   : tuple[str, str]   = (HEAD, ""),
        expired    : Collection[int]   = (),
        failing    : Iterable[Checked] = (),
        heads      : tuple[str, ...]   = (HEAD,) * 5,
        items      : tuple[dict, ...]  = (),
        kept       : Sequence[str] | None     = None,
        milestones : tuple[dict, ...]         = (RELEASED,),
        moved      : tuple[int, ...]          = (),
        pinned     : Sequence[str]            = PINNED,
        pinned_at  : tuple[str, ...]          = (HEAD,),
        releases   : tuple[bool, ...]         = (True,),
        reread     : tuple[bool, ...] | None  = None,
        restaged   : tuple[str, ...]          = (),
        runs       : Sequence[Sequence[dict]] = FINISHED,
        tested     : Sequence[dict]           = TESTED,
        unlisted   : Sequence[str]            = (),
        unmatched  : Sequence[str]            = ()
    ) -> list[str]:
        """
        Registers the answer to each read and each write the rollover
        sends, the open milestones answered alike to the read ahead of
        `gha:attach` and the read after it, and the releases answered as
        `releases` gives them to the first, and to the second as `reread`
        gives them, or alike where it gives none, each release given by
        whether it is a draft and carrying no file ahead of `gha:attach`
        and after it each file `attached` names, uploaded with the digest
        `uploaded` lists for its name or with the digest and the state
        a case gives it, beside the run of `gha:attach`, exiting with
        `attaching`, and the commits each read of `main`'s head gives in
        turn from `heads`. The checkout heads the commit `checkout` names
        and `git status` lists the changes it gives. The commit each of
        `pinned_at` names pins `pinned`, each kept in the release cache,
        or those `kept` names, the tars `unmatched` names were packed
        from other files than `data/` holds, each read of the runs on
        `HEAD` lists the next of `runs` beside `tested` as the latest
        `🌊 CI` on `main`, `built` numbers the successful runs of `🌊
        Pages` there, each keeping its site unless `expired` names it,
        `src/tidemark/site/citations/tables/licenses.toml` lists no terms
        for each source `unlisted` names, and, unless `checked` leaves
        `Matching.read` to run as written, each check it runs passes but
        those `failing` names, each printing a line naming a gauge, and the
        parts `restaged` names differ once staged again.
        """
        pinning(*pinned, heads=pinned_at, kept=kept)
        for lock in LOCKS:
            (Store.repository() / lock).parent.mkdir(exist_ok=True, parents=True)
            (Store.repository() / lock).write_text(lock, encoding="utf-8")
        monkeypatch.setattr(roll, "records", lambda _: {})
        monkeypatch.setattr(Packs, "unmatched", lambda *_: list(unmatched))
        monkeypatch.setattr(
            Licensing,
            "shipped",
            lambda: MagicMock(**{"refused.return_value": list(unlisted)})
        )
        if not checked:
            monkeypatch.setattr(roll.Matching, "read", checks(failing, restaged))
        listed(
            "issues?milestone=4&state=closed",
            [item | {"milestone": RELEASED} for item in MERGED]
        )

        sent = []
        for drafts, carried in ((releases, {}), (reread or releases, attached)):
            drafted(
                assets = [uploaded(name, **asset) for name, asset in carried.items()],
                drafts     = drafts,
                milestones = milestones
            )
        headed(*heads)
        fp.register(["git", "rev-parse", "HEAD"], stdout=f"{checkout[0]}\n")
        fp.register(["git", "status", "--porcelain"], stdout=checkout[1])
        for listing in runs:
            fp.register(LISTED, stdout=dumps(list(listing)))
            fp.register(TESTS, stdout=dumps(list(tested)))
        sited(built, expired=expired)
        fp.register(WATCH, occurrences=len(runs))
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
def checking(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Callable[[bool], None]:
    """
    Makes the function pointing every check of `Replay.checks` at a
    Python program this interpreter runs, which `fp` lets through,
    since pytest-subprocess 1.6.0 fakes an asyncio process with a pipe
    transport Python 3.15 cannot finalize, and answers the install of
    the site's packages ahead of them by writing `installed` into the
    test's folder. Each check prints the folder Hamilton keeps its results
    in, beside whether that folder exists, the folder it runs in, and
    whether `installed` sits in that folder, and the compare check prints
    `Hohonu_tide_Bath_ME holds other readings` to stderr and fails where it
    is told to.

    Returns:
        The function taking whether the compare check fails.
    """
    def pointing(failing: bool):
        """
        Points every check at its program and lets each through `fp`.
        """
        printing = (
            "from os import environ\n"
            "from pathlib import Path\n"
            "cache = Path(environ['HAMILTON_CACHE_DIR'])\n"
            "print(\n"
            "    cache, cache.exists(), Path.cwd(), Path('installed').exists(),\n"
            "    flush = True\n"
            ")\n"
        )
        checks = {name: (executable, "-c", printing) for name in Replay.checks} | {
            Checked.COMPARE: (
                executable, "-c",
                printing + "from sys import exit, stderr\n"
                "print('Hohonu_tide_Bath_ME holds other readings', file=stderr)\n"
                f"exit({int(failing)})\n"
            )
        }
        monkeypatch.setattr(Replay, "checks", checks)

        for command in checks.values():
            fp.pass_command(list(command))
        fp.register(
            ["mise", "run", "site:install"],
            callback = lambda _: (tmp_path / "installed").touch()
        )

    return pointing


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
def proved(
    answered    : Answerer,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
) -> Records:
    """
    Records a proof through a dry run, each answer `fp` gives kept past its
    first read, `TAR` packed from one file, and each stage's time printed
    apart from the stream `capsys` reads.

    Returns:
        The proof's record and the record of parts, each by its path.
    """
    fp.keep_last_process(True)
    answered()
    monkeypatch.setattr(roll, "records", lambda _: fingerprinted("2" * 64))
    monkeypatch.setattr(roll, "stderr", StringIO())
    rolled("--dry-run")

    return recordings()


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


def checks(failing: Collection[Checked], restaged: Sequence[str]) -> classmethod:
    """
    Stands in for the constructor of `Matching` that runs no check, its
    checks each of `Replay.checks`, passing but those `failing` names, each
    printing a line naming a gauge, beside the parts `restaged` names, with
    `PART` drawn.
    """
    return classmethod(
        lambda cls, _: cls(
            checks = tuple(
                Check(
                    command = join(command),
                    lines   = [f"Hohonu_tide_Bath_ME fails {name}"],
                    passed  = name not in failing
                )
                for name, command in Replay.checks.items()
            ),
            drawn    = (PART,),
            restaged = tuple(restaged)
        )
    )


def fingerprinted(digest: str) -> dict[Tar, Packed]:
    """
    Records `TAR` as packed from one file holding `digest`.
    """
    return {
        TAR: Packed(
            fingerprints = {
                "swot/l2/expert": Fingerprint(
                    digests  = {"a.nc": digest},
                    manifest = "{}"
                )
            }
        )
    }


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


def proven(commit: str, roll: ModuleType):
    """
    Records a proof of `commit` over no tar and the lockfiles `answered`
    writes.
    """
    roll.Proof(
        covered  = roll.Covered.read(commit, {}),
        ended    = "2026-10-14T12:00:00Z",
        matching = roll.Matching(checks=())
    ).write(recordings()[0])


def recordings() -> Records:
    """
    Locates the record of the `0.4` milestone's proof and the record of
    parts.
    """
    folder = Store.cache("roll")

    return folder / "0.4" / "proof.json", folder / "staged.json"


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
    the reads of the open milestones, the releases, and the open issues
    and pull requests, the released milestone's closed items, then the
    commit `main` heads, the commit the checkout heads and the changes `git
    status` lists there, the runs on that commit beside the latest `🌊 CI`
    on `main`, read before the plan and again as the checks start, `main`'s
    head read again once the checks end, the run of `gha:attach`, the
    draft read again and `main`'s head read again, the draft published at
    that commit in one `gh release edit`, `🌊 Pages` run on `main` for the
    release, the milestone opened with no due date, even where the released
    one carries one, each item moved into it by number, and the released
    milestone closed by number, as well as a dry run's reads alone, a second
    run that skips each step an earlier run took, whether it stopped after
    publishing, after opening the next milestone and moving one item, or
    after moving every item, and the milestone `--next` names opened in
    place of the next minor release's.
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
    "state, found, remedy",
    [
        param(
            {"pinned_at": ()},
            f"{HEAD} pins no release files in packs.json",
            "Run mise run data:pack, then merge the packs.json it writes.",
            id = "no record"
        ),
        param(
            {"kept": PINNED[1:]},
            f".cache/releases/ lacks {PINNED[0]}, which packs.json on {HEAD} pins",
            "Run mise run data:pack from a checkout of that commit on the machine "
            "holding the data it was packed from.",
            id = "uncached"
        ),
        param(
            {"unmatched": ["coops.tar.zst", "gnss.tar.zst"]},
            "data/ holds other files than coops.tar.zst, gnss.tar.zst, which "
            f"packs.json on {HEAD} pins, were packed from",
            "Run the roll from the checkout whose mise run data:pack wrote that "
            "packs.json, once it heads main.",
            id = "unmatched"
        ),
        param(
            {"checkout": (MOVED, "")},
            f"the checkout heads {MOVED}, not {HEAD}",
            f"Run the roll from a checkout of {HEAD} holding no change, such as one "
            "git switch --detach origin/main leaves.",
            id = "another commit"
        ),
        param(
            {"checkout": (HEAD, " M pyproject.toml\n")},
            f"the checkout of {HEAD} holds changes git status lists",
            f"Run the roll from a checkout of {HEAD} holding no change, such as one "
            "git switch --detach origin/main leaves.",
            id = "changed"
        ),
        param(
            {"unlisted": ["Unlisted", "Unnamed"]},
            "site.tar holds Unlisted, Unnamed, whose terms "
            "src/tidemark/site/citations/tables/licenses.toml does not list",
            "List the terms in src/tidemark/site/citations/tables/licenses.toml, or "
            "take the source's data out of the site and its entry out of that file.",
            id = "no terms"
        ),
        param(
            {
                "runs": (
                    (
                        {
                            "conclusion"   : "failure",
                            "databaseId"   : 6,
                            "status"       : "completed",
                            "workflowName" : "🌊 Draft"
                        },
                        *RUNS[1:]
                    ),
                )
            },
            f"🌊 Draft failed on {HEAD}",
            "Run gh run rerun 6, or merge a fix to main.",
            id = "failed"
        ),
        param(
            {"runs": (RUNS[2:],)},
            f"🌊 Draft has not run on {HEAD}",
            "Run gh workflow run draft.yml --ref main.",
            id = "not run"
        ),
        *(
            param(
                {"tested": tested},
                found,
                "Let it pass where it is in progress, or run gh workflow run ci.yml "
                "--ref main and let that pass.",
                id = f"CI {tried}"
            )
            for tested, found, tried in (
                ((), "🌊 CI has not run on main", "not run"),
                (
                    (TESTED[0] | {"conclusion": "cancelled"},),
                    "the latest 🌊 CI on main failed", "failed"
                ),
                (
                    (TESTED[0] | {"conclusion": "", "status": "queued"},),
                    "the latest 🌊 CI on main in progress", "in progress"
                )
            )
        ),
        *(
            param(
                state,
                f"no run of 🌊 Pages on {HEAD} kept its site",
                "Run gh workflow run pages.yml --ref main and let it pass.",
                id = named
            )
            for named, state in {
                "no site"      : {"built": ()},
                "site expired" : {"expired": (3,)}
            }.items()
        )
    ]
)
@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_each_condition_a_later_step_needs_refuses_before_any_wait(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    found    : str,
    fp       : FakeProcess,
    remedy   : str,
    rolled   : Roller,
    state    : dict,
    words    : list[str]
):
    """
    Asserts that the rollover checks each condition a later step needs
    before it waits on anything, a `packs.json` at `main`'s head, each
    file it pins that the draft lacks kept in `.cache/releases/`, a `data/`
    holding the files each tar it pins was packed from, a checkout at that
    commit holding no change, terms listed for each source the site holds,
    each run the release waits on started there and not failed, the latest
    `🌊 CI` on `main` passed, and a run of `🌊 Pages` there keeping its
    site, and that one not holding prints its line with the command that
    settles it and stops a run and a dry run alike before `gha:attach` runs
    or GitHub is written, the dry run closing its plan on what it found.
    """
    answered(**state)

    with raises(SystemExit) as stopped:
        rolled(*words)

    printed = capsys.readouterr().out.splitlines()

    assert (
        [line for line in printed if line.startswith("refused: ")],
        str(stopped.value).startswith("Each refused line above names a condition"),
        f"0.4.0 blocked by: {found}" == printed[-1],
        [command for command in fp.calls if "gha:attach" in command],
        writes(fp.calls)
    ) == ([f"refused: {found}. {remedy}"], not words, bool(words), [], [])


@mark.parametrize(
    "state, proved",
    [
        param({"pinned_at": ()}, False, id="no record"),
        param({"unmatched": ["coops.tar.zst"]}, False, id="unmatched"),
        param({"checkout": (MOVED, "")}, False, id="another commit"),
        param({"checkout": (HEAD, " M pyproject.toml\n")}, False, id="changed"),
        param({"kept": PINNED[1:]}, True, id="uncached"),
        param({"unlisted": ["Unlisted"]}, True, id="no terms"),
        param({"runs": ((),)}, True, id="not run"),
        param({"built": ()}, True, id="no site"),
        param({"tested": ()}, True, id="no CI")
    ]
)
def test_a_refused_dry_run_still_checks_the_checkout_the_release_is_proved_over(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    proved   : bool,
    rolled   : Roller,
    state    : dict
):
    """
    Asserts that a dry run whose condition is refused still runs the checks,
    so a failing one shows in the same run, unless the refused condition
    is the record, the `data/`, or the checkout the checks read, where it
    prints that it skips them.
    """
    answered(**state)

    with raises(SystemExit):
        rolled("--dry-run")

    printed = capsys.readouterr().out.splitlines()

    assert (
        CHECKING in printed,
        any(line.startswith("skip the checks of 0.4.0") for line in printed)
    ) == (proved, not proved)


def test_a_description_that_is_no_text_is_refused_beside_every_other_refusal(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a dry run refuses a description file that does not read as
    UTF-8, naming it on its closing line beside the other refusals.
    """
    answered(unlisted=["Unlisted"])
    descriptions["closing"].write_bytes(b"caf\xe9\n")

    with raises(SystemExit):
        rolled("--dry-run")

    assert capsys.readouterr().out.splitlines()[-1] == (
        "0.4.0 blocked by: site.tar holds Unlisted, whose terms "
        "src/tidemark/site/citations/tables/licenses.toml does not list; "
        f"{descriptions['closing']} fails drafts:lint or holds no text"
    )


def test_a_draft_past_six_themes_shows_with_the_plan_and_refuses_on_the_next_run(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller
):
    """
    Asserts that the dry run drafting an opening description of seven
    bullets prints it beneath the plan and names the themes a later run
    takes on the line to review, and that the run after it, reading the file
    unchanged, stops before it writes to GitHub. `fp` keeps each answer past
    its first read, so the second run reads the same ones.
    """
    fp.keep_last_process(True)
    answered(
        items = opened(range(70, 76))
    )
    descriptions["opening"].unlink()
    rolled("--dry-run")

    with raises(SystemExit):
        rolled("--dry-run")

    printed = capsys.readouterr().out.splitlines()

    assert (
        "  - Open 75" in printed[: printed.index(PUBLISHABLE)],
        [line for line in printed if line.startswith("review: ")],
        "7 bullets under its Tidings header, more than the 6 themes" in printed[-1],
        writes(fp.calls)
    ) == (
        True,
        [
            f"review: {descriptions['opening']}, which this run drafted with 7 bullets "
            "under its Tidings header. Merge its bullets into 5 to 6 themes, since a "
            "later run refuses fewer or more."
        ],
        True,
        []
    )


@mark.parametrize(
    "runs, stood",
    [
        param((), ["🌊 Draft has not run", "🌊 Pages has not run"], id="never ran"),
        param(
            (
                RUNS[1] | {"conclusion": "", "status": "in_progress"},
                RUNS[2] | {"conclusion": "failure"}
            ),
            ["🌊 Pages failed"],
            id = "Pages failed while Draft runs"
        )
    ]
)
def test_a_dry_run_names_each_workflow_that_failed_or_never_ran_beside_no_kept_site(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    rolled   : Roller,
    runs     : tuple[dict, ...],
    stood    : list[str]
):
    """
    Asserts that a dry run on a commit with no site refuses the site beside
    each workflow the publish waits on that failed or never ran there, a run
    of `🌊 Draft` in progress building none.
    """
    answered(built=(), runs=(runs,))

    with raises(SystemExit):
        rolled("--dry-run")

    assert capsys.readouterr().out.splitlines()[-1] == "0.4.0 blocked by: " + "; ".join(
        [
            *(f"{each} on {HEAD}" for each in stood),
            f"no run of 🌊 Pages on {HEAD} kept its site"
        ]
    )


def test_a_draft_the_lint_fails_is_refused_rather_than_shown_to_review(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a description this run drafted from a title `drafts:lint`
    fails is refused, its text still shown beneath the plan, while the one
    it passes reads as one to review that the closing line leaves out.
    """
    answered(items=(opened([70])[0] | {"title": "Load \N{EM DASH} the gauges"},))
    for path in descriptions.values():
        path.unlink()

    with raises(SystemExit):
        rolled("--dry-run")

    printed = capsys.readouterr().out.splitlines()

    assert (
        [line for line in printed if line.startswith("review: ")],
        "  - Load \N{EM DASH} the gauges" in printed,
        printed[-1]
    ) == (
        [
            f"review: {descriptions['closing']}, which this run drafted. Rewrite it "
            "where it needs it before any run that sends it."
        ],
        True,
        f"0.4.0 blocked by: {descriptions['opening']} fails drafts:lint or holds no "
        "text"
    )


def test_a_dry_run_names_every_refusal_on_its_closing_line(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    rolled       : Roller
):
    """
    Asserts that a dry run closes on one line naming each condition, each
    description, and each check it refused, in the order the plan shows
    them, and exits with the status 1.
    """
    answered(built=(), failing=(Checked.COMPARE,), unlisted=["Unlisted"])
    descriptions["opening"].write_text("\n", encoding="utf-8")

    with raises(SystemExit) as stopped:
        rolled("--dry-run")

    assert (stopped.value.code, capsys.readouterr().out.splitlines()[-1]) == (
        1,
        "0.4.0 blocked by: site.tar holds Unlisted, whose terms "
        "src/tidemark/site/citations/tables/licenses.toml does not list; "
        f"no run of 🌊 Pages on {HEAD} kept its site; "
        f"{descriptions['opening']} fails drafts:lint or holds no text; "
        f"{join(Replay.checks[Checked.COMPARE])} failed"
    )


@mark.parametrize(
    "built, site",
    [
        param((), f"waiting: the site 🌊 Pages is building on {HEAD}", id="building"),
        param((3,), f"ready: run 3 of 🌊 Pages on {HEAD} keeps its site", id="kept")
    ]
)
def test_a_dry_run_shows_each_run_the_publish_waits_on_as_waiting(
    answered : Answerer,
    built    : tuple[int, ...],
    capsys   : CaptureFixture[str],
    rolled   : Roller,
    site     : str
):
    """
    Asserts that a dry run shows a run in progress on `main`'s head, and
    the site it is building where no earlier run there kept one, as waiting,
    refusing neither.
    """
    answered(built=built, runs=(RUNS,))

    rolled("--dry-run")

    printed = capsys.readouterr().out.splitlines()

    assert (
        [line for line in printed if "🌊 Pages in progress" in line],
        site in printed,
        printed[-1]
    ) == ([f"waiting: 🌊 Pages in progress on {HEAD}"], True, PUBLISHABLE)


def test_a_dry_run_of_a_published_release_shows_each_draft_to_review(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller
):
    """
    Asserts that a dry run of a release already published that drafts both
    descriptions shows each as one to review and stops on neither.
    """
    answered(**RESUMED)
    for path in descriptions.values():
        path.unlink()

    rolled("--dry-run")

    assert (
        [
            line.partition(", which")[0]
            for line in capsys.readouterr().out.splitlines()
            if line.startswith("review: ")
        ],
        writes(fp.calls)
    ) == ([f"review: {path}" for path in descriptions.values()], [])


def test_a_dry_run_of_a_published_release_stops_on_a_refused_description(
    answered     : Answerer,
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    rolled       : Roller
):
    """
    Asserts that a dry run of a release already published stops as the run
    does where a description the milestones take is refused.
    """
    answered(**RESUMED)
    descriptions["closing"].write_text("\n", encoding="utf-8")

    with raises(SystemExit, match="^Each refused line above names a condition"):
        rolled("--dry-run")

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


def test_a_later_proof_adds_its_parts_to_those_recorded(
    monkeypatch : MonkeyPatch,
    proved      : Records,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that a proof is given every part recorded as checked, and that
    one that passes adds its own to them, the same part under other digests
    among them.
    """
    _, staged = proved
    earlier   = PART.model_copy(update={"sampling": "9" * 64})
    given     = []
    roll.Staged(parts={earlier}).write(staged)
    passing = checks((), ()).__func__
    monkeypatch.setattr(roll, "records", lambda _: fingerprinted("3" * 64))
    monkeypatch.setattr(
        roll.Matching,
        "read",
        classmethod(lambda cls, parts: given.append(parts) or passing(cls, parts))
    )

    rolled("--dry-run")

    assert (given, roll.Staged.recorded(staged).parts) == (
        [{earlier}],
        {PART, earlier}
    )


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
    capsys       : CaptureFixture[str],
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

    with raises(SystemExit, match="^Each refused line above names a condition"):
        rolled()

    assert (
        f"refused: {descriptions[option]} fails drafts:lint or holds no text. "
        "Rewrite it."
        in capsys.readouterr().out.splitlines(),
        writes(fp.calls)
    ) == (True, [])


@mark.parametrize(
    "themes, told, refusal",
    [
        param(4, 4, "", id="four-of-four"),
        param(
            4,
            5,
            "4 bullets under its Tidings header, fewer than the 5 themes a milestone "
            "of 5 changes that take a tiding takes",
            id = "four-of-five"
        ),
        param(5, 5, "", id="five"),
        param(6, 5, "", id="six"),
        param(
            7,
            5,
            "7 bullets under its Tidings header, more than the 6 themes a description "
            "takes",
            id = "seven"
        )
    ]
)
def test_a_description_holds_five_or_six_themes_or_fewer_below_five_changes(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    refusal      : str,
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

    with raises(SystemExit) if refusal else nullcontext():
        rolled("--dry-run")

    assert (capsys.readouterr().out.splitlines()[-1], writes(fp.calls)) == (
        f"0.4.0 blocked by: {descriptions['opening']} carries {refusal}"
        if refusal
        else PUBLISHABLE,
        []
    )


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


def test_a_refused_run_leaves_the_proof_it_would_have_replaced(
    answered : Answerer,
    roll     : ModuleType,
    rolled   : Roller
):
    """
    Asserts that a dry run a condition refuses leaves the record of a proof
    of another commit as it was.
    """
    answered(pinned_at=())
    proven(MOVED, roll)

    with raises(SystemExit):
        rolled("--dry-run")

    assert roll.Proof.recorded(recordings()[0]).covered.commit == MOVED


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
    beneath the line sending it and on a line of its own to review, then
    still runs the checks of the draft, writing nothing to GitHub.
    """
    roll.app(["--dry-run"], result_action="return_value")
    folder  = Store.cache("roll") / "0.4"
    printed = capsys.readouterr().out.splitlines()

    assert (
        {name: (folder / f"{name}.md").read_text(encoding="utf-8") for name in DRAFTED},
        "  - Load the gauges" in printed,
        [line for line in printed if line.startswith("review: ")],
        printed[-1],
        writes(fp.calls)
    ) == (
        DRAFTED, True,
        [
            f"review: {folder / name}.md, which this run drafted. Rewrite it where it "
            "needs it before any run that sends it."
            for name in DRAFTED
        ],
        PUBLISHABLE,
        []
    )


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
    having opened it or not, then, for a draft, the line opening its checks,
    what they found, and the line reading that it can publish.
    """
    answered(**state)
    rolled("--dry-run", *words)
    published = plan[0].endswith("published, deploy the site again")

    assert capsys.readouterr().out.splitlines() == [
        *(() if published else READY),
        *(line.format(**descriptions) for line in [*DESCRIBED, *plan]),
        *(
            ()
            if published
            else [
                CHECKING,
                "ready: every check of site:replay passed over this checkout's data/, "
                "and each part staged again matches the one it keeps",
                PUBLISHABLE
            ]
        )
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

    assert capsys.readouterr().out.splitlines()[
        len([*READY, *DESCRIBED])
    ] == PUBLISHING.replace(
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


def test_a_stage_that_raises_still_prints_its_time(
    capsys      : CaptureFixture[str],
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a stage the rollover stops inside still prints on standard
    error how long it took, beside its reason past a minute. The task loads
    inside the test, so the `stderr` it imports is the stream `capsys`
    reads.
    """
    roll = load_task(".mise/tasks/gha/roll.py")
    monkeypatch.setattr(roll, "monotonic", iter((0.0, 61.0)).__next__)

    with raises(SystemExit), roll.timed(reason="each part is read", stage="staging"):
        raise SystemExit

    assert capsys.readouterr().err == "staging took 0:01:01, since each part is read\n"


@mark.parametrize(
    "state, words",
    [
        param({}, ["--dry-run"], id="dry-run"),
        param({}, [], id="run"),
        param({"attaching": 1}, [], id="attach failing"),
        param({"reread": (False,)}, [], id="published meanwhile"),
        param({"heads": (HEAD, MOVED)}, [], id="main moved while checking")
    ]
)
def test_a_proof_that_passes_is_recorded_before_any_file_is_sent(
    answered     : Answerer,
    monkeypatch  : MonkeyPatch,
    roll         : ModuleType,
    rolled       : Roller,
    state        : dict,
    time_machine : TimeMachineFixture,
    words        : list[str]
):
    """
    Asserts that a dry run and a roll each record the commit, what each tar
    was packed from, each lockfile's digest, what each check found, no part
    differing, and when the proof ended, an hour after it started, beside
    the part it staged again in a file of its own, and that a roll refused
    past its checks leaves both.
    """
    answered(**state)
    passing = roll.Matching.read

    def hourlong(checked: Collection[Restaged]) -> BaseModel:
        """
        Runs the checks `checked` is given to, an hour passing meanwhile.
        """
        time_machine.shift(timedelta(hours=1))
        return passing(checked)

    monkeypatch.setattr(roll, "records", lambda _: fingerprinted("2" * 64))
    monkeypatch.setattr(roll.Matching, "read", hourlong)
    time_machine.move_to(datetime(2026, 10, 14, 11, tzinfo=UTC), tick=False)

    with raises(SystemExit) if state else nullcontext():
        rolled(*words)

    proof, staged = (loads(path.read_bytes()) for path in recordings())

    assert (
        proof["covered"],
        proof["matching"],
        proof["ended"],
        staged
    ) == (
        {
            "commit" : HEAD,
            "data"   : {
                tar.asset: loads(record.model_dump_json())
                for tar, record in fingerprinted("2" * 64).items()
            },
            "locks"  : {lock: sha256(lock.encode()).hexdigest() for lock in LOCKS}
        },
        {
            "checks"   : [
                {
                    "command" : join(command),
                    "passed"  : True,
                    "lines"   : [f"Hohonu_tide_Bath_ME fails {name}"]
                }
                for name, command in Replay.checks.items()
            ],
            "restaged" : []
        },
        "2026-10-14T12:00:00Z",
        {"parts": [PART.model_dump(mode="json")]}
    )


@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_a_proof_already_held_is_skipped(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    proved      : Records,
    roll        : ModuleType,
    rolled      : Roller,
    words       : list[str]
):
    """
    Asserts that a run and a dry run over the inputs an earlier proof read
    run no check, stage no part, and leave both records as they were, naming
    the commit and when it was proved, and that the run still publishes.
    """
    held     = [path.read_bytes() for path in proved]
    ended    = datetime.fromisoformat(loads(held[0])["ended"])
    matching = MagicMock()
    monkeypatch.setattr(roll.Matching, "read", matching)
    capsys.readouterr()

    rolled(*words)

    printed = capsys.readouterr().out
    assert (
        f"ready: {HEAD} was proved at {ended:%Y-%m-%d %H:%M} UTC"
        in printed.splitlines(),
        CHECKING in printed,
        matching.called,
        [path.read_bytes() for path in proved],
        PUBLISH in fp.calls
    ) == (True, False, False, held, not words)


@mark.parametrize(
    "state, refusal",
    [
        param({"attaching": 1}, "mise run gha:attach failed", id="attach failing"),
        param(
            {"heads": (HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED} while the checks ran, so",
            id = "main moved"
        ),
        param(
            {"runs": (RUNS[1:], RUNS[2:])},
            f"🌊 Draft has not run on {HEAD}, so",
            id = "a run not started"
        ),
        param(
            {"attached": frozendict.fromkeys(PINNED, {})},
            f"0.4.0 and packs.json on {HEAD} differ in {Release.site}",
            id = "the site missing"
        )
    ]
)
def test_a_roll_that_skips_its_proof_still_meets_each_later_refusal(
    answered : Answerer,
    fp       : FakeProcess,
    refusal  : str,
    roll     : ModuleType,
    rolled   : Roller,
    state    : dict
):
    """
    Asserts that a roll skipping a proof it holds still refuses where
    `gha:attach` fails, `main` moves, a run never started, or the draft
    lacks the site, writing nothing to GitHub.
    """
    answered(**state)
    proven(HEAD, roll)

    with raises(SystemExit, match=refusal):
        rolled()

    assert not writes(fp.calls)


@mark.parametrize(
    "changed, differing",
    [
        param(("commit",), "the commit", id="the commit"),
        param(("data",), f"the data/ files of {TAR.asset}", id="data/"),
        param(
            ("tar",),
            f"the data/ files of {Pack.COOPS.asset}, {TAR.asset}",
            id = "one tar in place of another"
        ),
        *(param((lock,), lock, id=lock) for lock in LOCKS),
        param(
            ("commit", "data", *LOCKS),
            f"the commit, the data/ files of {TAR.asset}, {', '.join(LOCKS)}",
            id = "every input"
        )
    ]
)
def test_a_changed_input_proves_again_and_is_named(
    capsys      : CaptureFixture[str],
    changed     : tuple[str, ...],
    differing   : str,
    monkeypatch : MonkeyPatch,
    proved      : Records,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that a dry run over another commit, another file under `data/`,
    one tar in place of another, or another lockfile than the recorded proof
    read names each one that differs, runs the checks, and records the proof
    again in place of the earlier one.
    """
    path, _ = proved
    if "commit" in changed:
        path.write_text(path.read_text().replace(HEAD, MOVED), encoding="utf-8")
    if "data" in changed:
        monkeypatch.setattr(roll, "records", lambda _: fingerprinted("3" * 64))
    if "tar" in changed:
        monkeypatch.setattr(
            roll,
            "records",
            lambda _: {Pack.COOPS.tar: Packed(fingerprints={})}
        )
    for lock in {*changed} & {*LOCKS}:
        (Store.repository() / lock).write_text("another", encoding="utf-8")
    capsys.readouterr()

    rolled("--dry-run")

    printed = capsys.readouterr().out.splitlines()
    assert (
        printed[-4].endswith(f", differing from this run in {differing}"),
        printed[-3],
        roll.Proof.recorded(path).covered
    ) == (
        True, CHECKING,
        roll.Covered.read(
            HEAD,
            {tar.asset: record for tar, record in roll.records(None).items()}
        )
    )


@mark.parametrize("lock", LOCKS)
def test_the_checkout_holds_each_lockfile_a_proof_reads(lock: str):
    """
    Asserts that each lockfile a proof hashes sits where it reads it.
    """
    assert (ROOT / lock).is_file()


@mark.parametrize("text", [param(None, id="missing"), param("{", id="cut short")])
def test_no_proof_that_reads_runs_the_checks(
    capsys : CaptureFixture[str],
    proved : Records,
    rolled : Roller,
    text   : str | None
):
    """
    Asserts that a dry run whose two records are missing, or do not read,
    runs the checks and writes both.
    """
    for path in proved:
        if text is None:
            path.unlink()
        else:
            path.write_text(text, encoding="utf-8")
    capsys.readouterr()

    rolled("--dry-run")

    proof, staged = (loads(path.read_bytes()) for path in proved)
    assert (
        capsys.readouterr().out.splitlines()[-3],
        proof["covered"]["commit"],
        staged
    ) == (CHECKING, HEAD, {"parts": [PART.model_dump(mode="json")]})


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
                            "databaseId"   : 6,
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
            {"heads": (HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED} while the checks ran, so",
            id = "main moved while checking"
        ),
        param(
            {"runs": (RUNS[1:], RUNS[2:])},
            f"🌊 Draft has not run on {HEAD}, so",
            id = "a run not started"
        ),
        param(
            {
                "runs": (
                    RUNS[1:],
                    RUNS,
                    (
                        {
                            "conclusion"   : "failure",
                            "databaseId"   : 6,
                            "status"       : "completed",
                            "workflowName" : "🌊 Draft"
                        },
                        *RUNS
                    )
                )
            },
            f"🌊 Draft failed on {HEAD} and 🌊 Pages in progress on {HEAD}, so",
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
            {"heads": (HEAD, HEAD, MOVED)},
            f"main moved from {HEAD} to {MOVED} while the files went up",
            id = "main moved while the files went up"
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
    else where a run it watches fails or never started on the commit
    it read, `main` moves while it checks, or `gha:attach` fails, where
    the release is published while it runs, or where the draft and the
    `packs.json` on `main`'s head then differ, as a file missing, one an
    upload cut short, one listing another digest, the site missing, or a
    piece past a count that shrank, naming each, or `main` heads another
    commit after the upload than before it, naming the command to run again.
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
    "state, failed, found",
    [
        param(
            {"failing": (Checked.COMPARE,)},
            [Checked.COMPARE],
            f"{join(Replay.checks[Checked.COMPARE])} failed",
            id = "compare"
        ),
        param(
            {"failing": (Checked.MEASURE, Checked.SNAPSHOTS)},
            [Checked.MEASURE, Checked.SNAPSHOTS],
            f"{join(Replay.checks[Checked.MEASURE])} failed and "
            f"{join(Replay.checks[Checked.SNAPSHOTS])} failed",
            id = "measure and snapshots"
        ),
        param(
            {"restaged": ("a.nc", "b.nc")},
            [],
            "a.nc, b.nc staged again differ from the samples files data/ keeps",
            id = "restaged"
        )
    ]
)
@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_a_release_whose_checks_fail_reaches_no_draft(
    answered : Answerer,
    capsys   : CaptureFixture[str],
    failed   : list[Checked],
    found    : str,
    fp       : FakeProcess,
    rolled   : Roller,
    state    : dict,
    words    : list[str]
):
    """
    Asserts that the rollover and its dry run stop before `gha:attach` puts
    anything on the draft and before any write to GitHub where a check fails
    or a part staged again differs, naming each failing check beside each
    line it printed, and each part, the dry run on its closing line and on a
    refused line of its own.
    """
    answered(**state)

    with raises(SystemExit) as stopped:
        rolled(*words)

    printed = capsys.readouterr().out.splitlines()

    assert (
        [line for line in printed if line.startswith("  Hohonu")],
        [line for line in printed if line.startswith("refused: ")],
        str(stopped.value).startswith(
            f"{found}, so mise run gha:roll published nothing. Run mise run data:update"
        ),
        printed[-1] == f"0.4.0 blocked by: {found}",
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls)
    ) == (
        [f"  Hohonu_tide_Bath_ME fails {name}" for name in failed],
        [
            f"refused: {found}. Run mise run data:update -- --issue <N> from the "
            "worktree of an open issue where the tables differ, or merge a fix to main."
        ]
        if words
        else [],
        not words,
        bool(words),
        False,
        []
    )


def test_each_stage_of_a_roll_prints_its_time(
    answered    : Answerer,
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that a roll publishing its draft prints on standard output the
    line opening its checks, naming the runs it watches meanwhile, and on
    standard error how long each stage it runs took, in the order each ends,
    the checks `Matching.read` runs standing in for their own two stages.
    """
    answered(runs=(RUNS[1:], RUNS, RUNS[1:]))
    printed = StringIO()
    monkeypatch.setattr(roll, "stderr", printed)

    rolled()

    assert (
        f"{CHECKING} while 🌊 Draft and 🌊 Pages on {HEAD} finish"
        in capsys.readouterr().out.splitlines(),
        findall("(?m)^(.+) took ", printed.getvalue())
    ) == (
        True,
        [
            "reading the milestones, the draft, and the checkout",
            f"watching 🌊 Draft and 🌊 Pages on {HEAD}",
            "gha:attach",
            f"publishing 0.4.0 at {HEAD}",
            "deploying the site and rolling the milestones over"
        ]
    )


@mark.parametrize(
    "failing, restaged",
    [
        param((Checked.COMPARE,), (), id="a check"),
        param((), ("a.nc",), id="a part differing")
    ]
)
def test_a_proof_that_fails_removes_the_earlier_one_and_records_no_part(
    failing     : tuple[Checked, ...],
    monkeypatch : MonkeyPatch,
    proved      : Records,
    restaged    : tuple[str, ...],
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that a proof where a check fails or a part differs leaves no
    record of the earlier proof and the record of parts as it was.
    """
    proof, staged = proved
    roll.Staged().write(staged)
    monkeypatch.setattr(roll, "records", lambda _: fingerprinted("3" * 64))
    monkeypatch.setattr(roll.Matching, "read", checks(failing, restaged))

    with raises(SystemExit):
        rolled("--dry-run")

    assert (proof.exists(), roll.Staged.recorded(staged)) == (False, roll.Staged())


def test_each_watched_workflow_goes_by_the_name_its_file_declares(roll: ModuleType):
    """
    Asserts that each workflow the rollover watches carries the name its
    file declares, which `gh run list` lists its runs under.
    """
    tree = Tree()

    assert {
        tree.parsed(Path(".github/workflows", file))["name"]: file
        for file in roll.Runs.watched.values()
    } == roll.Runs.watched


@mark.parametrize(
    "drafts, stages",
    [
        param(
            (True,),
            [
                "reading the milestones, the draft, and the checkout",
                "the checks of site:replay",
                "staging parts of the samples table again"
            ],
            id = "draft"
        ),
        param(
            (False,),
            ["reading the milestones, the draft, and the checkout"],
            id = "published"
        )
    ]
)
def test_a_dry_run_proves_the_draft_and_prints_each_stage_time_sending_nothing(
    answered    : Answerer,
    capsys      : CaptureFixture[str],
    checking    : Callable[[bool], None],
    drafts      : tuple[bool, ...],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller,
    stages      : list[str],
    tmp_path    : Path
):
    """
    Asserts that a dry run of an unpublished draft runs every check of
    `Replay.checks` in the checkout and stages the samples table's parts
    again, printing how long each of its stages took on standard error,
    while it watches no run, runs no `gha:attach`, and writes nothing to
    GitHub, and that a dry run of a published release checks nothing.
    """
    answered(checked=True, releases=drafts)
    checking(False)
    monkeypatch.setattr(roll.Store, "repository", lambda: tmp_path)
    monkeypatch.setattr(roll, "pool", lambda: nullcontext("cores"))
    monkeypatch.setattr(
        roll.Samples,
        "over",
        lambda: MagicMock(**{"restaged.return_value": {}})
    )
    printed = StringIO()
    monkeypatch.setattr(roll, "stderr", printed)

    rolled("--dry-run")

    assert (
        findall("(?m)^(.+) took ", printed.getvalue()),
        CHECKING in capsys.readouterr().out,
        fp.call_count(WATCH),
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls)
    ) == (stages, drafts == (True,), 0, False, [])


def test_the_checks_run_at_once_in_the_checkout_each_over_an_empty_cache(
    checking    : Callable[[bool], None],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that `Matching.read` installs the site's packages in the
    checkout, then runs every check of `Replay.checks` there, each with a
    cache folder of its own that holds nothing yet, removed once the checks
    end, rather than the Hamilton cache the checkout keeps, and stages the
    samples table's parts again on a pool, given the parts already checked,
    naming each failing check, each line it printed, and, of the parts
    drawn, only the one that differs.
    """
    checking(True)
    monkeypatch.setattr(roll.Store, "repository", lambda: tmp_path)
    for name in Replay.checks:
        (roll.Store.cache("hamilton") / name).mkdir(parents=True)
    monkeypatch.setattr(roll, "pool", lambda: nullcontext("cores"))
    other  = PART.model_copy(update={"name": "b.nc"})
    staged = MagicMock(**{"restaged.return_value": {PART: False, other: True}})
    monkeypatch.setattr(roll.Samples, "over", lambda: staged)

    matching = roll.Matching.read({PART})
    printed  = {
        Path(path): (exists, Path(cwd), installed)
        for path, exists, cwd, installed in (
            check.lines[0].split() for check in matching.checks
        )
    }

    assert (
        {path.name: found for path, found in printed.items()},
        [check.passed for check in matching.checks],
        matching.checks[list(Replay.checks).index(Checked.COMPARE)].lines[1:],
        matching.restaged, matching.drawn,
        staged.restaged.call_args.args[:3],
        any(path.parent.exists() for path in printed),
        fp.call_count(["mise", "run", "site:install"])
    ) == (
        dict.fromkeys(map(str, Replay.checks), ("False", tmp_path, "True")),
        [name != Checked.COMPARE for name in Replay.checks],
        ["Hohonu_tide_Bath_ME holds other readings"],
        ("a.nc",),
        (PART, other),
        ({PART}, "cores", roll.Matching.sampled),
        False, 1
    )


@mark.parametrize("words", [param([], id="run"), param(["--dry-run"], id="dry-run")])
def test_a_failed_install_of_the_site_s_packages_reaches_no_draft(
    answered     : Answerer,
    capsys       : CaptureFixture[str],
    checking     : Callable[[bool], None],
    descriptions : dict[str, Path],
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    roll         : ModuleType,
    rolled       : Roller,
    tmp_path     : Path,
    words        : list[str]
):
    """
    Asserts that the rollover and its dry run stop before `gha:attach` puts
    anything on the draft where the install of the site's packages fails,
    naming its command and the command to run again rather than raising its
    exit status, and that it leaves no record of an earlier proof.
    """
    answered(checked=True)
    proven(MOVED, roll)
    fp.register(["mise", "run", "site:install"], returncode=1)
    checking(False)
    monkeypatch.setattr(roll.Store, "repository", lambda: tmp_path)
    monkeypatch.setattr(roll, "pool", lambda: nullcontext("cores"))
    monkeypatch.setattr(roll.Samples, "over", MagicMock)

    with raises(SystemExit) as stopped:
        rolled(*words)

    assert (
        capsys.readouterr().out.splitlines()[-2:] if words else [str(stopped.value)],
        ["mise", "run", "--yes", "gha:attach"] in fp.calls,
        writes(fp.calls),
        recordings()[0].exists()
    ) == (
        [
            "refused: mise run site:install failed in this checkout. Run it there "
            "until it passes.",
            "0.4.0 blocked by: mise run site:install failed in this checkout"
        ]
        if words
        else [
            "mise run site:install failed in this checkout, so mise run gha:roll "
            "published nothing. Run it there until it passes. Then run mise run "
            f"gha:roll -- --closing={descriptions['closing']} "
            f"--opening={descriptions['opening']} --next=0.5 again."
        ],
        False,
        [],
        False
    )


def test_the_data_condition_compares_the_records_beside_the_tars_with_the_data(
    answered    : Answerer,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that the preflight compares the record of each tar `tidemark
    pack` wrote in `data/packs/` with the record the checkout's `data/`
    gives now, as `records` reads it.
    """
    answered()
    given    = {Pack.COOPS.tar: Packed(fingerprints={})}
    compared = MagicMock(return_value=[])
    monkeypatch.setattr(roll, "records", lambda _: given)
    monkeypatch.setattr(Packs, "unmatched", compared)

    rolled("--dry-run")

    assert compared.call_args.args == (Store().packs, given)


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

    assert roll.Preflight.kept(HEAD, Packs.at(HEAD), shipment).found == (
        f"{len(PINNED) - 1} of the {len(PINNED) - 1} files packs.json on {HEAD} "
        "pins to the draft differ there, each kept in .cache/releases/"
    )


@mark.parametrize(
    "took, printed",
    [
        param(60.0, "staging took 0:01:00\n", id="a minute"),
        param(61.0, "staging took 0:01:01, since each part is read\n", id="over")
    ]
)
def test_each_stage_prints_its_time_and_its_reason_past_a_minute(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    load_task   : TaskLoader,
    printed     : str,
    took        : float
):
    """
    Asserts that a stage prints on standard error how long it took, to the
    second, and its reason only once it took over a minute. The task loads
    inside the test, so the `stderr` it imports is the stream `capsys`
    reads.
    """
    roll = load_task(".mise/tasks/gha/roll.py")
    monkeypatch.setattr(roll, "monotonic", iter((0.0, took)).__next__)

    with roll.timed(reason="each part is read", stage="staging"):
        pass

    assert capsys.readouterr().err == printed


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


def test_the_rollover_watches_each_run_in_progress_while_it_checks(
    answered    : Answerer,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    roll        : ModuleType,
    rolled      : Roller
):
    """
    Asserts that the rollover stops on neither a run in progress on `main`'s
    head nor the site it is building, and watches the run through `gh run
    watch --exit-status` while the checks run, the watch and the checks
    each waiting until the other starts, reads the runs again once it ends,
    and starts no run of `🌊 CI`, then runs `gha:attach` and publishes. The
    wait is bounded at 10 seconds, so a watch run ahead of the checks fails
    rather than hangs.
    """
    answered(built=(), runs=(RUNS, RUNS, RUNS[1:]))
    checked, watching = Event(), Event()
    started, waited   = [], []
    read              = roll.Matching.read
    watch             = roll.Runs.watch
    monkeypatch.setattr(
        roll.Matching,
        "read",
        lambda parts: (
            checked.set(),
            started.append(watching.wait(10)),
            read(parts)
        )[2]
    )
    monkeypatch.setattr(
        roll.Runs,
        "watch",
        lambda runs: (watching.set(), waited.append(checked.wait(10)), watch(runs))[2]
    )

    rolled()

    assert (
        started, waited,
        fp.call_count(WATCH),
        fp.call_count(LISTED),
        [call for call in fp.calls if call[:3] == ["gh", "workflow", "run"]],
        PUBLISH in fp.calls
    ) == ([True], [True], 1, 3, [REDEPLOY], True)


def writes(calls: list[list[str]]) -> list[list[str]]:
    """
    Keeps each command among `calls` that writes to GitHub.
    """
    return [
        command
        for command in calls
        if {"--method", "edit", "workflow"} & set(command)
    ]
