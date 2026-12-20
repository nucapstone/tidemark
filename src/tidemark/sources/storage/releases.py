"""
Reads a release the project's repository has published through `gh` or
GitHub's public REST API, as `Release`, beside `Asset`, one file it carries,
`Milestone`, one milestone whose title names the release it ships, and
`Pack`, the files one source or one SWOT file's fetch keeps, which seeds
a store from a GHCR OCI `SnapshotManifest` or a historical 1.x release
`Release.carrying` reads, printing what it seeded as `Seeded`. Each pack
travels in one `Tar`, or one per SWOT segment (`calval`, settled 10-cycle
decades, and active cycles), written again only where `Packed` reads
otherwise. `Packs` reads legacy 1.x `packs.json` pins by `Pin`, and the
`Credit` of each source travels in the release's `NOTICE.md`. `ago` names
how many days before now an instant sits. `tidemark pack`, which the
`data:pack` task runs, writes the tars and assembles the offline OCI Image
Layout pinned in `snapshot.json`, and `tidemark fetch` seeds from them.
"""

from collections.abc     import Buffer, Callable, Collection, Iterable, Iterator, Mapping, Sequence
from compression.zstd    import CompressionParameter, ZstdError, ZstdFile
from contextlib          import contextmanager, suppress
from datetime            import UTC, date, datetime, time, timedelta
from enum                import StrEnum, auto
from hashlib             import sha256
from importlib.metadata  import version
from importlib.resources import files
from io                import RawIOBase
from itertools         import chain, count, repeat, takewhile
from more_itertools    import map_reduce, partition
from operator          import attrgetter
from os                import chmod, replace
from packaging.version import InvalidVersion, Version
from pathlib           import Path
from pydantic          import AwareDatetime, BaseModel, Field, TypeAdapter, ValidationError
from re                import escape, fullmatch
from requests          import Response
from rich.table        import Table
from rich.text         import Text
from shlex             import join, split
from shutil            import copytree, ignore_patterns
from subprocess        import PIPE, Popen, run
from tarfile           import ReadError, TarInfo, data_filter, open as opened
from tempfile          import TemporaryDirectory
from threading         import Event, Thread, Timer
from typing            import BinaryIO, ClassVar, IO, Self
from urllib.parse      import urlparse

from tidemark.site.docs.outputs          import Document
from tidemark.site.identity.terminal     import Status, Unit, indented
from tidemark.sources.services.pacing    import Deadline
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import (
    LayerDescriptor, OciPuller, SnapshotManifest, link_or_copy
)
from tidemark.sources.storage.shipped import Shipped, Worktrees
from tidemark.sources.storage.store   import Fingerprint, Store

CALVAL_CYCLE = 400
"""
First cycle number belonging to SWOT's frozen CalVal phase, whose parts
are bundled into one `calval` archive per pack.
"""

SCIENCE_DECADE = 10
"""
Number of science cycles grouped into each settled decade archive (such as
`001-010`, `011-020`) once a newer decade has begun.
"""


class Asset(BaseModel, extra="ignore", frozen=True):
    """
    One file a release carries, as `gh release view` and the repository's
    release listing give it, beside the SHA-256 digest GitHub lists for it,
    such as `sha256:4f2a...`, which an asset uploaded before GitHub recorded
    digests carries none of. Its `state` reads `uploaded` once GitHub holds
    the whole file, and `downloads` counts how many times GitHub has served
    it, which `gh release view` alone lists.
    """

    digest    : str | None
    name      : str
    state     : str
    downloads : int = Field(0, alias="downloadCount")

    @property
    def hexdigest(self) -> str | None:
        """
        Reads the hexadecimal SHA-256 out of the digest GitHub lists, the
        name the download cache files the asset under, or `None` where
        GitHub lists none.
        """
        return self.digest.removeprefix("sha256:") if self.digest else None

    @property
    def whole(self) -> bool:
        """
        Reads whether GitHub holds the whole asset, its `state` reading
        `uploaded`.
        """
        return self.state == "uploaded"

    def check(self, read: str):
        """
        Compares `read`, the SHA-256 digest a copy of the asset reads as in
        hexadecimal, with the one GitHub lists for the asset.

        Raises:
            Unseeded: When the two differ or GitHub lists none.
        """
        if not self.lists(read):
            raise Unseeded(
                f"{self.name} reads as sha256:{read}, where GitHub lists "
                f"{self.digest or 'no digest'}"
            )

    def holds(self, digest: str) -> bool:
        """
        Reads whether GitHub holds the whole asset, as `whole` reads it, and
        lists `digest` for it, as `lists` reads it.
        """
        return self.whole and self.lists(digest)

    def lists(self, digest: str) -> bool:
        """
        Reads whether GitHub lists `digest`, a SHA-256 digest in
        hexadecimal, for the asset.
        """
        return self.digest == f"sha256:{digest}"


class Credit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How the fetch cut the files one tar holds, which the release's
    `NOTICE.md` sets under the tar's name, declared once for each source on
    the record that fetches it. `path` names the credits file an older tar
    opens on, which no seed moves into `data/`.
    """

    path: ClassVar[str] = "CREDITS.md"

    cut: str
    """
    How the fetch cut the files the tar holds from what the source serves.
    """


class Milestone(BaseModel, extra="ignore", frozen=True):
    """
    One milestone of the project's repository as GitHub's REST API describes
    it, whose title names the release it ships, and of which the open one of
    the lowest version ships next, as `gha:roll` reads it.
    """

    description : str | None
    number      : int
    title       : str

    @property
    def line(self) -> Version:
        """
        Reads the version the title names, which orders the milestones, so
        `0.10` follows `0.9` and `1.0.1` follows `1.0`.

        Raises:
            SystemExit: Where the title is no version, naming the milestone
                        and the form its title takes.
        """
        try:
            return Version(self.title)
        except InvalidVersion:
            raise SystemExit(
                f"Milestone {self.title} is titled outside the version form a "
                "milestone takes, such as 1.3."
            ) from None

    @property
    def successor(self) -> str:
        """
        Names the next minor release's milestone, such as `0.5` after `0.4`.
        """
        return f"{self.line.major}.{self.line.minor + 1}"

    @property
    def version(self) -> str:
        """
        Names the release the milestone ships by padding its title to three
        parts, such as `0.4.0` for `0.4` and `1.0.1` for `1.0.1`.
        """
        return f"{self.line.major}.{self.line.minor}.{self.line.micro}"

    @staticmethod
    def earliest[M: Milestone](milestones: Iterable[M]) -> M | None:
        """
        Picks the milestone of the lowest version among `milestones`, the
        one whose release ships next, or `None` where they hold none.
        """
        return min(milestones, key=attrgetter("line"), default=None)

    @staticmethod
    def listing() -> tuple[str, ...]:
        """
        Spells the `gh api` call reading every page of the open milestones
        of the repository `[project.urls]` names, without the `gh` it runs
        under.
        """
        return (
            "api",
            f"repos/{Release.repository()}/milestones",
            "--paginate", "--slurp"
        )

    @classmethod
    def opened(cls) -> list[Self]:
        """
        Reads every open milestone through the call `listing` spells, in the
        order GitHub lists them.

        Raises:
            Unseeded: When `gh` cannot list the milestones, as
                      `Release.answered` sets out.
        """
        return list(
            chain.from_iterable(
                TypeAdapter(list[list[cls]]).validate_json(
                    Release.answered(*cls.listing())
                )
            )
        )


class Pack(StrEnum):
    """
    The files a release carries for each source a fetch reads, each under
    its path below `data/`, named for the service its files come from where
    two services share a directory under `data/`, for that directory where
    one service fills it, and for the SWOT passes, one for each file of
    PO.DAAC's Level 2 product the fetch keeps and one for AVISO's Level 3
    Unsmoothed file, each holding the file's manifest and its parts, since a
    fetch reads each part's samples again from the part. Each travels in the
    tars `Tar` sets out.

    A Level 3 part holds the lines and the pixels of a pass within reach
    of a gauge, the variables the tables read beside `ssha_unedited`, and
    what `AvisoSubset.added` names, which makes it a Value-Added Product,
    modified from the product while keeping its data structure (§1c of the
    AVISO License). §3.2 bars sharing the original, unmodified files through
    a platform for onward mass distribution, so a release carries only such
    parts, credited as §3.1 asks, and `tidemark pack` refuses a tar holding
    any other.

    `CATALOG` holds the service answers the station catalog was last rebuilt
    from, and `COOPS_PREDICTIONS` the predicted tide NOAA's CO-OPS Data API
    gave at each harmonic station a head reads, leaving the EC2015 database
    `data:fetch:tides` also keeps in `data/gauges/` out of every release,
    since its terms state no right to redistribute it.
    """

    CATALOG            = auto()
    COAST              = auto()
    COOPS              = auto()
    COOPS_PREDICTIONS  = "coops-predictions"
    ERDDAP             = auto()
    GEOID              = auto()
    GNSS               = auto()
    SWOT_EXPERT        = "swot-expert"
    SWOT_L3_UNSMOOTHED = "swot-l3-unsmoothed"
    SWOT_UNSMOOTHED    = "swot-unsmoothed"
    USGS               = auto()

    @property
    def asset(self) -> str:
        """
        Names the file the pack's own tar is attached to a release as, such
        as `coops.tar.zst`, under which `licenses.toml` and the notice name
        every tar of the pack.
        """
        return f"{self}.tar.zst"

    @property
    def cycled(self) -> bool:
        """
        Reads whether the pack travels in one tar for each cycle of the
        mission beside its own, as each SWOT pack does.
        """
        return self.startswith("swot-")

    @property
    def fetched(self) -> bool:
        """
        Reads whether a fetch writes the tar's files, as it writes every
        tar's but the catalog's, whose answers the catalog's rebuild
        records.
        """
        return self is not Pack.CATALOG

    @property
    def pattern(self) -> str:
        """
        Spells the regular expression the name of each file of each tar of
        the pack matches whole, capturing the segment of a segmented SWOT
        tar (`012`, `001-010`, or `calval`).
        """
        if self.cycled:
            return rf"{escape(self)}(?:-(\d+(?:-\d+)?|calval))?\.tar\.zst(?:\.\d+)?"
        return rf"{escape(self)}\.tar\.zst(?:\.\d+)?"

    @property
    def pooled(self) -> bool:
        """
        Reads whether the tar's files are fetched through a pool of worker
        processes, as each SWOT tar's are, whose fetch `fetch_all` runs
        alone so two such pools never hold memory at once.
        """
        return self.startswith("swot-")

    @property
    def tar(self) -> Tar:
        """
        Names the pack's own tar, which holds every file of the pack but a
        cycle tar's parts.
        """
        return Tar(pack=self)

    @property
    def unit(self) -> tuple[str, Unit]:
        """
        Names what one file of the tar holds, as its source beside the unit
        it counts in, such as `NOAA` beside `Unit.MONTH`.
        """
        return {
            Pack.CATALOG            : ("catalog", Unit.RESPONSE),
            Pack.COAST              : ("OpenStreetMap", Unit.COASTLINE),
            Pack.COOPS              : ("NOAA", Unit.MONTH),
            Pack.COOPS_PREDICTIONS  : ("NOAA prediction", Unit.YEAR),
            Pack.ERDDAP             : ("ERDDAP", Unit.RANGE),
            Pack.GEOID              : ("GEOID18", Unit.GRID),
            Pack.GNSS               : ("NGL", Unit.TABLE),
            Pack.SWOT_EXPERT        : ("Level 2 Expert", Unit.PASS),
            Pack.SWOT_L3_UNSMOOTHED : ("Level 3 Unsmoothed", Unit.PASS),
            Pack.SWOT_UNSMOOTHED    : ("Level 2 Unsmoothed", Unit.PASS),
            Pack.USGS               : ("USGS", Unit.RANGE)
        }[self]

    def _snapshot_cutoff(self) -> datetime:
        """
        Computes the snapshot's data cutoff instant from
        `Origins.shipped()`: one second past the newest SWOT pass start
        recorded for a SWOT pack, or the newest gauge reading recorded
        for a gauge pack, falling back to the newest timestamp recorded
        across `Origins.shipped()`, or the UTC minimum instant when none
        is recorded.
        """
        from tidemark.sources.swot.origins import Origins
        from tidemark.sources.swot.schemas import Parts

        origins = Origins.shipped()
        data    = Store().root
        owned   : list[datetime] = []
        overall : list[datetime] = []

        for command in ("compare", "measure", "schedule"):
            root = origins.root(command)
            for folder, kept in getattr(origins, command).items():
                rel   = (root / folder).relative_to(data).as_posix()
                owner = Origins._owner(f"{rel}/")

                if kept.readings is not None:
                    instant = kept.readings.through
                    overall.append(instant)
                    if owner is self:
                        owned.append(instant)

                for name in kept.digests:
                    if not (name.startswith("SWOT_") and name.endswith(".nc")):
                        continue
                    with suppress(IndexError, ValueError):
                        started = Parts.started(Path(name))
                        overall.append(started)
                        if owner is self:
                            owned.append(started)

        if owned:
            newest = max(owned)
            return newest + timedelta(seconds=1) if self.cycled else newest
        if overall:
            return max(overall)
        return datetime.min.replace(tzinfo=UTC)

    def counted(self, files: int) -> str:
        """
        Counts `files` of the tar in the unit each one holds, such as `1,561
        NOAA months` or `1 Level 2 Expert pass`.
        """
        return f"{files:,} {self.named(files)}"

    def fetch(self, *, refresh: bool = False) -> str:
        """
        Writes the command that writes the files the tar holds into `data/`,
        which a pack finding none of them names, answering the SWOT fetch's
        prompt ahead of time and asking NGL for its newest table, and
        under `refresh` asking every other source for every file again. The
        catalog's answers come from the catalog's check, which seeds and
        replays what the last rebuild recorded, asking no service, and takes
        no `refresh`.
        """
        if self is Pack.CATALOG:
            return Rebuild.CATALOG.check

        task = {
            Pack.COAST              : "data:fetch:coast",
            Pack.COOPS              : "data:fetch:gauges",
            Pack.COOPS_PREDICTIONS  : "data:fetch:tides",
            Pack.ERDDAP             : "data:fetch:gauges",
            Pack.GEOID              : "data:fetch:geoid",
            Pack.GNSS               : "data:fetch:gnss",
            Pack.SWOT_EXPERT        : "data:fetch:swot --yes",
            Pack.SWOT_L3_UNSMOOTHED : "data:fetch:swot l3 --yes",
            Pack.SWOT_UNSMOOTHED    : "data:fetch:swot --yes",
            Pack.USGS               : "data:fetch:gauges"
        }[self]

        return f"mise run {task}{' --refresh' if refresh or self is Pack.GNSS else ''}"

    @classmethod
    def fetch_all(cls, *, refresh: bool = False) -> list[dict[str, tuple[Self, ...]]]:
        """
        Groups the command fetching each tar `fetched` names, as `fetch`
        writes it under `refresh`, into the waves `tidemark update` runs,
        each wave's commands at once and the waves in turn. The first wave
        holds every fetch of a tar `pooled` leaves out, each printing its
        lines behind its task's name, and each fetch of a `pooled` tar then
        runs alone, skipping its dependencies, since the coastline each SWOT
        fetch cuts to runs in the first.

        Returns:
            The waves in the order they run, each naming its commands in
            the order of the packs beside the tars each one fetches.
        """
        commands = map_reduce(
            (pack for pack in cls if pack.fetched),
            lambda pack: pack.fetch(refresh=refresh)
        )
        shared, apart = partition(
            lambda command: commands[command][0].pooled,
            commands
        )

        waves = [
            {
                join(["mise", "run", option, *split(command)[2:]]): tuple(
                    commands[command]
                )
                for command in wave
            }
            for option, wave in [
                ("--output=prefix", shared),
                *(("--skip-deps", [command]) for command in apart)
            ]
        ]
        return waves

    def matching(self, names: Iterable[str]) -> list[str]:
        """
        Picks out of `names` every file of every tar of the pack, each
        tar and each numbered piece whatever its number, such as a piece
        an earlier pack wrote past the count of the latest, in the order
        of `names`.
        """
        return [name for name in names if fullmatch(self.pattern, name)]

    def named(self, files: int) -> str:
        """
        Names what `files` of the tar hold without the count, in the
        singular for one and the plural otherwise, such as `NOAA month`.
        """
        return f"{self.unit[0]} {self.unit[1].counted(files)}"

    def owns(self, path: Path, root: Path) -> bool:
        """
        Check the archive member's owner using the same paths as replay.
        """
        from tidemark.sources.swot.origins import Origins

        return Origins._owner(path.relative_to(root).as_posix()) == self

    @staticmethod
    def payloads(
        names : Iterable[str],
        root  : Path,
        *,
        tag   : str | None = None
    ) -> set[Pack]:
        """
        Count data files across all layers of each pack. A SWOT base archive
        can carry just records. Its manifest and passes must sit in the
        directory the target release or working tree reads. One empty pass
        or gauge file invalidates the entire pack.
        """
        from tidemark.sources.gauges.ranges  import Range
        from tidemark.sources.services.tapes import Tape
        from tidemark.sources.swot.origins   import Origins

        products = {
            Pack.SWOT_EXPERT        : "SWOT_L2_LR_SSH_Expert",
            Pack.SWOT_L3_UNSMOOTHED : "SWOT_L3_LR_SSH_Unsmoothed",
            Pack.SWOT_UNSMOOTHED    : "SWOT_L2_LR_SSH_Unsmoothed"
        }
        folders = Origins.collections if tag == "1.0.0" else Origins.levels
        present = set()
        invalid = set()
        for name in names:
            pack = Origins._owner(name)
            if pack is None or pack in invalid:
                continue
            if (
                name.startswith("gauges/")
                and name.endswith(".parquet")
                and not (root / name).stat().st_size
            ):
                invalid.add(pack)
                continue
            if pack in present and not pack.cycled:
                continue
            path = Path(name)
            if pack.cycled:
                if (
                    (path.suffix == ".nc" or path.name == "manifest.json")
                    and folders.get(path.parent.as_posix()) != pack
                ):
                    invalid.add(pack)
                    continue
                if path.suffix != ".nc":
                    continue
                revision = (
                    r"v[0-9]+(?:[.][0-9]+)+"
                    if pack is Pack.SWOT_L3_UNSMOOTHED
                    else r"[A-Z0-9]{4}_[0-9]{2}"
                )
                stamp = r"([0-9]{8}T[0-9]{6})"
                match = fullmatch(
                    products[pack] + r"_[0-9]{3}_[0-9]{3}_"
                    + stamp + "_" + stamp + "_" + revision + r"[.]nc",
                    path.name
                )
                if not match or not (root / path).stat().st_size:
                    invalid.add(pack)
                    continue
                try:
                    for instant in match.groups():
                        datetime.strptime(instant, "%Y%m%dT%H%M%S")
                except ValueError:
                    invalid.add(pack)
                    continue
                present.add(pack)
                continue
            if pack is Pack.CATALOG:
                if path != Path("gauges", "catalog", Tape.index):
                    continue
                tape = Tape(directory=(root / path).parent)
                try:
                    bodies = tape.files()[1:]
                except (TypeError, ValueError):
                    continue
                usable = bool(bodies) and all(
                    body.is_file(follow_symlinks=False) and body.stat().st_size
                    for body in bodies
                )
            elif pack in {Pack.COOPS, Pack.ERDDAP, Pack.USGS}:
                usable = (
                    len(path.parts) == 3
                    and path.suffix == ".parquet"
                    and Store.owned(path, frozenset({path.parent.name}))
                    and Range.from_path(path) is not None
                )
            else:
                usable = path.suffix != ".json" and Store.owned(
                    path,
                    frozenset({path.parent.name})
                )
            if usable and (root / path).stat().st_size:
                present.add(pack)
        return present - invalid

    def seed[T](
        self,
        *,
        lagging : Callable[[datetime], Sequence[T]],
        take    : Callable[[Sequence[T], Path], int],
        release : Release | None = None
    ) -> Seeded | None:
        """
        Seeds what a store lacks from the tar of this pack the release
        `Release.carrying` reads holds, or the tar `release` carries,
        downloading the tar only where `lagging` names any record given the
        instant the release was published or the snapshot's data cutoff,
        and handing `take` those records beside the directory the tar is
        unpacked in under `data/`.

        Args:
            lagging: Names the records lacking what a release published at
                     the instant given could hold.
            take: Moves what each of those records lacks out of the unpacked
                  tar, returning how many files it moved.
            release: The release to seed from, as `Release.chosen` reads it,
                     or nothing for the newest release carrying the tar.

        Returns:
            How many files it seeded beside the release, or, where `Unseeded`
            stopped the seed, why it seeded none, and `None` where `lagging`
            names no record.
        """
        try:
            snapshot = (
                SnapshotManifest.shipped()
                if release is None
                else SnapshotManifest.at(release.tag)
            )
            if snapshot is not None and (layers := snapshot.pack_layers([self])):
                instant = (
                    self._snapshot_cutoff()
                    if release is None
                    else release.published
                )
                if not (wanted := lagging(instant)):
                    return None

                puller   = OciPuller()
                blobs, _ = puller.pull_layers(
                    layers,
                    registry   = snapshot.registry,
                    repository = snapshot.repository
                )
                root = Store().root
                root.mkdir(exist_ok=True, parents=True)
                with TemporaryDirectory(dir=root, prefix=".seed-") as staging:
                    staged = Path(staging)
                    tag    = release.tag if release is not None else None
                    for layer in layers:
                        paths = puller.unpack_layer(blobs[layer.title], staged)
                        self.validate_layer(layer, paths, staged, tag=tag)
                    self.validate_inventory(staged, tag=tag)
                    taken = take(wanted, staged)

                named = (
                    f"snapshot {snapshot.digest[:19]}"
                    if release is None
                    else release.named
                )
                return Seeded(pack=self, release=named, taken=taken)

            if release is None:
                release = Release.carrying(self)
            elif not release.carries(self):
                raise Unseeded(f"release {release.tag} carries no {self.asset}")

            if not (wanted := lagging(release.published)):
                return None

            with release.unpacked(self, Store().root) as staged:
                self.validate_inventory(staged, tag=release.tag)
                taken = take(wanted, staged)
        except Unseeded as why:
            return Seeded(pack=self, why=str(why))

        return Seeded(pack=self, release=release.named, taken=taken)

    @classmethod
    def segment_for(cls, cycle: str, *, settled_through: int = 0) -> str:
        """
        Maps a three-digit SWOT cycle string to its archive segment,
        bundling frozen CalVal cycles (`cycle >= 400`) under `calval`,
        grouping settled 10-cycle science decades (`1 <= cycle <=
        settled_through`) under `NNN-MMM` (such as `001-010`), and keeping
        active science cycles under their own three-digit cycle number.
        """
        number = int(cycle)
        if number >= CALVAL_CYCLE:
            return "calval"
        if 1 <= number <= settled_through:
            start = (number - 1) // SCIENCE_DECADE * SCIENCE_DECADE + 1
            return f"{start:03d}-{start + SCIENCE_DECADE - 1:03d}"
        return cycle

    @classmethod
    def settled_through(cls, cycles: Iterable[int]) -> int:
        """
        Computes the highest science cycle belonging to a completed 10-cycle
        decade below the latest science cycle present in `cycles` (for
        example `10` when cycle `12` is present, `50` when cycle `52` is
        present, and `0` while only cycles `1`–`10` exist).
        """
        latest = max((c for c in cycles if 1 <= c < CALVAL_CYCLE), default=0)
        return (
            (latest - 1) // SCIENCE_DECADE * SCIENCE_DECADE
            if latest > SCIENCE_DECADE
            else 0
        )

    def tars(self, names: Collection[str]) -> list[Tar]:
        """
        Picks out of `names` each tar of the pack it holds whole or in
        pieces, as `Tar.pieces` reads them.

        Returns:
            The pack's own tar where `names` holds it, then each cycle's,
            in the order of the cycles.
        """
        cycles = sorted(
            {
                found[1]
                for name in names
                if (found := fullmatch(self.pattern, name))
                and found.lastindex
                and found[1]
            }
        )

        return [
            tar
            for tar in [self.tar, *(Tar(cycle=cycle, pack=self) for cycle in cycles)]
            if tar.pieces(names)
        ]

    def validate_inventory(self, root: Path, *, tag: str | None = None):
        """
        Require a data payload and reject files belonging to other packs.
        """
        files = [
            path for path in root.rglob("*")
            if not path.is_dir(follow_symlinks=False) and path.name != Credit.path
        ]
        if not files:
            raise Unseeded(f"No files extracted for {self}")
        for path in files:
            if not path.is_file(follow_symlinks=False) or not self.owns(path, root):
                raise Unseeded(f"Unexpected file for {self}: {path.relative_to(root)}")
        names = (path.relative_to(root).as_posix() for path in files)
        if self not in self.payloads(names, root, tag=tag):
            raise Unseeded(f"No data extracted for {self}")

    def validate_layer(
        self,
        layer : LayerDescriptor,
        paths : list[Path],
        root  : Path,
        *,
        tag   : str | None = None
    ):
        """
        Check each segment separately. Only the base layer can contain
        metadata alone, and the combined pack must still contain data.
        """
        if (
            not paths
            or len(paths) != layer.files
            or any(not self.owns(path, root) for path in paths)
            or (layer.segment is not None and self not in self.payloads(
                (path.relative_to(root).as_posix() for path in paths),
                root,
                tag = tag
            ))
        ):
            raise Unseeded(f"Incorrect extracted inventory for {layer.title}")


class WrittenTar(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Measurements captured in one pass while writing a Zstandard tar archive,
    recording both compressed and uncompressed byte counts plus SHA-256 so
    incremental packs never decompress unchanged archives.
    """

    digest: str
    """
    SHA-256 digest of the compressed archive prefixed with `sha256:`.
    """

    files: int
    """
    Number of files packed into the archive.
    """

    path: Path
    """
    Path of the written `.tar.zst` archive.
    """

    size: int
    """
    Compressed archive size in bytes.
    """

    uncompressed_size: int
    """
    Exact uncompressed tar stream length in bytes.
    """


class _CountingWriter(RawIOBase):
    """
    Thin writable stream wrapper counting exact uncompressed tar bytes
    passing into the Zstandard compressor.
    """

    def __init__(self, target: BinaryIO | RawIOBase):
        super().__init__()
        self._target = target
        self.written = 0

    def writable(self) -> bool:
        return True

    def write(self, data: Buffer) -> int:
        view = memoryview(data).cast("B")
        self._target.write(view)
        self.written += view.nbytes
        return view.nbytes


class _HashingWriter(RawIOBase):
    """
    Thin writable stream wrapper hashing compressed bytes on the fly as they
    are written to disk.
    """

    def __init__(self, target: BinaryIO):
        super().__init__()
        self._target = target
        self.hashed  = sha256()
        self.written = 0

    def writable(self) -> bool:
        return True

    def write(self, data: Buffer) -> int:
        view = memoryview(data).cast("B")
        self._target.write(view)
        self.hashed.update(view)
        self.written += view.nbytes
        return view.nbytes


class Tar(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One tar a release spans for a pack, holding each file under its path
    below `data/`. A pack travels in its own tar, and a SWOT pack also in
    one tar per segment (one per science cycle and one `calval` archive for
    frozen CalVal cycles at or above cycle 400), while the pack's own tar
    holds the file's manifest and its record of revisions.
    """

    ldm_threshold: ClassVar[int] = 16 * 1024 * 1024
    """
    Minimum uncompressed tar size in bytes (16 MiB) at which Zstandard
    long-distance matching is enabled.
    """

    pack: Pack
    """
    The pack whose files the tar holds.
    """

    cycle: str | None = None
    """
    The segment whose parts the tar holds (such as `012` for a science
    cycle or `calval` for frozen CalVal cycles), or none for the pack's
    own tar.
    """

    @property
    def asset(self) -> str:
        """
        Names the file the tar is attached to a release as, such
        as `coops.tar.zst`, `swot-unsmoothed-012.tar.zst`, or
        `swot-expert-calval.tar.zst`.
        """
        return f"{self.pack}-{self.cycle}.tar.zst" if self.cycle else self.pack.asset

    @property
    def packed(self) -> str:
        """
        Names the file `tidemark pack` writes `Packed` to beside the tar,
        such as `coops.json`.
        """
        return f"{self.asset.removesuffix('.tar.zst')}.json"

    @property
    def segment(self) -> str | None:
        """
        Reads the bucket-agnostic segment identifier for this tar.
        """
        return self.cycle

    @staticmethod
    def dated(entry: TarInfo, staged: str) -> TarInfo:
        """
        Passes one entry unpacking into `staged` through tar's `data`
        filter, clearing the time `normalized` packs it at, so its file
        keeps the time it is written rather than the epoch.
        """
        return data_filter(entry, staged).replace(deep=False, mtime=None)

    def held(self, sizes: Mapping[str, int]) -> bool:
        """
        Reads whether the files `sizes` names, beside how many bytes each
        holds, carry the whole tar, as the tar itself or as legacy 1.x
        pieces each holding as many bytes as a release file allowed but
        the last.
        """
        pieces = self.pieces(sizes)

        return pieces == [self.asset] or (
            bool(pieces)
            and sizes[pieces[-1]] < Release.largest
            and all(sizes[piece] == Release.largest for piece in pieces[:-1])
        )

    @staticmethod
    def normalized(entry: TarInfo) -> TarInfo:
        """
        Clears the time, the owner, and the group of one entry, and gives it
        mode `0o644` whatever mode its file holds, so the same files always
        pack into the same bytes.
        """
        # A deep copy also copies the open tar the entry points back to, which raises.
        return entry.replace(
            deep  = False,
            gid   = 0,
            gname = "",
            mode  = 0o644,
            mtime = 0,
            uid   = 0,
            uname = ""
        )

    def pieces(self, names: Collection[str]) -> list[str]:
        """
        Picks out of `names` the files carrying the tar, the tar itself
        where `names` holds it and otherwise each legacy 1.x numbered piece
        from `.1` up to the first number `names` lacks.

        Returns:
            The files in the order the tar reads back from them, and none
            where `names` holds neither.
        """
        if self.asset in names:
            return [self.asset]

        return list(
            takewhile(
                names.__contains__,
                (f"{self.asset}.{piece}" for piece in count(1))
            )
        )

    def write(
        self,
        files     : Iterable[Path],
        *,
        directory : Path,
        root      : Path
    ) -> list[Path]:
        """
        Packs `files` into one atomic Zstandard tar named `asset` in
        `directory`, each under its path below `root` and in sorted order.

        Returns:
            A one-element list holding the written `.tar.zst` archive path.
        """
        return [self.write_measured(files, directory=directory, root=root).path]

    def write_measured(
        self,
        files     : Iterable[Path],
        *,
        directory : Path,
        root      : Path
    ) -> WrittenTar:
        """
        Packs `files` into one atomic Zstandard tar named `asset` in
        `directory`, counting exact uncompressed tar bytes and hashing the
        compressed output in a single pass.

        Args:
            files: Paths to include in the archive.
            directory: Target directory receiving the `.tar.zst` file.
            root: Root directory subtracted from each file path inside the
                  tar.

        Returns:
            `WrittenTar` recording path, digest, sizes, and file count.
        """
        directory.mkdir(exist_ok=True, parents=True)
        ordered   = sorted(files)
        raw_bytes = sum(path.stat().st_size + 512 for path in ordered) + 1024
        target    = directory / self.asset

        with Store.replacing(target) as partial:
            with partial.open("wb") as sink:
                hasher = _HashingWriter(sink)
                with ZstdFile(
                    hasher,
                    mode    = "w",
                    options = self.zstd_options(raw_bytes)
                ) as compressed:
                    counter = _CountingWriter(compressed)
                    with opened(fileobj=counter, mode="w|") as tar:
                        for file in ordered:
                            tar.add(
                                file,
                                arcname = file.relative_to(root),
                                filter  = self.normalized
                            )

        return WrittenTar(
            digest            = f"sha256:{hasher.hashed.hexdigest()}",
            files             = len(ordered),
            path              = target,
            size              = hasher.written,
            uncompressed_size = counter.written
        )

    @classmethod
    def zstd_options(cls, raw_bytes: int) -> dict[CompressionParameter, int | bool]:
        """
        Builds optimal Zstandard compression parameters for an archive
        of `raw_bytes` uncompressed bytes: level 3 with frame checksum,
        a window clamped to `[10, 27]` bits matching archive size, and
        long-distance matching enabled only at or above 16 MiB.

        Args:
            raw_bytes: Estimated uncompressed tar byte size.

        Returns:
            Mapping of `CompressionParameter` values for `ZstdFile`.
        """
        window_log = (
            min(27, max(10, (raw_bytes - 1).bit_length())) if raw_bytes > 1 else 10
        )

        return {
            CompressionParameter.checksum_flag                 : True,
            CompressionParameter.compression_level             : 3,
            CompressionParameter.enable_long_distance_matching :
                raw_bytes >= cls.ldm_threshold,
            CompressionParameter.window_log: window_log
        }


class Rebuild(StrEnum):
    """
    Each record of tables the package ships that a check rebuilds from the
    parts `parts.json` records, named for the task that rebuilds it, which
    `tidemark update` checks against the store and rebuilds where its check
    reads otherwise. The catalog's check replays the service answers its
    last rebuild recorded, and its rebuild asks each service again.
    """

    CATALOG  = auto()
    SCHEDULE = auto()
    COMPARE  = auto()
    MEASURE  = auto()

    @property
    def check(self) -> str:
        """
        Writes the command that compares a rebuild with the shipped tables
        and exits 1 where they differ, such as `mise run data:compare --
        --check`.
        """
        return f"{self.rebuild} -- --check"

    @property
    def reads(self) -> frozenset[Pack]:
        """
        Names each tar holding the directories `parts.json` files under the
        record's name, the catalog's own answers for the catalog, the Level
        2 Expert passes for the schedule, and every SWOT pass, gauge series,
        and GNSS rate for the comparison and the measures.
        """
        match self:
            case Rebuild.CATALOG  : return frozenset({Pack.CATALOG})
            case Rebuild.SCHEDULE : return frozenset({Pack.SWOT_EXPERT})
            case Rebuild.COMPARE | Rebuild.MEASURE:
                return frozenset(Pack) - {Pack.CATALOG, Pack.COAST, Pack.GEOID}

    @property
    def rebuild(self) -> str:
        """
        Writes the command that rebuilds the tables and records the parts
        they read, such as `mise run data:compare`.
        """
        return f"mise run data:{self}"


class Packed(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What `tidemark pack` packed one tar from, the fingerprint of the files
    of each record the tar holds beside the archive's SHA-256 and byte
    sizes, which it writes beside the tar once the tar is whole, as the
    file `Tar.packed` names, and reads back on the next pack, writing the
    tar again only where the data files differ or the archive fails SHA-256
    verification.
    """

    fingerprints: frozendict[str, Fingerprint]
    """
    The fingerprint of the files of each record the tar holds, under the
    record's directory below `data/`.
    """

    digest: str | None = None
    """
    SHA-256 digest of the packed `.tar.zst` archive (`sha256:<hex>`), when
    recorded by `write_measured`.
    """

    file_count: int | None = None
    """
    Number of files packed into the archive.
    """

    size: int | None = None
    """
    Compressed archive size in bytes.
    """

    uncompressed_size: int | None = None
    """
    Exact uncompressed tar byte count, avoiding decompression on incremental
    packs.
    """

    @property
    def hexdigest(self) -> str | None:
        """
        Reads the hexadecimal SHA-256 digest without its `sha256:` prefix.
        """
        return self.digest.removeprefix("sha256:") if self.digest else None

    def kept(self, directory: Path, tar: Tar) -> list[Path]:
        """
        Locates `tar` in `directory`, which a pack keeps where the recorded
        fingerprints match `self.fingerprints` and the archive verifies by
        SHA-256 (or legacy piece sizes where no digest was recorded).

        Returns:
            The tar path (or legacy pieces in order), and none where missing,
            stale, or corrupted.
        """
        recorded = Packed.recorded(directory, tar)
        if recorded is None or recorded.fingerprints != self.fingerprints:
            return []

        if recorded.hexdigest is not None:
            path = directory / tar.asset
            if path.is_file() and Fingerprint.digest(path) == recorded.hexdigest:
                return [path]
            return []

        sizes = {path.name: path.stat().st_size for path in directory.iterdir()}
        return (
            [directory / name for name in tar.pieces(sizes)] if tar.held(sizes) else []
        )

    def kept_record(self, directory: Path, tar: Tar) -> tuple[Path, Self] | None:
        """
        Verifies whether `directory` holds an up-to-date, SHA-256-verified
        single-file archive for `tar` with complete size metadata so
        incremental `pack` can reuse it without decompressing.

        Args:
            directory: Directory holding packed archives and JSON sidecars.
            tar: Archive descriptor to verify.

        Returns:
            `(archive_path, recorded_packed)` when valid, or `None`.
        """
        recorded = Packed.recorded(directory, tar)
        if (
            recorded                 is None
            or recorded.fingerprints != self.fingerprints
            or recorded.hexdigest    is None
            or recorded.size         is None
            or recorded.uncompressed_size is None
        ):
            return None

        path = directory / tar.asset
        if not path.is_file() or Fingerprint.digest(path) != recorded.hexdigest:
            return None

        return path, recorded

    @classmethod
    def recorded(cls, directory: Path, tar: Tar) -> Self | None:
        """
        Reads the record of what `tar` was packed from, as `write` writes it
        into `directory`.

        Returns:
            That record, or `None` where `directory` holds no such file or
            one this record cannot read.
        """
        try:
            return cls.model_validate_json((directory / tar.packed).read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def with_written(self, written: WrittenTar) -> Self:
        """
        Returns a copy populated with the archive digest, sizes, and file
        count measured by `Tar.write_measured`.
        """
        return self.model_copy(
            update = {
                "digest"            : written.digest,
                "file_count"        : written.files,
                "size"              : written.size,
                "uncompressed_size" : written.uncompressed_size
            }
        )

    def write(self, directory: Path, tar: Tar):
        """
        Writes the record into `directory` as the JSON file `Tar.packed`
        names for `tar`.
        """
        with Store.replacing(directory / tar.packed) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class Pin(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One file a release spans, as `packs.json` pins it, which the release
    carries itself or an earlier release carries under the same name and
    digest.
    """

    digest: str
    """
    The SHA-256 digest of the file, as GitHub lists it, such as
    `sha256:4f2a...`.
    """

    size: int
    """
    How many bytes the file holds.
    """

    release: str | None = None
    """
    The tag of the earlier release carrying the file, or none where the
    release the record ships in carries it.
    """

    @property
    def held(self) -> bool:
        """
        Reads whether the file `kept` locates exists at its size and
        verifies against its pinned SHA-256 digest.
        """
        return (
            self.kept.is_file()
            and self.kept.stat().st_size      == self.size
            and Fingerprint.digest(self.kept) == self.hexdigest
        )

    @property
    def hexdigest(self) -> str:
        """
        Reads the hexadecimal SHA-256 out of `digest`.
        """
        return self.digest.removeprefix("sha256:")

    @property
    def kept(self) -> Path:
        """
        Locates the file under its digest in hexadecimal, as `Release.kept`
        finds it.
        """
        return Release.kept(self.hexdigest)

    def asset(self, name: str) -> Asset:
        """
        Describes the file as the release carrying it lists it under `name`,
        whole under the pinned digest.
        """
        return Asset(digest=self.digest, name=name, state="uploaded")

    def located(self, name: str, releases: Iterable[Release]) -> Self:
        """
        Pins the file to the first of `releases` published carrying it whole
        under `name` and the pinned digest, leaving a pin that already names
        a release, or one no release carries so, as it stands.
        """
        if self.release is not None:
            return self

        return self.model_copy(
            update = {
                "release": next(
                    (
                        release.tag
                        for release in sorted(releases, key=attrgetter("published"))
                        if (asset := release.carried.get(name))
                        and asset.holds(self.hexdigest)
                    ),
                    None
                )
            }
        )


class Packs(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every file a release spans but its site, as `tidemark pack` pins them
    in the `packs.json` beside `parts.json`, meaning each tar or each of
    its pieces and the notice, beside the SHA-256 of the `parts.json` the
    pack ran beside, which `tidemark pack --check` compares with the one
    the package ships. A tar or piece an earlier release carries under the
    same name and digest is pinned to that release, and `gha:attach` uploads
    every other file a draft lacks from `Release.cache`, where the pack
    keeps each under its digest, and `gha:roll` publishes the draft once it
    carries every one.
    """

    assets: frozendict[str, Pin]
    """
    Each file a release spans under its name, beside the digest and the
    size GitHub lists for it and the earlier release carrying it.
    """

    parts: str
    """
    The SHA-256 digest of the `parts.json` the pack ran beside, in
    hexadecimal.
    """

    @property
    def uploaded(self) -> dict[str, Pin]:
        """
        Picks out each file the record pins that no earlier release carries,
        which the release the record ships in uploads itself.
        """
        return {name: pin for name, pin in self.assets.items() if pin.release is None}

    def agrees(self, parts: Path) -> bool:
        """
        Reads whether the file at `parts` hashes to the digest the record
        holds for `parts.json`.
        """
        return Fingerprint.digest(parts) == self.parts

    @classmethod
    def at(cls, ref: str) -> Self | None:
        """
        Reads the record the commit `ref` holds in the clone
        `Store.repository` resolves, through `Shipped`, or `None` where the
        commit holds none.
        """
        held = Shipped(checkout=Store.repository(), ref=ref).read(
            cls.destination().name
        )

        return cls.model_validate_json(held) if held else None

    def cache(self, directory: Path):
        """
        Links or copies each file the record pins from `directory` into
        `Release.cache`, under its digest in hexadecimal, sealed read-only
        at `0o444`, wherever the cache holds no verified file of that
        digest.
        """
        cache = Release.cache()
        cache.mkdir(exist_ok=True, parents=True)

        for name, pin in self.assets.items():
            if not pin.held:
                link_or_copy(directory / name, cache / pin.hexdigest, mode=0o444)

    @classmethod
    def checked_out(cls) -> list[Self]:
        """
        Reads the record the working tree of each worktree of the clone
        holds, as `Worktrees.read` lists them, committed or not, leaving out
        each worktree holding none or one this record cannot read.
        """
        shipped = cls.destination()
        if not shipped.is_relative_to(repository := Store.repository()):
            return []

        records = []
        for worktree in Worktrees.read(repository).paths:
            with suppress(FileNotFoundError, ValidationError):
                records.append(
                    cls.model_validate_json(
                        (worktree / shipped.relative_to(repository)).read_bytes()
                    )
                )

        return records

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `packs.json` the package ships beside `parts.json`,
        resolving it through the installed package.
        """
        return files("tidemark.sources.swot") / "manifests" / "packs.json"

    def differing(self, carried: Mapping[str, Asset]) -> list[str]:
        """
        Names each file of `uploaded` that `carried`, the files a draft
        carries under their names, lacks whole under the pinned digest, in
        the record's order.
        """
        return [
            name
            for name, pin in self.uploaded.items()
            if not ((asset := carried.get(name)) and asset.holds(pin.hexdigest))
        ]

    def keeping(
        self,
        earlier  : Self,
        packs    : Collection[Pack],
        releases : Collection[Release]
    ) -> Self:
        """
        Restores the pins `earlier` holds for each tar of `packs`, such as
        the tars a failed fetch left as they were, keeping every other pin
        the record holds, in the order of the packs with the notice last.
        A tar's pin naming no release is pinned to the first of `releases`
        carrying the file, as `Pin.located` pins it.

        Returns:
            The record with those pins in place of its own.
        """
        held = {pack: earlier if pack in packs else self for pack in Pack}

        return self.model_copy(
            update = {
                "assets": frozendict(
                    {
                        name: held[pack].assets[name].located(name, releases)
                        for pack in Pack
                        for name in pack.matching(held[pack].assets)
                    }
                    | {Release.notice: self.assets[Release.notice]}
                )
            }
        )

    def missing(self, names: Iterable[str]) -> list[str]:
        """
        Names each of `names` whose pinned file no cache holds, or one holds
        at another size, as `Pin.held` reads it, in the order given.
        """
        return [name for name in names if not self.assets[name].held]

    def packed(self, directory: Path, held: Collection[Pack]) -> dict[str, str]:
        """
        Reads the SHA-256 of each file each tar the record pins holds,
        as the `Packed` record `tidemark pack` wrote beside the tar in
        `directory` fingerprints it, under the file's path below `data/`,
        such as `swot/l3/unsmoothed/<part>.nc`, passing over each tar of
        `held`, whose pins name a tar an earlier pack wrote.

        Returns:
            Each file's digest in hexadecimal, and none for a tar `directory`
            holds no record of.
        """
        return {
            f"{folder}/{name}": digest
            for pack in Pack
            if pack not in held
            for tar in pack.tars(self.assets)
            if (record := Packed.recorded(directory, tar))
            for folder, fingerprint in record.fingerprints.items()
            for name, digest in fingerprint.digests.items()
        }

    @classmethod
    def pinned(cls, directory: Path, earlier: Collection[Release], parts: Path) -> Self:
        """
        Pins each file of a release `directory` holds, as `tidemark pack`
        leaves `data/packs/`, meaning each piece of each tar, as `Pack.tars`
        picks them out, and the notice, beside the digest of the file at
        `parts`. A piece one of `earlier` carries whole under its name
        and digest is pinned to the first published of them that does, as
        `Pin.located` pins it, whereas the notice is pinned to the release
        the record ships in. Each file is hashed on a pool of threads, as
        `Fingerprint.read` hashes.
        """
        names = {path.name for path in directory.iterdir()}
        paths = [
            directory / name
            for name in [
                *(
                    piece
                    for pack in Pack
                    for tar in pack.tars(names)
                    for piece in tar.pieces(names)
                ),
                Release.notice
            ]
        ]
        digests = Fingerprint.read(directory, paths).digests
        pins    = {
            path.name: Pin(
                digest = f"sha256:{digests[path.name]}",
                size   = path.stat().st_size
            )
            for path in paths
        }

        return cls(
            assets = frozendict(
                {
                    name: pin if name == Release.notice else pin.located(name, earlier)
                    for name, pin in pins.items()
                }
            ),
            parts = Fingerprint.digest(parts)
        )

    def prune(self):
        """
        Removes from `Release.cache` each file that neither the record,
        nor the record of a tag a replay in this checkout seeded, nor the
        record in the working tree of a worktree of the clone, nor the
        record `origin/main` holds as the clone last fetched it pins, as
        `replayed`, `checked_out`, and `at` read them, such as a tar an
        earlier `packs.json` pinned, once `gha:roll` has fetched `main` and
        published the release, the one run that prunes. It passes over a
        worktree whose record this one cannot read and removes nothing where
        it cannot read `origin/main`'s, so the tars of an update merged
        from a worktree since removed stay, and leaves a cache that a clone
        links to another checkout's as it stands, since that checkout's own
        `packs.json` decides what it keeps. A file another prune removed
        first is passed over.
        """
        cache = Release.cache()

        if cache.is_symlink() or not cache.is_dir():
            return

        records = [self, *self.replayed(), *self.checked_out()]
        try:
            records.extend(filter(None, [self.at("origin/main")]))
        except ValidationError:
            return

        pinned = {pin.hexdigest for record in records for pin in record.assets.values()}

        for path in cache.iterdir():
            if path.is_file() and path.name not in pinned:
                path.unlink(missing_ok=True)

    @classmethod
    def replayed(cls) -> list[Self]:
        """
        Reads the record each tag a replay seeded holds, as `at` reads it,
        one for each folder `Release.replays` holds, leaving out each tag
        holding none and the working tree's folder, which names no tag.
        """
        replays = Release.replays()

        return [
            record
            for folder in (replays.iterdir() if replays.is_dir() else ())
            if folder.is_dir() and (record := cls.at(folder.name)) is not None
        ]

    @classmethod
    def shipped(cls) -> Self | None:
        """
        Reads the record the package ships, or `None` where it ships none.
        """
        path = cls.destination()

        return cls.model_validate_json(path.read_bytes()) if path.is_file() else None

    def stale(self, carried: Iterable[str]) -> list[str]:
        """
        Names each file of a tar among `carried`, the files a draft carries,
        that `uploaded` does not name, such as a piece past a count that
        shrank or a tar an earlier release carries, in the order of the
        packs.
        """
        return [
            name
            for pack in Pack
            for name in pack.matching(carried)
            if name not in self.uploaded
        ]

    def tars(self, pack: Pack, tag: str) -> list[list[tuple[Asset, str]]]:
        """
        Lists each piece of each tar of `pack` the record pins, as the
        release carrying it lists it, beside that release's tag, where `tag`
        names the release the record ships in.

        Returns:
            Each tar's pieces, in the order `Pack.tars` reads them.
        """
        return [
            [
                ((pin := self.assets[name]).asset(name), pin.release or tag)
                for name in tar.pieces(self.assets)
            ]
            for tar in pack.tars(self.assets)
        ]

    def unmatched(self, directory: Path, records: Mapping[Tar, Packed]) -> list[str]:
        """
        Names each tar the record pins or `records` gives whose `Packed`
        record in `directory` has differing fingerprints, whose files there
        hash to other digests than the record pins, or that one of the
        two lacks, plus `NOTICE.md` when missing or mismatched against its
        pinned digest.

        Returns:
            Each unmatched asset name in sorted order.
        """
        pieces = {
            tar: tar.pieces(self.assets) for pack in Pack for tar in pack.tars(
                self.assets
            )
        }
        paths = [
            path
            for names in pieces.values()
            for name in names
            if (path := directory / name).is_file()
        ]
        if (
            Release.notice in self.assets
            and (notice_path := directory / Release.notice).is_file()
        ):
            paths.append(notice_path)

        digests = Fingerprint.read(directory, paths).digests
        bad     = {
            tar.asset
            for tar in pieces.keys() | records.keys()
            if tar not in pieces
            or tar not in records
            or (
                (recorded := Packed.recorded(directory, tar)) is None
                or recorded.fingerprints != records[tar].fingerprints
            )
            or any(
                digests.get(name) != self.assets[name].hexdigest for name in pieces[tar]
            )
        }

        if (
            Release.notice in self.assets
            and digests.get(Release.notice) != self.assets[Release.notice].hexdigest
        ):
            bad.add(Release.notice)

        return sorted(bad)

    def write(self):
        """
        Writes the record to the `packs.json` the package ships, laid out as
        `docs:render` lays out every JSON file git tracks.
        """
        self.destination().write_text(
            Document.laid(f"{self.model_dump_json()}\n"),
            encoding = "utf-8"
        )


class Release(BaseModel, extra="ignore", frozen=True):
    """
    One release the project's repository has published, as `gh release view`
    reads it, or as `gh release list` lists it, carrying none of its files.
    """

    # GitHub takes a release file under 2 GiB.
    largest: ClassVar[int] = 2**31 - 1

    media: ClassVar[str] = "talk-*.webm"
    """
    Glob pattern naming first-class non-pack talk video assets carried by a
    release and declared in `licenses.toml`.
    """

    notice: ClassVar[str] = "NOTICE.md"
    """
    The file a release carries every source's notice, every license, and
    the `Credit` of each tar in, as `tidemark pack` writes it beside the
    tars.
    """

    site: ClassVar[str] = "site.tar"
    """
    The file a release carries the site in, as the `🌊 Pages` workflow
    built it from the commit the release's tag is written at.
    """

    snapshot: ClassVar[str] = "snapshot.json"
    """
    The tracked OCI data snapshot manifest attached to each immutable release.
    """

    assets    : list[Asset]   = []
    published : AwareDatetime = Field(alias="publishedAt")
    tag       : str           = Field(alias="tagName")

    @property
    def carried(self) -> dict[str, Asset]:
        """
        Maps the name of each file the release carries to the file.
        """
        return {asset.name: asset for asset in self.assets}

    @property
    def named(self) -> str:
        """
        Names the release and how many days ago it was published, such as
        `release 0.4.0, published 2 days ago`.
        """
        return f"release {self.tag}, published {ago(self.published)}"

    @property
    def reached(self) -> bool:
        """
        Reads whether the version of the package running is this release's
        or a later one, as a checkout of its tag or of any commit after it
        reads, which a tag reading as no version, as one published from the
        browser can, is not.
        """
        try:
            return self.versioned <= Version(version("tidemark"))
        except InvalidVersion:
            return False

    @property
    def versioned(self) -> Version:
        """
        Reads the release's tag as a version, which orders a patch of an
        earlier release ahead of a later release whenever it was published.
        """
        return Version(self.tag)

    @classmethod
    def _from_rest(cls, entry: Mapping[str, object]) -> Self:
        """
        Validates one GitHub REST API release JSON object into a `Release`,
        rejecting drafts, prereleases, and entries without `published_at`.
        """
        if (
            entry.get("draft")
            or entry.get("prerelease")
            or not entry.get("published_at")
        ):
            raise Unseeded(
                f"release {entry.get('tag_name', '?')} is not published"
            )

        raw_assets = entry.get("assets", ())
        assets     = [
            {
                "digest"        : asset.get("digest"),
                "downloadCount" : asset.get("download_count", 0),
                "name"          : asset["name"],
                "state"         : asset.get("state", "uploaded")
            }
            for asset in (raw_assets if isinstance(raw_assets, Sequence) else ())
            if isinstance(asset, Mapping) and isinstance(asset.get("name"), str)
        ]

        try:
            return cls.model_validate(
                {
                    "assets"      : assets,
                    "publishedAt" : entry["published_at"],
                    "tagName"     : entry["tag_name"]
                }
            )
        except (KeyError, ValidationError) as error:
            raise Unseeded(
                f"release {entry.get('tag_name', '?')} is not published"
            ) from error

    @staticmethod
    def answered(*arguments: str) -> str:
        """
        Runs `gh` with `arguments`, with whichever login `gh` holds.

        Returns:
            What `gh` printed.

        Raises:
            Unseeded: When `gh` cannot run, or answers with an error, such
                      as a login that cannot read the private repository
                      or a repository with no published release, naming the
                      first line of what it answered.
        """
        try:
            ran = run(["gh", *arguments], capture_output=True, encoding="utf-8")
        except OSError as error:
            raise Unseeded(f"gh could not run ({error})") from error

        if ran.returncode:
            raise Release.refusal(ran.stderr, ran.returncode)

        return ran.stdout

    @staticmethod
    def cache() -> Path:
        """
        Locates the `.cache/releases/` beside the git directory every
        worktree of the clone shares, as `Worktrees.read` finds it, where
        each file a pack pins or a seed downloads is kept under its SHA-256,
        so a file outlives the worktree that packed it. A plain clone keeps
        it in its own `.cache/`.
        """
        return Worktrees.read(Store.repository()).root / ".cache" / "releases"

    def carries(self, pack: Pack) -> bool:
        """
        Tells whether the release spans a tar of `pack`, whole or in pieces,
        as `spanned` reads them.

        Raises:
            Unseeded: When the clone cannot read what the release spans, as
                      `spanned` sets out.
        """
        return bool(self.spanned(pack))

    @classmethod
    def carrying(cls, pack: Pack) -> Self:
        """
        Reads the release of the highest version the repository has
        published that carries the tar of `pack`, whole or in pieces,
        through `gh release view` on each release `listed` names, so a
        release published without the tar is passed over, as is each one
        `reached` reads as later than this code, which a checkout of a tag
        from 1.2.0 on therefore seeds from that tag's own tar whatever is
        published after it.

        Raises:
            Unseeded: When `gh` cannot read a release, as `gh` sets out,
                      or no release the repository has published carries
                      the tar.
        """
        for listed in sorted(
            filter(attrgetter("reached"), cls.listed()),
            key     = attrgetter("versioned"),
            reverse = True
        ):
            release = cls.tagged(listed.tag)

            if release.carries(pack):
                return release

        raise Unseeded(f"no release the repository has published carries {pack.asset}")

    @classmethod
    def chosen(cls, named: str) -> Self:
        """
        Reads the release `named` names, by its tag, or by a day written
        as `2026-10-29` for the newest release the repository has published
        by the end of that day in UTC, through `gh`, leaving out drafts
        and prereleases.

        Raises:
            Unseeded: When `gh` cannot read the release, no release was
                      published by the end of the day named, or the release
                      is unpublished.
        """
        return cls.tagged(cls.chosen_tag(named))

    @classmethod
    def chosen_tag(cls, named: str) -> str:
        """
        Resolves a release day as `chosen` does, passing a tag through
        without reading its release assets.
        """
        try:
            day = date.fromisoformat(named)
        except ValueError:
            tag = named
        else:
            ending = datetime.combine(day, time.max, UTC)
            if not (
                published := [each for each in cls.listed() if each.published <= ending]
            ):
                raise Unseeded(f"no release was published by the end of {day}")

            tag = max(published, key=attrgetter("published")).tag

        return tag

    @classmethod
    def download(cls, asset: Asset, tag: str) -> Path:
        """
        Takes `asset`, a file the release `tag` names carries, from `cache`,
        where it is kept under the SHA-256 GitHub lists for it and still
        reads as that digest, and downloads it there through `gh release
        download` otherwise. A download lands under a temporary name in
        `cache` and takes its digest's name once it reads as the digest
        GitHub lists.

        Returns:
            The file, once it reads as its listed digest.

        Raises:
            Unseeded: When `gh` fails to download the file, as `gh` sets
                      out, or the file differs from its listed digest or
                      GitHub lists none for it.
        """
        cache = cls.cache()
        cache.mkdir(exist_ok=True, parents=True)
        kept = cache / (asset.hexdigest or asset.name)

        if not (kept.is_file() and Fingerprint.digest(kept) == asset.hexdigest):
            with TemporaryDirectory(dir=cache, prefix=".download-") as landing:
                cls.gh(
                    "release",
                    "download",
                    tag,
                    "--dir",
                    landing,
                    "--pattern",
                    asset.name
                )
                downloaded = Path(landing, asset.name)
                asset.check(Fingerprint.digest(downloaded))
                chmod(downloaded, 0o444)
                downloaded.replace(kept)

        return kept

    @classmethod
    def download_anonymous(cls, asset: Asset, tag: str) -> Path:
        """
        Downloads a historical 1.x GitHub
        Release asset anonymously over HTTPS from
        `https://github.com/<repo>/releases/download/<tag>/<name>`,
        verifying its SHA-256 digest and sealing it read-only (`0o444`) in
        `Release.cache` without requiring `gh` authentication.

        Args:
            asset: Asset metadata carrying its expected SHA-256 digest.
            tag: Historical release tag such as `1.4.0`.

        Returns:
            Path to the cached, verified asset file.

        Raises:
            Unseeded: When download fails or the digest mismatches.
        """
        cache = cls.cache()
        cache.mkdir(exist_ok=True, parents=True)
        kept = cache / (asset.hexdigest or asset.name)

        if kept.is_file() and Fingerprint.digest(kept) == asset.hexdigest:
            return kept

        url = (
            f"https://github.com/{cls.repository()}/releases/download/"
            f"{tag}/{asset.name}"
        )
        try:
            with TemporaryDirectory(dir=cache, prefix=".download-") as landing:
                downloaded = Path(landing, asset.name)

                deadline = Deadline(TarPiece.deadline)

                def save(response: Response):

                    with response, downloaded.open("wb") as sink:
                        for chunk in deadline.chunks(response, 1024 * 1024):
                            if chunk:
                                sink.write(chunk)

                Fetched.answered(url, deadline=deadline, read=save, stream=True)
                deadline.limit()
                asset.check(Fingerprint.digest(downloaded))
                chmod(downloaded, 0o444)
                downloaded.replace(kept)
        except Unseeded:
            raise
        except Exception as error:
            raise Unseeded(
                f"could not download {asset.name} from release {tag} ({error})"
            ) from error

        return kept

    def downloaded(self, names: Iterable[str]) -> Iterator[Path]:
        """
        Takes each file of `names` the release carries through `download`,
        one at a time, so a file is downloaded only once the reader has
        taken the one before.

        Yields:
            Each file, once it reads as its listed digest.

        Raises:
            Unseeded: When a file cannot be downloaded or differs from its
                      listed digest, as `download` sets out.
        """
        for name in names:
            yield self.download(self.carried[name], self.tag)

    def downloaded_public(self, names: Iterable[str]) -> Iterator[Path]:
        """
        Takes each file of `names` the release carries through `downloaded`,
        falling back to `download_anonymous` when `gh` is unavailable or
        unauthenticated.
        """
        for name in names:
            try:
                yield from self.downloaded([name])
            except Unseeded as gh_error:
                try:
                    yield self.download_anonymous(self.carried[name], self.tag)
                except Unseeded:
                    raise gh_error from None

    @classmethod
    def every(cls) -> list[Self]:
        """
        Reads every release the repository has published, as `listed` lists
        them, beside every file each carries, as `tagged` reads it.

        Raises:
            Unseeded: When `gh` cannot read the releases, as `gh` sets out.
        """
        return [cls.tagged(listed.tag) for listed in cls.listed()]

    @staticmethod
    def extracted(pieces: Sequence[tuple[Asset, str]], staged: Path):
        """
        Unpacks the tar `pieces` spans into `staged`, reading each piece in
        order, as `TarPiece` reads it beside the tag of the release carrying
        it, as one stream through one zstd reader and tar's streaming `r|`
        reader, never joined on disk, each file the tar holds unpacked
        through `Tar.dated`. It reads the tar's zstd frame to the end, so
        each piece reads to its end and is checked there.
        """
        with (
            _Joined(TarPiece(*piece) for piece in pieces) as stream,
            ZstdFile(stream) as whole
        ):
            with opened(fileobj=whole, mode="r|") as tar:
                tar.extractall(staged, filter=Tar.dated)
            # The checksum ends the frame, past the tar's last block.
            whole.read()

    @classmethod
    def gh(cls, *arguments: str) -> str:
        """
        Runs `gh` with `arguments` on the repository `[project.urls]` names,
        through its `--repo`, as `answered` runs it.

        Raises:
            Unseeded: When `gh` cannot run or answers with an error, as
                      `answered` sets out.
        """
        return cls.answered(*arguments, "--repo", cls.repository())

    @staticmethod
    def kept(name: str) -> Path:
        """
        Locates the file `name` names in `Release.cache`, or in the
        `.cache/releases/` of a worktree of the clone where that folder
        lacks it, as `Worktrees.read` lists them, so a file a checkout keeps
        in its own cache is read where it stands.

        Returns:
            The first such file, or its place in `Release.cache` where none
            holds it.
        """
        cache = Release.cache()

        return next(
            (
                path
                for folder in [
                    cache,
                    *(
                        worktree / ".cache" / "releases"
                        for worktree in Worktrees.read(Store.repository()).paths
                    )
                ]
                if (path := folder / name).is_file()
            ),
            cache / name
        )

    @classmethod
    def listed(cls) -> list[Self]:
        """
        Lists every release the repository has published through `gh release
        list`, newest first, leaving out drafts and prereleases, each
        carrying none of its files.

        Raises:
            Unseeded: When `gh` cannot list the releases, as `gh` sets out.
        """
        return TypeAdapter(list[cls]).validate_json(
            cls.gh(
                "release",
                "list",
                "--exclude-drafts",
                "--exclude-pre-releases",
                "--limit",
                "1000",
                "--json",
                "publishedAt,tagName"
            )
        )

    @classmethod
    def listed_anonymous(cls) -> list[Self]:
        """
        Lists published releases anonymously over GitHub's public REST
        API, including each release's assets, without requiring `gh`
        authentication.

        Raises:
            Unseeded: When the public REST API cannot be reached or parsed.
        """
        url = f"https://api.github.com/repos/{cls.repository()}/releases"
        try:
            entries = Fetched.answered(
                url,
                headers  = {"Accept": "application/vnd.github+json"},
                per_page = "100",
                read     = lambda response: response.json()
            )
            if not isinstance(entries, list):
                raise Unseeded("GitHub releases API returned a non-list response")
            return [
                cls._from_rest(entry)
                for entry in entries
                if isinstance(entry, Mapping)
                and not entry.get("draft")
                and not entry.get("prerelease")
                and entry.get("published_at")
            ]
        except Unseeded:
            raise
        except Exception as error:
            raise Unseeded(
                f"could not list releases anonymously ({error})"
            ) from error

    @staticmethod
    def placed(root: Path, staged: Path):
        """
        Moves each file a tar unpacked into `staged`, its manifests among
        them, to its path below `root`, whichever code wrote the tar and
        whichever manifest it records, leaving out the `Credit.path` a tar
        packed before the notice carried the cut opens on.
        """
        copytree(
            staged,
            root,
            copy_function = replace,
            dirs_exist_ok = True,
            ignore        = ignore_patterns(Credit.path)
        )

    @staticmethod
    def refusal(said: str, status: int) -> Unseeded:
        """
        Names why `gh` exited with `status`, by the first line it wrote to
        its standard error, `said`, or by `status` where it wrote none.
        """
        return Unseeded(
            f"gh answered {(said.strip() or f'exit status {status}').splitlines()[0]}"
        )

    @staticmethod
    def replays() -> Path:
        """
        Locates `.cache/replay/`, where each replay keeps its clone in a
        folder named for its tag, as `Store.cache` resolves it.
        """
        return Store.cache("replay")

    @staticmethod
    def repository() -> str:
        """
        Reads the repository's owner and name off the `Repository` address
        `[project.urls]` names, such as `nucapstone/tidemark`.
        """
        return urlparse(Fetched.addresses()["Repository"]).path.strip("/")

    def restored(self, pack: Pack, root: Path):
        """
        Moves each file of the release's tar of `pack` to its path below
        `root`, as `unpacked` reads it and `placed` moves it.

        Raises:
            Unseeded: When the tar cannot be read, as `unpacked` sets out.
        """
        with self.unpacked(pack, root) as staged:
            pack.validate_inventory(staged, tag=self.tag)
            self.placed(root, staged)

    def served(self, pack: Pack) -> int:
        """
        Counts how many times GitHub has served the tars of `pack` the
        release carries itself, taken from the most served of their files,
        since a whole download reads every one once.
        """
        return max(
            (self.carried[name].downloads for name in pack.matching(self.carried)),
            default = 0
        )

    def spanned(self, pack: Pack) -> list[list[tuple[Asset, str]]]:
        """
        Lists each piece of each tar of `pack` the release spans, as
        the release carrying it lists it, beside that release's tag. The
        `packs.json` at the release's tag names them where it pins any file
        of `pack`, as `Packs.tars` reads them, and the files the release
        carries name them otherwise, as for a release published before a
        release could span another's files.

        Returns:
            Each tar's pieces, in the order `Pack.tars` reads them, and none
            where the release spans no tar of `pack`.

        Raises:
            Unseeded: When the release carries a cycle's tar of `pack` but
                      the clone holds no `packs.json` at its tag, since only
                      that record names the tars earlier releases carry.
        """
        if (pins := Packs.at(self.tag)) is not None and pack.matching(pins.assets):
            return pins.tars(pack, self.tag)

        if pins is None and any(
            tar.cycle for each in Pack for tar in each.tars(self.carried)
        ):
            raise Unseeded(
                f"{self.named}, spans tars of {pack.asset} that only the packs.json "
                "at its tag names, which this clone lacks. Run git fetch --tags"
            )

        return [
            [(self.carried[name], self.tag) for name in tar.pieces(self.carried)]
            for tar in pack.tars(self.carried)
        ]

    @classmethod
    @contextmanager
    def staged(
        cls,
        reason : str,
        root   : Path,
        tars   : Sequence[Sequence[tuple[Asset, str]]]
    ) -> Iterator[Path]:
        """
        Unpacks every one of `tars` at once, each a list of its pieces
        beside the tag of the release carrying each, into a staging
        directory under `root`, each as `extracted` reads it, and removes
        the directory once the block ends, however it ends.

        Yields:
            The staging directory, holding each file of the tars under its
            path below `data/`.

        Raises:
            Unseeded: When a piece cannot be downloaded or differs from
                      its listed digest, as `TarPiece` sets out, or,
                      naming `reason`, a tar ends early or differs from the
                      checksum its frame closes on, as where a release holds
                      some of its pieces or pieces of two packs.
        """
        root.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=root, prefix=".seed-") as staging:
            staged = Path(staging)

            try:
                with Fetched.pool(len(tars)) as threads:
                    list(
                        threads.map(cls.extracted, tars, repeat(staged))
                    )
            except (EOFError, ReadError, ZstdError) as error:
                raise Unseeded(reason) from error

            yield staged

    @classmethod
    def streamed(cls, asset: Asset, tag: str) -> Popen[bytes]:
        """
        Starts `gh release download` writing `asset`, a file the release
        `tag` names carries, to its standard output, which the process
        returned reads from, beside its standard error.

        Raises:
            Unseeded: When `gh` cannot run.
        """
        try:
            return Popen(
                [
                    "gh", "release", "download", tag, "--output",
                    "-", "--pattern", asset.name, "--repo",
                    cls.repository()
                ],
                stderr = PIPE,
                stdout = PIPE
            )
        except OSError as error:
            raise Unseeded(f"gh could not run ({error})") from error

    @classmethod
    def tagged(cls, tag: str) -> Self:
        """
        Reads the release `tag` names through `gh release view`, beside
        every file it carries.

        Raises:
            Unseeded: When `gh` cannot read the release, as `gh` sets out,
                      or the release is unpublished.
        """
        try:
            return cls.model_validate_json(
                cls.gh("release", "view", tag, "--json", "assets,publishedAt,tagName")
            )
        except ValidationError as error:
            raise Unseeded(f"release {tag} is not published") from error

    @classmethod
    def tagged_anonymous(cls, tag: str) -> Self:
        """
        Reads the published release `tag` names anonymously over GitHub's
        public REST API without requiring `gh` authentication.

        Raises:
            Unseeded: When the release cannot be read or is unpublished.
        """
        url = f"https://api.github.com/repos/{cls.repository()}/releases/tags/{tag}"
        try:
            entry = Fetched.answered(
                url,
                headers = {"Accept": "application/vnd.github+json"},
                read    = lambda response: response.json()
            )
            if not isinstance(entry, Mapping):
                raise Unseeded(f"release {tag} is not published")
            return cls._from_rest(entry)
        except Unseeded:
            raise
        except Exception as error:
            raise Unseeded(
                f"could not read release {tag} anonymously ({error})"
            ) from error

    @classmethod
    def tagged_public(cls, tag: str) -> Self:
        """
        Reads the release `tag` names through `tagged`, falling back to
        `tagged_anonymous` when `gh` is unavailable or unauthenticated.
        """
        try:
            return cls.tagged(tag)
        except Unseeded as gh_error:
            try:
                return cls.tagged_anonymous(tag)
            except Unseeded:
                raise gh_error from None

    @contextmanager
    def unpacked(self, pack: Pack, root: Path) -> Iterator[Path]:
        """
        Unpacks every tar of `pack` the release spans at once into a
        staging directory under `root`, from whichever release carries it,
        as `spanned` names them and `staged` unpacks them, removing from
        `Release.cache` only a kept piece that differs from its listed
        digest, as `TarPiece.end` sets out, and leaving every other file
        there to `Packs.prune`.

        Yields:
            The staging directory, holding each file of the tar under its
            path below `data/`.

        Raises:
            Unseeded: When the release spans no tar of `pack` or the clone
                      cannot read what it spans, as `spanned` sets out, or a
                      tar cannot be read, as `staged` sets out.
        """
        reason = f"{self.named}, carries no whole {pack.asset}"
        if not (tars := self.spanned(pack)):
            raise Unseeded(reason)

        with self.staged(reason, root, tars) as staged:
            yield staged


class _Joined(RawIOBase):
    """
    Read-only legacy 1.x stream helper concatenating multi-piece GitHub
    Release tar pieces in order, closing each once exhausted.
    """

    def __init__(self, pieces: Iterator[BinaryIO | RawIOBase]):
        """
        Opens the stream, which takes nothing from `pieces` before the first
        read.
        """
        super().__init__()
        self.piece  : BinaryIO | RawIOBase | None    = None
        self.pieces : Iterator[BinaryIO | RawIOBase] = pieces

    def close(self):
        """
        Closes the stream being read.
        """
        if not self.closed and self.piece is not None:
            self.piece.close()

        super().close()

    def readable(self) -> bool:
        """
        Reads whether the stream takes reads, which it always does.
        """
        return True

    def readinto(self, buffer: Buffer) -> int:
        """
        Reads into `buffer` from the stream being read, moving on to the
        next stream `pieces` yields wherever that one is read to its end.

        Returns:
            How many bytes it read, which is none once `pieces` yields no
            further stream.
        """
        while True:
            if self.piece is None:
                if (piece := next(self.pieces, None)) is None:
                    return 0

                self.piece = piece

            if read := self.piece.readinto(buffer):
                return read

            self.piece.close()
            self.piece = None


class TarPiece(RawIOBase):
    """
    One piece of a tar a seed reads, the file `asset` names, which the
    release `tag` names carries, read where `Release.kept` finds it under
    its digest, and otherwise through `gh release download` while each byte
    is written to a temporary folder in `Release.cache`. Every byte read
    passes through SHA-256, and at its end the piece is checked against
    the digest GitHub lists, a download then taking its digest's name in
    the cache.
    """

    def __init__(self, asset: Asset, tag: str):
        """
        Opens the piece, taking it from where `Release.kept` finds it, and
        starting its download otherwise.

        Raises:
            Unseeded: When `gh` cannot run, as `Release.streamed` sets out.
        """
        super().__init__()
        self.asset  = asset
        self.hashed = sha256()
        self.kept   = Release.cache() / (asset.hexdigest or asset.name)
        self.landing : TemporaryDirectory[str] | None = None
        self.process : Popen[bytes] | None            = None
        self.source  : IO[bytes] | None               = None
        self.written : BinaryIO | None                = None

        if (held := Release.kept(self.kept.name)).is_file():
            self.source = held.open("rb")
            return

        self.kept.parent.mkdir(exist_ok=True, parents=True)
        self.diagnostics  = bytearray()
        self.expired      = Event()
        self.process      = Release.streamed(asset, tag)
        self.reader       = Thread(daemon=True, target=self.drain)
        self.timer        = Timer(self.deadline, self.timeout)
        self.timer.daemon = True
        self.timer.start()
        self.reader.start()
        self.source  = self.process.stdout
        self.landing = TemporaryDirectory(dir=self.kept.parent, prefix=".download-")
        self.written = Path(self.landing.name, asset.name).open("wb")

    deadline: ClassVar[float] = 900

    def close(self):
        """
        Closes the piece, stopping a download still running and removing the
        temporary folder with whatever it holds.
        """
        if not self.closed:
            if self.source is not None:
                self.source.close()

            if self.process is not None:
                self.timer.cancel()
                self.process.kill()
                self.process.wait()
                self.reader.join()
                self.process.stderr.close()
            if self.written is not None:
                self.written.close()
                self.landing.cleanup()

        super().close()

    def drain(self):
        """
        Consume stderr concurrently, retaining a bounded diagnostic tail.
        """
        while chunk := self.process.stderr.read(65536):
            self.diagnostics.extend(chunk)
            del self.diagnostics[:-65536]

    def end(self):
        """
        Checks the piece once it is read to its end, the download's exit
        status first, then the digest it read as, and gives a download its
        digest's name in the cache.

        Raises:
            Unseeded: When `gh` exits with an error, as `Release.refusal`
                      names it beside the piece, or the piece differs from
                      its listed digest or GitHub lists none for it, a piece
                      `Release.cache` kept then removed from it so the next
                      seed downloads it, and one a worktree's own cache
                      keeps named by its path and left in place.
        """
        if self.process is not None:
            status = self.process.wait()
            self.timer.cancel()
            self.reader.join()
            if self.expired.is_set():
                raise Unseeded(f"Timed out downloading {self.asset.name}")
            if status:
                refused = Release.refusal(
                    self.diagnostics.decode(errors="replace"),
                    status
                )
                raise Unseeded(f"{refused} downloading {self.asset.name}")

        try:
            self.asset.check(self.hashed.hexdigest())
        except Unseeded as error:
            if self.written is None:
                self.kept.unlink(missing_ok=True)

                if (held := Path(self.source.name)) != self.kept:
                    raise Unseeded(f"{error}, as {held} keeps it") from error
            raise

        if self.written is not None:
            self.written.close()
            chmod(self.written.name, 0o444)
            Path(self.written.name).replace(self.kept)

    def readable(self) -> bool:
        """
        Reads whether the piece takes reads, which it always does.
        """
        return True

    def readinto(self, buffer: Buffer) -> int:
        """
        Reads into `buffer` from the piece, hashing each byte and writing it
        to the temporary folder where the piece is downloading, and checks
        the piece as `end` sets out once it is read to its end.

        Returns:
            How many bytes it read, which is none at the piece's end.
        """
        if read := self.source.readinto(buffer):
            taken = memoryview(buffer)[:read]
            self.hashed.update(taken)

            if self.written is not None:
                self.written.write(taken)
        else:
            self.end()

        return read

    def timeout(self):
        """
        Interrupt a stalled stdout read as well as a stalled wait.
        """
        self.expired.set()
        self.process.kill()


class Seeded(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one seed from the tar of `pack` did, which `tidemark fetch` prints
    as one line, the files it moved beside the release they came from after
    `Seeded` in the gutter, or why it moved none beside a stripe after
    `Notice`, as a notice prints.
    """

    pack: Pack
    """
    The tar the seed read.
    """

    release: str | None = None
    """
    The release the files came from, as `Release.named` names it.
    """

    taken: int = 0
    """
    How many files the seed moved into place.
    """

    why: str | None = None
    """
    Why the seed moved nothing, where `Unseeded` stopped it.
    """

    def __rich__(self) -> Table:
        """
        Sets the files moved beside the release, in the color of a finished
        step where the seed moved any and of one that found nothing new
        otherwise, or the tar beside why the seed moved nothing, in the
        color of a notice.
        """
        if self.why is not None:
            return indented(
                Text(
                    f"{self.pack.asset}  no {self.pack.named(1)} seeded, "
                    f"since {self.why}"
                ),
                status  = Status.NOTICE,
                striped = True,
                word    = "Notice"
            )

        return indented(
            Text(f"{self.pack.counted(self.taken)} from {self.release}"),
            status = Status.FINISHED if self.taken else Status.UNCHANGED,
            word   = "Seeded"
        )


def ago(instant: datetime) -> str:
    """
    Writes how many whole days before now `instant` sits, such as `2 days
    ago`, or `today` within a day of now.
    """
    days = (datetime.now(UTC) - instant).days

    return "today" if not days else f"{days} {'day' if days == 1 else 'days'} ago"
