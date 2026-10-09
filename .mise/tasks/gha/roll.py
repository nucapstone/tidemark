#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Move the open work to a new milestone and close the released one?"
# MISE description = "Roll the open work over from the released milestone to the next"
"""
Rolls the milestones over on release day, as the `gha:roll` task, on the
repository `gh` resolves. `Rollover` reads the open `Milestone` named for
the minor line of the latest published release, every open issue and pull
request, and a `Description` for each milestone it changes, then opens the
next minor release's milestone, moves every open issue and pull request into
it, and closes the released one.
"""

from cyclopts import App, Parameter
from datetime import date, datetime, timedelta
from operator import itemgetter
from pathlib  import Path
from pydantic import BaseModel
from sys      import stderr
from task_io  import GhCall
from typing   import Annotated, Self

from drafts.lint              import Body
from tidemark.repo.registries import Published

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


class Milestone(BaseModel, extra="ignore", frozen=True):
    """
    One milestone as GitHub's REST API describes it.
    """

    due_on : datetime | None
    number : int
    title  : str

    @property
    def due(self) -> date:
        """
        Reads the calendar date of `due_on`, the one part of it GitHub
        keeps.
        """
        return self.due_on.date()


class Rollover(BaseModel, extra="forbid", frozen=True):
    """
    The open milestone of the latest published release, every open issue and
    pull request on the repository, and the description the milestone that
    opens and the one that closes each take.
    """

    closing  : Description
    items    : list[int]
    opening  : Description
    released : Milestone

    @property
    def due(self) -> date:
        """
        Dates the next milestone a week after the released one.
        """
        return self.released.due + timedelta(weeks=1)

    @property
    def plan(self) -> str:
        """
        Writes each change the rollover sends, one per line.
        """
        return "\n".join(
            [
                f"open {self.title}, due {self.due}, with {self.opening.path}",
                f"move {len(self.items)} open issues and pull requests into "
                f"{self.title}: {', '.join(f'#{number}' for number in self.items)}",
                f"close {self.released.title} with {self.closing.path}"
            ]
        )

    @property
    def title(self) -> str:
        """
        Names the next minor release's milestone, such as `0.5` after `0.4`.
        """
        major, minor = self.released.title.split(".")
        return f"{major}.{int(minor) + 1}"

    def apply(self):
        """
        Opens the next milestone due at noon UTC on its date, moves every
        open issue and pull request into it by number, and closes the
        released milestone.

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
                    "title"       : self.title
                },
                method = "POST"
            ).read()
        )
        if opened.due != self.due:
            raise SystemExit(
                f"GitHub reads the due date of {self.title} as {opened.due} rather "
                f"than {self.due}, so mise run gha:roll left milestone "
                f"{opened.number} open beside {self.released.title} and moved nothing."
            )

        print(f"opened {self.title} as milestone {opened.number}, due {opened.due}")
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

    @classmethod
    def read(cls, closing: Description, opening: Description) -> Self:
        """
        Reads the open milestone named for the minor line of the latest
        published release, such as `0.4` for `0.4.0`, and every open issue
        and pull request on the repository, beside the two descriptions.

        Raises:
            SystemExit: Where no open milestone of that name has a due
                        date, as once the rollover has run, before anything
                        is sent.
        """
        line     = Published.latest().tag.rpartition(".")[0]
        released = next(
            (
                milestone
                for milestone in GhCall.listing("milestones").entries(
                    Milestone.model_validate
                )
                if milestone.title == line and milestone.due_on
            ),
            None
        )
        if released is None:
            raise SystemExit(
                f"No open milestone named {line} has a due date, so mise run gha:roll "
                "sent nothing."
            )

        items = GhCall.listing("issues?state=open").entries(itemgetter("number"))
        return cls(
            closing  = closing,
            items    = items,
            opening  = opening,
            released = released
        )


@app.default
def main(
    *,
    closing : Annotated[
        Path,
        Parameter(
            help = "The file holding the released milestone's closing description."
        )
    ],
    opening : Annotated[
        Path,
        Parameter(
            help = "The file holding the next milestone's opening description."
        )
    ],
    dry_run : Annotated[
        bool,
        Parameter(help="Print the changes the rollover sends, and send none of them.")
    ] = False
):
    """
    Prints each change the rollover sends, then sends them unless
    `--dry-run` is given.
    """
    rollover = Rollover.read(Description.read(closing), Description.read(opening))
    print(rollover.plan)
    if not dry_run:
        rollover.apply()


if __name__ == "__main__":

    app()
