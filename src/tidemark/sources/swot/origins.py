"""
Holds `Origins`, the record of what each table the package ships was built
from and the release each command rebuilt it for, meaning the SWOT parts
`tidemark schedule` and `tidemark excerpt` read, the SWOT parts and the
readings of each gauge's series `tidemark compare` and `tidemark measure`
read beside the rate of each GNSS station they took the land's motion from,
and the service answers `tidemark catalog` recorded, which each writes as
`parts.json` in the manifests folder and reads back under `--check`, so a
rebuild reads exactly what the shipped tables were built from, and never
records a release already published.
"""

from collections.abc     import Iterable, Mapping
from importlib.metadata  import version
from importlib.resources import files
from json                import dumps
from pathlib             import Path
from pydantic            import BaseModel, ValidationError
from typing              import ClassVar, Literal, Self, get_args

from tidemark.analysis.geodesy.motion    import MidasTable, Velocity
from tidemark.site.docs.outputs          import Document
from tidemark.site.identity.terminal     import Failure, Notice, Screen, documented, relative
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.responses   import Responses
from tidemark.sources.gauges.series      import GaugeSeries, Series
from tidemark.sources.services.tapes     import Tape
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Milestone, Release
from tidemark.sources.storage.shipped    import Shipped
from tidemark.sources.storage.store      import Fingerprint, Source, Store
from tidemark.sources.swot.schemas       import Parts

type Command = Literal["catalog", "compare", "excerpt", "measure", "schedule"]


class Origins(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What each command writing a table the package ships read, under the
    command's name, each a `Fingerprint` of what it read in one directory,
    filed under that directory's path below the `root` of the command, such
    as `l2/expert`, beside the release each command rebuilt them for.
    """

    sources: ClassVar[frozendict[str, tuple[Source, ...]]] = frozendict(
        catalog  = (Source.GAUGES,),
        compare  = (Source.SWOT, Source.GAUGES, Source.GNSS),
        excerpt  = (Source.SWOT,),
        measure  = (Source.SWOT, Source.GAUGES, Source.GNSS),
        schedule = (Source.SWOT,)
    )
    """
    The sources whose directories under `data/` hold what each command
    reads.
    """

    catalog: frozendict[str, Fingerprint] = frozendict()
    """
    The service answers `tidemark catalog` last recorded, with the index
    filing them, as `Responses` keeps them under `data/gauges/`.
    """

    compare: frozendict[str, Fingerprint] = frozendict()
    """
    The SWOT parts `tidemark compare` read the samples and the nadir tracks
    of, and the readings of each gauge's series it paired them with, pinned
    as `Series.pinned` reads them, each directory filed below `data/`
    itself, such as `swot/l2/expert` or `gauges/8413320`.
    """

    excerpt: frozendict[str, Fingerprint] = frozendict()
    """
    The parts `tidemark excerpt` copied the example out of, meaning the
    Level 2 Unsmoothed part of each pass beside the Expert part it takes its
    corrections from.
    """

    measure: frozendict[str, Fingerprint] = frozendict()
    """
    The SWOT parts `tidemark measure` read the samples of, and the readings
    of each gauge's series it paired them with, each directory filed below
    `data/` itself, as `compare` files them.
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

    velocities: frozendict[Command, frozendict[str, Velocity]] = frozendict()
    """
    The velocity of each GNSS station a command took the land's motion from,
    as `MidasTable.measured` records it, filed under the command's name, so
    a check reads those in place of the ones a later fetch of NGL's table
    holds.
    """

    def among(self, command: Command, parts: Parts) -> list[Path] | None:
        """
        Lists each part `parts` holds that `command` recorded reading, in
        the order `parts` lists them.

        Returns:
            The paths, or `None` where the record holds nothing for the
            directory `parts` keeps its parts in.
        """
        named = self.named(command, parts)

        return None if named is None else [
            path for path in parts.passes if path.name in named
        ]

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `parts.json` the package ships in its manifests folder,
        resolving it through the installed package.
        """
        return files("tidemark.sources.swot") / "manifests" / "parts.json"

    def failures(self, *commands: Command) -> list[Failure]:
        """
        Writes a failure line for each part a command of `commands`, or any
        command where it names none, recorded that the store lacks or holds
        under another SHA-256, and each gauge whose recorded readings the
        store lacks or holds otherwise, as `lacking` finds them, each naming
        the fetch that seeds or fetches a lost part again, then the command
        rerun without `--check`, which records a part or a reading its
        source revised, or for `tidemark catalog` naming that rebuild alone.
        """
        return [
            self.restoring(command, path, problem)
            for command in commands or get_args(Command.__value__)
            for path, problem in self.lacking(command).items()
        ]

    @classmethod
    def folder(cls, command: Command, parts: Parts | Responses | Series) -> str:
        """
        Names the directory `parts` keeps what `command` read in below the
        `root` of `command`, such as `l2/expert`, which the record files
        what that directory holds under.
        """
        return parts.directory.relative_to(cls.root(command)).as_posix()

    def gnss(self, command: Command) -> MidasTable:
        """
        Names NGL's table as `command` reads it, through the velocities it
        recorded where it recorded any, or else as `data/gnss/` holds it.
        """
        return MidasTable(velocities=self.velocities.get(command))

    def kept(
        self,
        command    : Command,
        read       : Mapping[Parts | Responses | Series, Iterable[Path]],
        velocities : Mapping[str, Velocity] | None = None
    ) -> Self:
        """
        Records what `command` read in place of what it recorded before,
        as the record of each directory `read` names beside the files read
        there, the directory's `manifest.json` included, which for a gauge's
        series holds the readings `Series.pinned` pins in place of the files
        holding them, `velocities` in place of the velocities it recorded
        before, or none where `velocities` is none, and the version of the
        package in place of the release `command` recorded before, leaving
        every other command's as it stands.
        """
        return self.model_copy(
            update = {
                command      : frozendict(
                    {
                        self.folder(command, parts): (
                            Fingerprint.read(
                                parts.directory,
                                [Store.manifest(parts.directory)]
                            ).model_copy(update={"readings": parts.pinned})
                            if isinstance(parts, Series)
                            else Fingerprint.read(
                                parts.directory,
                                [Store.manifest(parts.directory), *paths]
                            )
                        )
                        for parts, paths in read.items()
                    }
                ),
                "releases"   : self.releases | {command: version("tidemark")},
                "velocities" : frozendict(
                    {
                        name: recorded
                        for name, recorded in self.velocities.items()
                        if name != command
                    }
                    | ({command: frozendict(velocities)} if velocities else {})
                )
            }
        )

    def lacking(self, command: Command) -> dict[Path, str]:
        """
        Compares each part `command` recorded with the part of that name
        the store holds now, hashing each one the store holds, the readings
        of each gauge's series it recorded with the ones `series` reads up
        to the newest of them, and, where it recorded any velocities, the
        gauges they name with every gauge the catalog names.

        Returns:
            Each part the store lacks or holds under another SHA-256 than
            the recorded one, and each gauge's directory the store lacks or
            holding other readings up to the newest recorded, as its path
            under the `root` of `command`, and the record itself where its
            velocities leave a gauge out, each beside what is wrong with it,
            and nothing where every part, reading, and gauge is as recorded.
        """
        root     = self.root(command)
        recorded = getattr(self, command)
        pinned   = {
            self.folder(command, each): each.pinned for each in self.series(command)
        }
        velocities = self.velocities.get(command, {})
        missing    = sorted(
            set(Catalog.shipped().stations[KEY])
            - {gauge for each in velocities.values() for gauge in each.gauges}
        ) if velocities else []

        return {
            path: "differs from the part recorded" if path.is_file() else "is missing"
            for folder, kept in recorded.items()
            for name, digest in kept.digests.items()
            if not (path := root / folder / name).is_file()
            or Fingerprint.digest(path) != digest
        } | {
            root / folder: (
                f"holds other readings up to {kept.readings.through:%Y-%m-%d %H:%M:%S} "
                "UTC than the ones recorded"
                if (root / folder).is_dir() else "is missing"
            )
            for folder, kept in recorded.items()
            if kept.readings and pinned.get(folder) != kept.readings
        } | (
            {self.destination(): f"records no GNSS station for {', '.join(missing)}"}
            if missing else {}
        )

    def named(self, command: Command, parts: Parts) -> frozenset[str] | None:
        """
        Names each part `command` recorded reading in the directory `parts`
        keeps its parts in.

        Returns:
            The part names, or `None` where the record holds nothing for
            that directory, as before the command first records what it read.
        """
        recorded = getattr(self, command).get(self.folder(command, parts))

        return None if recorded is None else frozenset(recorded.digests)

    def names(self, command: Command, fetches: Iterable[Parts]) -> set[str]:
        """
        Names each part `command` recorded reading across the directories
        `fetches` keep their parts in.
        """
        return {name for fetch in fetches for name in self.named(command, fetch) or ()}

    def parts(self, command: str) -> Mapping[str, Fingerprint]:
        """
        Reads the SWOT parts the command named `command` recorded, under
        each directory holding them below `data/swot/`, such as `l2/expert`,
        and none for any command reading no part.
        """
        if command not in self.sources:
            return {}

        root = self.root(command)
        swot = Store().directory(Source.SWOT)

        return {
            (root / folder).relative_to(swot).as_posix(): recorded
            for folder, recorded in getattr(self, command).items()
            if (root / folder).is_relative_to(swot)
        }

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

    def responses(self, command: str) -> int:
        """
        Counts the service answers the command named `command` recorded,
        leaving out the index filing them, none for a command reading
        anything beside the answers it records.
        """
        return sum(
            name != Tape.index
            for recorded in (
                getattr(self, command) if self.sources.get(
                    command
                ) == (Source.GAUGES,) else {}
            ).values()
            for name in recorded.digests
        )

    @classmethod
    def restoring(cls, command: Command, path: Path, problem: str) -> Failure:
        """
        Writes the failure line for `path`, which `command` recorded, naming
        the rebuild alone where `command` records the service answers it
        reads or `path` is the record itself, and otherwise the fetch that
        seeds or fetches the SWOT part or the gauge's series at `path` again
        before it.
        """
        fetched = (
            "swot" if path.is_relative_to(Store().directory(Source.SWOT)) else "gauges"
        )
        anchor, remedy = (
            (command, f"mise run data:{command}")
            if cls.sources[command] == (Source.GAUGES,) or path == cls.destination()
            else (
                f"fetch-{fetched}",
                f"mise run data:fetch:{fetched}, then mise run data:{command}"
            )
        )

        return Failure(
            item    = relative(path),
            link    = documented(f"reproduce/commands#tidemark-{anchor}"),
            problem = problem,
            remedy  = remedy
        )

    @classmethod
    def root(cls, command: Command) -> Path:
        """
        Locates the directory under `data/` holding what `command` reads, or
        `data/` itself for a command reading under several sources.
        """
        match cls.sources[command]:
            case (source,) : return Store().directory(source)
            case _         : return Store().root

    def series(self, command: Command) -> list[GaugeSeries]:
        """
        Builds the series of each gauge the catalog names that `command`
        recorded, each read up to the newest reading recorded, as
        `Series.through` bounds it, or read whole where the record holds the
        digests of its files in place of its readings, reading no catalog
        where `command` reads no gauges or recorded nothing.
        """
        recorded = getattr(self, command)

        if not recorded or Source.GAUGES not in self.sources[command]:
            return []

        return [
            each.model_copy(
                update = {"through": kept.readings.through if kept.readings else None}
            )
            for each in Catalog.shipped().series()
            if (kept := recorded.get(self.folder(command, each)))
        ]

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
        Reads the record the commit `tag` names holds, wherever that
        commit keeps it, through `Shipped` in the clone `Store.repository`
        resolves, or an empty one where git reads none there, as for a tag
        older than the record or one the clone has not fetched, or reads one
        in another shape than this one.
        """
        try:
            return cls.model_validate_json(
                Shipped(checkout=Store.repository(), ref=tag).read(
                    cls.destination().name
                )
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
