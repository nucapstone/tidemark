#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Fetch and pack every source, then replace the tars that changed?"
# MISE description = "Fetch and pack every source onto the week's draft release"
"""
Puts the week's data and site on the draft release of the open milestone,
as the `gha:attach` task, on the repository `gh` resolves, from a checkout
holding nothing uncommitted at the commit `main` heads. `Attachment` reads
the draft through `Shipment`, as `gha:roll` reads it, runs the fetch each
`Pack` names, as `Pack.fetches` lists them for `tidemark update` as well,
`mise run data:pack`, `mise run data:excerpt -- --check`, and the check of
each record of tables `Rebuild` names, and reads the draft again, keeping
each file of a tar it carries whole with the digest of the file the pack
holds and replacing every other, beside `NOTICE.md` and the site the `🌊
Pages` workflow built from that commit as `site.tar`, which it refuses while
the site holds a source whose terms `docs/licenses.toml` does not list.
`gha:roll` runs it before it publishes, and a run between releases refreshes
the draft's files alone. `Kept` records under `.cache/roll/` each step that
finished at the commit on the UTC day, so a rerun from the same commit on
the same day skips each step whose inputs finished as they did then, and
`--refresh` runs every step again.
"""

from collections.abc import Iterable
from cyclopts        import App, Parameter
from datetime        import UTC, date, datetime
from pathlib         import Path
from pydantic        import AwareDatetime, BaseModel, Field, ValidationError
from roll            import Refreshing, Shipment
from shlex           import split
from subprocess      import check_output, run
from task_io         import GhCall, ListedRelease
from tempfile        import TemporaryDirectory
from typing          import Self

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Pack, Rebuild, Release
from tidemark.sources.storage.store    import Store

app = App(
    default_parameter = Parameter(negative=()),
    name              = "gha:attach",
    version_flags     = ()
)


class Attachment(BaseModel, extra="forbid", frozen=True):
    """
    The draft release of the open milestone of the lowest version, which the
    week's data go on, beside the commit `main` heads, whose site goes on it
    too, and whether each fetch asks its source for every file again.
    """

    draft   : ListedRelease
    head    : str
    refresh : bool = False

    def apply(self):
        """
        Runs each step `Kept` does not hold as current, as `Kept.ran` runs
        it, each command `Pack.fetches` lists, under `refresh` where it
        is set, the catalog's check among them, then `mise run data:pack`,
        then `mise run data:excerpt -- --check` and the check of each
        record `Rebuild` names, `mise run data:schedule -- --check`,
        `mise run data:compare -- --check`, and `mise run data:measure --
        --check`, which rebuild the example passes, the shipped schedule,
        the comparison, and the findings from exactly the parts `parts.json`
        records against the store just packed, then reads the draft again,
        replaces its `site.tar` with the site the `🌊 Pages` workflow
        built from `head`, as `site` and `replace` set out, replaces its
        `NOTICE.md` where it carries another than the pack's, and compares
        each tar's files on the draft with the files the pack holds, as
        `Shipment.compared` reads them. For each tar, it then:

        1. Prints a line for each file it keeps
        2. Deletes every file of the tar the draft carries that it does not
           keep, as `Pack.matching` picks them out, printing a line for each
        3. Uploads every file the pack holds that the draft lacks, printing
           a line for the upload

        So a piece past a count that shrank never survives, and every piece
        left in place is the pack's own.

        Raises:
            SystemExit: Where a fetch, the pack, or a check fails, naming
                        each that failed beside `tidemark update` where
                        a check of a record `Rebuild` names failed, the
                        release is published while the data are packed, or
                        no run of `🌊 Pages` built `head`, before the draft
                        changes.
        """
        version = self.draft.tag_name
        checks  = [record.check for record in Rebuild]
        fetches = Pack.fetches(refresh=self.refresh)
        kept    = Kept(commit=self.head) if self.refresh else Kept.read(self.head)
        failed  = [command for command in fetches if not kept.ran(command)]

        # The pack reads each fetch and each check reads the pack.
        failed = failed or next(
            (
                [command]
                for command, reads in (
                    ("mise run data:pack", fetches),
                    *(
                        (check, ["mise run data:pack"])
                        for check in ("mise run data:excerpt -- --check", *checks)
                    )
                )
                if not kept.ran(command, reads)
            ),
            []
        )

        if failed:
            raise SystemExit(
                f"{' and '.join(failed)} failed, so mise run gha:attach changed no "
                f"file on {version}."
                + (
                    " Run tidemark update to rebuild each table that differs, merge "
                    "what it changed, and roll again from main's new head."
                    if set(failed) & set(checks)
                    else ""
                )
            )

        if (shipment := Shipment.read("gha:attach")).draft is None:
            raise SystemExit(
                f"{version} was published while the data were packed, so mise run "
                "gha:attach changed no tar on it."
            )

        with TemporaryDirectory(prefix="tidemark-site.") as landing:
            self.replace(self.site(Path(landing)), shipment)

        packs = Store().packs

        if not shipment.noticed:
            self.replace(packs / Release.notice, shipment)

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
            SystemExit: Where the site holds a source whose terms
                        `docs/licenses.toml` does not list, the checkout
                        holds an uncommitted change, its `HEAD` is another
                        commit than `main`'s head, or the release of the
                        open milestone of the lowest version is published
                        or missing, as `Shipment.read` sets out, before
                        anything is fetched or sent.
        """
        if refused := Licensing.shipped().refused(Release.site):
            raise SystemExit(
                f"{Release.site} holds {', '.join(refused)}, whose terms "
                f"{Licensing.file} does not list, so mise run gha:attach fetched "
                "and sent nothing."
            )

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

        return cls(draft=shipment.draft, head=head, refresh=refresh)

    def replace(self, path: Path, shipment: Shipment):
        """
        Deletes the file named as `path` the draft `shipment` reads carries,
        where it carries one, and uploads `path` in its place, printing a
        line for each.
        """
        version = self.draft.tag_name

        if path.name in shipment.carried:
            GhCall.of("release", "delete-asset", version, path.name, "--yes").call()
            print(f"deleted {path.name} from {version}", flush=True)

        GhCall.of("release", "upload", version, str(path)).call()
        print(f"attached {path.name} to {version}", flush=True)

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


class Finished(BaseModel, extra="forbid", frozen=True):
    """
    The instant one step of the data step finished, beside the instant each
    step it read had finished then.
    """

    at   : AwareDatetime
    read : dict[str, AwareDatetime] = {}


class Kept(BaseModel, extra="forbid"):
    """
    Each step of the data step a run finished from `commit` on
    the UTC `day`, under its command, as `Store.cache` keeps it in
    `.cache/roll/steps.json` once each step finishes, so a run after a
    failure or a stopped machine starts at the step that failed. A step is
    kept while the commit and the UTC day are the same and each step it read
    finished when it did then, so a step that runs again runs every step
    reading it again too, and a run on a later day fetches again.
    """

    commit   : str
    day      : date = Field(default_factory=lambda: datetime.now(UTC).date())
    finished : dict[str, Finished] = {}

    @property
    def path(self) -> Path:
        """
        Locates the file the record is kept in.
        """
        return Store.cache("roll") / "steps.json"

    def current(self, command: str, reads: Iterable[str]) -> bool:
        """
        Reads whether `command` finished from `commit`, and each of `reads`
        finished when it had then.
        """
        done = self.finished.get(command)

        return done is not None and done.read == {
            read: getattr(self.finished.get(read), "at", None) for read in reads
        }

    def ran(self, command: str, reads: Iterable[str] = ()) -> bool:
        """
        Runs `command` unless it is `current` beside `reads`, printing a
        line naming it as kept where it is, and records it as finished,
        writing the record, where it exits 0.

        Returns:
            Whether the step is kept or exited 0.
        """
        reads = list(reads)

        if self.current(command, reads):
            print(f"kept {command}, which finished from {self.commit}", flush=True)
            return True

        if run(split(command)).returncode:
            return False

        self.finished[command] = Finished(
            at   = datetime.now(UTC),
            read = {read: self.finished[read].at for read in reads}
        )
        self.path.parent.mkdir(exist_ok=True, parents=True)
        self.path.write_text(self.model_dump_json(indent=2), encoding="utf-8")
        return True

    @classmethod
    def read(cls, commit: str) -> Self:
        """
        Reads the record kept from `commit` on the current UTC day, or an
        empty one where none is kept, the one kept is from another commit or
        an earlier day, or it reads in another shape.
        """
        empty = cls(commit=commit)

        try:
            kept = cls.model_validate_json(empty.path.read_bytes())
        except FileNotFoundError, ValidationError:
            return empty

        return kept if (kept.commit, kept.day) == (commit, empty.day) else empty


@app.default
def main(*, refresh: Refreshing = False):
    """
    Fetches and packs every source, then replaces the draft's tars and its
    site.
    """
    Attachment.read(refresh=refresh).apply()


if __name__ == "__main__":

    app()
