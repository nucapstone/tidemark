#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Publish the release and roll the open work to the next milestone?"
# MISE description = "Attach the data, publish the release, and roll the open work over"
"""
Publishes the week's release and rolls the milestones over on release day,
as the `gha:roll` task, on the repository `gh` resolves. `Rollover` reads
the open `Milestone` of the lowest version as the released one, the draft
carrying its version through `ListedRelease`, the next milestone where an
earlier run already opened it, every open `Item` outside that milestone, and
a `Description` for each milestone it changes. It then runs the `🌊 Data`
workflow where the draft lacks a tar a `Pack` names, publishes the draft,
opens the next minor release's milestone, moves every open issue and pull
request into it, and closes the released one, skipping each step an earlier
run already took.
"""

from contextlib  import suppress
from cyclopts    import App, Parameter
from datetime    import date, datetime, timedelta
from operator    import attrgetter
from pathlib     import Path
from pydantic    import BaseModel
from rich.prompt import Confirm
from subprocess  import CalledProcessError
from sys         import stderr
from task_io     import GhCall, ListedRelease
from typing      import Annotated, Self

from drafts.lint               import Body
from tidemark.storage.releases import Pack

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
    def line(self) -> tuple[int, int]:
        """
        Reads the major and the minor version the title names as two
        numbers, which order the milestones, so `0.10` follows `0.9`.
        """
        major, minor = self.title.split(".")
        return int(major), int(minor)

    @property
    def successor(self) -> str:
        """
        Names the next minor release's milestone, such as `0.5` after `0.4`.
        """
        return f"{self.line[0]}.{self.line[1] + 1}"

    @property
    def version(self) -> str:
        """
        Names the release the milestone ships, such as `0.4.0` for `0.4`.
        """
        return f"{self.title}.0"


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


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The released milestone, the draft of its release until it is published,
    the next milestone where an earlier run opened it, the date that
    milestone takes, every open issue and pull request outside it, and the
    description the milestone that opens and the one that closes each take.
    """

    closing  : Description
    draft    : ListedRelease | None
    due      : date
    items    : list[int]
    opened   : Milestone | None
    opening  : Description
    released : Milestone

    @property
    def missing(self) -> list[str]:
        """
        Names each tar a `Pack` names that the draft does not carry
        whole yet, as `Pack.held` reads it, and none once the release is
        published.
        """
        return [
            pack.asset
            for pack in Pack
            if self.draft is not None and not pack.held(self.draft.sizes)
        ]

    @property
    def plan(self) -> str:
        """
        Writes each change the rollover sends, one per line, naming each
        step an earlier run already took.
        """
        title = self.released.successor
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
        Writes the step publishing the release, naming the tars the `🌊
        Data` workflow attaches first where the draft lacks any, or that the
        release is published already.
        """
        version = self.released.version

        if self.draft is None:
            return f"{version} is published"
        if self.missing:
            return (
                f"attach {', '.join(self.missing)} to {version} through 🌊 Data on "
                f"{self.draft.target_commitish}, then publish {version}"
            )

        return f"publish {version}"

    def apply(self):
        """
        Attaches the tars the draft lacks, as `attach` sets out, publishes
        the draft, opens the next milestone where no earlier run did, moves
        every open issue and pull request outside it into it by number, and
        closes the released milestone.
        """
        if self.draft is not None:
            if self.missing:
                self.attach(self.draft)
            GhCall.of("release", "edit", self.released.version, "--draft=false").call()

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

    def attach(self, draft: ListedRelease):
        """
        Starts the `🌊 Data` workflow on the branch the draft writes its
        tag from, through `workflow_dispatch`, and watches the run until it
        ends, asking where it fails whether to publish the draft without the
        tars it lacks.

        Raises:
            SystemExit: Where GitHub names no run, or the run fails and the
                        answer is not yes, as where no terminal answers,
                        before the draft is published.
        """
        version = self.released.version
        url     = GhCall.of(
            "workflow",
            "run",
            "data.yml",
            "--raw-field",
            f"version={version}",
            "--ref",
            draft.target_commitish
        ).output()

        if not url:
            raise SystemExit(
                "GitHub named no run of 🌊 Data, so mise run gha:roll published "
                "nothing."
            )

        try:
            (
                GhCall.of(
                    "run",
                    "watch",
                    url.rsplit("/", 1)[-1],
                    "--compact",
                    "--exit-status"
                )
                      .call()
            )
        except CalledProcessError:
            bare = False

            with suppress(EOFError):
                bare = Confirm.ask(
                    f"The 🌊 Data run at {url} failed. Publish {version} without "
                    f"{', '.join(self.missing)}?",
                    default = False
                )

            if not bare:
                raise SystemExit(
                    f"The 🌊 Data run at {url} failed, so mise run gha:roll "
                    "published nothing."
                ) from None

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
                    "title"       : self.released.successor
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

    @classmethod
    def read(cls, *, closing: Path, due: date | None, opening: Path) -> Self:
        """
        Reads the open milestone of the lowest version as the released one,
        the releases carrying its version, the next milestone where it is
        open, and every open issue and pull request outside that milestone,
        beside the two descriptions, seeding each file that does not exist
        yet from the released milestone's own description.

        Raises:
            SystemExit: Where no milestone is open, no release carries the
                        released milestone's version, the next milestone
                        has no date or an open one is due on another, or
                        either description file was written, before anything
                        is sent.
        """
        milestones = GhCall.listing("milestones").entries(Milestone.model_validate)
        if not milestones:
            raise SystemExit("No milestone is open, so mise run gha:roll sent nothing.")

        released = min(milestones, key=attrgetter("line"))
        if not (releases := ListedRelease.tagged(released.version)):
            raise SystemExit(
                f"No release carries {released.version}, so mise run gha:roll sent "
                "nothing."
            )

        opened = {milestone.title: milestone for milestone in milestones}.get(
            released.successor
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
            closing = Description.read(closing),
            draft   = None if any(
                map(attrgetter("published"), releases)
            ) else releases[0],
            due      = due,
            items    = [item.number for item in items if not item.within(opened)],
            opened   = opened,
            opening  = Description.read(opening),
            released = released
        )


@app.default
def main(
    *,
    closing : Annotated[
        Path,
        Parameter(
            help = "The file holding the released milestone's closing description, "
            "written from its live description where the file does not exist."
        )
    ],
    opening : Annotated[
        Path,
        Parameter(
            help = "The file holding the next milestone's opening description, "
            "written from the released milestone's live description where the file "
            "does not exist."
        )
    ],
    dry_run : Annotated[
        bool,
        Parameter(help="Print the changes the rollover sends, and send none of them.")
    ] = False,
    due     : Annotated[
        date | None,
        Parameter(
            help = "The date the next milestone is due, for a week with no release, "
            "in place of a week after the released one's."
        )
    ] = None
):
    """
    Prints each change the rollover sends, then sends them unless
    `--dry-run` is given.
    """
    rollover = Rollover.read(closing=closing, due=due, opening=opening)
    print(rollover.plan)
    if not dry_run:
        rollover.apply()


if __name__ == "__main__":

    app()
