"""
Pins `Update`, the run `tidemark update` takes, covering the order its steps
run in, each question it asks beside the default it takes, the `--yes` path
that asks nothing and offers no roll, the fetches that fail while the rest
finish, the run carrying on from the steps an earlier run finished, the
values the data tests record again, the pull request the run carries its
files to, the step each failure stops it at with the command that runs that
step again, and the status each report exits with, every command answered by
`pytest-subprocess` and GitHub by `Recorded`, so no case reaches a source,
GitHub, or the roll.
"""

from collections.abc   import Callable, Collection
from common.clock      import NOON
from io                import StringIO
from json              import dumps
from pathlib           import Path
from pytest            import MonkeyPatch, Subtests, fixture, mark, param
from pytest_subprocess import FakeProcess
from rich.console      import Console
from rich.prompt       import Confirm
from shlex             import join, split
from subprocess        import CalledProcessError
from sys               import stdin
from typing            import ClassVar

from tidemark.site.identity.terminal         import Screen
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import UsgsLogin
from tidemark.sources.storage.exceptions     import Unseeded
from tidemark.sources.storage.releases       import Milestone, Pack, Packs, Pin, Rebuild, Release
from tidemark.tooling.repo         import updates
from tidemark.tooling.repo.updates import Hub, Outcome, Progress, Pull, Report, Shell, Stop, Update

type Updating = Callable[..., tuple[Update, list[tuple[str, bool]]]]
COAST         = next(
    command for wave in Pack.fetch_all() for command, packs in wave.items()
    if Pack.COAST in packs
)
FETCH = [command for wave in Pack.fetch_all() for command in wave]
HEAD  = "4f1c2a9e"
OPEN  = Pull(
    headRefName = "update/2026-11-01",
    number      = 412,
    url         = "https://github.com/o/r/pull/412"
)
ROLL = [
    "mise", "run", "--yes", "gha:roll",
    "--", "--closing=shipped.md", "--opening=next.md"
]
TODAY = f"update/{NOON.date()}"
NEW   = Pull(headRefName=TODAY, number=413, url="https://github.com/o/r/pull/413")
EVERY = Progress(
    commit   = "0b1d2e3f",
    done     = ("fetch", Rebuild.CATALOG),
    failures = (Stop(command=FETCH[1], step="fetch"),),
    held     = (Pack.COOPS, Pack.ERDDAP, Pack.USGS),
    moved    = ("tests/fixtures/a.txt",),
    rebuilt  = (Rebuild.SCHEDULE,),
    skipped  = (Rebuild.COMPARE, Rebuild.MEASURE)
)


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


class Recorded(Hub):
    """
    A hub reaching no GitHub, which records each call an update makes and
    answers `pending` with `pull`.
    """

    calls : list[tuple[str, ...]] = []
    pull  : Pull | None           = None

    def commented(self, body: str, pull: Pull):
        """
        Records the comment on `pull`.
        """
        self.calls.append(("commented", str(pull.number), body))

    def opened(self, body: str, branch: str, title: str) -> Pull:
        """
        Records the pull request opened, numbering it 413.

        Returns:
            The pull request of `branch`.
        """
        self.calls.append(("opened", branch, title, body))

        return NEW.model_copy(update={"branch": branch})

    def pending(self) -> Pull | None:
        """
        Records the read of the open pull requests.

        Returns:
            `pull`.
        """
        self.calls.append(("pending",))

        return self.pull

    def pushed(self, branch: str):
        """
        Records the push of `branch`.
        """
        self.calls.append(("pushed", branch))


class Unopened(Recorded):
    """
    A hub whose `gh pr create` fails once the push succeeds.
    """

    def opened(self, body: str, branch: str, title: str) -> Pull:
        """
        Raises the refusal `gh` meets.

        Raises:
            Unseeded: Always.
        """
        raise Unseeded("gh answered HTTP 422")


class Unpushed(Recorded):
    """
    A hub whose push GitHub refuses.
    """

    def pushed(self, branch: str):
        """
        Raises the error a refused push exits with.

        Raises:
            CalledProcessError: Always.
        """
        raise CalledProcessError(1, ["git", "push"])


@fixture
def updating(
    dated       : None,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Updating:
    """
    Holds the clock at `NOON`, answers every command an update runs through
    `fp`, runs each wave of fetches one command after the next so `fp`
    records them in order, and builds the update over a screen printing into
    memory, a hub recording each call, and a progress file under `tmp_path`.

    Returns:
        A function registering each command, `failing` naming the commands
        that exit 1 the first time they run and `stuck` those that exit 1
        each time, `status` the lines `git status` prints before a rebuild
        and `after` the lines it prints after one, and `at` the commit the
        checkout sits at, then building the update over `fields`, answering
        each question with `answers` in turn, or with its default once they
        run out.

        It hands back the update beside each question asked with its
        default, in the order asked.
    """
    monkeypatch.setattr(
        updates,
        "concurrently",
        lambda items, work: [*map(work, items)]
    )
    monkeypatch.setattr(Packs, "at", lambda _: None)

    def build(
        *,
        after    : str              = "",
        answers  : tuple[bool, ...] = (),
        at       : str              = "0b1d2e3f",
        failing  : Collection[str]  = (),
        pull     : Pull | None      = None,
        status   : str              = "",
        stuck    : Collection[str]  = (),
        **fields : object
    ) -> tuple[Update, list[tuple[str, bool]]]:
        """
        Registers the commands and builds the update.
        """
        for command in [
            *(
                command
                for wave in Pack.fetch_all(refresh=bool(fields.get("refresh")))
                for command in wave
            ),
            *(record.check for record in Rebuild),
            *(record.rebuild for record in Rebuild),
            "mise run data:pack", "mise run docs:render", Update.record,
            *Update.tests
        ]:
            for returncode in (command in {*failing, *stuck}, command in stuck):
                fp.register(split(command), returncode=int(returncode), stdout="")

        fp.register(["git", "status", "--porcelain"], stdout=status)
        fp.register(["git", "status", "--porcelain"], occurrences=2, stdout=after)
        fp.register(["git", "fetch", "--quiet", "origin", "main"])
        fp.register(["git", "fetch", "--quiet", "origin", fp.any(min=1)])
        fp.register(["git", "rev-parse", "HEAD"], occurrences=2, stdout=f"{at}\n")
        fp.register(["git", "rev-parse", "origin/main"], stdout=f"{HEAD}\n")
        fp.register([*ROLL, "--dry-run"], stdout="publish 1.3.0\n")
        fp.register(
            ["git", "diff", "--cached", "--no-color", "--", fp.any()],
            occurrences = 2,
            stdout      = "-a\n+b\n"
        )
        fp.register(["git", "write-tree"], stdout="7e3a\n")
        fp.register(
            [
                "git", "commit-tree", "7e3a", "-p", "FETCH_HEAD",
                "-p", "HEAD", "-m", Update.message
            ],
            stdout = "9c1d\n"
        )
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
            answer   = answer,
            closing  = "shipped.md",
            hub      = Recorded(pull=pull),
            logins   = fields.pop("logins", (Held,)),
            opening  = "next.md",
            progress = tmp_path / "update" / "progress.json",
            screen   = Screen(console=console, errors=console),
            shell    = Shell(),
            **fields
        )

        return update, asked

    return build


def checked(*rebuilt: Rebuild) -> list[str]:
    """
    Lists the command checking each record, in the order of the records,
    each of `rebuilt` followed by the command rebuilding it.
    """
    return [
        command
        for record in Rebuild
        for command in (record.check, *([record.rebuild] if record in rebuilt else []))
    ]


def eof(*_: object, **__: object) -> bool:
    """
    Raises `EOFError`, as a prompt does once its input closes.
    """
    raise EOFError


def ran(fp: FakeProcess) -> list[str]:
    """
    Names each command `fp` answered other than a read of `git`, in the
    order the update ran them, a `git` call by its verb alone.
    """
    return [
        " ".join(command[:2] if command[0] == "git" else command)
        for command in fp.calls
        if command[:2] not in (["git", "status"], ["git", "rev-parse"], ["git", "diff"])
    ]


PACKED  = ["mise run data:pack", "mise run docs:render", *Update.tests]
REBUILT = [*checked(Rebuild.COMPARE), *PACKED]


@mark.parametrize(
    ("built", "commands", "asked", "report"),
    [
        param(
            {},
            [*FETCH, *checked(), "mise run data:pack", "git fetch"],
            [False],
            Report(),
            id = "unchanged off main's head"
        ),
        param(
            {
                "after"   : " M residuals.parquet\n",
                "answers" : (False, True, False),
                "failing" : {Rebuild.COMPARE.check}
            },
            [*FETCH, *REBUILT],
            [False, True, True],
            Report(changed=("residuals.parquet",)),
            id = "rebuilt, kept local"
        ),
        param(
            {
                "after"   : " M residuals.parquet\n?? new.json\n",
                "failing" : {Rebuild.COMPARE.check}
            },
            [*FETCH, *REBUILT, "git add", "git switch", "git commit"],
            [False, True, True],
            Report(branch=TODAY, changed=("residuals.parquet", "new.json"), pull=NEW),
            id = "carried to a new pull request"
        ),
        param(
            {
                "after"   : " M residuals.parquet\n",
                "pull"    : OPEN,
                "failing" : {Rebuild.COMPARE.check}
            },
            [
                *FETCH,
                *REBUILT,
                "git add", "git fetch", "git write-tree",
                "git commit-tree", "git switch"
            ],
            [False, True, True],
            Report(branch=OPEN.branch, changed=("residuals.parquet",), pull=OPEN),
            id = "added to the open pull request"
        ),
        param(
            {"failing": {Rebuild.CATALOG.check}},
            [*FETCH, *checked(Rebuild.CATALOG), *PACKED, "git fetch"],
            [False, True],
            Report(),
            id = "catalog rebuilt"
        ),
        param(
            {"answers": (False, False), "failing": {Rebuild.COMPARE.check}},
            [*FETCH, *checked()[:3]],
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
            {
                "after"   : " M residuals.parquet\n M tests/fixtures/a.txt\n",
                "answers" : (False, True, True, False),
                "failing" : {Rebuild.COMPARE.check, Update.tests[0]}
            },
            [*FETCH, *REBUILT, Update.record, Update.tests[0]],
            [False, True, True, True],
            Report(changed=("residuals.parquet", "tests/fixtures/a.txt")),
            id = "values recorded again"
        ),
        param(
            {
                "answers" : (False, True, False),
                "failing" : {Rebuild.COMPARE.check, Update.tests[0]}
            },
            [*FETCH, *REBUILT],
            [False, True, True],
            Report(
                stop = Stop(
                    command = Update.tests[0],
                    problem = "names values that moved",
                    step    = "tests"
                )
            ),
            id = "values left as they were"
        ),
        param(
            {"failing": {Rebuild.COMPARE.check}, "stuck": {Update.tests[1]}},
            [*FETCH, *REBUILT, Update.record, Update.tests[1]],
            [False, True, True],
            Report(
                stop = Stop(
                    command = Update.tests[1],
                    problem = "fails past the values the data tests recorded again",
                    step    = "tests"
                )
            ),
            id = "a test past the values"
        ),
        param(
            {"failing": {Rebuild.MEASURE.check}, "stuck": {Rebuild.MEASURE.rebuild}},
            [*FETCH, *checked(Rebuild.MEASURE)],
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
            {"failing": {FETCH[0]}},
            [*FETCH, *checked(), "mise run data:pack"],
            [False],
            Report(failures=(Stop(command=FETCH[0], step="fetch"),)),
            id = "a fetch no record reads failed"
        ),
        param(
            {"failing": {FETCH[1]}},
            [
                *FETCH,
                Rebuild.CATALOG.check, Rebuild.SCHEDULE.check, "mise run data:pack"
            ],
            [False],
            Report(
                failures = (Stop(command=FETCH[1], step="fetch"),),
                skipped  = (Rebuild.COMPARE, Rebuild.MEASURE)
            ),
            id = "the gauges' fetch failed"
        ),
        param(
            {"failing": {FETCH[4]}},
            [*FETCH, Rebuild.CATALOG.check, "mise run data:pack"],
            [False],
            Report(
                failures = (Stop(command=FETCH[4], step="fetch"),),
                skipped  = (Rebuild.SCHEDULE, Rebuild.COMPARE, Rebuild.MEASURE)
            ),
            id = "the Level 2 fetch failed"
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
    pass, checks each record once every fetch has run and rebuilds it where
    it differs before checking the next, the catalog first, packs the tars
    on every run, renders the pages and runs the tests only after a rebuild,
    records the data tests' values again where a test fails, and carries
    the files to a pull request, asking at each point a choice changes what
    follows, stopping at the first step that fails or that the answer turns
    down and naming the command that runs it again, while a failed fetch
    leaves the rest to finish.
    """
    update, questions = updating(**built)

    assert (update.report(), ran(fp), [default for _, default in questions]) == (
        report, commands, asked
    )


@mark.parametrize(
    ("pull", "calls"),
    [
        param(None, [("pending",), ("pushed", TODAY), ("opened", TODAY)], id="opened"),
        param(
            OPEN,
            [("pending",), ("pushed", OPEN.branch), ("commented", "412")],
            id = "added to"
        )
    ]
)
def test_the_files_reach_one_pull_request_in_the_open_milestone(
    calls    : list[tuple[str, ...]],
    pull     : Pull | None,
    updating : Updating
):
    """
    Asserts that an update pushes its branch and opens a draft pull request
    where none from an earlier update is open, and otherwise pushes onto the
    open one's branch and comments on it, with the files, the values that
    moved, and the failed fetches in the text it sends.
    """
    update, _ = updating(
        after   = " M residuals.parquet\n M tests/fixtures/a.txt\n",
        failing = {FETCH[0], Rebuild.COMPARE.check, Update.tests[0]},
        pull    = pull
    )
    update.report()
    sent = update.hub.calls

    assert ([call[:2] for call in sent], sent[-1][-1]) == (
        [call[:2] for call in calls],
        update.described(
            ("residuals.parquet", "tests/fixtures/a.txt"),
            Progress(
                commit   = "0b1d2e3f",
                failures = (Stop(
                    command = FETCH[0],
                    problem = "exited nonzero",
                    step    = "fetch"
                ),),
                moved = ("tests/fixtures/a.txt",)
            )
        )
    )


def test_a_failed_fetch_keeps_its_tars_pins(
    monkeypatch : MonkeyPatch,
    updating    : Updating
):
    """
    Asserts that once a fetch fails, the pack pins each tar it fills as the
    starting commit pins it, and every other tar as the pack pinned it.
    """
    pin     = Pin(digest="sha256:0a", size=1)
    earlier = Packs(
        assets = frozendict({"coast.tar.zst": pin, Release.notice: pin}),
        parts  = "a"
    )
    packed = Packs(
        assets = frozendict(
            {
                "coast.tar.zst" : pin.model_copy(update={"digest": "sha256:1b"}),
                Release.notice  : pin.model_copy(update={"digest": "sha256:2c"})
            }
        ),
        parts = "b"
    )
    written = []
    monkeypatch.setattr(Packs, "at", lambda ref: ref == "0b1d2e3f" and earlier)
    monkeypatch.setattr(Packs, "shipped", lambda: packed)
    monkeypatch.setattr(Packs, "write", lambda self: written.append(self))
    released = Release.model_validate(
        {
            "publishedAt" : "2026-10-10T00:00:00Z",
            "tagName"     : "0.4.0",
            "assets"      : [
                {"digest": pin.digest, "name": "coast.tar.zst", "state": "uploaded"}
            ]
        }
    )
    monkeypatch.setattr(Release, "every", lambda: [released])
    update, _ = updating(failing={COAST})
    update.report()

    assert written == [
        Packs(
            assets = frozendict(
                {
                    "coast.tar.zst" : pin.model_copy(update={"release": "0.4.0"}),
                    Release.notice  : packed.assets[Release.notice]
                }
            ),
            parts = "b"
        )
    ]


def test_a_rerun_after_a_failed_fetch_fetches_again(
    fp       : FakeProcess,
    updating : Updating
):
    """
    Asserts that a run in which a fetch failed records no step finished,
    so a rerun from the same commit, once the first stops at a declined
    rebuild, runs every fetch again rather than carrying on past them.
    """
    first, _ = updating(
        answers = (False, False),
        failing = {FETCH[0], Rebuild.COMPARE.check}
    )
    second, _ = updating()

    assert (first.report(), second.report(), ran(fp)) == (
        Report(
            failures = (Stop(command=FETCH[0], step="fetch"),),
            stop     = Stop(
                command = Rebuild.COMPARE.rebuild,
                problem = "differs from the store and was left as it is",
                step    = "compare"
            )
        ),
        Report(),
        [*FETCH, *checked()[:3], *FETCH, *checked(), "mise run data:pack", "git fetch"]
    )


@mark.parametrize(
    ("done", "commands"),
    [
        param(("fetch",), [*checked(), *PACKED], id="fetched"),
        param(
            ("fetch", "catalog", "schedule"),
            [Rebuild.COMPARE.check, Rebuild.MEASURE.check, *PACKED],
            id = "partway through the checks"
        ),
        param(
            ("fetch", *Rebuild, "pack"),
            ["mise run docs:render", *Update.tests],
            id = "past the pack of a rebuild"
        ),
        param(("fetch", *Rebuild, "pack", "render", "tests"), [], id="every step")
    ]
)
def test_a_rerun_carries_on_past_the_steps_an_earlier_run_finished(
    commands : list[str],
    done     : tuple[str, ...],
    fp       : FakeProcess,
    updating : Updating
):
    """
    Asserts that a rerun from the commit an interrupted update started at
    skips each step it finished, rendering and testing where the earlier run
    rebuilt a record, and carries the files its own rebuild left uncommitted
    to the pull request, rather than stopping over them.
    """
    update, _ = updating(status=" M stations.parquet\n")
    Progress(commit="0b1d2e3f", done=done, rebuilt=(Rebuild.COMPARE,)).write(
        update.progress
    )

    assert (update.report(), ran(fp)) == (
        Report(branch=TODAY, changed=("stations.parquet",), pull=NEW),
        [*commands, "git add", "git switch", "git commit"]
    )


@mark.parametrize(
    ("written", "commit", "read"),
    [
        param(EVERY.model_dump_json(), EVERY.commit, EVERY, id="same commit"),
        param(EVERY.model_dump_json(), HEAD, None, id="another commit"),
        param('{"commit": 0b1d', EVERY.commit, None, id="unreadable"),
        param(None, EVERY.commit, None, id="missing")
    ]
)
def test_progress_reads_only_what_a_run_from_the_same_commit_wrote(
    commit   : str,
    read     : Progress | None,
    tmp_path : Path,
    written  : str | None
):
    """
    Asserts that the progress an earlier run wrote is read back whole, every
    field as written, only from the commit it started at, and not where the
    file is missing or unreadable.
    """
    path = tmp_path / "progress.json"
    if written:
        path.write_text(written, encoding="utf-8")

    assert Progress.read(commit, path) == read


def test_an_unlisted_release_stops_the_update_at_the_pack(
    monkeypatch : MonkeyPatch,
    updating    : Updating
):
    """
    Asserts that once a fetch fails and `gh` cannot list the published
    releases, the update stops at the pack, naming the refusal, and writes
    no pins.
    """
    pin     = Pin(digest="sha256:0a", size=1)
    earlier = Packs(assets=frozendict({"coast.tar.zst": pin}), parts="a")
    written = []

    def unlisted() -> list[Release]:
        """
        Raises the refusal `gh` meets.

        Raises:
            Unseeded: Always.
        """
        raise Unseeded("gh could not reach api.github.com")

    monkeypatch.setattr(Packs, "at", lambda ref: earlier)
    monkeypatch.setattr(Packs, "shipped", lambda: earlier)
    monkeypatch.setattr(Packs, "write", lambda self: written.append(self))
    monkeypatch.setattr(Release, "every", unlisted)
    update, _ = updating(failing={COAST})

    assert (update.report().stop, written) == (
        Stop(
            command = "tidemark update",
            problem = "gh could not reach api.github.com",
            step    = "pack"
        ),
        []
    )


def test_the_body_lists_the_files_the_moved_values_and_the_failed_fetches(
    updating: Updating
):
    """
    Asserts that the text a pull request carries lists each file changed,
    the diff of each value recorded again, each failed fetch, and the
    command rebuilding each record left as shipped.
    """
    update, _ = updating()

    assert update.described(
        ("residuals.parquet",),
        Progress(
            commit   = "0b1d2e3f",
            failures = (Stop(command="mise run a", step="fetch"),),
            moved    = ("tests/fixtures/a.txt",),
            skipped  = (Rebuild.MEASURE,)
        )
    ).splitlines() == [
        "Rebuilds the shipped tables from the store.", "", "Changed:", "",
        "- `residuals.parquet`", "", "Values the tests pin moved:", "",
        "```diff", "-a", "+b", "```",
        "", "Fetches that failed, whose tars keep their pins:", "", "- `mise run a`",
        "", "Tables left as shipped, since each reads a tar a failed fetch fills:", "",
        f"- `{Rebuild.MEASURE.rebuild}`"
    ]


@mark.parametrize(
    ("hub", "stop"),
    [
        param(
            Unpushed(),
            Stop(
                command = f"git push --set-upstream origin {TODAY}",
                problem = str(CalledProcessError(1, ["git", "push"])),
                step    = "pull request"
            ),
            id = "push refused"
        ),
        param(
            Unopened(),
            Stop(
                command = f"gh pr create --draft --head {TODAY}",
                problem = "gh answered HTTP 422",
                step    = "pull request"
            ),
            id = "pull request refused"
        )
    ]
)
def test_a_refused_step_after_the_commit_names_the_command_that_retries_it(
    hub      : Hub,
    stop     : Stop,
    updating : Updating
):
    """
    Asserts that a push or a `gh` call that fails once the files are
    committed stops the update naming that call, and leaves no progress
    behind for a rerun to carry on from.
    """
    update, _ = updating(
        after   = " M residuals.parquet\n",
        failing = {Rebuild.COMPARE.check}
    )
    update = update.model_copy(update={"hub": hub})

    assert (update.report().stop, update.progress.exists()) == (stop, False)


def test_the_fetches_run_in_waves_naming_the_tars_each_fills():
    """
    Asserts that `Pack.fetch_all` runs every fetch but the SWOT ones at
    once, each printing behind its task's name, the coastline among them,
    then each SWOT fetch alone, skipping the coastline it depends on, beside
    the tars each command fills, the catalog's left to its rebuild, and that
    each record `Rebuild` names checks and rebuilds through its own task,
    the catalog first.
    """
    assert (
        Pack.fetch_all(),
        [(record.check, record.rebuild) for record in Rebuild]
    ) == (
        [
            {
                "mise run --output=prefix data:fetch:coast"          : (Pack.COAST,),
                "mise run --output=prefix data:fetch:gauges"         : (
                    Pack.COOPS, Pack.ERDDAP, Pack.USGS
                ),
                "mise run --output=prefix data:fetch:geoid"          : (Pack.GEOID,),
                "mise run --output=prefix data:fetch:gnss --refresh" : (Pack.GNSS,)
            },
            {
                "mise run --skip-deps data:fetch:swot --yes": (
                    Pack.SWOT_EXPERT, Pack.SWOT_UNSMOOTHED
                )
            },
            {
                "mise run --skip-deps data:fetch:swot l3 --yes":
                    (Pack.SWOT_L3_UNSMOOTHED,)
            }
        ],
        [
            (f"mise run data:{name} -- --check", f"mise run data:{name}")
            for name in ("catalog", "schedule", "compare", "measure")
        ]
    )


@mark.parametrize(
    ("built", "commands"),
    [
        param(
            {"after": " M looks.parquet\n", "failing": {Rebuild.SCHEDULE.check}},
            [
                *FETCH,
                *checked(Rebuild.SCHEDULE),
                *PACKED,
                "git add", "git switch", "git commit"
            ],
            id = "rebuilt"
        ),
        param(
            {"at": HEAD},
            [*FETCH, *checked(), "mise run data:pack"],
            id = "at main's head"
        ),
        param(
            {"at": HEAD, "refresh": True},
            [
                *(command for wave in Pack.fetch_all(refresh=True) for command in wave),
                *checked(),
                "mise run data:pack"
            ],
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
    rebuilding what differs and carrying it to a pull request, and offers no
    roll even from a checkout of `main`'s head, while `--refresh` asks every
    source for every file again.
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
            Report(branch="update/2026-11-13", changed=("a.parquet",), pull=OPEN),
            3,
            f"Committed to update/2026-11-13. Carried by {OPEN.url}.",
            id = "committed"
        ),
        param(
            Report(
                changed  = ("a.parquet",),
                failures = (
                    Stop(
                        command = "mise run data:fetch:geoid",
                        problem = "exited nonzero",
                        step    = "fetch"
                    ),
                )
            ),
            1,
            "fetch exited nonzero · Run mise run data:fetch:geoid again.",
            id = "a fetch failed"
        ),
        param(
            Report(
                failures = (Stop(command="mise run data:fetch:gauges", step="fetch"),),
                skipped  = (Rebuild.COMPARE, Rebuild.MEASURE)
            ),
            1,
            "Left compare, measure as shipped, since each reads a tar a failed fetch "
            "fills.",
            id = "records left as shipped"
        ),
        param(
            Report(
                stop = Stop(
                    command = "mise run data:pack",
                    problem = "exited nonzero",
                    step    = "pack"
                )
            ),
            1,
            "pack exited nonzero · Run mise run data:pack again.",
            id = "stopped"
        )
    ]
)
def test_each_report_exits_with_its_own_status(report: Report, shown: str, status: int):
    """
    Asserts that a report naming nothing changed exits 0, one listing the
    files that changed exits 3, and one naming a failed fetch or the step
    that stopped the run exits 1, each printing what it names.
    """
    console = Console(file=StringIO(), width=200)

    assert (
        report.shown(Screen(console=console, errors=console)),
        shown in " ".join(console.file.getvalue().split())
    ) == (status, True)


def test_the_hub_sends_github_each_command_carrying_an_update(fp: FakeProcess):
    """
    Pins the commands `Hub` sends, finding the open pull request on an
    `update/` branch, pushing the branch, opening a draft in the open
    milestone, and commenting on the open one, and the pull requests it
    reads back.
    """
    repo     = ["--repo", Release.repository()]
    commands = [
        [
            "gh", "pr", "list", "--state", "open",
            "--limit", "1000", "--json", "headRefName,number,url",
            *repo
        ],
        ["git", "push", "--quiet", "--set-upstream", "origin", TODAY],
        ["gh", *Milestone.listing()],
        [
            "gh", "pr", "create", "--draft", "--base", "main", "--head",
            TODAY, "--title", "Title", "--body", "Body", "--milestone", "0.6",
            *repo
        ],
        ["gh", "pr", "comment", "412", "--body", "Body", *repo]
    ]
    for command, stdout in zip(
        commands,
        [
            dumps(
                [
                    {
                        "headRefName" : "main",
                        "number"      : 1,
                        "url"         : "https://github.com/o/r/pull/1"
                    },
                    OPEN.model_dump(by_alias=True)
                ]
            ),
            "",
            dumps(
                [[{
                    "description" : None,
                    "due_on"      : None,
                    "number"      : 6,
                    "title"       : "0.6"
                }]]
            ),
            f"{NEW.url}\n",
            ""
        ],
        strict = True
    ):
        fp.register(command, stdout=stdout)
    hub = Hub()

    assert (
        hub.pending(),
        hub.pushed(TODAY),
        hub.opened("Body", TODAY, "Title"),
        hub.commented("Body", OPEN),
        [list(call) for call in fp.calls]
    ) == (OPEN, None, NEW, None, commands)


@mark.parametrize("refresh", [False, True])
def test_each_pooled_fetch_runs_alone_and_the_coastline_once(
    refresh  : bool,
    subtests : Subtests
):
    """
    Asserts that under either `refresh`, no wave `Pack.fetch_all` writes
    holds a fetch of a `pooled` tar beside another command, that each such
    fetch skips its dependencies, and that the coastline's fetch runs in
    exactly one command.
    """
    waves  = Pack.fetch_all(refresh=refresh)
    pooled = [wave for wave in waves if any(
        pack.pooled for packs in wave.values() for pack in packs
    )]

    assert {len(wave) for wave in pooled} == {1}
    assert sum(
        "data:fetch:coast" in split(command) for wave in waves for command in wave
    ) == 1

    for command in (command for wave in pooled for command in wave):
        with subtests.test(command=command):
            assert "--skip-deps" in split(command)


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
