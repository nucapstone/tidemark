"""
Holds `Origins`, the record of the SWOT parts each table the package
ships was built from and the release each command rebuilt them for, which
`tidemark schedule` and `tidemark excerpt` write as `parts.json` beside the
tables and read back under `--check`, so a rebuild reads exactly the parts
the shipped tables were built from, and never records a release already
published.
"""

from collections.abc     import Iterable, Mapping
from importlib.metadata  import version
from importlib.resources import files
from json                import dumps
from pathlib             import Path
from pydantic            import BaseModel, ValidationError
from subprocess          import run
from typing              import Literal, Self, get_args

from tidemark.docs.outputs       import Document
from tidemark.identity.terminal  import Failure, Notice, Screen, documented, relative
from tidemark.storage.exceptions import Unseeded
from tidemark.storage.releases   import Milestone, Release
from tidemark.storage.store      import Fingerprint, Source, Store
from tidemark.swot.schemas       import Parts

type Command = Literal["excerpt", "schedule"]


class Origins(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The parts each command writing a table the package ships read, under
    the command's name, each a `Fingerprint` of the parts it read in one
    directory under `data/swot/`, filed under that directory's path below
    `data/swot/`, such as `l2/expert`, beside the release each command
    rebuilt them for.
    """

    excerpt: frozendict[str, Fingerprint] = frozendict()
    """
    The parts `tidemark excerpt` copied the example pass out of, meaning the
    Level 2 Unsmoothed part of the pass beside the Expert part it takes its
    corrections from.
    """

    releases: frozendict[Command, str] = frozendict()
    """
    The version of the package each command last wrote its parts at, filed
    under the command's name, which names the release whose tars carry those
    parts. `lacking` compares the parts alone.
    """

    schedule: frozendict[str, Fingerprint] = frozendict()
    """
    The parts `tidemark schedule` read the nadir tracks of, meaning every
    part of the file the settings name.
    """

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `parts.json` the package ships beside the tables,
        resolving it through the installed package.
        """
        return files("tidemark.swot") / "parts.json"

    def failures(self, *commands: Command) -> list[Failure]:
        """
        Writes a failure line for each part a command of `commands`, or
        any command where it names none, recorded that the store lacks or
        holds under another SHA-256, as `lacking` finds them, each naming
        the fetch that seeds or fetches a lost part again, then the command
        rerun without `--check`, which records a part its source revised.
        """
        return [
            Failure(
                item    = relative(path),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = problem,
                remedy  = f"mise run data:fetch:swot, then mise run data:{command}"
            )
            for command in commands or get_args(Command.__value__)
            for path, problem in self.lacking(command).items()
        ]

    @staticmethod
    def folder(parts: Parts) -> str:
        """
        Names the directory `parts` keeps its parts in below `data/swot/`,
        such as `l2/expert`, which the record files that directory's parts
        under.
        """
        return parts.directory.relative_to(Store().directory(Source.SWOT)).as_posix()

    def kept(self, command: Command, read: Mapping[Parts, Iterable[Path]]) -> Self:
        """
        Records the parts `command` read in place of those it recorded
        before, as the fingerprint of each directory `read` names beside the
        parts read there, the directory's `manifest.json` included, and the
        version of the package in place of the release `command` recorded
        before, leaving every other command's as it stands.
        """
        return self.model_copy(
            update = {
                command    : frozendict(
                    {
                        self.folder(parts): Fingerprint.read(
                            parts.directory,
                            [Store.manifest(parts.directory), *paths]
                        )
                        for parts, paths in read.items()
                    }
                ),
                "releases" : self.releases | {command: version("tidemark")}
            }
        )

    def lacking(self, command: Command) -> dict[Path, str]:
        """
        Compares each part `command` recorded with the part of that name the
        store holds now, hashing each one the store holds.

        Returns:
            Each part the store lacks or holds under another SHA-256 than
            the recorded one, as its path under `data/swot/`, beside what is
            wrong with it, and nothing where the store holds every part as
            recorded.
        """
        root = Store().directory(Source.SWOT)

        return {
            path: "differs from the part recorded" if path.is_file() else "is missing"
            for folder, recorded in getattr(self, command).items()
            for name, digest in recorded.digests.items()
            if not (path := root / folder / name).is_file()
            or Fingerprint.digest(path) != digest
        }

    def named(self, command: Command, parts: Parts) -> frozenset[str] | None:
        """
        Names each part `command` recorded reading in the directory `parts`
        keeps its parts in.

        Returns:
            The part names, or `None` where the record holds nothing for
            that directory, as before the command first records what it read.
        """
        recorded = getattr(self, command).get(self.folder(parts))

        return None if recorded is None else frozenset(recorded.digests)

    def released(self, command: Command, *, check: bool) -> Failure | Notice | None:
        """
        Reads the release `command` would record, the version of the
        package, or under `check` the release it recorded, among the
        releases the repository has published, as `Release.listed` lists
        them, since the tars of a published release carry no part read after
        it.

        Returns:
            A failure line where a rebuild would record a published release,
            naming the release the next open milestone ships, as
            `Milestone.upcoming` reads it, beside the `mise run bump` moving
            the package to it, or naming that milestone alone where `gh`
            cannot list the milestones or none open ships a later release,
            or where `command` recorded a published release whose tag
            records other parts for it, as `tagged` reads that tag, a notice
            where `gh` cannot list the releases, and `None` otherwise.
        """
        current  = version("tidemark")
        named    = self.releases.get(command) if check else current
        recorded = getattr(self, command)

        if named is None:
            return None

        try:
            release = {each.tag: each for each in Release.listed()}.get(named)
        except Unseeded as why:
            return Notice(
                item   = f"release {named}",
                reason = f"is taken as unpublished, since {why}"
            )

        if release is None or (
            check and getattr(self.tagged(release.tag), command) == recorded
        ):
            return None

        problem, remedy = (
            (
                f"records {release.named}, whose tars lack the parts recorded",
                f"mise run data:{command}, so release {current} carries them"
            )
            if check
            else (
                f"would record {release.named}, whose tars lack the parts read now",
                f"{upcoming.bump(current)}, then mise run data:{command}, so release "
                f"{upcoming.version} carries them"
                if (upcoming := Milestone.upcoming(current))
                else f"mise run bump, then mise run data:{command}, so the release "
                "the next open milestone names carries them"
            )
        )

        return Failure(
            item    = relative(self.destination()),
            link    = documented(f"reproduce/commands#tidemark-{command}"),
            problem = problem,
            remedy  = remedy
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the record the package ships, or an empty one where it ships
        none yet.
        """
        path = cls.destination()

        return cls.model_validate_json(path.read_bytes()) if path.is_file() else cls()

    def stopped(self, command: Command, shown: Screen, *, check: bool) -> bool:
        """
        Prints on `shown` the failure lines `failures` writes for `command`
        under `check`, or else the line `released` writes, which a rebuild
        and a check both print before computing anything.

        Returns:
            Whether `command` stops, meaning a failure line was printed.
        """
        if check and (lacking := self.failures(command)):
            shown.errors.print(*lacking)
            return True

        match self.released(command, check=check):
            case Failure() as failure:
                shown.errors.print(failure)
                return True
            case Notice() as notice: shown.noted([notice])

        return False

    @classmethod
    def tagged(cls, tag: str) -> Self:
        """
        Reads the record the commit `tag` names holds, through `git show`
        in the clone `Store.repository` resolves, or an empty one where
        git reads none there, as for a tag older than the record or one the
        clone has not fetched, or reads one in another shape than this one.
        """
        repository = Store.repository()

        try:
            return cls.model_validate_json(
                run(
                    [
                        "git", "-C",
                        repository.as_posix(),
                        "show",
                        f"{tag}:{cls.destination().relative_to(repository).as_posix()}"
                    ],
                    capture_output = True
                ).stdout
            )
        except ValidationError:
            return cls()

    def write(self):
        """
        Writes the record to the `parts.json` the package ships, laid out as
        `docs:render` lays out every JSON file git tracks.
        """
        self.destination().write_text(
            Document.laid(f"{dumps(self.model_dump(mode='json'))}\n"),
            encoding = "utf-8"
        )
