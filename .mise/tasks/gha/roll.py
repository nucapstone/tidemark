#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Attach the data, publish, and roll the open work over?"
# MISE description = "Attach the data, publish the release, and roll the open work over"
"""
Publishes the week's release and rolls the milestones over on release day,
as the `gha:roll` task, on the repository `gh` resolves. `Rollover` reads,
through `Shipment`, the open `Milestone` of the lowest version as the
released one and the draft carrying its version, beside the next milestone
where an earlier run already opened it, every open `Item` outside that
milestone, and a `Description` for each milestone it changes. Where the
draft is unpublished, it records the commit `main` heads, runs `gha:attach`
to put the week's data on the draft, under `--refresh` where it is given,
and publishes the draft only once it carries exactly the files of each tar
`data/packs/` holds, beside the site whole, and `main` still heads that
commit. It then opens the next minor release's milestone or the one `--next`
names, moves every open issue and pull request into it, and closes the
released one, skipping each step an earlier run already took.
"""

from cyclopts          import App, Parameter
from datetime          import date, datetime, timedelta
from itertools         import chain
from operator          import attrgetter
from packaging.version import Version
from pathlib           import Path
from pydantic          import BaseModel
from shlex             import join
from subprocess        import check_output, run
from sys               import stderr
from task_io           import GhCall, ListedRelease
from typing            import Annotated, Self

from drafts.lint               import Body
from tidemark.storage.releases import Asset, Compared, Pack, Release
from tidemark.storage.store    import Fingerprint, Store

type Refreshing = Annotated[
    bool,
    Parameter(
        help = "Ask every source for every file again before packing, through the "
        "`--refresh` each fetch takes, so a revision the fetches' own checks miss "
        "reaches the release."
    )
]
app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:roll",
    version_flags     = ()
)


class Description(BaseModel, extra="forbid", frozen=True):
    """
    The description a milestone takes, beside the file it was read from.
    """

    path : Path
    text : str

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

    @staticmethod
    def seed(milestone: Milestone, *paths: Path):
        """
        Writes `milestone`'s description into each of `paths` that does not
        exist yet.

        Raises:
            SystemExit: Where it wrote any file, before anything is sent.
        """
        if seeded := [path for path in paths if not path.exists()]:
            for path in seeded:
                path.write_text(milestone.description or "", encoding="utf-8")
            raise SystemExit(
                f"Wrote milestone {milestone.title}'s description into "
                f"{' and '.join(map(str, seeded))}, so mise run gha:roll sent nothing. "
                "Rewrite each and run it again."
            )


class Milestone(BaseModel, extra="ignore", frozen=True):
    """
    One milestone as GitHub's REST API describes it.
    """

    description : str | None
    due_on      : datetime | None
    number      : int
    title       : str

    @property
    def due(self) -> date | None:
        """
        Reads the calendar date of `due_on`, the one part of it GitHub
        keeps.
        """
        return self.due_on and self.due_on.date()

    @property
    def following(self) -> date | None:
        """
        Dates the day a week after the milestone's due date, where it has
        one.
        """
        return self.due and self.due + timedelta(weeks=1)

    @property
    def line(self) -> Version:
        """
        Reads the version the title names, which orders the milestones, so
        `0.10` follows `0.9` and `1.0.1` follows `1.0`.
        """
        return Version(self.title)

    @property
    def successor(self) -> str:
        """
        Names the next minor release's milestone, such as `0.5` after `0.4`.
        """
        return f"{self.line.major}.{self.line.minor + 1}"

    @property
    def version(self) -> str:
        """
        Names the release the milestone ships by padding its title to three
        parts, such as `0.4.0` for `0.4` and `1.0.1` for `1.0.1`.
        """
        return f"{self.line.major}.{self.line.minor}.{self.line.micro}"


class Item(BaseModel, extra="ignore", frozen=True):
    """
    One open issue or pull request as GitHub's REST API lists it.
    """

    milestone : Milestone | None
    number    : int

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
        Names each file the draft and `data/packs/` hold otherwise, tar
        by tar, as `Compared.differing` names them, and the site's file,
        `Release.site`, where the draft does not carry it whole.
        """
        site = self.carried.get(Release.site)

        return [
            *chain.from_iterable(each.differing for each in self.compared.values()),
            *([] if site and site.whole else [Release.site])
        ]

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
        Reads every open milestone, the one of the lowest version among
        them as the released one, and the releases carrying its version, the
        first of them as the draft where none is published.

        Raises:
            SystemExit: Where no milestone is open or no release carries the
                        released milestone's version, naming `task` as the
                        command that sent nothing.
        """
        milestones = GhCall.listing("milestones").entries(Milestone.model_validate)
        if not milestones:
            raise SystemExit(f"No milestone is open, so mise run {task} sent nothing.")

        released = min(milestones, key=attrgetter("line"))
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


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The released milestone, the draft of its release until it is published,
    the title of the next milestone, that milestone where an earlier run
    opened it, the date it takes, every open issue and pull request outside
    it, the description the milestone that opens and the one that closes
    each take, and whether the data step asks every source for every file
    again.
    """

    closing   : Description
    draft     : ListedRelease | None
    due       : date
    items     : list[int]
    opened    : Milestone | None
    opening   : Description
    released  : Milestone
    successor : str
    refresh   : bool = False

    @property
    def plan(self) -> str:
        """
        Writes each change the rollover sends, one per line, naming each
        step an earlier run already took.
        """
        title = self.successor
        return "\n".join(
            [
                self.publishing,
                (
                    f"{title} is open as milestone {self.opened.number}, due {self.due}"
                    if self.opened
                    else f"open {title}, due {self.due}, with {self.opening.path}"
                ),
                f"move {len(self.items)} open issues and pull requests into "
                f"{title}: {', '.join(f'#{number}' for number in self.items)}",
                f"close {self.released.title} with {self.closing.path}"
            ]
        )

    @property
    def publishing(self) -> str:
        """
        Writes the step publishing the release, after `gha:attach` puts the
        week's data on it, or that the release is published already.
        """
        version = self.released.version

        if self.draft is None:
            return f"{version} is published"

        return (
            f"put the week's data on {version} through "
            f"{join(['gha:attach', *self.refreshing])}, then publish it"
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
        out, opens the next milestone where no earlier run did, moves every
        open issue and pull request outside it into it by number, and closes
        the released milestone.
        """
        if self.draft is not None:
            self.publish()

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
        Records the commit `main` heads, runs `gha:attach` to put the week's
        data on the draft from it, under `--refresh` where the rollover sets
        `refresh`, reads the draft again, and publishes it once it carries,
        for every tar a `Pack` names, exactly the files `data/packs/` holds,
        each uploaded with the digest of the file there, beside the site
        whole, as `Shipment.differing` reads them, and `main` still heads
        that commit, which the tag is then written at.

        Raises:
            SystemExit: Where `gha:attach` fails, the release is published
                        meanwhile, the draft and `data/packs/` then hold
                        any file otherwise, naming each, or `main` has
                        moved since the commit recorded, before the draft is
                        published, naming the command to run again.
        """
        version = self.released.version
        packed  = Shipment.head()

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
        closing   : Path,
        due       : date | None,
        opening   : Path,
        successor : Version | None,
        refresh   : bool = False
    ) -> Self:
        """
        Reads, through `Shipment`, the open milestone of the lowest version
        as the released one and the draft of its release, the next milestone
        where it is open, and every open issue and pull request outside it,
        beside the two descriptions, seeding each file that does not exist
        yet from the released milestone's own description, and `refresh`,
        which the data step passes to `gha:attach`. The next milestone is
        the one `successor` names where it is given, its title leaving out a
        patch of zero, so `1.0.0` names `1.0`, and the next minor release's
        otherwise.

        Raises:
            SystemExit: Where `successor` takes a form other than a major
                        and a minor version or one with a patch as well, or
                        names no later version than the released milestone,
                        no milestone is open, no release carries that
                        milestone's version, the next milestone has no
                        date or an open one is due on another, or either
                        description file was written, before anything is
                        sent.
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

        Description.seed(released, closing, opening)

        items = GhCall.listing("issues?state=open").entries(Item.model_validate)
        return cls(
            closing   = Description.read(closing),
            draft     = shipment.draft,
            due       = due,
            items     = [item.number for item in items if not item.within(opened)],
            opened    = opened,
            opening   = Description.read(opening),
            refresh   = refresh,
            released  = released,
            successor = title
        )


@app.default
def main(
    *,
    closing   : Annotated[
        Path,
        Parameter(
            help = "The file holding the released milestone's closing description, "
            "written from its live description where the file does not exist."
        )
    ],
    opening   : Annotated[
        Path,
        Parameter(
            help = "The file holding the next milestone's opening description, "
            "written from the released milestone's live description where the file "
            "does not exist."
        )
    ],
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
    Prints each change the rollover sends, then sends them unless
    `--dry-run` is given.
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
    if not dry_run:
        rollover.apply()


if __name__ == "__main__":

    app()
