#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Publish the release main pins and roll the open work over?"
# MISE description = "Publish the release main pins and roll the open work over"
"""
Publishes the release and rolls the milestones over, as the `gha:roll`
task, on the repository `gh` resolves, and reads the milestones of the
one `[project.urls]` names. `Rollover` reads, through `Shipment`, the open
`Milestone` of the lowest version as the released one and the draft carrying
its version, beside the next milestone where an earlier run already opened
it, every open `Item` outside that milestone, and a `Description` for each
milestone it changes, drafted from the released milestone's merged pull
requests and the open issues as `Tidings` writes them under `.cache/roll/`
wherever no file is given and shown with the plan for approval. It fetches
and packs nothing and writes none of the tables its checks rebuild. Where
the draft is unpublished, `Preflight` checks that the commit `main` heads
pins the release's files in `packs.json`, that `.cache/releases/` keeps each
one the draft lacks, that the checkout it runs from heads that commit with
no change, that its `data/` holds the files each pinned tar was packed from,
that no run `Runs` waits on failed there, and that the latest `🌊 CI` on
`main` passed. The rollover then installs the site's locked packages in the
checkout, runs every check of `site:replay` over it with an empty Hamilton
cache, and stages parts of the samples table again, as `Matching` reads
them, skipping all three where the `Proof` recorded under `.cache/roll/`
read the same `Covered` inputs, while it watches the runs on that commit,
runs `gha:attach` to put the pinned files and the site on the draft, and
publishes the draft at that commit once every check passes, the draft
carries each file under its pinned digest, and `main` has not moved. It
then opens the next minor release's milestone or the one `--next` names,
moves every open issue and pull request into it, and closes the released
one, skipping each step an earlier run already took. Every run also starts
`🌊 Pages` on `main` for the published release. A dry run runs the same
checks and stages parts again once the preflight passes, watching no run and
sending nothing. Either records a proof that passes and the parts it staged
again. Each stage prints on standard error how long it took, as `timed`
writes it, with its reason beside any taking over a minute.
"""

from collections.abc    import Collection, Iterator, Mapping
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from cyclopts           import App, Parameter
from datetime           import UTC, datetime, timedelta
from itertools          import takewhile
from markdown_it        import MarkdownIt
from operator           import attrgetter
from packaging.version  import Version
from pathlib            import Path
from pydantic           import AwareDatetime, BaseModel, Field, ValidationError
from random             import Random
from re                 import Pattern, compile
from shlex              import join
from subprocess         import CalledProcessError, check_output, run
from sys                import stderr
from task_io            import GhCall, ListedRelease
from tempfile           import TemporaryDirectory
from textwrap           import indent
from time               import monotonic
from typing             import Annotated, ClassVar, Self
from yaml               import safe_load

from drafts.lint                 import Body
from tidemark.site.identity.logs import pool
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.storage.releases import Asset, Milestone, Packed, Packs, Release, Tar
from tidemark.sources.storage.store    import Fingerprint, Store
from tidemark.sources.swot.samples     import Restaged, Samples
from tidemark.tooling.cli.pack         import records
from tidemark.tooling.repo.clones      import Clone
from tidemark.tooling.repo.replays     import Check, Replay

app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:roll",
    version_flags     = ()
)


class Cached(BaseModel, extra="forbid", frozen=True):
    """
    One JSON file a passing proof writes under `.cache/roll/`, which a later
    run of the rollover reads.
    """

    @classmethod
    def recorded(cls, path: Path) -> Self | None:
        """
        Reads the record at `path`.

        Returns:
            That record, or `None` where no file sits there or it does not
            read as one.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def write(self, path: Path):
        """
        Writes the record to `path` as JSON, as `Store.replacing` writes a
        file, with any folder it needs.
        """
        path.parent.mkdir(exist_ok=True, parents=True)

        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class Condition(BaseModel, extra="forbid", frozen=True):
    """
    One condition a later step of the rollover needs, as `Preflight` checks
    it before the rollover waits on anything, with what the check found and,
    where the condition does not hold, the command that settles it.
    """

    found  : str
    held   : bool
    remedy : str

    @property
    def shown(self) -> str:
        """
        Writes the line the plan opens with for the condition.
        """
        return (
            f"ready: {self.found}"
            if self.held
            else f"refused: {self.found}. {self.remedy}"
        )


class Covered(BaseModel, extra="forbid", frozen=True):
    """
    What a proof of the release reads, meaning the commit the checkout
    heads, the files under `data/` the pinned tars were packed from, as the
    record of each tar fingerprints them under the name it is attached as,
    and the SHA-256 of each lockfile `locked` names, under its path.
    """

    locked: ClassVar[tuple[str, ...]] = (
        ".mise/mise.lock", "docs/bun.lock", "uv.lock"
    )
    """
    The lockfiles pinning what the checks run with, below the checkout.
    """

    commit : str
    data   : frozendict[str, Packed]
    locks  : frozendict[str, str]

    def differing(self, proved: Self) -> list[str]:
        """
        Names each input that `proved`, what an earlier proof read, holds
        otherwise, meaning the commit, the tars whose files under `data/`
        differ, and each lockfile.
        """
        tars, locks = (
            sorted({name for name, _ in now.items() ^ then.items()})
            for now, then in ((self.data, proved.data), (self.locks, proved.locks))
        )

        return [
            *(["the commit"] if self.commit != proved.commit else []),
            *([f"the data/ files of {', '.join(tars)}"] if tars else []),
            *locks
        ]

    @classmethod
    def read(cls, commit: str, data: Mapping[str, Packed]) -> Self:
        """
        Hashes each lockfile `locked` names in the checkout, beside `commit`
        and `data`, as the preflight read them.
        """
        return cls(
            commit = commit,
            data   = data,
            locks  = {
                name: Fingerprint.digest(Store.repository() / name)
                for name in cls.locked
            }
        )


class Description(BaseModel, extra="forbid", frozen=True):
    """
    The description a milestone takes, beside the file it was read from.
    """

    bounds: ClassVar[range] = range(5, 7)
    """
    The number of bullets a description's Tidings header carries, each a
    theme merging related changes.
    """

    path : Path
    text : str

    @property
    def indented(self) -> str:
        """
        Sets each line of `text` two spaces in, as the plan shows it beneath
        the line naming its file.
        """
        return indent(self.text.rstrip("\n"), "  ")

    @property
    def themes(self) -> int:
        """
        Counts the top-level list items under the header `Tidings.header`
        names, up to the next header, as CommonMark parses `text`, and none
        where `text` carries no such header.
        """
        title  = Tidings.header.partition(" ")[2]
        tokens = iter(MarkdownIt("commonmark").parse(self.text))
        # The `any` reads `tokens` up to the header, so the count starts below it.
        if not any(
            token.type == "inline" and token.content == title for token in tokens
        ):
            return 0

        return sum(
            token.type == "list_item_open" and token.level == 1
            for token in takewhile(lambda token: token.type != "heading_open", tokens)
        )

    @staticmethod
    def drafted(path: Path, text: str) -> bool:
        """
        Writes `text` into `path` where no file exists there yet, with any
        folder it needs.

        Returns:
            Whether it wrote the file.
        """
        if path.exists():
            return False

        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text, encoding="utf-8")
        return True

    @classmethod
    def read(cls, path: Path, told: int | None) -> Self:
        """
        Reads the file at `path`, printing each finding `drafts:lint` fails
        it on, for a milestone of `told` changes that take a tiding, or
        a draft this run wrote where `told` is `None`, whose bullets the
        bounds leave unchecked until it is rewritten.

        Raises:
            SystemExit: Where the lint fails the file, the file holds no
                        text, or its Tidings header carries more bullets
                        than `bounds` holds, or fewer where `told` reaches
                        its lower bound, before anything is sent.
        """
        failing = [
            violation
            for violation in Body.checked(str(path))
            if not violation.candidate
        ]
        for violation in failing:
            print(violation.reported(str(path)), file=stderr)

        if failing or not (text := path.read_text(encoding="utf-8")).strip():
            raise SystemExit(
                f"{path} fails drafts:lint or holds no text, so mise run gha:roll "
                "sent nothing."
            )

        description = cls(path=path, text=text)
        if told is not None and (
            (themes := description.themes) > max(cls.bounds)
            or themes < min(cls.bounds) <= told
        ):
            raise SystemExit(
                f"{path} carries {themes} bullets under its Tidings header, "
                + (
                    f"more than the {max(cls.bounds)} themes a description takes"
                    if themes > max(cls.bounds)
                    else f"fewer than the {min(cls.bounds)} themes a milestone of "
                    f"{told} changes that take a tiding takes"
                )
                + ", so mise run gha:roll sent nothing."
            )

        return description


@contextmanager
def timed(*, reason: str, stage: str) -> Iterator[None]:
    """
    Prints on standard error how long the block took as `stage`, written
    as Rich's elapsed column writes a step's, such as `0:01:37`, beside
    `reason` where it took over a minute, once the block ends or raises.
    """
    started = monotonic()

    try:
        yield
    finally:
        took = monotonic() - started
        print(
            f"{stage} took {timedelta(seconds=int(took))}"
            + (f", since {reason}" if took > 60 else ""),
            file  = stderr,
            flush = True
        )


class Label(BaseModel, extra="ignore", frozen=True):
    """
    One label an issue or a pull request carries, by name.
    """

    name: str


class Matching(BaseModel, extra="forbid", frozen=True):
    """
    The checks a release is held to before any file reaches the draft, as
    each ran in the checkout the roll runs from, over the `data/` whose
    files the tars `packs.json` pins were packed from, meaning every check
    of `Replay.checks` and the parts of the samples table staged again, so
    a table, a figure, or a samples file the files no longer rebuild alike
    fails.
    """

    sampled: ClassVar[int] = 8
    """
    How many parts of each fetch the samples table stages again, about 1%
    of the 915 parts of each Level 2 file and 2% of the 499 Level 3 parts
    the table held when `1.4.0` was packed.
    """

    checks   : tuple[Check, ...]
    drawn    : tuple[Restaged, ...] = Field(default=(), exclude=True)
    restaged : tuple[str, ...]      = ()

    @property
    def failed(self) -> bool:
        """
        Reads whether a check failed or a part staged again differs from the
        file the samples table keeps for it.
        """
        return bool(self.restaged) or not all(check.passed for check in self.checks)

    @property
    def printed(self) -> str:
        """
        Writes each check that failed, its command beside each line it
        printed, indented below it, then a line naming each part staged
        again that differs.
        """
        return "\n".join(
            [
                *(
                    f"{check.command} failed:\n{indent('\n'.join(check.lines), '  ')}"
                    for check in self.checks
                    if not check.passed
                ),
                *(
                    [
                        f"{', '.join(self.restaged)} staged again differ from the "
                        "samples files data/ keeps"
                    ]
                    if self.restaged
                    else []
                )
            ]
        )

    @classmethod
    def read(cls, checked: Collection[Restaged]) -> Self:
        """
        Installs the site's locked packages in the checkout
        `Store.repository` resolves, which the snapshot check reads past
        the dependency it skips, then runs every check of `Replay.checks`
        at once inside it, under its own environment as `Clone.environment`
        sets it, each computing into an empty Hamilton cache of its own
        in a temporary folder, so `tidemark compare --check` and `tidemark
        measure --check` compute every step again from the checkout's
        `data/` against the tables it ships, then stages again `sampled`
        parts of each fetch of the samples table on a pool of processes,
        those `checked` leaves out ahead of the rest, as `Samples.restaged`
        draws and compares them.

        Raises:
            CalledProcessError: Where the install of the site's packages
                                fails.
        """
        with (
            timed(
                reason = "compare and measure compute every step again with an "
                "empty Hamilton cache",
                stage = "the checks of site:replay"
            ),
            TemporaryDirectory(prefix="tidemark-roll.") as caches
        ):
            checkout = Clone(path=Store.repository())
            run(
                ["mise", "run", "site:install"],
                check = True,
                cwd   = checkout.path,
                env   = checkout.environment
            )
            checks = Check.every(checkout, Replay.checks, caches=Path(caches))

        with (
            timed(
                reason = "each part drawn is read and staged again from its fetch",
                stage  = "staging parts of the samples table again"
            ),
            pool() as cores
        ):
            alike = Samples.over().restaged(checked, cores, cls.sampled, Random())

        return cls(
            checks   = tuple(checks.values()),
            drawn    = tuple(alike),
            restaged = tuple(part.name for part, held in alike.items() if not held)
        )


class Merge(BaseModel, extra="ignore", frozen=True):
    """
    The pull request an item of the issues listing is, where it is one,
    beside the instant it merged, which an unmerged one holds none of.
    """

    merged_at: datetime | None = None


class Run(BaseModel, extra="ignore", frozen=True):
    """
    One run of a workflow on a commit, as `gh run list` lists it, beside how
    it ended once it finished.
    """

    conclusion : str
    status     : str
    number     : int = Field(alias="databaseId")
    workflow   : str = Field(alias="workflowName")

    @property
    def failed(self) -> bool:
        """
        Reads whether the run finished other than passing, skipped, or
        neutral.
        """
        return (
            self.finished and self.conclusion not in {"neutral", "skipped", "success"}
        )

    @property
    def finished(self) -> bool:
        """
        Reads whether the run has finished, its `status` reading
        `completed`.
        """
        return self.status == "completed"

    @property
    def passed(self) -> bool:
        """
        Reads whether the run finished and passed.
        """
        return self.finished and self.conclusion == "success"

    @property
    def shown(self) -> str:
        """
        Writes how the run stands, `failed`, `passed`, `in progress`, or its
        conclusion otherwise, such as `skipped` or `neutral`.
        """
        return (
            "failed" if self.failed
            else "in progress" if not self.finished
            else "passed" if self.passed
            else self.conclusion
        )


class Shipment(BaseModel, extra="forbid", frozen=True):
    """
    Every open milestone, the one of the lowest version among them, which
    the release ships, and the draft of that release until it is published,
    as `gha:roll` and `gha:attach` both read them.
    """

    draft      : ListedRelease | None
    milestones : list[Milestone]
    released   : Milestone

    @property
    def carried(self) -> dict[str, Asset]:
        """
        Reads each file the draft carries under its name, where a shipment
        with no draft left carries no file.
        """
        return {
            asset.name: asset
            for asset in map(
                Asset.model_validate,
                self.draft.assets if self.draft else []
            )
        }

    def differing(self, packs: Packs) -> list[str]:
        """
        Names each file of a tar the draft carries that `packs` does not pin
        to the draft, as `Packs.stale` names them, each file `packs` pins to
        the draft that it lacks whole under its digest, as `Packs.differing`
        names them, and the site's file, `Release.site`, where the draft
        does not carry it whole.
        """
        site = self.carried.get(Release.site)

        return [
            *packs.stale(self.carried),
            *packs.differing(self.carried),
            *([] if site and site.whole else [Release.site])
        ]

    @staticmethod
    def head() -> str:
        """
        Fetches `main` from `origin` and reads the commit it heads, whose
        `packs.json` names the files the release carries and which the
        release's tag is written at.
        """
        run(["git", "fetch", "--quiet", "origin", "main"], check=True)

        return check_output(["git", "rev-parse", "origin/main"], text=True).strip()

    @classmethod
    def read(cls, task: str) -> Self:
        """
        Reads every open milestone, as `Milestone.opened` lists them, the
        one of the lowest version among them as the released one, and the
        releases carrying its version, the first of them as the draft where
        none is published.

        Raises:
            SystemExit: Where no milestone is open or no release carries the
                        released milestone's version, naming `task` as the
                        command that sent nothing.
        """
        milestones = Milestone.opened()
        if (released := Milestone.earliest(milestones)) is None:
            raise SystemExit(f"No milestone is open, so mise run {task} sent nothing.")

        if not (releases := ListedRelease.tagged(released.version)):
            raise SystemExit(
                f"No release carries {released.version}, so mise run {task} sent "
                "nothing."
            )

        return cls(
            draft = None if any(
                map(attrgetter("published"), releases)
            ) else releases[0],
            milestones = milestones,
            released   = released
        )


class Item(BaseModel, extra="ignore", frozen=True):
    """
    One issue or pull request as GitHub's REST API lists it, beside its
    labels, its title, and the merge of a pull request.
    """

    milestone    : Milestone | None
    number       : int
    labels       : tuple[Label, ...] = ()
    pull_request : Merge | None      = None
    title        : str               = ""

    @property
    def issue(self) -> bool:
        """
        Reads whether the item is an issue rather than a pull request.
        """
        return self.pull_request is None

    @property
    def merged(self) -> bool:
        """
        Reads whether the item is a pull request that merged.
        """
        return self.pull_request is not None and self.pull_request.merged_at is not None

    def within(self, milestone: Milestone | None) -> bool:
        """
        Tells whether the item already sits in `milestone`, which an item
        never does where no such milestone is open.
        """
        return (
            self.milestone            is not None
            and milestone             is not None
            and self.milestone.number     == milestone.number
        )


class Preflight(BaseModel, extra="forbid", frozen=True):
    """
    The conditions the rollover's later steps need, checked within
    seconds before it waits on anything, meaning a `packs.json` at the
    commit `main` heads, each file it pins that the draft lacks kept in
    `.cache/releases/`, a checkout at that commit holding no change, its
    `data/` holding the files each tar was packed from, no run on that
    commit `Runs` waits on failed, and the latest run of `🌊 CI` on `main`
    passed. Beside them it keeps the record of the files under `data/` that
    each tar was packed from, under the name the tar is attached as.
    """

    conditions : tuple[Condition, ...]   = ()
    data       : frozendict[str, Packed] = frozendict()

    @property
    def refused(self) -> list[Condition]:
        """
        Picks out each condition that does not hold.
        """
        return [condition for condition in self.conditions if not condition.held]

    @staticmethod
    def checked_out(head: str) -> Condition:
        """
        Checks that the checkout the roll runs from heads `head` and that
        `git status --porcelain` lists no change in it, since every check
        runs over that checkout's code and `data/`.
        """
        at      = check_output(["git", "rev-parse", "HEAD"], text=True).strip()
        changed = bool(
            check_output(["git", "status", "--porcelain"], text=True).strip()
        )

        return Condition(
            found = (
                f"the checkout heads {at}, not {head}" if at != head
                else f"the checkout of {head} holds changes git status lists"
                if changed
                else f"the checkout heads {head} and holds no change"
            ),
            held   = at == head and not changed,
            remedy = (
                f"Run the roll from a checkout of {head} holding no change, such as "
                "one git switch --detach origin/main leaves."
            )
        )

    @staticmethod
    def kept(head: str, packs: Packs, shipment: Shipment) -> Condition:
        """
        Checks that `.cache/releases/` keeps each file `packs`, the
        `packs.json` at `head`, pins to the draft that the draft `shipment`
        reads lacks, as `Packs.missing` reads them.
        """
        differing = packs.differing(shipment.carried)
        missing   = packs.missing(differing)

        return Condition(
            found = (
                f".cache/releases/ lacks {', '.join(missing)}, which packs.json on "
                f"{head} pins"
                if missing
                else f"{len(differing)} of the {len(packs.uploaded)} files packs.json "
                f"on {head} pins to the draft differ there, each kept in "
                ".cache/releases/"
            ),
            held   = not missing,
            remedy = (
                "Run mise run data:pack from a checkout of that commit on the machine "
                "holding the data it was packed from."
            )
        )

    @staticmethod
    def matched(head: str, packed: Mapping[Tar, Packed], packs: Packs) -> Condition:
        """
        Checks that each tar `packs`, the `packs.json` at `head`, pins was
        packed from the files the checkout's `data/` holds, comparing the
        record `tidemark pack` wrote beside each tar in `data/packs/` with
        `packed`, the fingerprint of those files, as `Packs.unmatched`
        compares them.
        """
        unmatched = packs.unmatched(Store().packs, packed)

        return Condition(
            found = (
                f"data/ holds other files than {', '.join(unmatched)}, which "
                f"packs.json on {head} pins, were packed from"
                if unmatched
                else f"data/ holds the files of each tar packs.json on {head} pins"
            ),
            held   = not unmatched,
            remedy = (
                "Run the roll from the checkout whose mise run data:pack wrote that "
                "packs.json, once it heads main."
            )
        )

    @classmethod
    def read(cls, head: str | None, shipment: Shipment) -> Self:
        """
        Checks every condition where `head` names the commit the release is
        published at, against the draft `shipment` reads, and none where it
        is `None`, as for a release already published. A commit holding no
        `packs.json` refuses in place of the two conditions reading it.
        """
        if not head:
            return cls()

        packs  = Packs.at(head)
        packed = records(Catalog.shipped()) if packs else {}
        pinned = (
            (cls.kept(head, packs, shipment), cls.matched(head, packed, packs))
            if packs
            else (
                Condition(
                    found  = f"{head} pins no release files in packs.json",
                    held   = False,
                    remedy = "Run mise run data:pack, then merge the packs.json it "
                    "writes."
                ),
            )
        )

        return cls(
            conditions = (*pinned, cls.checked_out(head), Runs.read(head).condition),
            data       = {tar.asset: record for tar, record in packed.items()}
        )


class Proof(Cached):
    """
    One proof of the release that passed, by what it covered, what each
    check found beside the parts staged again that differed, of which it
    holds none, and when it ended.
    """

    covered  : Covered
    ended    : AwareDatetime
    matching : Matching

    @property
    def named(self) -> str:
        """
        Names the proof by its commit and when it ended in UTC, to the
        minute.
        """
        return f"{self.covered.commit} was proved at {self.ended:%Y-%m-%d %H:%M} UTC"


class Runs(BaseModel, extra="forbid", frozen=True):
    """
    The newest run of each workflow a release waits on, on `head`, beside
    the latest run of `🌊 CI` on `main`.
    """

    tests: ClassVar[str] = "ci.yml"
    """
    The workflow running the checks, which runs on a pull request and a
    dispatch rather than on a push to `main`, so the rollover reads its
    latest run on `main` rather than a run on `head`.
    """

    watched: ClassVar[tuple[str, ...]] = ("🌊 Draft", "🌊 Pages")
    """
    The workflows whose runs on `head` the release waits on, which a push to
    `main` starts, `🌊 Pages` building the site `gha:attach` puts on the
    draft.
    """

    head   : str
    runs   : dict[str, Run]
    tested : Run | None

    @property
    def blocking(self) -> list[str]:
        """
        Names what keeps the release from being published at `head`, each
        workflow whose newest run there failed, each that has not run there
        or not finished, and `🌊 CI` where its latest run on `main` did
        not pass.
        """
        return [
            line
            for holds, line in (
                (self.failed, f"{', '.join(self.failed)} failed on {self.head}"),
                (
                    self.pending,
                    f"{', '.join(self.pending)} had not finished on {self.head}"
                ),
                (not self.ci, f"the latest 🌊 CI on main {self.tried}")
            )
            if holds
        ]

    @property
    def ci(self) -> bool:
        """
        Reads whether the latest run of `tests` on `main` passed.
        """
        return self.tested is not None and self.tested.passed

    @property
    def condition(self) -> Condition:
        """
        Checks that no run on `head` failed and that the latest run of
        `tests` on `main` passed, naming how each stands.
        """
        return Condition(
            found  = f"the runs on {self.head}: {self.shown}",
            held   = self.ci and not self.failed,
            remedy = (
                "Run gh run rerun on each run on that commit that failed, or merge a "
                "fix to main, and run gh workflow run ci.yml --ref main where the "
                "latest 🌊 CI on main has not passed."
            )
        )

    @property
    def failed(self) -> list[str]:
        """
        Names each workflow whose newest run on `head` failed.
        """
        return [name for name, each in self.runs.items() if each.failed]

    @property
    def pending(self) -> list[str]:
        """
        Names each workflow `watched` names that has not run on `head` or
        whose newest run there has not finished.
        """
        return [
            name
            for name in self.watched
            if name not in self.runs or not self.runs[name].finished
        ]

    @property
    def shown(self) -> str:
        """
        Writes how the newest run of each workflow `watched` names stands,
        then the latest run of `tests` on `main`, such as `🌊 Draft passed,
        🌊 Pages in progress, the latest 🌊 CI on main passed`.
        """
        stood = {name: each.shown for name, each in self.runs.items()}

        return ", ".join(
            [
                *(f"{name} {stood.get(name, 'not run')}" for name in self.watched),
                f"the latest 🌊 CI on main {self.tried}"
            ]
        )

    @property
    def tried(self) -> str:
        """
        Writes how the latest run of `tests` on `main` stands.
        """
        return self.tested.shown if self.tested else "not run"

    @classmethod
    def read(cls, head: str) -> Self:
        """
        Reads the newest run of each workflow `watched` names on `head`,
        through `gh run list`, which lists the newest first, beside the
        latest run of `tests` on `main`.
        """
        fields = ",".join(
            sorted(field.alias or name for name, field in Run.model_fields.items())
        )
        listed = GhCall.of("run", "list", "--commit", head, "--json", fields).read()
        tested = GhCall.of(
            "run",
            "list",
            "--workflow",
            cls.tests,
            "--branch",
            "main",
            "--limit",
            "1",
            "--json",
            fields
        ).read()

        return cls(
            head = head,
            runs = {
                each.workflow: each
                for each in map(Run.model_validate, reversed(listed))
                if each.workflow in cls.watched
            },
            tested = next(map(Run.model_validate, tested), None)
        )

    def watch(self) -> Self:
        """
        Waits on each run of `runs` that has not finished through `gh run
        watch --exit-status`, which returns once the run ends or a read of
        it fails, its exit status left unread and its output held back so
        the checks the rollover runs meanwhile print alone.

        Returns:
            The runs read again once each has ended, or these where none was
            pending.
        """
        waiting = [each for each in self.runs.values() if not each.finished]

        with timed(
            stage  = f"watching {' and '.join(Runs.watched)} on {self.head}",
            reason = "a run was still in progress there"
        ):
            for each in waiting:
                GhCall.of("run", "watch", str(each.number), "--exit-status").attempt()

        return self.read(self.head) if waiting else self


class Staged(Cached):
    """
    Every part a passing proof staged again, beside the digests each was
    checked under, which each later proof adds to.
    """

    parts: frozenset[Restaged] = frozenset()


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The released milestone, the draft of its release until it is published,
    the title of the next milestone, that milestone where an earlier run
    opened it, every open issue and pull request outside it, the description
    the milestone that opens and the one that closes each take, beside the
    commit `main` headed when the run checked `preflight`, the conditions
    its later steps need, each description this run drafted, and the folder
    `.cache/roll/` keeps for the released milestone.
    """

    closing   : Description
    draft     : ListedRelease | None
    folder    : Path
    items     : list[int]
    opened    : Milestone | None
    opening   : Description
    released  : Milestone
    successor : str
    drafted   : tuple[Path, ...] = ()
    head      : str | None       = None
    preflight : Preflight        = Preflight()

    @property
    def plan(self) -> str:
        """
        Writes each condition `preflight` checked, then each change the
        rollover sends, one per line, naming each step an earlier run
        already took, with each description it sends beneath the line
        sending it.
        """
        title = self.successor
        return "\n".join(
            [
                *(condition.shown for condition in self.preflight.conditions),
                self.publishing,
                *(
                    [f"{title} is open as milestone {opened.number}"]
                    if (opened := self.opened)
                    else [
                        f"open {title} with {self.opening.path}:",
                        self.opening.indented
                    ]
                ),
                f"move {len(self.items)} open issues and pull requests into "
                f"{title}: {', '.join(f'#{number}' for number in self.items)}",
                f"close {self.released.title} with {self.closing.path}:",
                self.closing.indented
            ]
        )

    @property
    def publishing(self) -> str:
        """
        Writes the step publishing the release at `head`, once the runs
        it watches end and the checks `Matching` runs pass, or passed in
        a recorded proof, after `gha:attach` puts the pinned files and the
        site on it, or that the release is published already, beside the
        deploy that follows either.
        """
        version = self.released.version

        if self.draft is None:
            return f"{version} is published, deploy the site again"

        return (
            f"watch {' and '.join(Runs.watched)} on {self.head} while every check of "
            "site:replay runs over this checkout's data/ with an empty Hamilton "
            "cache and parts of the samples table are staged again, unless a recorded "
            "proof read the same inputs, put the files packs.json pins and the site on "
            f"{version} through gha:attach, publish it at {self.head}, and deploy the "
            "site again"
        )

    @property
    def rerun(self) -> str:
        """
        Writes the command that runs the rollover again with the files and
        the next milestone this run read.
        """
        return join(
            [
                "mise", "run", "gha:roll", "--",
                f"--closing={self.closing.path}",
                f"--opening={self.opening.path}",
                f"--next={self.successor}"
            ]
        )

    def apply(self):
        """
        Publishes the draft with the files `packs.json` pins on it, as
        `publish` sets out, runs `🌊 Pages` on `main` for that release on
        every run, opens the next milestone where no earlier run did, moves
        every open issue and pull request outside it into it by number, and
        closes the released milestone.
        """
        if self.draft is not None:
            self.publish()

        with timed(
            reason = "each open issue and pull request moves in a call of its own",
            stage  = "deploying the site and rolling the milestones over"
        ):
            GhCall.of(
                "workflow",
                "run",
                "pages.yml",
                "--ref",
                "main",
                "--raw-field",
                f"published={self.released.version}"
            ).call()

            opened = self.opened or self.open()
            for number in self.items:
                GhCall.api(
                    f"issues/{number}",
                    "--silent",
                    body   = {"milestone": opened.number},
                    method = "PATCH"
                ).call()

            GhCall.api(
                f"milestones/{self.released.number}",
                "--silent",
                body   = {"description": self.closing.text, "state": "closed"},
                method = "PATCH"
            ).call()

    def moved(self, when: str) -> list[str]:
        """
        Names `main` moving from `head` to the commit it heads now, as
        `Shipment.head` reads it, beside `when`, where it moved.
        """
        main = Shipment.head()

        return (
            [f"main moved from {self.head} to {main} {when}"]
            if main != self.head
            else []
        )

    def open(self) -> Milestone:
        """
        Opens the next milestone with no due date.
        """
        opened = Milestone.model_validate(
            GhCall.api(
                "milestones",
                body = {
                    "description" : self.opening.text,
                    "title"       : self.successor
                },
                method = "POST"
            ).read()
        )
        print(f"opened {opened.title} as milestone {opened.number}")
        return opened

    def prove(self, meanwhile: str = ""):
        """
        Runs the checks `Matching.read` runs over the checkout, naming
        the release they prove beside `meanwhile`, what runs alongside
        them, then records every part staged again in `staged.json` beside
        `folder` and the proof in `proof.json` in it. Where that file
        records a proof of all `Covered` reads, it prints that the commit
        was proved and runs nothing. Otherwise it names each input the
        recorded proof read otherwise and removes that record before the
        checks start.

        Raises:
            SystemExit: Where the install of the site's packages fails,
                        naming its command, or a check fails or a part
                        staged again differs, naming each line it printed
                        and each part, and the command to run again.
        """
        version = self.released.version
        path    = self.folder / "proof.json"
        parts   = self.folder.parent / "staged.json"
        covered = Covered.read(self.head, self.preflight.data)

        if proof := Proof.recorded(path):
            if not (differing := covered.differing(proof.covered)):
                print(f"ready: {proof.named}", flush=True)
                return

            print(
                f"{proof.named}, differing from this run in {', '.join(differing)}",
                flush = True
            )

        path.unlink(missing_ok=True)
        print(f"check {version} over this checkout{meanwhile}", flush=True)
        staged = Staged.recorded(parts) or Staged()

        try:
            matching = Matching.read(staged.parts)
        except CalledProcessError as error:
            raise SystemExit(
                f"{join(error.cmd)} failed in this checkout, so mise run gha:roll "
                f"published nothing. Run it there until it passes, then run "
                f"{self.rerun} again."
            ) from error

        if matching.failed:
            raise SystemExit(
                f"{matching.printed}\nThe checks of {version} at {self.head} failed as "
                "each line above names, so mise run gha:roll published nothing. Run "
                "mise run data:update -- --issue <N> from the worktree of an open "
                "issue where the tables differ, or merge a fix to main, then run "
                f"{self.rerun} again."
            )

        Staged(parts=staged.parts.union(matching.drawn)).write(parts)
        Proof(covered=covered, ended=datetime.now(UTC), matching=matching).write(path)

    def publish(self):
        """
        Publishes the draft at `head`, the commit `main` headed when
        `preflight` was checked, in one step once each of these holds, and
        prunes `.cache/releases/` to the files the `packs.json` at `head`,
        that of each worktree, that of each tag a replay in the roll's
        checkout keeps, and that `origin/main` holds pin, as `Packs.prune`
        sets out:

        - The checks `Matching.read` runs over the checkout pass, or passed
          in the proof `prove` finds recorded over the same inputs, while
          the runs `Runs.watched` names on `head` end, as `Runs.watch`
          waits on them, each having run there and none failing, the latest
          `🌊 CI` on `main` passed, and `main` still heads `head` once the
          checks end, as `moved` reads it
        - `gha:attach` leaves the draft carrying every pinned file under its
          digest and the site whole, with no file of a tar the record leaves
          out, as `Shipment.differing` reads them, and `main` still heads
          `head`, as `moved` reads it

        Raises:
            SystemExit: Where the install of the site's packages fails,
                        naming its command, a check fails, naming each line
                        it printed, a part staged again differs, a run on
                        `head` fails or never ran, the latest `🌊 CI` on
                        `main` has not passed, `main` moves, `gha:attach`
                        fails, the release is published meanwhile, or the
                        draft differs from its pins, naming each file,
                        before the draft is published, naming the command to
                        run again.
        """
        version = self.released.version

        with ThreadPoolExecutor(1) as watching:
            runs = watching.submit(Runs.read(self.head).watch)
            self.prove(f" while {' and '.join(Runs.watched)} on {self.head} finish")

        self.refuse(
            [*runs.result().blocking, *self.moved("while the checks ran")],
            f"Run {self.rerun} again once main's head passes."
        )

        with timed(
            reason = "it uploads each pinned file the draft lacks",
            stage  = "gha:attach"
        ):
            attached = run(["mise", "run", "--yes", "gha:attach"]).returncode

        if attached:
            self.refuse(
                ["mise run gha:attach failed"],
                f"Run {self.rerun} again once it passes."
            )

        with timed(
            reason = "it reads the draft's files again and prunes .cache/releases/",
            stage  = f"publishing {version} at {self.head}"
        ):
            pinned    = Packs.at(self.head)
            differing = self.reread("while the files went up").differing(pinned)
            self.refuse(
                [
                    *(
                        [
                            f"{version} and packs.json on {self.head} differ in "
                            f"{', '.join(differing)}"
                        ]
                        if differing
                        else []
                    ),
                    *self.moved("while the files went up")
                ],
                f"Run {self.rerun} again."
            )

            (
                GhCall.of(
                    "release",
                    "edit",
                    version,
                    "--draft=false",
                    "--target",
                    self.head
                )
                      .call()
            )
            pinned.prune()

    @classmethod
    def read(
        cls,
        *,
        closing   : Path | None,
        opening   : Path | None,
        successor : Version | None
    ) -> Self:
        """
        Reads, through `Shipment`, the open milestone of the lowest version
        as the released one and the draft of its release, the next milestone
        where it is open, and every open issue and pull request outside
        it, beside the two descriptions, then checks `Preflight` under
        the commit `main` heads, where the draft is unpublished. The next
        milestone is the one `successor` names where it is given, its title
        leaving out a patch of zero, so `1.0.0` names `1.0`, and the next
        minor release's otherwise.

        Each description is read from the file `closing` or `opening` names,
        or from `closing.md` or `opening.md` in the folder `.cache/roll/`
        keeps for the released milestone. A file that does not exist yet is
        drafted first, as `Tidings.written` drafts it, the closing one from
        the pull requests merged into the released milestone and the opening
        one from every open issue. A file this run did not draft is read
        against the number of those changes `Tidings.told` keeps.

        Raises:
            SystemExit: Where `successor` takes a form other than a major
                        and a minor version or one with a patch as well, or
                        names no later version than the released milestone,
                        no milestone is open, or no release carries that
                        milestone's version, before anything is sent.
        """
        if successor and str(successor) not in {
            f"{successor.major}.{successor.minor}",
            f"{successor.major}.{successor.minor}.{successor.micro}"
        }:
            raise SystemExit(
                f"--next {successor} is not a major and a minor version, such as "
                "1.0, or one with a patch as well, such as 1.0.1, so mise run "
                "gha:roll sent nothing."
            )

        shipment = Shipment.read("gha:roll")
        released = shipment.released
        if successor and successor <= released.line:
            raise SystemExit(
                f"--next {successor} names no later version than milestone "
                f"{released.title}, so mise run gha:roll sent nothing."
            )

        title = (
            ".".join(map(str, successor.release[: 3 if successor.micro else 2]))
            if successor
            else released.successor
        )
        opened = {milestone.title: milestone for milestone in shipment.milestones}.get(
            title
        )

        items  = GhCall.listing("issues?state=open").entries(Item.model_validate)
        merged = GhCall.listing(
            f"issues?milestone={released.number}&state=closed"
        ).entries(Item.model_validate)
        folder  = Store.cache("roll") / released.title
        tidings = Tidings.read()
        changes = {
            closing or folder / "closing.md" : (
                [item for item in merged if item.merged],
                released.title
            ),
            opening or folder / "opening.md" : (
                [item for item in items if item.issue],
                title
            )
        }
        drafted = tuple(
            path
            for path, (listed, named) in changes.items()
            if Description.drafted(path, tidings.written(listed, named))
        )
        head          = Shipment.head() if shipment.draft else None
        closed, opens = (
            Description.read(
                path,
                None if path in drafted else len(tidings.told(listed))
            )
            for path, (listed, _) in changes.items()
        )

        return cls(
            closing   = closed,
            draft     = shipment.draft,
            drafted   = drafted,
            folder    = folder,
            head      = head,
            items     = [item.number for item in items if not item.within(opened)],
            opened    = opened,
            opening   = opens,
            preflight = Preflight.read(head, shipment),
            released  = released,
            successor = title
        )

    def refuse(self, reasons: list[str], then: str):
        """
        Stops the rollover where `reasons` names any, before anything more
        is sent.

        Raises:
            SystemExit: Naming each of `reasons` and `then`, the step to
                        take before running again.
        """
        if reasons:
            raise SystemExit(
                f"{' and '.join(reasons)}, so mise run gha:roll published nothing. "
                f"{then}"
            )

    def reread(self, when: str) -> Shipment:
        """
        Reads the shipment again, as `Shipment.read` reads it.

        Raises:
            SystemExit: Where the release was published meanwhile, naming
                        `when` and the command to run again.
        """
        if (shipment := Shipment.read("gha:roll")).draft is None:
            raise SystemExit(
                f"{self.released.version} was published {when}, so mise run gha:roll "
                f"published nothing. Run {self.rerun} again to roll the milestones "
                "over."
            )

        return shipment


class Tidings(BaseModel, extra="forbid", frozen=True):
    """
    The labels whose pull requests and issues take no tiding in a drafted
    milestone description, read off the categories of `.github/release.yml`
    that `untold` names, beside the header the description sets over the
    bullets of the rest.
    """

    header: ClassVar[str] = f"{'#' * 3} 🌊 Tidings"
    """
    The header a description sets over its bullets.
    """

    numbered: ClassVar[Pattern[str]] = compile(r"\[\d+\]\s*")
    """
    The issue number a pull request's title opens on, such as `[12] `.
    """

    untold: ClassVar[tuple[str, ...]] = ("🦞 Fixes", "⛵ Tooling")
    """
    The release-notes categories whose changes take no tiding.
    """

    left: frozenset[str]

    @classmethod
    def read(cls, path: Path = Path(".github/release.yml")) -> Self:
        """
        Reads the labels of each category `untold` names from the
        release-notes categories at `path`.
        """
        categories = safe_load(
            path.read_text(encoding="utf-8")
        )["changelog"]["categories"]

        return cls(
            left = frozenset(
                label
                for category in categories
                if category["title"] in cls.untold
                for label in category["labels"]
            )
        )

    def told(self, items: list[Item]) -> list[Item]:
        """
        Keeps each of `items` carrying no label `left` holds, as the changes
        that take a tiding.
        """
        return [
            item
            for item in items
            if not {label.name for label in item.labels} & self.left
        ]

    def written(self, items: list[Item], title: str) -> str:
        """
        Drafts the description of milestone `title`, a line naming its
        release above the header `header` names over one bullet for each of
        `items` that `told` keeps, its title without the issue number a pull
        request's opens on, leaving the header out where none is kept.
        """
        bullets = [
            f"- {self.numbered.sub('', item.title, count=1)}"
            for item in self.told(items)
        ]

        return "\n\n".join(
            [
                f"The {title} release of *Tidemark*.",
                *([self.header, "\n".join(bullets)] if bullets else [])
            ]
        ) + "\n"


@app.default
def main(
    *,
    closing   : Annotated[
        Path | None,
        Parameter(
            help = "The file holding the released milestone's closing description, "
            "in place of the one drafted under .cache/roll/ from the pull requests "
            "merged into it, drafted into this file where it does not exist."
        )
    ] = None,
    dry_run   : Annotated[
        bool,
        Parameter(
            help = "Print the changes the rollover sends and send none of them, "
            "running the checks it holds the release to unless a recorded proof read "
            "the same inputs."
        )
    ] = False,
    opening   : Annotated[
        Path | None,
        Parameter(
            help = "The file holding the next milestone's opening description, in "
            "place of the one drafted under .cache/roll/ from the open issues, "
            "drafted into this file where it does not exist."
        )
    ] = None,
    successor : Annotated[
        Version | None,
        Parameter(
            accepts_keys = False,
            help         = "The title of the next milestone in place of the next minor "
            "release's, a major and a minor version such as 1.0 after 0.5 or one "
            "with a patch as well such as 0.5.1, where 1.0.0 opens 1.0. A title of "
            "another form, or one naming no later version than the released one, is "
            "refused.",
            name = "--next"
        )
    ] = None
):
    """
    Prints each condition the rollover checks before it waits on anything
    and each change it sends, then sends them unless `--dry-run` is given,
    a condition does not hold, or the run drafted a description, which then
    waits for approval of the plan. A dry run of an unpublished draft proves
    it as `Rollover.prove` does, skipping a proof already recorded, printing
    how long each stage took, and sends nothing.

    Raises:
        SystemExit: Where a condition does not hold, naming the command
                    that settles each and each description drafted, or a
                    description was drafted, under `--dry-run` as well for
                    a condition, the install of the site's packages, or a
                    check that fails, before anything is sent.
    """
    with timed(
        reason = "it fingerprints each directory data/ packs and lists every open item",
        stage  = "reading the milestones, the draft, and the checkout"
    ):
        rollover = Rollover.read(
            closing   = closing,
            opening   = opening,
            successor = successor
        )

    # A pipe holds the plan back past the commands the run starts unless it is flushed.
    print(rollover.plan, flush=True)

    drafted = " and ".join(map(str, rollover.drafted))

    if rollover.preflight.refused:
        raise SystemExit(
            "Each refused line above names a condition the rollover needs, so mise "
            "run gha:roll sent nothing."
            + (
                f" It drafted {drafted}, shown above, to review before running again."
                if drafted
                else ""
            )
            + f" Settle each, then run {rollover.rerun} again."
        )

    if drafted and not dry_run:
        raise SystemExit(
            f"Drafted {drafted}, shown above, so mise run gha:roll sent nothing. "
            f"Rewrite either where it needs it, then run {rollover.rerun} again to "
            "send them."
        )

    if not dry_run:
        rollover.apply()
    elif rollover.draft is not None:
        rollover.prove()


if __name__ == "__main__":

    app()
