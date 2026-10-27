#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Fetch and pack every source, then replace the draft's tars?"
# MISE description = "Fetch and pack every source onto the week's draft release"
"""
Puts the week's data and site on the draft release of the open milestone,
as the `gha:attach` task, on the repository `gh` resolves, from a checkout
holding nothing uncommitted at the commit `main` heads. `Attachment` reads
the draft through `Shipment`, as `gha:roll` reads it, runs the fetch each
`Pack` names, `mise run data:pack`, and `mise run data:schedule -- --check`,
and replaces every file of each tar on the draft with the files the pack
wrote, beside the site the `🌊 Pages` workflow built from that commit
as `site.tar`. `gha:roll` runs it before it publishes, and a run between
releases refreshes the draft's files alone.
"""

from pathlib    import Path
from pydantic   import BaseModel
from roll       import Shipment
from shlex      import split
from subprocess import check_output, run
from task_io    import GhCall, ListedRelease
from tempfile   import TemporaryDirectory
from typing     import Self

from tidemark.storage.releases import Pack, Release
from tidemark.storage.store    import Store


class Attachment(BaseModel, extra="forbid", frozen=True):
    """
    The draft release of the open milestone of the lowest version, which the
    week's data go on.
    """

    draft : ListedRelease
    head  : str

    def apply(self):
        """
        Runs each command `Pack.fetch` names once, in the order of the
        packs, then `mise run data:pack`, then `mise run data:schedule --
        --check`, which rebuilds the shipped schedule from exactly the parts
        `parts.json` records against the store just packed, then downloads
        the site the `🌊 Pages` workflow built from `head`, through `site`.
        It then deletes every file of each tar the draft carries, as
        `Pack.matching` picks them out, before uploading the files the pack
        wrote for it, so a piece left by an earlier upload never survives
        beside the new set, and replaces `site.tar` the same way. It prints
        a line for each file it deletes and for each file it uploads.

        Raises:
            SystemExit: Where a fetch, the pack, or the check fails, naming
                        each that failed, or no run of `🌊 Pages` built
                        `head`, before the draft changes.
        """
        version = self.draft.tag_name
        failed  = [
            command
            for command in dict.fromkeys(pack.fetch for pack in Pack)
            if run(split(command)).returncode
        ]

        # The pack runs only once every fetch passed, and the check once it passed.
        failed = failed or next(
            (
                [command]
                for command in (
                    "mise run data:pack", "mise run data:schedule -- --check"
                )
                if run(split(command)).returncode
            ),
            []
        )

        if failed:
            raise SystemExit(
                f"{' and '.join(failed)} failed, so mise run gha:attach changed no "
                f"file on {version}."
            )

        with TemporaryDirectory(prefix="tidemark-site.") as landing:
            self.replace(self.site(Path(landing)), version)

        packed = {path.name: path for path in Store().packs.iterdir()}

        # Each line is flushed so a pipe holds it in order beside what `gh` prints.
        for pack in Pack:
            for name in pack.matching(self.draft.attached):
                GhCall.of("release", "delete-asset", version, name, "--yes").call()
                print(f"deleted {name} from {version}", flush=True)

            files = pack.pieces(packed)
            GhCall.of(
                "release",
                "upload",
                version,
                *(str(packed[name]) for name in files)
            ).call()
            print(f"attached {', '.join(files)} to {version}", flush=True)

    @classmethod
    def read(cls) -> Self:
        """
        Reads the draft through `Shipment`, once the checkout holds nothing
        uncommitted and its `HEAD` is the commit `main` heads after a fetch.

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

        return cls(draft=shipment.draft, head=head)

    def replace(self, site: Path, version: str):
        """
        Deletes the `site.tar` the draft carries, where it carries one, and
        uploads `site` in its place, printing a line for each.
        """
        if Release.site in self.draft.attached:
            GhCall.of("release", "delete-asset", version, Release.site, "--yes").call()
            print(f"deleted {Release.site} from {version}", flush=True)

        GhCall.of("release", "upload", version, str(site)).call()
        print(f"attached {Release.site} to {version}", flush=True)

    def site(self, landing: Path) -> Path:
        """
        Downloads the `github-pages` artifact of the newest successful run
        of `🌊 Pages` on `head` into `landing`, the site that run deployed,
        which `actions/upload-pages-artifact` packs as `artifact.tar`, and
        names that file `site.tar`.

        Returns:
            The file, under `landing`.

        Raises:
            SystemExit: Where no run of `🌊 Pages` on `head` succeeded or
                        its artifact has expired, before the draft changes.
        """
        runs = GhCall.of(
            "run",
            "list",
            "--commit",
            self.head,
            "--json",
            "databaseId",
            "--jq",
            ".[].databaseId",
            "--status",
            "success",
            "--workflow",
            "pages.yml"
        ).output().split()

        if not runs or GhCall.of(
            "run",
            "download",
            runs[0],
            "--dir",
            str(landing),
            "--name",
            "github-pages"
        ).attempt().returncode:
            raise SystemExit(
                f"No run of 🌊 Pages on {self.head} kept its site, so mise run "
                f"gha:attach changed no file on {self.draft.tag_name}. Run 🌊 Pages on "
                "main under Actions, then run it again."
            )

        return (landing / "artifact.tar").rename(landing / Release.site)


if __name__ == "__main__":

    Attachment.read().apply()
