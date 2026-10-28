#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Fetch and pack every source, then replace the tars that changed?"
# MISE description = "Fetch and pack every source onto the week's draft release"
"""
Puts the week's data on the draft release of the open milestone, as the
`gha:attach` task, on the repository `gh` resolves, from a checkout holding
nothing uncommitted at the commit `main` heads. `Attachment` reads the draft
through `Shipment`, as `gha:roll` reads it, runs the fetch each `Pack` names
and then `mise run data:pack`, and reads the draft again, keeping each file
of a tar it carries whole with the digest of the file the pack holds and
replacing every other. `gha:roll` runs it before it publishes, and a run
between releases refreshes the draft's tars alone.
"""

from cyclopts   import App, Parameter
from pydantic   import BaseModel
from roll       import Refreshing, Shipment
from shlex      import split
from subprocess import check_output, run
from task_io    import GhCall, ListedRelease
from typing     import Self

from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store

app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:attach",
    version_flags     = ()
)


class Attachment(BaseModel, extra="forbid", frozen=True):
    """
    The draft release of the open milestone of the lowest version, which the
    week's data go on, beside whether each fetch asks its source for every
    file again.
    """

    draft   : ListedRelease
    refresh : bool = False

    def apply(self):
        """
        Runs each command `Pack.fetch` names once, under `refresh` where it
        is set, in the order of the packs, then `mise run data:pack`, then
        reads the draft again and compares each tar's files on it with the
        files the pack holds, as `Shipment.compared` reads them. For each
        tar, it then:

        1. Prints a line for each file it keeps
        2. Deletes every file of the tar the draft carries that it does not
           keep, as `Pack.matching` picks them out, printing a line for each
        3. Uploads every file the pack holds that the draft lacks, printing
           a line for the upload

        So a piece past a count that shrank never survives, and every piece
        left in place is the pack's own.

        Raises:
            SystemExit: Where a fetch or the pack fails, naming each that
                        failed, or the release is published while the data
                        are packed, before the draft changes.
        """
        version = self.draft.tag_name
        failed  = [
            command
            for command in dict.fromkeys(
                pack.fetch(refresh=self.refresh) for pack in Pack
            )
            if run(split(command)).returncode
        ]

        if failed or run(["mise", "run", "data:pack"]).returncode:
            raise SystemExit(
                f"{' and '.join(failed or ['mise run data:pack'])} failed, so mise run "
                f"gha:attach changed no tar on {version}."
            )

        if (shipment := Shipment.read("gha:attach")).draft is None:
            raise SystemExit(
                f"{version} was published while the data were packed, so mise run "
                "gha:attach changed no tar on it."
            )

        packs = Store().packs

        # Each line is flushed so a pipe holds it in order beside what `gh` prints.
        for compared in shipment.compared.values():
            for name in compared.kept:
                print(f"kept {name} on {version}", flush=True)

            for name in compared.stale:
                GhCall.of("release", "delete-asset", version, name, "--yes").call()
                print(f"deleted {name} from {version}", flush=True)

            if compared.lacking:
                GhCall.of(
                    "release",
                    "upload",
                    version,
                    *(str(packs / name) for name in compared.lacking)
                ).call()
                print(
                    f"attached {', '.join(compared.lacking)} to {version}",
                    flush = True
                )

    @classmethod
    def read(cls, *, refresh: bool = False) -> Self:
        """
        Reads the draft through `Shipment`, once the checkout holds nothing
        uncommitted and its `HEAD` is the commit `main` heads after a fetch,
        beside `refresh`.

        Raises:
            SystemExit: Where the checkout holds an uncommitted change, its
                        `HEAD` is another commit than `main`'s head, or the
                        release of the open milestone of the lowest version
                        is published or missing, as `Shipment.read` sets
                        out, before anything is fetched or sent.
        """
        if check_output(["git", "status", "--porcelain"], text=True):
            raise SystemExit(
                "The checkout holds uncommitted changes, so mise run gha:attach "
                "fetched and sent nothing."
            )

        if (at := check_output(["git", "rev-parse", "HEAD"], text=True).strip()) != (
            head := Shipment.head()
        ):
            raise SystemExit(
                f"The checkout is at {at} rather than main's head {head}, so mise run "
                f"gha:attach fetched and sent nothing. Check out {head}, then run it "
                "again."
            )

        shipment = Shipment.read("gha:attach")
        if shipment.draft is None:
            raise SystemExit(
                f"{shipment.released.version} is published, so mise run gha:attach "
                "sent nothing."
            )

        return cls(draft=shipment.draft, refresh=refresh)


@app.default
def main(*, refresh: Refreshing = False):
    """
    Fetches and packs every source, then replaces the draft's tars.
    """
    Attachment.read(refresh=refresh).apply()


if __name__ == "__main__":

    app()
