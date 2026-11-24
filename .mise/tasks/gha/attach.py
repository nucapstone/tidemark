#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Put the pinned files and the site on the draft release?"
# MISE description = "Put the pinned files and the site on the draft release"
"""
Puts the release's files and its site on the draft release of the open
milestone, as the `gha:attach` task, on the repository `gh` resolves.
`Attachment` reads the draft through `Shipment`, as `gha:roll` reads it,
and the `Packs` record the commit `main` heads holds in `packs.json`,
then deletes each file of a tar the draft carries that the record does
not pin to the draft and uploads, through `Upload`, each file it pins
that no earlier release carries and the draft lacks under its digest, from
`.cache/releases/`, where `tidemark pack` keeps each under its SHA-256,
leaving each file an earlier release carries to that release, beside the
site the `🌊 Pages` workflow built from that commit as `site.tar`, which
it refuses while the site holds a source whose terms `licenses.toml` does
not list. It fetches, packs, and checks nothing. `gha:roll` runs it before
it publishes, and a run between releases puts `main`'s files on the draft
alone.
"""

from collections.abc    import Iterable
from concurrent.futures import ThreadPoolExecutor
from cyclopts           import App, Parameter
from pathlib            import Path
from pydantic           import BaseModel
from roll               import Shipment
from subprocess         import CalledProcessError
from sys                import stderr
from task_io            import GhCall
from tempfile           import TemporaryDirectory
from tenacity           import Retrying, retry_if_exception_type, stop_after_attempt
from typing             import ClassVar, Self

from tidemark.site.citations.licenses    import Licensing
from tidemark.sources.services.pacing    import Pace
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Packs, Pin, Release
from tidemark.sources.storage.store      import Fingerprint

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
        that no earlier release carries, as `Packs.uploaded` picks them out,
        deletes each file of a tar the draft carries that those do not name,
        as `Packs.stale` names them, then uploads through `Upload` each of
        those the draft lacks under its digest, as `Packs.differing` names
        them, linked under its own name out of `.cache/releases/`, beside
        the site `site` downloads, printing a line for each file it deletes
        and one for the upload.

        Raises:
            SystemExit: Where `.cache/releases/` lacks a pinned file
                        the draft lacks, naming each, or no run of `🌊
                        Pages` on `head` kept its site, before the draft
                        changes, or where a retry finds the draft gone, as
                        `Upload.lacking` reads it.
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
            site  = self.site(Path(landing))
            files = {name: self.packs.assets[name] for name in differing} | {
                site.name: Pin(
                    digest = f"sha256:{Fingerprint.digest(site)}",
                    size   = site.stat().st_size
                )
            }

            # Each line is flushed so a pipe holds it in order beside what `gh` prints.
            for name in self.packs.stale(carried):
                GhCall.of("release", "delete-asset", self.version, name, "--yes").call()
                print(f"deleted {name} from {self.version}", flush=True)

            for name in differing:
                Path(landing, name).hardlink_to(self.packs.assets[name].kept)

            Upload(
                landing = Path(landing),
                packs   = self.packs.model_copy(update={"assets": frozendict(files)}),
                version = self.version
            ).send()
            print(f"attached {', '.join(files)} to {self.version}", flush=True)

    @classmethod
    def read(cls) -> Self:
        """
        Reads the draft through `Shipment` and the `packs.json` the commit
        `main` heads after a fetch holds.

        Raises:
            SystemExit: Where the site holds a source whose terms
                        `licenses.toml` does not list, the release of the
                        open milestone of the lowest version is published
                        or missing, as `Shipment.read` sets out, or `main`'s
                        head holds no `packs.json`, before anything is sent.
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


class Upload(BaseModel, extra="forbid", frozen=True):
    """
    The files one run puts on the draft tagged `version`, the site's among
    them, which `landing` holds under their own names and `packs` pins.
    """

    patience: ClassVar[Retrying] = Retrying(
        reraise = True,
        retry   = retry_if_exception_type((CalledProcessError, Unseeded)),
        stop    = stop_after_attempt(10),
        wait    = Pace.backoff
    )
    """
    The attempts an upload takes, as many as `Fetched.answered` gives a
    refused request, under the jittered backoff each host's `Pace` draws.
    """

    processes: ClassVar[int] = 4
    """
    The `gh release upload` processes running at once. Over 57 files and
    1.01 GB of the 1.4.0 tars in three interleaved runs per count, one
    process sent 6.6 to 7.0 MB/s over HTTP/1.1 and four 15.8 to 16.2 MB/s,
    while eight gave no steady gain (12.3 to 18.2 MB/s), at equal CPU time
    and with no 4xx or 5xx status and no secondary rate limit from GitHub.
    """

    landing : Path
    packs   : Packs
    version : str

    def lacking(self) -> list[str]:
        """
        Reads the draft again through `Shipment` and names each file it
        lacks whole under its digest, as `Packs.differing` names them.

        Raises:
            SystemExit: Where the draft is no longer the release of the
                        open milestone of the lowest version, such as one
                        published or deleted meanwhile.
        """
        shipment = Shipment.read("gha:attach")
        if shipment.draft is None or shipment.draft.tag_name != self.version:
            raise SystemExit(
                f"{self.version} is no longer the draft of the open milestone of the "
                "lowest version, so mise run gha:attach sent no more files to it."
            )

        return self.packs.differing(shipment.carried)

    def send(self):
        """
        Uploads every file through one `gh release upload --clobber` for
        each share `shares` makes, all running at once, and writes what each
        printed to standard error. Where one fails, or the draft cannot be
        read again, the upload runs again, as `patience` sets out, with the
        files `lacking` names.

        Raises:
            CalledProcessError: Where a process, or the read of the
                                releases, still fails on the last attempt.
            SystemExit: As `lacking` sets out.
            Unseeded: Where the read of the milestones still fails on the
                      last attempt.
        """
        for attempt in self.patience:
            with attempt, ThreadPoolExecutor(self.processes) as pool:
                first = attempt.retry_state.attempt_number == 1
                sent  = list(
                    pool.map(
                        GhCall.attempt,
                        (
                            GhCall.of(
                                "release",
                                "upload",
                                self.version,
                                "--clobber",
                                *(str(self.landing / name) for name in share)
                            )
                            for share in self.shares(
                                self.packs.assets if first else self.lacking()
                            )
                        )
                    )
                )

                for process in sent:
                    print(process.stderr, end="", file=stderr, flush=True)
                for process in sent:
                    process.check_returncode()

    def shares(self, names: Iterable[str]) -> list[list[str]]:
        """
        Splits `names` across as many shares as `processes`, taking the
        largest file first and adding each to the share of the fewest bytes,
        leaving out a share no file lands in.
        """
        pins   = self.packs.assets
        shares = [[] for _ in range(self.processes)]

        for name in sorted(names, key=lambda name: pins[name].size, reverse=True):
            min(
                shares,
                key = lambda share: sum(pins[held].size for held in share)
            ).append(name)

        return list(filter(None, shares))


@app.default
def main():
    """
    Puts the files the `packs.json` on `main`'s head pins and its site on
    the draft release.
    """
    Attachment.read().apply()


if __name__ == "__main__":

    app()
