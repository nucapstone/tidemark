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
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, FixtureRequest, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import escape
from subprocess        import CalledProcessError, DEVNULL, run
from syrupy.assertion  import SnapshotAssertion
from task_io           import GhCall, ListedRelease
from types             import ModuleType

from tidemark.sources.storage.releases import Pack, Release
from tidemark.sources.storage.store    import Store

type Answerer = Callable[..., list[str]]
type Roller   = Callable[..., None]
ATTACHED      = (*(pack.asset for pack in Pack), Release.notice, Release.site)
ITEMS         = [99, 64]
NEXT          = {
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
RELEASED = {
    "description" : "The fourth release.\n",
    "due_on"      : "2026-10-15T00:00:00Z",
    "number"      : 4,
    "title"       : "0.4"
}
UNSMOOTHED = Pack.SWOT_UNSMOOTHED.asset

HELD    = {64: RELEASED, 99: None}
RESUMED = {"milestones": (RELEASED, NEXT), "moved": (99,), "releases": (False,)}


@fixture
def answered(
    data    : Store,
    drafted : Drafter,
    fp      : FakeProcess,
    headed  : Header,
    listed  : Lister
) -> Answerer:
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
        attached   : Mapping[str, Mapping] = frozendict.fromkeys(ATTACHED, {}),
        attaching  : int              = 0,
        due_on     : str              = "2026-10-22T00:00:00Z",
        heads      : tuple[str, str]  = (HEAD, HEAD),
        holding    : tuple[str, ...]  = ATTACHED,
        milestones : tuple[dict, ...] = (RELEASED,),
        moved      : tuple[int, ...]  = (),
        refresh    : bool             = False,
        releases   : tuple[bool, ...] = (True,),
        reread     : tuple[bool, ...] | None = None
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
        before and after it.
        """
        packed(data, *holding)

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
                    "number"    : number
                }
                for number in ITEMS
            ]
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
    pull requests, then the commit `main` heads, the run of `gha:attach`,
    the draft read again and `main`'s head read again, the draft published,
    `🌊 Pages` run on `main` for the release, the milestone opened at noon
    UTC a week after the released one's due date, each item moved into it
    by number, and the released milestone closed by number, as well as a
    dry run's reads alone, a second run that skips each step an earlier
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
                PUBLISHING, "open 0.5, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "fresh"
        ),
        param(
            {},
            ["--due", "2026-10-29"],
            [
                PUBLISHING, "open 0.5, due 2026-10-29, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "a-week-with-no-release"
        ),
        param(
            {"milestones": (RELEASED | {"due_on": None},)},
            ["--due", "2026-10-29"],
            [
                PUBLISHING, "open 0.5, due 2026-10-29, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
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
                "close 0.4 with {closing}"
            ],
            id = "resumed"
        ),
        *(
            param(
                {},
                ["--next", given],
                [
                    PUBLISHING, "open 1.0, due 2026-10-22, with {opening}",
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
                PUBLISHING, "open 0.10, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.10: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "next-two-digit-minor"
        ),
        param(
            {},
            ["--next", "0.4.1"],
            [
                PUBLISHING, "open 0.4.1, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.4.1: #99, #64",
                "close 0.4 with {closing}"
            ],
            id = "next-patch"
        ),
        param(
            {},
            ["--refresh"],
            [
                PUBLISHING.replace("gha:attach", "gha:attach --refresh"),
                "open 0.5, due 2026-10-22, with {opening}",
                "move 2 open issues and pull requests into 0.5: #99, #64",
                "close 0.4 with {closing}"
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

    assert capsys.readouterr().out.splitlines()[0] == PUBLISHING.replace(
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
