#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Attach the data, publish, and roll the open work over?"
# MISE description = "Attach the data, publish the release, and roll the open work over"
"""
Publishes the week's release and rolls the milestones over on release day,
as the `gha:roll` task, on the repository `gh` resolves, and reads the
milestones of the one `[project.urls]` names. `Rollover` reads, through
`Shipment`, the open `Milestone` of the lowest version as the released
one and the draft carrying its version, beside the next milestone where an
earlier run already opened it, every open `Item` outside that milestone,
and a `Description` for each milestone it changes, drafted from the released
milestone's merged pull requests and the open issues as `Tidings` writes
them under `.cache/roll/` wherever no file is given and shown with the
plan for approval. Before any fetch, `Preflight` checks the logins, a clean
checkout at the commit `main` heads with its check suite passed, no open
issue in the released milestone, and the memory of the heaviest check, and
refuses with the command that settles each. Where the draft is unpublished,
it records the commit `main` heads, runs `gha:attach` to put the week's data
on the draft, under `--refresh` where it is given, and publishes the draft
only once it carries exactly the files of each tar `data/packs/` holds,
beside the site whole, and `main` still heads that commit. It then opens the
next minor release's milestone or the one `--next` names, moves every open
issue and pull request into it, and closes the released one, skipping each
step an earlier run already took. Every run also starts `🌊 Pages` on `main`
for the published release.
"""

from cyclopts          import App, Parameter
from datetime          import date, datetime
from itertools         import chain
from operator          import attrgetter
from os                import sysconf
from packaging.version import Version
from pathlib           import Path
from pydantic          import BaseModel
from re                import Pattern, compile
from rich.console      import Console
from shlex             import join
from subprocess        import check_output, run
from sys               import stderr
from task_io           import GhCall, ListedRelease
from textwrap          import indent
from typing            import Annotated, ClassVar, Self
from yaml              import safe_load

from drafts.lint import Body
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import LOGINS, Login
from tidemark.sources.storage.releases       import Asset, Compared, Milestone, Pack, Rebuild, Release
from tidemark.sources.storage.store          import Fingerprint, Store

type Refreshing = Annotated[
    bool,
    Parameter(
        help = "Ask every source for every file again before packing, through the "
        "`--refresh` each fetch takes, so a revision the fetches' own checks miss "
        "reaches the release, and run every step of the data step again, where a "
        "rerun from the same commit on the same UTC day otherwise keeps each step "
        "that finished."
    )
]
app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:roll",
    version_flags     = ()
)


class Condition(BaseModel, extra="forbid", frozen=True):
    """
    One condition a later step of the rollover needs, as `Preflight` checks
    it before any fetch, with what the check found and, where the condition
    does not hold, the command that settles it.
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

    path : Path
    text : str

    @property
    def indented(self) -> str:
        """
        Sets each line of `text` two spaces in, as the plan shows it beneath
        the line naming its file.
        """
        return indent(self.text.rstrip("\n"), "  ")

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
    def read(cls, path: Path) -> Self:
        """
        Reads the file at `path`, printing each finding `drafts:lint` fails
        it on.

        Raises:
            SystemExit: Where the lint fails the file or the file holds no
                        text, before anything is sent.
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

        return cls(path=path, text=text)


class Label(BaseModel, extra="ignore", frozen=True):
    """
    One label an issue or a pull request carries, by name.
    """

    name: str


class Merge(BaseModel, extra="ignore", frozen=True):
    """
    The pull request an item of the issues listing is, where it is one,
    beside the instant it merged, which an unmerged one holds none of.
    """

    merged_at: datetime | None = None


class Shipment(BaseModel, extra="forbid", frozen=True):
    """
    Every open milestone, the one of the lowest version among them, which
    the week's release ships, and the draft of that release until it is
    published, as `gha:roll` and `gha:attach` both read them.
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

    @property
    def compared(self) -> dict[Pack, Compared]:
        """
        Compares the files of each tar a `Pack` names that the draft carries
        with the files `data/packs/` holds for it, as `Pack.compared`
        reads them. Each file there is hashed on a pool of threads, as
        `Fingerprint.read` hashes.
        """
        packs   = Store().packs
        digests = Fingerprint.read(packs, packs.glob("*")).digests

        return {pack: pack.compared(self.carried, digests) for pack in Pack}

    @property
    def differing(self) -> list[str]:
        """
        Names each file the draft and `data/packs/` hold otherwise,
        tar by tar, as `Compared.differing` names them, the notice,
        `Release.notice`, where the draft carries another, and the site's
        file, `Release.site`, where the draft does not carry it whole.
        """
        site = self.carried.get(Release.site)

        return [
            *chain.from_iterable(each.differing for each in self.compared.values()),
            *([] if self.noticed else [Release.notice]),
            *([] if site and site.whole else [Release.site])
        ]

    @property
    def noticed(self) -> bool:
        """
        Reads whether the draft carries the notice `data/packs/` holds,
        whole and under its digest.
        """
        carried = self.carried.get(Release.notice)
        written = Store().packs / Release.notice

        return (
            carried is not None
            and written.exists()
            and carried.holds(Fingerprint.digest(written))
        )

    @staticmethod
    def head() -> str:
        """
        Fetches `main` from `origin` and reads the commit it heads, which
        the week's data are packed from and the release's tag is written at.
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
    The conditions the rollover's later steps need, checked within seconds
    before any fetch, meaning the logins the fetches read, a checkout at the
    commit `main` heads holding nothing uncommitted with every check run on
    that commit passed, no open issue left in the released milestone, and
    the memory the heaviest check holds.
    """

    heaviest: ClassVar[int] = 12_894 * 2**20
    """
    The bytes `mise run data:measure -- --check` held at its peak, the most
    any step of the data step holds, as its resident set measured on a full
    store.
    """

    conditions: tuple[Condition, ...] = ()

    @property
    def refused(self) -> list[Condition]:
        """
        Picks out each condition that does not hold.
        """
        return [condition for condition in self.conditions if not condition.held]

    @staticmethod
    def checkout(head: str) -> list[Condition]:
        """
        Checks that the checkout holds nothing uncommitted and its `HEAD` is
        `head`, the commit `main` heads.
        """
        uncommitted = check_output(["git", "status", "--porcelain"], text=True)
        at          = check_output(["git", "rev-parse", "HEAD"], text=True).strip()

        return [
            Condition(
                found = (
                    "the checkout holds uncommitted changes"
                    if uncommitted
                    else "the checkout holds nothing uncommitted"
                ),
                held   = not uncommitted,
                remedy = "Commit or set aside each change git status names."
            ),
            Condition(
                found  = f"the checkout is at {at}, where main heads {head}",
                held   = at == head,
                remedy = "Run git switch --detach origin/main."
            )
        ]

    @staticmethod
    def issues(items: list[Item], released: Milestone) -> Condition:
        """
        Checks that no open issue among `items` sits in `released`.
        """
        left = [
            f"#{each.number}" for each in items if each.issue and each.within(released)
        ]

        return Condition(
            found = (
                f"milestone {released.title} holds open issues {', '.join(left)}"
                if left
                else f"milestone {released.title} holds no open issue"
            ),
            held   = not left,
            remedy = (
                f"Close each or move it to a later milestone, as gh issue list "
                f"--milestone {released.title} lists them."
            )
        )

    @staticmethod
    def login(kind: type[Login]) -> Condition:
        """
        Checks the login `kind` names as `Login.reported` reads it, without
        prompting and printing nothing, as `tidemark update` confirms it.
        """
        quiet = Console(quiet=True)

        try:
            found = kind(console=quiet, error_console=quiet).reported()
        except Refused as refusal:
            return Condition(
                found  = str(refusal).removesuffix("."),
                held   = False,
                remedy = refusal.remedy
            )

        return Condition(found=found, held=True, remedy="")

    @classmethod
    def memory(cls) -> Condition:
        """
        Checks that the machine holds at least the memory `heaviest` names,
        as the size of its physical memory.
        """
        held = sysconf("SC_PAGE_SIZE") * sysconf("SC_PHYS_PAGES")

        return Condition(
            found = (
                f"the machine holds {held // 2**20:,} MiB of memory, where "
                f"{Rebuild.MEASURE.check} holds {cls.heaviest // 2**20:,} MiB"
            ),
            held   = held >= cls.heaviest,
            remedy = "Run the rollover on a machine holding more memory."
        )

    @classmethod
    def read(
        cls,
        *,
        head     : str | None,
        items    : list[Item],
        released : Milestone
    ) -> Self:
        """
        Checks every condition where `head` names the commit the data step
        packs from, and the open issues of `released` alone where it is
        `None`, as for a release already published.
        """
        return cls(
            conditions = (
                *(
                    (
                        *map(cls.login, LOGINS),
                        *cls.checkout(head),
                        cls.suite(head),
                        cls.memory()
                    )
                    if head
                    else ()
                ),
                cls.issues(items, released)
            )
        )

    @staticmethod
    def suite(head: str) -> Condition:
        """
        Checks that every check run on `head` finished passing, skipped, or
        neutral, and that any ran at all.
        """
        runs = [
            each
            for page in GhCall.listing(f"commits/{head}/check-runs").read()
            for each in page["check_runs"]
        ]
        unpassed = sorted(
            {
                each["name"]
                for each in runs
                if each["conclusion"] not in {"neutral", "skipped", "success"}
            }
        )

        return Condition(
            found = (
                f"the check suite on {head} has not passed: {', '.join(unpassed)}"
                if unpassed
                else f"the check suite on {head} passed"
                if runs
                else f"no check ran on {head}"
            ),
            held   = bool(runs) and not unpassed,
            remedy = (
                f"Run gh run list --commit {head}, then wait for each run it lists "
                "or rerun it with gh run rerun."
            )
        )


class Tidings(BaseModel, extra="forbid", frozen=True):
    """
    The labels whose pull requests and issues take no tiding in a drafted
    milestone description, read off the categories of `.github/release.yml`
    that `untold` names.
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

    def written(self, items: list[Item], title: str) -> str:
        """
        Drafts the description of milestone `title`, a line naming its
        release above a Tidings header over one bullet for each of `items`
        carrying no label `left` holds, its title without the issue number a
        pull request's opens on, leaving the header out where none is left.
        """
        bullets = [
            f"- {self.numbered.sub('', item.title, count=1)}"
            for item in items
            if not {label.name for label in item.labels} & self.left
        ]

        return "\n\n".join(
            [
                f"The {title} release of *Tidemark*.",
                *([f"{'#' * 3} 🌊 Tidings", "\n".join(bullets)] if bullets else [])
            ]
        ) + "\n"


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The released milestone, the draft of its release until it is published,
    the title of the next milestone, that milestone where an earlier run
    opened it, the date it takes, every open issue and pull request outside
    it, the description the milestone that opens and the one that closes
    each take, and whether the data step asks every source for every file
    again, beside the commit `main` headed when the run checked `preflight`,
    the conditions its later steps need, and each description this run
    drafted.
    """

    closing   : Description
    draft     : ListedRelease | None
    due       : date
    items     : list[int]
    opened    : Milestone | None
    opening   : Description
    released  : Milestone
    successor : str
    drafted   : tuple[Path, ...] = ()
    head      : str | None       = None
    preflight : Preflight        = Preflight()
    refresh   : bool             = False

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
                    [f"{title} is open as milestone {opened.number}, due {self.due}"]
                    if (opened := self.opened)
                    else [
                        f"open {title}, due {self.due}, with {self.opening.path}:",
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
        Writes the step publishing the release, after `gha:attach` puts the
        week's data on it, or that the release is published already, beside
        the deploy that follows either.
        """
        version = self.released.version

        if self.draft is None:
            return f"{version} is published, deploy the site again"

        return (
            f"put the week's data on {version} through "
            f"{join(['gha:attach', *self.refreshing])}, publish it, and deploy "
            "the site again"
        )

    @property
    def refreshing(self) -> list[str]:
        """
        Writes `--refresh` where the rollover sets `refresh`, and nothing
        otherwise.
        """
        return ["--refresh"] if self.refresh else []

    @property
    def rerun(self) -> str:
        """
        Writes the command that runs the rollover again with the files, the
        due date, the next milestone, and the refresh this run read.
        """
        return join(
            [
                "mise", "run", "gha:roll", "--",
                f"--closing={self.closing.path}",
                f"--opening={self.opening.path}",
                f"--due={self.due}",
                f"--next={self.successor}",
                *self.refreshing
            ]
        )

    def apply(self):
        """
        Publishes the draft with the week's data on it, as `publish` sets
        out, runs `🌊 Pages` on `main` for that release on every run,
        opens the next milestone where no earlier run did, moves every open
        issue and pull request outside it into it by number, and closes the
        released milestone.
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

    def open(self) -> Milestone:
        """
        Opens the next milestone due at noon UTC on its date.

        Raises:
            SystemExit: Where GitHub reads the new milestone's due date as
                        another day, before anything moves.
        """
        opened = Milestone.model_validate(
            GhCall.api(
                "milestones",
                body = {
                    "description" : self.opening.text,
                    "due_on"      : f"{self.due}T12:00:00Z",
                    "title"       : self.successor
                },
                method = "POST"
            ).read()
        )
        if opened.due != self.due:
            raise SystemExit(
                f"GitHub reads the due date of {opened.title} as {opened.due} rather "
                f"than {self.due}, so mise run gha:roll left milestone "
                f"{opened.number} open beside {self.released.title} and moved nothing."
            )

        print(f"opened {opened.title} as milestone {opened.number}, due {opened.due}")
        return opened

    def publish(self):
        """
        Runs `gha:attach` to put the week's data on the draft from `head`,
        the commit `main` headed when `preflight` was checked, under
        `--refresh` where the rollover sets `refresh`, reads the draft
        again, and publishes it once it carries, for every tar a `Pack`
        names, exactly the files `data/packs/` holds, each uploaded
        with the digest of the file there, beside the site whole, as
        `Shipment.differing` reads them, and `main` still heads `head`,
        which the tag is then written at.

        Raises:
            SystemExit: Where `gha:attach` fails, the release is published
                        meanwhile, the draft and `data/packs/` then hold
                        any file otherwise, naming each, or `main` has
                        moved since the commit recorded, before the draft is
                        published, naming the command to run again.
        """
        version = self.released.version
        packed  = self.head

        if run(["mise", "run", "--yes", "gha:attach", *self.refreshing]).returncode:
            raise SystemExit(
                f"mise run gha:attach failed, so mise run gha:roll published "
                f"nothing. Run {self.rerun} again once it passes."
            )

        if (shipment := Shipment.read("gha:roll")).draft is None:
            raise SystemExit(
                f"{version} was published while the data were packed, so mise run "
                f"gha:roll published nothing. Run {self.rerun} again to roll the "
                "milestones over."
            )

        differing = shipment.differing
        head      = Shipment.head()
        reasons   = [
            *(
                [f"{version} and data/packs/ differ in {', '.join(differing)}"]
                if differing
                else []
            ),
            *(
                [f"main moved from {packed} to {head} after the data were packed"]
                if head != packed
                else []
            )
        ]

        if reasons:
            raise SystemExit(
                f"{' and '.join(reasons)}, so mise run gha:roll published nothing. "
                f"Run {self.rerun} again from a checkout of main's head."
            )

        GhCall.of("release", "edit", version, "--draft=false").call()

    @classmethod
    def read(
        cls,
        *,
        closing   : Path | None,
        due       : date | None,
        opening   : Path | None,
        successor : Version | None,
        refresh   : bool = False
    ) -> Self:
        """
        Reads, through `Shipment`, the open milestone of the lowest version
        as the released one and the draft of its release, the next milestone
        where it is open, and every open issue and pull request outside
        it, beside the two descriptions and `refresh`, which the data step
        passes to `gha:attach`, then checks `Preflight`, under the commit
        `main` heads where the draft is unpublished. The next milestone is
        the one `successor` names where it is given, its title leaving out a
        patch of zero, so `1.0.0` names `1.0`, and the next minor release's
        otherwise.

        Each description is read from the file `closing` or `opening` names,
        or from `closing.md` or `opening.md` in the folder `.cache/roll/`
        keeps for the released milestone. A file that does not exist yet is
        drafted first, as `Tidings.written` drafts it, the closing one from
        the pull requests merged into the released milestone and the opening
        one from every open issue.

        Raises:
            SystemExit: Where `successor` takes a form other than a major
                        and a minor version or one with a patch as well, or
                        names no later version than the released milestone,
                        no milestone is open, no release carries that
                        milestone's version, or the next milestone has
                        no date or an open one is due on another, before
                        anything is sent.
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
        if not (due := due or released.following):
            raise SystemExit(
                f"Milestone {released.title} has no due date and no --due names one, "
                "so mise run gha:roll sent nothing."
            )
        if opened is not None and opened.due != due:
            raise SystemExit(
                f"Milestone {opened.title} is open due {opened.due} rather than {due}, "
                "so mise run gha:roll sent nothing."
            )

        items  = GhCall.listing("issues?state=open").entries(Item.model_validate)
        merged = GhCall.listing(
            f"issues?milestone={released.number}&state=closed"
        ).entries(Item.model_validate)
        folder  = Store.cache("roll") / released.title
        tidings = Tidings.read()
        written = {
            closing or folder / "closing.md" : tidings.written(
                [item for item in merged if item.merged],
                released.title
            ),
            opening or folder / "opening.md" : tidings.written(
                [item for item in items if item.issue],
                title
            )
        }
        drafted = tuple(
            path for path, text in written.items() if Description.drafted(path, text)
        )
        head          = Shipment.head() if shipment.draft else None
        closed, opens = map(Description.read, written)

        return cls(
            closing   = closed,
            draft     = shipment.draft,
            drafted   = drafted,
            due       = due,
            head      = head,
            items     = [item.number for item in items if not item.within(opened)],
            opened    = opened,
            opening   = opens,
            preflight = Preflight.read(head=head, items=items, released=released),
            refresh   = refresh,
            released  = released,
            successor = title
        )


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
    due       : Annotated[
        date | None,
        Parameter(
            help = "The date the next milestone is due, for a week with no release, "
            "in place of a week after the released one's."
        )
    ] = None,
    opening   : Annotated[
        Path | None,
        Parameter(
            help = "The file holding the next milestone's opening description, in "
            "place of the one drafted under .cache/roll/ from the open issues, "
            "drafted into this file where it does not exist."
        )
    ] = None,
    refresh   : Refreshing = False,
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
    Prints each condition the rollover checks before any fetch and each
    change it sends, then sends them unless `--dry-run` is given, a
    condition does not hold, or the run drafted a description, which then
    waits for approval of the plan.

    Raises:
        SystemExit: Where a condition does not hold, naming the command
                    that settles each and each description drafted, or a
                    description was drafted, under `--dry-run` as well for a
                    condition, before anything is sent.
    """
    rollover = Rollover.read(
        closing   = closing,
        due       = due,
        opening   = opening,
        refresh   = refresh,
        successor = successor
    )
    # A pipe holds the plan back past the commands the run starts unless it is flushed.
    print(rollover.plan, flush=True)

    drafted = " and ".join(map(str, rollover.drafted))

    if rollover.preflight.refused:
        raise SystemExit(
            "Each refused line above names a condition the rollover needs, so mise "
            "run gha:roll fetched and sent nothing."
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
