"""
Holds `Origins`, the record of what each table the package ships was built
from, meaning the SWOT parts `tidemark schedule` reads, the SWOT parts
and the readings of each gauge's series `tidemark compare` and `tidemark
measure` read beside the rate of each GNSS station they took the land's
motion from, and the service answers `tidemark catalog` recorded, which
each writes as `parts.json` in the manifests folder and reads back under
`--check`, so a rebuild reads exactly what the shipped tables were built
from. Beside it sit `Share`, the share of a rebuild or of that check
`--only` names, and `Digests`, the SHA-256 of each SWOT part the share
hashing them found.
"""

from collections.abc     import Callable, Collection, Iterable, Mapping
from concurrent.futures  import ThreadPoolExecutor
from enum                import StrEnum, auto
from importlib.resources import files
from json                import dumps
from operator            import attrgetter
from pathlib             import Path
from pydantic            import BaseModel, RootModel, ValidationError
from typing              import ClassVar, Literal, Self, get_args

from tidemark.analysis.geodesy.motion  import MidasTable, Velocity
from tidemark.site.docs.outputs        import Document
from tidemark.site.identity.logs       import pool
from tidemark.site.identity.terminal   import Failure, Screen, documented, relative
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.responses import Responses
from tidemark.sources.gauges.series    import GaugeSeries, Series
from tidemark.sources.services.tapes   import Tape
from tidemark.sources.storage.atomic   import inventory, publication, published
from tidemark.sources.storage.releases import Pack
from tidemark.sources.storage.store    import Fingerprint, Pinned, Source, Store
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Parts, Subset

type Command = Literal["catalog", "compare", "measure", "schedule"]


class Digests(RootModel[frozendict[str, frozendict[str, str]]]):
    """
    The SHA-256 of each SWOT part `tidemark compare` and `tidemark measure`
    last hashed under `--only parts`, in hexadecimal, under the part's name
    and the path of its directory below `data/`, such as `swot/l2/expert`,
    which `--only tables` reads in place of the parts.
    """

    def fingerprint(self, parts: Parts, paths: Iterable[Path]) -> Fingerprint:
        """
        Reads the fingerprint `Fingerprint.read` reads of the
        `manifest.json` of the directory `parts` keeps its parts in and
        of each of `paths`, taking each part's SHA-256 from the digests in
        place of hashing it, so the store need not hold the part.
        """
        kept = self.root[self.folder(parts)]

        return Fingerprint.read(
            parts.directory,
            [Store.manifest(parts.directory)]
        ).model_copy(
            update = {
                "digests": frozendict({path.name: kept[path.name] for path in paths})
            }
        )

    @classmethod
    def fingerprints(cls, fetches: Iterable[Parts]) -> dict[str, Fingerprint]:
        """
        Hashes every part each of `fetches` holds, as `Fingerprint.read`
        reads them, each fetch's under the directory `folder` names.
        """
        return {
            cls.folder(fetch): Fingerprint.read(fetch.directory, fetch.passes)
            for fetch in fetches
        }

    @staticmethod
    def folder(parts: Parts) -> str:
        """
        Names the directory `parts` keeps its parts in below `data/`, such
        as `swot/l2/expert`, which the digests file its parts under.
        """
        return parts.directory.relative_to(Store().root).as_posix()

    def hashed(
        self,
        held     : Mapping[str, Mapping[str, str]],
        recorded : Mapping[str, Fingerprint]
    ) -> Self:
        """
        Replaces the digest of each part `recorded` names with the one
        `held` gives it, dropping each `held` lacks and keeping the digest
        of every other part.

        Args:
            held: The digest of each part hashed now, as `Origins.held`
                  hashes them.
            recorded: What a command recorded of each directory hashed.
        """
        return type(self)(
            self.root | {
                folder: {
                    name: digest
                    for name, digest in self.root.get(folder, {}).items()
                    if name not in kept.digests
                } | held[folder]
                for folder, kept in recorded.items()
            }
        )

    def passes(self, parts: Parts) -> list[Path]:
        """
        Locates each part the digests name in the directory `parts` keeps
        its parts in, whether or not the store holds it.

        Returns:
            The parts in the order of their names, as `Parts.passes` lists
            the ones the directory holds.
        """
        return [
            parts.directory / name
            for name in sorted(self.root.get(self.folder(parts), {}))
        ]

    @staticmethod
    def path() -> Path:
        """
        Locates `digests.json` in `data/swot/`, whether or not a share has
        written it yet.
        """
        return Store().directory(Source.SWOT) / "digests.json"

    @classmethod
    def read(cls) -> Self:
        """
        Reads the digests kept, none where none were kept or the file
        holding them no longer reads as digests.
        """
        try:
            return cls.model_validate_json(cls.path().read_bytes())
        except FileNotFoundError, ValidationError:
            return cls(frozendict())

    @classmethod
    def staged(cls) -> Self:
        """
        Brings the samples table up to date, as `Samples.update` does on
        every processor core at once, then hashes every part each fetch it
        is read from holds, in place of the digests kept of the parts of
        that fetch's directory, keeping every other directory's.
        """
        table = Samples.over()

        with pool() as cores:
            table.update(cores)

        return cls(
            cls.read().root | {
                folder: held.digests
                for folder, held in cls.fingerprints(table.fetches).items()
            }
        )

    def stale(self, command: Command) -> list[Failure]:
        """
        Writes the failure lines that stop `command` writing its tables from
        the digests, the first three naming the share that hashes the parts
        as their remedy:

        - Each directory a fetch the samples table is read from keeps its
          parts in that holds a part the digests do not name under its
          SHA-256, as `unnamed` counts them
        - The samples table where `Samples.unstaged` names a part the
          digests name
        - The samples table where it holds the samples of a part the digests
          do not name, as a fetch after the parts share stages them
        - The directory of the Expert passes where it lacks a part the
          digests name, naming the fetch, since the nadir tracks are read
          from those parts
        - The `manifest.json` of each directory whose parts the digests name
          where the store lacks it, since `parts.json` records it beside them
        """
        table    = Samples.over()
        link     = documented(f"reproduce/commands#tidemark-{command}")
        remedy   = f"mise run data:{command} -- --only parts"
        unstaged = table.unstaged(
            {fetch: self.root.get(self.folder(fetch), {}) for fetch in table.fetches}
        )
        unnamed = self.unnamed(self.fingerprints(table.fetches))
        named   = {
            table.table(Path(name))
            for fetch in table.fetches
            for name in self.root.get(self.folder(fetch), {})
        }
        undigested = [path for path in table.tables if path not in named]
        gone       = [
            name
            for name in self.root.get(self.folder(table.expert), {})
            if not (table.expert.directory / name).is_file()
        ]
        unfiled = [
            Store.manifest(fetch.directory)
            for fetch in table.fetches
            if self.root.get(self.folder(fetch))
            and not Store.manifest(fetch.directory).is_file()
        ]

        return [
            *(
                Failure(
                    item    = relative(Store().root / folder),
                    link    = link,
                    problem = f"holds no digest of {count:,} of its parts",
                    remedy  = remedy
                )
                for folder, count in unnamed.items()
            ),
            *(
                [
                    Failure(
                        item    = relative(table.folder()),
                        link    = link,
                        problem = f"lacks {len(unstaged):,} of the digested parts",
                        remedy  = remedy
                    )
                ]
                if unstaged else []
            ),
            *(
                [
                    Failure(
                        item    = relative(table.folder()),
                        link    = link,
                        problem = (
                            "holds samples no digest names for "
                            f"{len(undigested):,} of its parts"
                        ),
                        remedy = remedy
                    )
                ]
                if undigested else []
            ),
            *(
                [
                    Failure(
                        item    = relative(table.expert.directory),
                        link    = documented("reproduce/commands#tidemark-fetch-swot"),
                        problem = f"lacks {len(gone):,} of the digested parts",
                        remedy  = "mise run data:fetch:swot"
                    )
                ]
                if gone else []
            ),
            *(
                Failure(
                    item    = relative(manifest),
                    link    = link,
                    problem = "is missing, which parts.json records beside the parts",
                    remedy  = "copy it from the store the parts share ran on"
                )
                for manifest in unfiled
            )
        ]

    def unnamed(self, recorded: Mapping[str, Fingerprint]) -> dict[str, int]:
        """
        Counts the parts `recorded` names in each directory that the digests
        do not name under the recorded SHA-256.

        Returns:
            Each count under its directory's path, leaving out each
            directory whose parts the digests all name.
        """
        return {
            folder: count
            for folder, kept in recorded.items()
            if (count := len(kept.digests.items() - self.root.get(folder, {}).items()))
        }

    def write(self):
        """
        Writes the digests as `Store.replacing` writes a file.
        """
        self.path().parent.mkdir(exist_ok=True, parents=True)

        with Store.replacing(self.path()) as partial:
            partial.write_text(self.model_dump_json(indent=2), encoding="utf-8")


class Share(StrEnum):
    """
    Names a share of the rebuild or of the check `tidemark compare` and
    `tidemark measure` run, `PARTS` hashing the SWOT parts and `TABLES`
    computing the tables on the digests `PARTS` kept.
    """

    PARTS  = auto()
    TABLES = auto()


class Origins(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What each command writing a table the package ships read, under the
    command's name, each a `Fingerprint` of what it read in one directory,
    filed under that directory's path below the `root` of the command, such
    as `l2/expert`.
    """

    collections: ClassVar[frozendict[str, Pack]] = frozendict(
        {
            "swot/SWOT_L2_LR_SSH_D/Expert"     : Pack.SWOT_EXPERT,
            "swot/SWOT_L2_LR_SSH_D/Unsmoothed" : Pack.SWOT_UNSMOOTHED,
            "swot/SWOT_L3_LR_SSH/Unsmoothed"   : Pack.SWOT_L3_UNSMOOTHED
        }
    )
    """
    The directories release 1.0.0 read under each collection's name.
    """

    levels: ClassVar[frozendict[str, Pack]] = frozendict(
        {
            "swot/l2/expert"     : Pack.SWOT_EXPERT,
            "swot/l2/unsmoothed" : Pack.SWOT_UNSMOOTHED,
            "swot/l3/unsmoothed" : Pack.SWOT_L3_UNSMOOTHED
        }
    )
    """
    The directories each release since 1.1.0 reads under the product level.
    """

    sources: ClassVar[frozendict[str, tuple[Source, ...]]] = frozendict(
        catalog  = (Source.GAUGES,),
        compare  = (Source.SWOT, Source.GAUGES, Source.GNSS),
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

    measure: frozendict[str, Fingerprint] = frozendict()
    """
    The SWOT parts `tidemark measure` read the samples of, and the readings
    of each gauge's series it paired them with, each directory filed below
    `data/` itself, as `compare` files them.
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

    @staticmethod
    def _owner(path: str) -> Pack | None:
        """
        Maps a `data/`-relative POSIX path to the `Pack` owning it so
        `differing` skips missing keys only for explicitly held packs.
        """
        if path.startswith("swot/"):
            parts = path.split("/", 3)
            if len(parts) < 4:
                return None
            folder = "/".join(parts[:3])
            return Origins.levels.get(folder) or Origins.collections.get(folder)

        for prefix, pack in (
            ("gauges/catalog/", Pack.CATALOG),
            ("gauges/noaa/", Pack.COOPS),
            ("gauges/predictions/", Pack.COOPS_PREDICTIONS),
            ("coast/", Pack.COAST),
            ("geoid/", Pack.GEOID),
            ("gnss/", Pack.GNSS)
        ):
            if path.startswith(prefix):
                return pack

        if path.startswith("gauges/NWLON_"):
            return Pack.COOPS
        if path.startswith("gauges/USGS_"):
            return Pack.USGS
        if path.startswith("gauges/"):
            folder = path.removeprefix("gauges/").split("/", 1)[0]
            if folder.isdigit():
                return Pack.COOPS
            if "_tide_" in folder:
                return Pack.ERDDAP

        return None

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

    def astray(self, command: Command) -> dict[Path, str]:
        """
        Compares the readings of each gauge's series `command` recorded
        with the ones `series` reads up to the newest of them, as
        `Series.checked` pins them, hashing each column apart only for a
        gauge whose readings differ, and, where it recorded any velocities,
        the gauges they name with every gauge the catalog names.

        Returns:
            Each gauge's directory the store lacks or holding other readings
            up to the newest recorded, as its path under the `root` of
            `command`, and the record itself where its velocities leave a
            gauge out, each beside what is wrong with it, which for a
            gauge's readings `Pinned.against` words, and nothing where every
            reading and gauge is as recorded.
        """
        root    = self.root(command)
        series  = {self.folder(command, each): each for each in self.series(command)}
        checked = self.pinned(series.values(), attrgetter("checked"))
        differ  = {
            folder: kept.readings
            for folder, kept in getattr(self, command).items()
            if kept.readings and not kept.readings.same(checked.get(series.get(folder)))
        }
        pinned = self.pinned(series[folder] for folder in differ if folder in series)
        velocities = self.velocities.get(command, {})
        missing    = sorted(
            set(Catalog.shipped().stations[KEY])
            - {gauge for each in velocities.values() for gauge in each.gauges}
        ) if velocities else []

        return {
            root / folder: (
                readings.against(pinned.get(series.get(folder)))
                if (root / folder).is_dir() else "is missing"
            )
            for folder, readings in differ.items()
        } | (
            {self.destination(): f"records no GNSS station for {', '.join(missing)}"}
            if missing else {}
        )

    def commit(
        self,
        command     : Command,
        snapshot    : dict[Path, tuple[int, ...]],
        *,
        precomputed : bool = False
    ):
        """
        Reject a changed input and merge just this command into the latest
        record while the caller holds the publication lock.
        """
        self.verify(command, snapshot, precomputed=precomputed)
        latest     = self.shipped()
        velocities = dict(latest.velocities)
        velocities.pop(command, None)
        if command in self.velocities:
            velocities[command] = self.velocities[command]
        latest.model_copy(
            update = {
                command      : getattr(self, command),
                "velocities" : frozendict(velocities)
            }
        ).write()

    def confirm(self, command: Command):
        """
        Check a multi-table read against the provenance it started with. The
        caller holds the publication lock through the last table read.
        """
        latest = self.shipped()
        if (
            getattr(self, command)          != getattr(latest, command)
            or self.velocities.get(command) != latest.velocities.get(command)
            or self.catalog                 != latest.catalog
        ):
            raise RuntimeError(f"Published inputs changed while checking {command}")

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `parts.json` the package ships in its manifests folder,
        resolving it through the installed package.
        """
        return files("tidemark.sources.swot") / "manifests" / "parts.json"

    def differing(
        self,
        packed : Mapping[str, str],
        *,
        held   : Collection[Pack] = ()
    ) -> dict[Command, list[str]]:
        """
        Names each part a command recorded that `packed` lacks or holds
        under a SHA-256 other than the recorded one, failing closed on
        missing keys except for paths owned by packs explicitly named in
        `held`.

        Args:
            packed: Mapping of `data/`-relative paths to SHA-256 hex digests
                    from packed archives.
            held: Packs explicitly held back from repacking whose keys are
                  exempt from missing-key checks.

        Returns:
            Each such part's path below `data/`, under each command that
            recorded any, in the record's order.
        """
        data     = Store().root
        held_set = set(held)

        return {
            command: differing
            for command in get_args(Command.__value__)
            if (
                differing := [
                    path
                    for folder, kept in getattr(self, command).items()
                    for name, digest in kept.digests.items()
                    if self._owner(
                        path := (self.root(command) / folder / name).relative_to(
                            data
                        ).as_posix()
                    ) not in held_set
                    and packed.get(path) != digest
                ]
            )
        }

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
            failure
            for command in commands or get_args(Command.__value__)
            for failure in self.restored(command, self.lacking(command))
        ]

    @classmethod
    def folder(cls, command: Command, parts: Parts | Responses | Series) -> str:
        """
        Names the directory `parts` keeps what `command` read in below the
        `root` of `command`, such as `l2/expert`, which the record files
        what that directory holds under.
        """
        if isinstance(parts, Responses):
            # The catalog tape can still be in its private staging directory.
            return parts.directory.name
        return parts.directory.relative_to(cls.root(command)).as_posix()

    def gnss(self, command: Command) -> MidasTable:
        """
        Names NGL's table as `command` reads it, through the velocities it
        recorded where it recorded any, or else as `data/gnss/` holds it.
        """
        return MidasTable(velocities=self.velocities.get(command))

    def hashed(self, command: Command) -> list[Failure]:
        """
        Hashes each SWOT part `command` recorded, keeps what it hashed in
        `Digests`, and writes the failure line `failures` writes for each
        part missing or differing.
        """
        recorded = self.swot(command)
        held     = self.held(command, recorded)
        (
            Digests.read()
                   .hashed(held, recorded)
                   .write()
        )

        return self.restored(command, self.unlike(command, held))

    def held(
        self,
        command : Command,
        folders : Iterable[str]
    ) -> dict[str, frozendict[str, str]]:
        """
        Hashes each file `command` recorded in each of `folders` that the
        store holds now.

        Returns:
            The SHA-256 of each, under its name and its directory's path
            below the `root` of `command`.
        """
        return {
            folder: Fingerprint.read(
                directory,
                [
                    path
                    for name in getattr(self, command)[folder].digests
                    if (path := directory / name).is_file()
                ]
            ).digests
            for folder in folders
            for directory in [self.root(command) / folder]
        }

    @staticmethod
    @published()
    def inputs(
        command: Command, *, precomputed: bool = False
    ) -> dict[Path, tuple[int, ...]]:
        """
        Capture the inputs before pinning and computing. Samples are derived
        during computation and checked against their parts there.
        """
        store = Store()
        roots = [Catalog.destination()]
        if precomputed:
            roots.extend((Digests.path(), Samples.folder()))
        if command != "catalog":
            roots.append(store.directory(Source.SWOT) / "l2")
        if command in {"compare", "measure"}:
            roots.append(store.directory(Source.SWOT) / "l3")
            roots.extend(
                store.directory(source) for source in Source if source != Source.SWOT
            )
        return {
            path: stamp for root in roots for path, stamp in inventory(root).items()
        }

    def kept(
        self,
        command    : Command,
        read       : Mapping[Parts | Responses | Series, Iterable[Path]],
        velocities : Mapping[str, Velocity] | None = None,
        *,
        digests    : Digests | None                = None
    ) -> Self:
        """
        Records what `command` read in place of what it recorded before,
        as the record of each directory `read` names beside the files read
        there, the directory's `manifest.json` included, which for a gauge's
        series holds the readings `Series.pinned` pins in place of the
        files holding them, and for SWOT parts takes each part's SHA-256
        from `digests` where it is given, as `Digests.fingerprint` reads
        them, `velocities` in place of the velocities it recorded before,
        or none where `velocities` is none, leaving every other command's as
        it stands.
        """
        pinned = self.pinned(parts for parts in read if isinstance(parts, Series))

        return self.model_copy(
            update = {
                command: frozendict(
                    {
                        self.folder(command, parts): (
                            Fingerprint.read(
                                parts.directory,
                                [Store.manifest(parts.directory)]
                            ).model_copy(update={"readings": pinned[parts]})
                            if isinstance(parts, Series)
                            else Fingerprint.read(
                                parts.directory,
                                [Store.manifest(parts.directory), *paths]
                            )
                            if digests is None
                            else digests.fingerprint(parts, paths)
                        )
                        for parts, paths in read.items()
                    }
                ),

                "velocities": frozendict(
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
        Compares each part `command` recorded with the part of that name the
        store holds now, hashing each one the store holds, and what else it
        recorded with the store as `astray` compares it.

        Returns:
            What `unlike` and `astray` return, the parts first, and nothing
            where every part, reading, and gauge is as recorded.
        """
        return self.unlike(
            command,
            self.held(command, getattr(self, command))
        ) | self.astray(command)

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
            for folder, recorded in self.swot(command).items()
        }

    @staticmethod
    def pinned(
        series : Iterable[Series],
        pin    : Callable[[Series], Pinned | None] = attrgetter("pinned")
    ) -> dict[Series, Pinned | None]:
        """
        Pins the readings of each of `series` through `pin`, which reads
        them as `Series.pinned` does unless a caller names another, on a
        pool of threads, which Polars and `hashlib` release the GIL to while
        they read and hash.

        Returns:
            Each series beside its pin.
        """
        listed = list(series)

        with ThreadPoolExecutor() as threads:
            return dict(zip(listed, threads.map(pin, listed), strict=True))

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
    def restored(cls, command: Command, problems: Mapping[Path, str]) -> list[Failure]:
        """
        Writes the failure line `restoring` writes for each path of
        `problems`, beside the problem it holds.
        """
        return [
            cls.restoring(command, path, problem)
            for path, problem in problems.items()
        ]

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
    @published()
    def shipped(cls) -> Self:
        """
        Reads the record the package ships, or an empty one where it ships
        none yet.
        """
        path = cls.destination()

        return cls.model_validate_json(path.read_bytes()) if path.is_file() else cls()

    def stopped(
        self,
        command : Command,
        shown   : Screen,
        *,
        check   : bool,
        only    : Share | None = None
    ) -> bool:
        """
        Prints on `shown` the failure lines a check prints before computing
        anything, the ones `failures` writes for `command` under `check`,
        or where `only` names a share of the check, the ones `hashed` writes
        for the parts and `unproven` for the tables, and where it names the
        tables share of a rebuild, the ones `Digests.stale` writes.

        Returns:
            Whether `command` stops, meaning a failure line was printed.
        """
        match only:
            case Share.PARTS  : found = self.hashed(command) if check else []
            case Share.TABLES : found = (
                self.unproven(command) if check else Digests.read().stale(command)
            )
            case None: found = self.failures(command) if check else []

        if found:
            shown.errors.print(*found)

        return bool(found)

    def swot(self, command: Command) -> dict[str, Fingerprint]:
        """
        Reads the SWOT parts `command` recorded, under each directory
        holding them below its `root`.
        """
        root = self.root(command)
        swot = Store().directory(Source.SWOT)

        return {
            folder: recorded
            for folder, recorded in getattr(self, command).items()
            if (root / folder).is_relative_to(swot)
        }

    def unlike(
        self,
        command : Command,
        held    : Mapping[str, Mapping[str, str]]
    ) -> dict[Path, str]:
        """
        Compares each part `command` recorded in a directory of `held` with
        the digest `held` gives it.

        Returns:
            Each part the store lacks or holds under another SHA-256 than
            the recorded one, as its path under the `root` of `command`,
            beside what is wrong with it.
        """
        return {
            (path := self.root(command) / folder / name):
                "differs from the part recorded" if path.is_file() else "is missing"
            for folder, digests in held.items()
            for name, digest in getattr(self, command)[folder].digests.items()
            if digests.get(name) != digest
        }

    def unproven(self, command: Command) -> list[Failure]:
        """
        Writes the failure lines that stop `command` computing its tables
        without the parts it recorded:

        - Each Expert part `tidemark compare` reads a nadir track of that the
          store lacks or holds under another SHA-256, as `unlike` finds them
        - Each gauge and the record itself, as `astray` finds them
        - Each other directory holding a part `Digests` does not name under
          the recorded SHA-256, naming the run that hashes the parts
        - The samples table where `Samples.unstaged` names a part, naming
          the fetch that fills it
        - The record itself where it names no part
        """
        root     = self.root(command)
        recorded = self.swot(command)
        table    = Samples.over()
        read     = recorded.keys() & (
            {self.folder(command, Subset.over())} if command == "compare" else set()
        )
        unstaged = table.unstaged(
            {
                fetch: recorded[folder].digests
                for fetch in table.fetches
                if (folder := self.folder(command, fetch)) in recorded
            }
        )
        problems = {
            **self.unlike(command, self.held(command, read)),
            **self.astray(command),
            **({} if recorded else {self.destination(): "records no SWOT part"})
        }

        return [
            *self.restored(command, problems),
            *(
                Failure(
                    item    = relative(root / folder),
                    link    = documented(f"reproduce/commands#tidemark-{command}"),
                    problem = f"holds no digest of {count:,} of its recorded parts",
                    remedy  = f"mise run data:{command} -- --check --only parts"
                )
                for folder, count in (
                    Digests.read()
                           .unnamed(recorded)
                           .items()
                )
                if folder not in read
            ),
            *(
                [
                    Failure(
                        item    = relative(table.folder()),
                        link    = documented("reproduce/commands#tidemark-fetch-swot"),
                        problem = f"lacks {len(unstaged):,} of the recorded parts",
                        remedy  = "mise run data:fetch:swot"
                    )
                ]
                if unstaged else []
            )
        ]

    @classmethod
    def verify(
        cls, command: Command, snapshot: dict[Path, tuple[int, ...]], *, precomputed: bool
    ):
        """
        Keep validation, computation, and publication on the same inputs.
        """
        if snapshot != cls.inputs(command, precomputed=precomputed):
            raise RuntimeError(f"Inputs changed while computing {command}")

    def write(self):
        """
        Writes the record to the `parts.json` the package ships, laid out as
        `docs:render` lays out every JSON file git tracks.
        """
        with publication() as stage:
            stage(self.destination()).write_text(
                Document.laid(f"{dumps(self.model_dump(mode='json'))}\n"),
                encoding = "utf-8"
            )
