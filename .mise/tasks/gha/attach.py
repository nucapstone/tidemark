#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Put the pinned files and the site on the draft release?"
# MISE description = "Put the pinned files and the site on the draft release"
"""
Puts the release's files and its site on the draft release of the open
milestone, as the `gha:attach` task, on the repository `gh` resolves.
`Attachment` reads the draft through `Shipment`, as `gha:roll` reads it,
and the `Packs` record the commit `main` heads holds in `packs.json`, then
deletes each file of a tar the draft carries that the record does not pin
to the draft and uploads, in one `gh release upload --clobber`, each file it
pins that no earlier release carries and the draft lacks under its digest,
from `.cache/releases/`, where `tidemark pack` keeps each under its SHA-256,
leaving each file an earlier release carries to that release, beside the
site the `🌊 Pages` workflow built from that commit as `site.tar`, which it
refuses while the site holds a source whose terms `docs/licenses.toml` does
not list. It fetches, packs, and checks nothing. `gha:roll` runs it before
it publishes, and a run between releases puts `main`'s files on the draft
alone.
"""

from cyclopts import App, Parameter
from pathlib  import Path
from pydantic import BaseModel
from roll     import Shipment
from task_io  import GhCall
from tempfile import TemporaryDirectory
from typing   import Self

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Packs, Release

app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:attach",
    version_flags     = ()
)


class Attachment(BaseModel, extra="forbid", frozen=True):
    """
    The draft release of the open milestone of the lowest version, which the
    release's files go on, beside the commit `main` heads, whose site goes
    on it too, and the files the `packs.json` there pins.
    """

    head     : str
    packs    : Packs
    shipment : Shipment

    @property
    def version(self) -> str:
        """
        Names the draft by its tag.
        """
        return self.shipment.draft.tag_name

    def apply(self):
        """
        Compares the files the draft carries with the files `packs` pins
        that no earlier release carries, as `Packs.uploaded` picks them
        out, deletes each file of a tar the draft carries that those do
        not name, as `Packs.stale` names them, then uploads in one call,
        under `--clobber`, each of those the draft lacks under its digest,
        as `Packs.differing` names them, linked under its own name out of
        `.cache/releases/`, beside the site `site` downloads, printing a
        line for each file it deletes and one for the upload.

        Raises:
            SystemExit: Where `.cache/releases/` lacks a pinned file the
                        draft lacks, naming each, or no run of `🌊 Pages` on
                        `head` kept its site, before the draft changes.
        """
        carried   = self.shipment.carried
        differing = self.packs.differing(carried)

        if missing := self.packs.missing(differing):
            raise SystemExit(
                f".cache/releases/ lacks {', '.join(missing)}, which packs.json on "
                f"{self.head} pins, so mise run gha:attach changed no file on "
                f"{self.version}. Run mise run data:pack from a checkout of "
                f"{self.head} on the machine holding the data it was packed from, "
                "then run it again."
            )

        cache = Release.cache()
        cache.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=cache, prefix=".attach-") as landing:
            attached = [*differing, self.site(Path(landing)).name]

            # Each line is flushed so a pipe holds it in order beside what `gh` prints.
            for name in self.packs.stale(carried):
                GhCall.of("release", "delete-asset", self.version, name, "--yes").call()
                print(f"deleted {name} from {self.version}", flush=True)

            for name in differing:
                Path(landing, name).hardlink_to(self.packs.assets[name].kept)

            GhCall.of(
                "release",
                "upload",
                self.version,
                "--clobber",
                *(str(Path(landing, name)) for name in attached)
            ).call()
            print(f"attached {', '.join(attached)} to {self.version}", flush=True)

    @classmethod
    def read(cls) -> Self:
        """
        Reads the draft through `Shipment` and the `packs.json` the commit
        `main` heads after a fetch holds.

        Raises:
            SystemExit: Where the site holds a source whose terms
                        `docs/licenses.toml` does not list, the release
                        of the open milestone of the lowest version is
                        published or missing, as `Shipment.read` sets out,
                        or `main`'s head holds no `packs.json`, before
                        anything is sent.
        """
        if refused := Licensing.shipped().refused(Release.site):
            raise SystemExit(
                f"{Release.site} holds {', '.join(refused)}, whose terms "
                f"{Licensing.file} does not list, so mise run gha:attach sent nothing."
            )

        shipment = Shipment.read("gha:attach")
        if shipment.draft is None:
            raise SystemExit(
                f"{shipment.released.version} is published, so mise run gha:attach "
                "sent nothing."
            )

        if (packs := Packs.at(head := Shipment.head())) is None:
            raise SystemExit(
                f"{head} pins no release files in packs.json, so mise run gha:attach "
                "sent nothing. Run mise run data:pack, then merge the packs.json it "
                "writes."
            )

        return cls(head=head, packs=packs, shipment=shipment)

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
                f"gha:attach changed no file on {self.version}. Run 🌊 Pages on main "
                "under Actions, then run it again."
            )

        return (landing / "artifact.tar").rename(landing / Release.site)


@app.default
def main():
    """
    Puts the files the `packs.json` on `main`'s head pins and its site on
    the draft release.
    """
    Attachment.read().apply()


if __name__ == "__main__":

    app()
