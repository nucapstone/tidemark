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
pins the release's files in `packs.json`, that `.cache/releases/` keeps
each one the draft lacks, and that no run `Runs` waits on failed there.
The rollover then waits up to an hour for those runs, runs `data:compare
--check` and `data:measure --check` in a clone of that commit seeded from
the tars it pins, as `Matching` reads them, runs `gha:attach` to put the
pinned files and the site on the draft, replays the draft in a fresh clone
from the files GitHub serves, running every check of `site:replay`, and
publishes the draft at that commit once every check passes and neither a
file of the draft nor `main` changed after the replay read them. It then
opens the next minor release's milestone or the one `--next` names, moves
every open issue and pull request into it, and closes the released one,
skipping each step an earlier run already took. Every run also starts `🌊
Pages` on `main` for the published release.
"""

from collections.abc   import Callable, Iterable, Mapping, Sequence
from cyclopts          import App, Parameter
from datetime          import datetime, timedelta
from itertools         import repeat, takewhile
from markdown_it       import MarkdownIt
from operator          import attrgetter
from packaging.version import Version
from pathlib           import Path
from pydantic          import BaseModel, Field
from re                import Pattern, compile
from shlex             import join
from subprocess        import check_output, run
from sys               import stderr
from task_io           import GhCall, ListedRelease
from tenacity          import Retrying, retry_if_result, stop_after_delay, wait_fixed
from textwrap          import indent
from typing            import Annotated, ClassVar, Self
from yaml              import safe_load

from drafts.lint import Body
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Asset, Milestone, Pack, Packs, Release
from tidemark.sources.storage.store      import Store
from tidemark.tooling.repo.clones        import Clone
from tidemark.tooling.repo.replays       import Check, Checked, Replay

app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:roll",
    version_flags     = ()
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


class Label(BaseModel, extra="ignore", frozen=True):
    """
    One label an issue or a pull request carries, by name.
    """

    name: str


class Matching(BaseModel, extra="forbid", frozen=True):
    """
    The checks of a replay a release is held to, as each ran in a clone of
    the commit the release is published at, over a store seeded from the
    tars the `packs.json` there pins, so a tar holding readings a source
    revised after `parts.json` pinned them fails.
    """

    checked: ClassVar[tuple[Checked, ...]] = (Checked.COMPARE, Checked.MEASURE)
    """
    The checks run on the tars `.cache/releases/` keeps before any reaches
    the draft, under their names in `Replay.checks`.
    """

    checks: tuple[Check, ...]

    @property
    def failed(self) -> list[Check]:
        """
        Picks out each check that failed, in the order `checks` holds them.
        """
        return [check for check in self.checks if not check.passed]

    @property
    def printed(self) -> str:
        """
        Writes each check of `failed`, its command beside each line it
        printed, indented below it.
        """
        return "\n".join(
            f"{check.command} failed:\n{indent('\n'.join(check.lines), '  ')}"
            for check in self.failed
        )

    @classmethod
    def ran(
        cls,
        checked : Iterable[Checked],
        head    : str,
        tars    : Mapping[Pack, Sequence[Sequence[tuple[Asset, str]]]],
        version : str,
        *,
        served  : bool = False,
        steps   : Sequence[Sequence[str]] = ()
    ) -> Self:
        """
        Clones the checkout at `head` into a scratch directory the sweep
        clears, sharing the packages `bun` keeps, installs it and runs
        each of `steps` there as `Clone.install` runs them, moves into
        its `data/` the pieces of every tar `tars` lists, every pack's at
        once through `seeded`, downloading each from GitHub where `served`
        is set, and runs each of `checked` inside the clone at once, as
        `Check.every` runs them.

        Raises:
            Unseeded: Where a piece cannot be taken or a tar cannot be read,
                      as `Release.staged` sets out.
        """
        with Clone.junked("tidemark-roll.") as scratch:
            clone = Clone.at(head, scratch / "repo")
            clone.shared({"bun": Store.cache("bun")})
            clone.install(*steps)

            with Fetched.pool(len(tars)) as threads:
                list(
                    threads.map(
                        cls.seeded,
                        repeat(clone.path / "data"),
                        tars,
                        repeat(served),
                        tars.values(),
                        repeat(version)
                    )
                )

            return cls(
                checks = tuple(
                    Check.every(
                        clone,
                        {name: Replay.checks[name] for name in checked}
                    ).values()
                )
            )

    @classmethod
    def read(cls, head: str, packs: Packs, version: str) -> Self:
        """
        Runs each of `checked` in a clone of `head`, over every tar
        `packs` pins, each piece of the release `version` names taken from
        `.cache/releases/` or the draft and each of an earlier release from
        that release, as `Packs.tars` names them and `ran` seeds them.

        Raises:
            Unseeded: Where a piece cannot be taken or a tar cannot be read,
                      as `Release.staged` sets out.
        """
        return cls.ran(
            cls.checked,
            head,
            {pack: packs.tars(pack, version) for pack in Pack},
            version
        )

    @classmethod
    def replayed(cls, head: str, packs: Packs, shipment: Shipment) -> Self:
        """
        Replays the draft `shipment` reads, running every check of
        `Replay.checks` in a clone of `head` over every tar `packs` pins,
        each piece downloaded from the release carrying it, the draft or an
        earlier release, as that release lists it, as `ran` seeds them.

        Raises:
            Unseeded: Where `gh` cannot read an earlier release, as
                      `Release.tagged` sets out, or a piece cannot
                      be downloaded or a tar cannot be read, as
                      `Release.staged` sets out.
        """
        version = shipment.released.version
        listed  = {version: shipment.carried} | {
            tag: Release.tagged(tag).carried
            for tag in {pin.release for pin in packs.assets.values()} - {None}
        }

        return cls.ran(
            Replay.checks,
            head,
            {
                pack: [
                    [(listed[tag][asset.name], tag) for asset, tag in tar]
                    for tar in packs.tars(pack, version)
                ]
                for pack in Pack
            },
            version,
            served = True,
            steps  = [["mise", "run", "site:install"]]
        )

    @staticmethod
    def seeded(
        data    : Path,
        pack    : Pack,
        served  : bool,
        tars    : Sequence[Sequence[tuple[Asset, str]]],
        version : str
    ):
        """
        Moves into `data` every tar of `pack` that `tars` lists, as
        `Release.staged` unpacks them under `served`, as one of the seeds
        `ran` runs at once.

        Raises:
            Unseeded: Where a piece cannot be taken or a tar cannot be read,
                      as `Release.staged` sets out.
        """
        with Release.staged(
            f"{version} carries no whole {pack.asset}",
            data,
            tars,
            served = served
        ) as staged:
            Release.placed(data, staged)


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

    def changed(self, earlier: Self) -> list[str]:
        """
        Names each file the draft carries as this shipment or `earlier`
        reads it whose digest or state differs between the two, a file one
        of them lacks among them, in the order of their names.
        """
        before, now = (
            {name: (asset.digest, asset.state) for name, asset in each.carried.items()}
            for each in (earlier, self)
        )

        return sorted(
            name
            for name in before.keys() | now.keys()
            if before.get(name) != now.get(name)
        )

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
    `.cache/releases/`, and no run on that commit `Runs` waits on failed.
    """

    conditions: tuple[Condition, ...] = ()

    @property
    def refused(self) -> list[Condition]:
        """
        Picks out each condition that does not hold.
        """
        return [condition for condition in self.conditions if not condition.held]

    @staticmethod
    def kept(head: str, shipment: Shipment) -> Condition:
        """
        Checks that `head` holds a `packs.json` and that `.cache/releases/`
        keeps each file it pins to the draft that the draft `shipment` reads
        lacks, as `Packs.missing` reads them.
        """
        if (packs := Packs.at(head)) is None:
            return Condition(
                found  = f"{head} pins no release files in packs.json",
                held   = False,
                remedy = "Run mise run data:pack, then merge the packs.json it writes."
            )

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

    @classmethod
    def read(cls, head: str | None, shipment: Shipment) -> Self:
        """
        Checks every condition where `head` names the commit the release is
        published at, against the draft `shipment` reads, and none where it
        is `None`, as for a release already published.
        """
        return cls(
            conditions = (
                (cls.kept(head, shipment), Runs.read(head).condition)
                if head
                else ()
            )
        )


class Runs(BaseModel, extra="forbid", frozen=True):
    """
    The newest run of each workflow a release waits on, on `head`, beside
    the commit `main` heads when they were read.
    """

    ci: ClassVar[str] = "🌊 CI"
    """
    The workflow running the checks, which starts on no push to `main`, so
    the rollover starts it there where it has not run on `head`.
    """

    patience: ClassVar[timedelta] = timedelta(hours=1)
    """
    How long the rollover waits for every run to finish.
    """

    pause: ClassVar[timedelta] = timedelta(seconds=30)
    """
    How long the rollover waits between two reads of the runs.
    """

    watched: ClassVar[tuple[str, ...]] = (ci, "🌊 Draft", "🌊 Pages")
    """
    The workflows whose runs on `head` the release waits on.
    """

    head : str
    main : str
    runs : dict[str, Run]

    @property
    def blocking(self) -> list[str]:
        """
        Names what keeps the release from being published at `head`, each
        workflow whose newest run there failed, each still pending once the
        rollover stops waiting, and `main` moving to another commit.
        """
        return [
            *(
                [f"{', '.join(self.failed)} failed on {self.head}"]
                if self.failed
                else []
            ),
            *(
                [
                    f"{', '.join(self.pending)} had not finished on {self.head} "
                    f"within {self.patience}"
                ]
                if self.settling
                else []
            ),
            *([f"main moved from {self.head} to {self.main}"] if self.moved else [])
        ]

    @property
    def condition(self) -> Condition:
        """
        Checks that no run on `head` failed, naming how each stands.
        """
        return Condition(
            found  = f"the runs on {self.head}: {self.shown}",
            held   = not self.failed,
            remedy = "Run gh run rerun on each that failed, or merge a fix to main."
        )

    @property
    def failed(self) -> list[str]:
        """
        Names each workflow whose newest run on `head` failed.
        """
        return [name for name, each in self.runs.items() if each.failed]

    @property
    def moved(self) -> bool:
        """
        Reads whether `main` heads another commit than `head`.
        """
        return self.main != self.head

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
    def settling(self) -> bool:
        """
        Reads whether a run `watched` names is pending while none has failed
        and `main` still heads `head`, which the rollover waits on.
        """
        return bool(self.pending) and not (self.failed or self.moved)

    @property
    def shown(self) -> str:
        """
        Writes how the newest run of each workflow `watched` names stands,
        such as `🌊 CI passed, 🌊 Draft in progress, 🌊 Pages not run`.
        """
        return ", ".join(
            f"{name} "
            + (
                "not run" if (each := self.runs.get(name)) is None
                else "failed" if each.failed
                else "passed" if each.finished
                else "in progress"
            )
            for name in self.watched
        )

    @classmethod
    def read(cls, head: str) -> Self:
        """
        Reads the newest run of each workflow `watched` names on `head`,
        through `gh run list`, which lists the newest first, beside the
        commit `main` heads now.
        """
        listed = GhCall.of(
            "run",
            "list",
            "--commit",
            head,
            "--json",
            "conclusion,status,workflowName"
        ).read()

        return cls(
            head = head,
            main = Shipment.head(),
            runs = {
                each.workflow: each
                for each in map(Run.model_validate, reversed(listed))
                if each.workflow in cls.watched
            }
        )

    def waited(self) -> Self:
        """
        Reads the runs again every `pause` while one `watched` names is
        pending, none has failed, and `main` heads `head`, for at most
        `patience`, printing which it waits on before each pause, having
        started `ci` on `main` first where it has not run on `head`.

        Returns:
            The runs as last read, which are these where none was pending
            or `main` had moved.
        """
        if not self.settling:
            return self

        if self.ci not in self.runs:
            GhCall.of("workflow", "run", "ci.yml", "--ref", "main").call()
            print(f"started {self.ci} on main", flush=True)

        return Retrying(
            before_sleep = lambda state: print(
                f"waiting on {', '.join(state.outcome.result().pending)}",
                flush = True
            ),
            retry                = retry_if_result(attrgetter("settling")),
            retry_error_callback = lambda state: state.outcome.result(),
            stop                 = stop_after_delay(self.patience),
            wait                 = wait_fixed(self.pause)
        )(self.read, self.head)


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The released milestone, the draft of its release until it is published,
    the title of the next milestone, that milestone where an earlier run
    opened it, every open issue and pull request outside it, the description
    the milestone that opens and the one that closes each take, beside the
    commit `main` headed when the run checked `preflight`, the conditions
    its later steps need, and each description this run drafted.
    """

    closing   : Description
    draft     : ListedRelease | None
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
        Writes the step publishing the release at `head`, after the runs on
        it finish, its tars pass `Matching`, `gha:attach` puts the pinned
        files and the site on it, and its replay passes, or that the release
        is published already, beside the deploy that follows either.
        """
        version = self.released.version

        if self.draft is None:
            return f"{version} is published, deploy the site again"

        return (
            f"wait for {', '.join(Runs.watched)} on {self.head}, check the tars "
            "packs.json pins against its parts.json, put the files it pins and the "
            f"site on {version} through gha:attach, replay {version} from the files "
            f"it carries, publish it at {self.head}, and deploy the site again"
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

    def matched(self, read: Callable[..., Matching], *arguments: object) -> Matching:
        """
        Runs the checks `read` runs on `arguments`.

        Raises:
            SystemExit: Where a piece cannot be taken or a tar cannot be
                        read, naming why and the command to run again.
        """
        try:
            return read(*arguments)
        except Unseeded as why:
            raise SystemExit(
                f"{why}, so mise run gha:roll published nothing. Where a tar is cut "
                "short or differs from its pin, run mise run data:pack from a checkout "
                f"of {self.head} on the machine holding the data it was packed from. "
                f"Then run {self.rerun} again."
            ) from why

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

    def publish(self):
        """
        Waits for the runs on `head`, the commit `main` headed when
        `preflight` was checked, as `Runs.waited` waits, then publishes the
        draft at `head` in one step once each of these holds, and prunes
        `.cache/releases/` to the files the `packs.json` at `head`, that
        of each worktree, that of each tag a replay in the roll's checkout
        keeps, and that `origin/main` holds pin, as `Packs.prune` sets out:

        - The tars `.cache/releases/` keeps for the `packs.json` at `head`
          pass the checks `Matching.read` runs, before any reaches the draft
        - `gha:attach` leaves the draft carrying every pinned file under its
          digest and the site whole, with no file of a tar the record leaves
          out, as `Shipment.differing` reads them
        - The replay of the draft, from the files GitHub serves, passes every
          check `Matching.replayed` runs
        - Neither a file of the draft nor `main`'s head changed after the
          replay read them, as `Shipment.changed` and `moved` read them

        Raises:
            SystemExit: Where a run on `head` failed or had not finished
                        within `Runs.patience`, a tar cannot be read, a
                        check fails, naming each line it printed, `main`
                        moves, `gha:attach` fails, the release is published
                        meanwhile, or the draft differs from its pins or
                        changes after the replay, naming each file, before
                        the draft is published, naming the command to run
                        again.
        """
        version = self.released.version

        if blocking := Runs.read(self.head).waited().blocking:
            self.refuse(blocking, f"Run {self.rerun} again once main's head passes.")

        pinned = Packs.at(self.head)
        print(
            f"check the tars packs.json on {self.head} pins against its parts.json",
            flush = True
        )
        matching = self.matched(Matching.read, self.head, pinned, version)

        if matching.failed:
            raise SystemExit(
                f"{matching.printed}\nThe tars packs.json on {self.head} pins hold "
                "readings other than its parts.json pins, as each line above names, so "
                "mise run gha:roll published nothing. Run mise run data:update -- "
                "--issue <N> from the worktree of an open issue, merge the pull "
                f"request holding what it writes, then run {self.rerun} again."
            )

        if run(["mise", "run", "--yes", "gha:attach"]).returncode:
            self.refuse(
                ["mise run gha:attach failed"],
                f"Run {self.rerun} again once it passes."
            )

        shipment = self.reread("while the files went up")
        self.refuse(
            [
                *(
                    [
                        f"{version} and packs.json on {self.head} differ in "
                        f"{', '.join(differing)}"
                    ]
                    if (differing := shipment.differing(pinned))
                    else []
                ),
                *self.moved("while the files went up")
            ],
            f"Run {self.rerun} again."
        )

        print(
            f"replay {version} from the files it carries at {self.head}", flush=True
        )
        replayed = self.matched(Matching.replayed, self.head, pinned, shipment)

        if replayed.failed:
            raise SystemExit(
                f"{replayed.printed}\nThe replay of {version} at {self.head} failed "
                "each check above, so mise run gha:roll published nothing. Merge a fix "
                f"to main, then run {self.rerun} again."
            )

        self.refuse(
            [
                *self.moved("after the replay"),
                *(
                    [
                        f"{', '.join(changed)} changed on {version} after the replay "
                        "read it"
                    ]
                    if (changed := self.reread("after the replay").changed(shipment))
                    else []
                )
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
        Parameter(help="Print the changes the rollover sends, and send none of them.")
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
    waits for approval of the plan.

    Raises:
        SystemExit: Where a condition does not hold, naming the command
                    that settles each and each description drafted, or a
                    description was drafted, under `--dry-run` as well for a
                    condition, before anything is sent.
    """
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


if __name__ == "__main__":

    app()
