"""
Reads a release the project's repository has published through `gh`, as
`Release`, beside `Asset`, one file it carries, `Milestone`, one milestone
whose title names the release it ships, and `Pack`, the Zstandard tar one
source's files or one SWOT file's travel in, which seeds a store from the
release `Release.carrying` reads, printing what it seeded as `Seeded`,
carries the `Credit` of its source, travels in `Pieces` wherever it is
too large for one release file, is written again only where `Packed` reads
otherwise, and is sent to a draft only where `Compared` reads otherwise,
and `ago`, which names how many days before now an instant sits. `tidemark
pack`, which the `data:pack` task runs, writes the tars `gha:attach` puts on
each weekly draft release, and `tidemark fetch` seeds from them.
"""

from collections.abc    import Buffer, Callable, Collection, Iterable, Iterator, Mapping, Sequence
from compression.zstd   import CompressionParameter, ZstdError, ZstdFile, zstd_version_info
from contextlib         import contextmanager
from datetime           import UTC, date, datetime, time, timedelta
from enum               import StrEnum, auto
from importlib.metadata import version
from io                 import BytesIO, RawIOBase
from itertools          import chain, count, takewhile
from more_itertools     import partition
from operator           import attrgetter
from os                 import replace
from packaging.version  import InvalidVersion, Version
from pathlib            import Path
from pydantic           import AwareDatetime, BaseModel, Field, TypeAdapter, ValidationError
from re                 import escape, fullmatch
from rich.table         import Table
from rich.text          import Text
from shlex              import join, split
from shutil             import copytree, ignore_patterns
from subprocess         import run
from tarfile            import ReadError, TarInfo, open as opened
from tempfile           import TemporaryDirectory
from typing             import BinaryIO, ClassVar, Self
from urllib.parse       import urlparse

from tidemark.site.citations.licenses    import Licensing
from tidemark.site.citations.schemas     import Bibliography
from tidemark.site.identity.terminal     import Status, Unit, indented
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.store      import Fingerprint, Store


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

    def check(self, path: Path):
        """
        Compares the SHA-256 digest of the file at `path` with the one
        GitHub lists for the asset.

        Raises:
            Unseeded: When the two differ or GitHub lists none.
        """
        if not self.lists(read := Fingerprint.digest(path)):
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


class Compared(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How the files of one tar a draft release carries compare with the files
    `data/packs/` holds for it, as `Pack.compared` reads them. `gha:attach`
    keeps, deletes, and uploads each file by it, and `gha:roll` publishes
    only once no file differs.
    """

    kept: tuple[str, ...]
    """
    Each file the pack holds that the draft carries whole under the same
    name and the same SHA-256 digest.
    """

    lacking: tuple[str, ...]
    """
    Each file the pack holds that the draft does not keep, in the order a
    seed reads them.
    """

    stale: tuple[str, ...]
    """
    Each file of the tar the draft carries that it does not keep, the tar
    itself or a numbered piece whatever its number.
    """

    @property
    def differing(self) -> list[str]:
        """
        Names each file the draft and the pack hold otherwise, `stale` and
        then `lacking`, a file in both named once.
        """
        return list(dict.fromkeys([*self.stale, *self.lacking]))


class Credit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The credit a tar carries for what it holds, which `Pack.write` writes
    into the tar as `path`, a file no seed moves into `data/`, declared once
    for each source on the record that fetches it.
    """

    path: ClassVar[str] = "CREDITS.md"

    cut: str
    """
    How the fetch cut the files the tar holds from what the source serves.
    """

    @classmethod
    def entry(cls, text: str) -> tuple[TarInfo, BytesIO]:
        """
        Builds the tar entry of the credits file, `path` holding `text`,
        with no time, owner, or group of its own, beside the stream of its
        bytes.
        """
        encoded   = text.encode()
        info      = TarInfo(cls.path)
        info.size = len(encoded)

        return info, BytesIO(encoded)

    def text(
        self,
        asset        : str,
        bibliography : Bibliography,
        licensing    : Licensing
    ) -> str:
        """
        Writes the credits file of `asset` as Markdown, its heading naming
        each source `licensing` lists the asset under above how the fetch
        cut the files and the notice of each of those sources and of every
        license `licensing` names the asset under.
        """
        names = ", ".join(each.name for each in licensing.holding(asset).values())

        return "\n\n".join(
            [
                f"# Credits for {names}",
                self.cut,
                *licensing.notices(asset, bibliography)
            ]
        ) + "\n"


class Milestone(BaseModel, extra="ignore", frozen=True):
    """
    One milestone of the project's repository as GitHub's REST API describes
    it, whose title names the release it ships, and of which the open one
    of the lowest version ships next, as `gha:roll` reads it and `tidemark
    schedule` and `tidemark excerpt` name it.
    """

    description : str | None
    due_on      : datetime | None
    number      : int
    title       : str

    @property
    def due(self) -> date | None:
        """
        Reads the calendar date of `due_on`, the one part of it GitHub
        keeps.
        """
        return self.due_on and self.due_on.date()

    @property
    def following(self) -> date | None:
        """
        Dates the day a week after the milestone's due date, where it has
        one.
        """
        return self.due and self.due + timedelta(weeks=1)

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

    def bump(self, current: str) -> str:
        """
        Writes the `mise run bump` moving the version `current` to the one
        the milestone ships, with the `--major` or `--patch` its task takes
        where the milestone moves the major or the patch part.
        """
        now  = Version(current)
        part = (
            " -- --major" if self.line.major > now.major
            else "" if self.line.minor > now.minor
            else " -- --patch"
        )

        return f"mise run bump{part}"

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

    @classmethod
    def upcoming(cls, current: str) -> Self | None:
        """
        Reads the open milestone shipping the earliest release after the
        version `current`, as `opened` lists them, or `None` where `gh`
        cannot list the milestones or none open ships a later release.
        """
        try:
            opened = cls.opened()
        except Unseeded:
            return None

        released = Version(current)

        return cls.earliest(each for each in opened if each.line > released)


class Pack(StrEnum):
    """
    The tar a release carries for each source a fetch reads, holding each
    file under its path below `data/`, named for the service its files
    come from where two services share a directory under `data/`, for that
    directory where one service fills it, and for the SWOT passes, one
    for each file of PO.DAAC's Level 2 product the fetch keeps and one for
    AVISO's Level 3 Unsmoothed file, each holding the file's manifest and
    its parts, since a fetch reads each part's samples again from the part.

    A Level 3 part holds the lines and the pixels of a pass within reach
    of a gauge, the variables the tables read beside `ssha_unedited`, and
    what `AvisoSubset.added` names, which makes it a Value-Added Product,
    modified from the product while keeping its data structure (§1c of the
    AVISO License). §3.2 bars sharing the original, unmodified files through
    a platform for onward mass distribution, so a release carries only such
    parts, credited as §3.1 asks, and `tidemark pack` refuses a tar holding
    any other.

    `CATALOG` holds the service answers the station catalog was last rebuilt
    from.
    """

    CATALOG            = auto()
    COAST              = auto()
    COOPS              = auto()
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
        Names the file the tar is attached to a release as, such as
        `coops.tar.zst`, and the name each of its pieces extends.
        """
        return f"{self}.tar.zst"

    @property
    def packed(self) -> str:
        """
        Names the file `tidemark pack` writes `Packed` to beside the tar,
        such as `coops.json`.
        """
        return f"{self}.json"

    @property
    def pooled(self) -> bool:
        """
        Reads whether the tar's files are fetched through a pool of worker
        processes, as each SWOT tar's are, a fetch `fetch_all` runs alone so
        two such pools never hold memory at once.
        """
        return self.startswith("swot-")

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
            Pack.ERDDAP             : ("ERDDAP", Unit.RANGE),
            Pack.GEOID              : ("GEOID18", Unit.GRID),
            Pack.GNSS               : ("NGL", Unit.TABLE),
            Pack.SWOT_EXPERT        : ("Level 2 Expert", Unit.PASS),
            Pack.SWOT_L3_UNSMOOTHED : ("Level 3 Unsmoothed", Unit.PASS),
            Pack.SWOT_UNSMOOTHED    : ("Level 2 Unsmoothed", Unit.PASS),
            Pack.USGS               : ("USGS", Unit.RANGE)
        }[self]

    def compared(
        self,
        carried : Mapping[str, Asset],
        digests : Mapping[str, str]
    ) -> Compared:
        """
        Compares the files of the tar a draft carries, `carried` naming each
        file it carries, with the files `digests` names beside the SHA-256
        digest of each, in hexadecimal, as `data/packs/` holds them.

        A file the pack holds is kept where the draft carries it whole under
        the same name with the same digest, and every other file of the tar
        on the draft differs:

        - One listing no digest or another
        - One in a state other than `uploaded`
        - One the pack holds under no such name, such as a piece past a
          count that shrank
        """
        lacking, kept = map(
            tuple,
            partition(
                lambda name: name in carried and carried[name].holds(digests[name]),
                self.pieces(digests)
            )
        )

        return Compared(
            kept    = kept,
            lacking = lacking,
            stale   = tuple(name for name in self.matching(carried) if name not in kept)
        )

    def counted(self, files: int) -> str:
        """
        Counts `files` of the tar in the unit each one holds, such as `1,561
        NOAA months` or `1 Level 2 Expert pass`.
        """
        return f"{files:,} {self.named(files)}"

    def fetch(self, *, refresh: bool = False) -> str:
        """
        Writes the command that fetches the files the tar holds into
        `data/` from their source, which `gha:attach` runs before it packs
        and a pack finding none of them names, answering the SWOT fetch's
        prompt ahead of time and asking NGL for its newest table, and
        under `refresh` asking every other source for every file again. The
        catalog's answers come from the catalog's check, which seeds and
        replays what the last rebuild recorded, asking no service, and takes
        no `refresh`.
        """
        if self is Pack.CATALOG:
            return "mise run data:catalog -- --check"

        task = {
            Pack.COAST              : "data:fetch:coast",
            Pack.COOPS              : "data:fetch:gauges",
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
    def fetch_all(cls, *, refresh: bool = False) -> list[str]:
        """
        Writes the `mise run` commands running every command `fetches`
        lists, first one running every fetch of a tar `pooled` leaves out
        at once, as many jobs as commands, joined by mise's `:::`, then each
        fetch of a `pooled` tar alone, in turn, skipping its dependencies,
        since the coastline each SWOT fetch cuts to runs in the first.

        Returns:
            The commands, in the order they run.
        """
        alone         = {pack.fetch(refresh=refresh) for pack in cls if pack.pooled}
        shared, apart = (
            [[word for word in split(command)[2:] if word != "--"] for command in part]
            for part in partition(alone.__contains__, cls.fetches(refresh=refresh))
        )

        return [
            f"mise run --jobs={len(shared)} {' ::: '.join(map(join, shared))}",
            *(join(["mise", "run", "--skip-deps", *task]) for task in apart)
        ]

    @classmethod
    def fetches(cls, *, refresh: bool = False) -> list[str]:
        """
        Lists the command each tar's files are fetched by, as `fetch` writes
        it under `refresh`, once each in the order of the packs, the one
        list `gha:attach` and `tidemark update` both run.
        """
        return list(dict.fromkeys(pack.fetch(refresh=refresh) for pack in cls))

    def held(self, sizes: Mapping[str, int]) -> bool:
        """
        Reads whether the files `sizes` names, beside how many bytes each
        holds, carry the whole tar, as the tar itself or as pieces each
        holding as many bytes as a release file allows but the last, which
        holds fewer, since `write` fills each piece to that size before it
        opens the next.
        """
        pieces = self.pieces(sizes)

        return pieces == [self.asset] or (
            bool(pieces)
            and sizes[pieces[-1]] < Release.largest
            and all(sizes[piece] == Release.largest for piece in pieces[:-1])
        )

    def matching(self, names: Iterable[str]) -> list[str]:
        """
        Picks out of `names` every file of the tar, the tar itself and each
        numbered piece whatever its number, such as a piece an earlier pack
        wrote past the count of the latest, in the order of `names`.
        """
        return [
            name for name in names if fullmatch(rf"{escape(self.asset)}(\.\d+)?", name)
        ]

    def named(self, files: int) -> str:
        """
        Names what `files` of the tar hold without the count, in the
        singular for one and the plural otherwise, such as `NOAA month`.
        """
        return f"{self.unit[0]} {self.unit[1].counted(files)}"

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
        Picks out of `names` the files a release or `data/packs/` carries
        the tar in, the tar itself where `names` holds it and otherwise each
        piece `write` numbers, such as `swot-unsmoothed.tar.zst.1`, from the
        first up to the first number `names` lacks.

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
        instant the release was published, and handing `take` those records
        beside the directory the tar is unpacked in under `data/`.

        Args:
            lagging : Names the records lacking what a release published at
                      the instant given could hold.
            take    : Moves what each of those records lacks out of the
                      unpacked tar, returning how many files it moved.
            release : The release to seed from, as `Release.chosen` reads
                      it, or nothing for the newest release carrying the
                      tar.

        Returns:
            How many files it seeded beside the release, or, where `Unseeded`
            stopped the seed, why it seeded none, and `None` where `lagging`
            names no record.
        """
        try:
            if release is None:
                release = Release.carrying(self)
            elif not release.carries(self):
                raise Unseeded(f"release {release.tag} carries no {self.asset}")

            if not (wanted := lagging(release.published)):
                return None

            with release.unpacked(self, Store().root) as staged:
                taken = take(wanted, staged)
        except Unseeded as why:
            return Seeded(pack=self, why=str(why))

        return Seeded(pack=self, release=release.named, taken=taken)

    def write(
        self,
        files     : Iterable[Path],
        *,
        credits   : str,
        directory : Path,
        root      : Path
    ) -> list[Path]:
        """
        Packs into the tar named `asset` in `directory` the `credits` text
        `Credit.text` writes as `Credit.path`, followed by `files`, each
        under its path below `root` and in the order of those paths. A tar
        reaching the 2 GiB GitHub allows a release file is written across
        numbered pieces, as `Pieces` sets out. The tar's zstd frame closes
        on the checksum of its content, which `Release.unpacked` reads.

        Returns:
            The tar, or its pieces in order.
        """
        directory.mkdir(exist_ok=True, parents=True)

        with Pieces(path=directory / self.asset, size=Release.largest) as written:
            # Level 10 packs the ERDDAP gauges 12% smaller than zstd's default of 3,
            # and a 2^27-byte window is the largest zstd's default reader opens.
            with opened(
                fileobj = written,
                mode    = "w:zst",
                options = {
                    CompressionParameter.checksum_flag                 : True,
                    CompressionParameter.compression_level             : 10,
                    CompressionParameter.enable_long_distance_matching : True,
                    CompressionParameter.window_log: 27
                }
            ) as tar:
                tar.addfile(*Credit.entry(credits))

                for file in sorted(files):
                    tar.add(
                        file,
                        arcname = file.relative_to(root),
                        filter  = self.normalized
                    )

        return written.paths


class Rebuild(StrEnum):
    """
    Each record of tables the package ships that a check rebuilds from the
    parts `parts.json` records, named for the task that rebuilds it, which
    `gha:attach` checks against the store before a release and `tidemark
    update` rebuilds where its check reads otherwise.
    """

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
    def rebuild(self) -> str:
        """
        Writes the command that rebuilds the tables and records the parts
        they read, such as `mise run data:compare`.
        """
        return f"mise run data:{self}"


class Packed(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What `tidemark pack` packed one tar from, which it writes beside the tar
    once the tar is whole, as the file `Pack.packed` names, and reads back
    on the next pack, writing the tar again only where the two differ:

    - The fingerprint of each record whose files the tar holds
    - The text of the `CREDITS.md` the tar opens on
    - The SHA-256 digest of this module, which writes every tar
    - The version of the zstd library compressing it
    """

    credits: str
    """
    The text of the `CREDITS.md` the tar opens on, as `Credit.text` writes
    it.
    """

    fingerprints: frozendict[str, Fingerprint]
    """
    The fingerprint of each record whose files the tar holds, under the
    record's directory below `data/`.
    """

    code: str = Field(default_factory=lambda: Fingerprint.digest(Path(__file__)))
    """
    The SHA-256 digest of the module writing each tar, in hexadecimal.
    """

    zstd: tuple[int, ...] = zstd_version_info
    """
    The version of the zstd library compressing the tar, as its major, its
    minor, and its release number.
    """

    def kept(self, directory: Path, pack: Pack) -> list[Path]:
        """
        Locates the tar of `pack` in `directory`, which a pack keeps where
        the record of what it was packed from reads the same as this one
        and the tar is whole, as `Pack.held` reads the sizes of the files
        beside it.

        Returns:
            The tar, or its pieces in order, and none where `recorded` reads
            no record or one reading otherwise, or the tar is not whole.
        """
        if Packed.recorded(directory, pack) != self:
            return []

        sizes = {path.name: path.stat().st_size for path in directory.iterdir()}

        return (
            [directory / name for name in pack.pieces(sizes)]
            if pack.held(sizes)
            else []
        )

    @classmethod
    def recorded(cls, directory: Path, pack: Pack) -> Self | None:
        """
        Reads the record of what the tar of `pack` was packed from, as
        `write` writes it into `directory`.

        Returns:
            That record, or `None` where `directory` holds no such file or
            one this record cannot read.
        """
        try:
            return cls.model_validate_json((directory / pack.packed).read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def write(self, directory: Path, pack: Pack):
        """
        Writes the record into `directory` as the JSON file `Pack.packed`
        names for `pack`.
        """
        (directory / pack.packed).write_text(
            self.model_dump_json(indent=2) + "\n",
            encoding = "utf-8"
        )


class Release(BaseModel, extra="ignore", frozen=True):
    """
    One release the project's repository has published, as `gh release view`
    reads it, or as `gh release list` lists it, carrying none of its files.
    """

    # GitHub takes a release file under 2 GiB.
    largest: ClassVar[int] = 2**31 - 1

    notice: ClassVar[str] = "NOTICE.md"
    """
    The file a release carries every source's notice and every license in,
    as `tidemark pack` writes it beside the tars.
    """

    site: ClassVar[str] = "site.tar"
    """
    The file a release carries the site in, as the `🌊 Pages` workflow
    built it from the commit the release's tag is written at.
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
            said = ran.stderr.strip() or f"exit status {ran.returncode}"
            raise Unseeded(f"gh answered {said.splitlines()[0]}")

        return ran.stdout

    @staticmethod
    def cache() -> Path:
        """
        Locates `.cache/releases/`, where each file a seed downloads is kept
        under its SHA-256, as `Store.cache` resolves it.
        """
        return Store.cache("releases")

    def carries(self, pack: Pack) -> bool:
        """
        Tells whether the release carries the tar of `pack`, whole or in
        pieces.
        """
        return bool(pack.pieces(self.carried))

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

        return cls.tagged(tag)

    def downloaded(self, names: Iterable[str]) -> Iterator[Path]:
        """
        Takes each file of `names` the release carries from `cache`, where
        it is kept under the SHA-256 GitHub lists for it and still reads as
        that digest, and downloads it there through `gh release download`
        otherwise, one at a time, so a file is downloaded only once the
        reader has taken the one before. A download lands under a temporary
        name in `cache` and takes its digest's name once it reads as the
        digest GitHub lists.

        Yields:
            Each file, once it reads as its listed digest.

        Raises:
            Unseeded: When `gh` fails to download a file, as `gh` sets out,
                      or a file differs from its listed digest or GitHub
                      lists none for it.
        """
        cache = self.cache()
        cache.mkdir(exist_ok=True, parents=True)

        for name in names:
            asset = self.carried[name]
            kept  = cache / (asset.hexdigest or name)

            if not (kept.is_file() and Fingerprint.digest(kept) == asset.hexdigest):
                with TemporaryDirectory(dir=cache, prefix=".download-") as landing:
                    self.gh(
                        "release",
                        "download",
                        self.tag,
                        "--dir",
                        landing,
                        "--pattern",
                        name
                    )
                    asset.check(Path(landing, name))
                    Path(landing, name).replace(kept)

            yield kept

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

    @staticmethod
    def repository() -> str:
        """
        Reads the repository's owner and name off the `Repository` address
        `[project.urls]` names, such as `nucapstone/tidemark`.
        """
        return urlparse(Fetched.addresses()["Repository"]).path.strip("/")

    def restored(self, pack: Pack, root: Path):
        """
        Moves each file of the release's tar of `pack`, its manifests among
        them, to its path below `root`, whichever code wrote the tar and
        whichever manifest it records, leaving out the `Credit.path` it
        opens on, as `unpacked` reads it.

        Raises:
            Unseeded: When the tar cannot be read, as `unpacked` sets out.
        """
        with self.unpacked(pack, root) as staged:
            copytree(
                staged,
                root,
                copy_function = replace,
                dirs_exist_ok = True,
                ignore        = ignore_patterns(Credit.path)
            )

    def served(self, pack: Pack) -> int:
        """
        Counts how many times GitHub has served the tar of `pack`, taken
        from its most served piece, since a whole download reads every piece
        once.
        """
        return max(
            (self.carried[name].downloads for name in pack.pieces(self.carried)),
            default = 0
        )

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

    @contextmanager
    def unpacked(self, pack: Pack, root: Path) -> Iterator[Path]:
        """
        Unpacks the release's tar of `pack` into a staging directory under
        `root`, reading the tar, or each of its pieces in order, as one
        stream through one zstd reader and tar's streaming `r|` reader,
        never joined on disk, where each file is taken from the download
        cache or downloaded into it and checked as `downloaded` sets out,
        and each file the tar holds is unpacked through tar's `data` filter.
        It reads the tar's zstd frame to the end and removes the directory
        once the block ends, however it ends.

        Yields:
            The staging directory, holding each file of the tar under its
            path below `data/`.

        Raises:
            Unseeded: When a file cannot be downloaded or differs from its
                      listed digest, as `downloaded` sets out, or the tar
                      ends early or differs from the checksum its frame
                      closes on, as where the release holds some of its
                      pieces or pieces of two packs.
        """
        root.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=root, prefix=".seed-") as staging:
            staged = Path(staging)

            try:
                with (
                    Joined(self.downloaded(pack.pieces(self.carried))) as stream,
                    ZstdFile(stream) as whole
                ):
                    with opened(fileobj=whole, mode="r|") as tar:
                        tar.extractall(staged, filter="data")
                    # The checksum ends the frame, past the tar's last block.
                    whole.read()
            except (EOFError, ReadError, ZstdError) as error:
                raise Unseeded(
                    f"{self.named}, carries no whole {pack.asset}"
                ) from error

            yield staged


class Joined(RawIOBase):
    """
    A stream reading each file `paths` yields in turn as one, such as a tar
    and each piece `Pieces` wrote it across, leaving each file in place.
    """

    def __init__(self, paths: Iterator[Path]):
        """
        Opens the stream, which takes no file from `paths` before the first
        read.
        """
        super().__init__()
        self.paths : Iterator[Path]  = paths
        self.piece : BinaryIO | None = None

    def close(self):
        """
        Closes the file being read, leaving it in place.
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
        Reads into `buffer` from the file being read, moving on to the next
        file `paths` yields wherever that file is read to its end.

        Returns:
            How many bytes it read, which is none once `paths` yields no
            further file.
        """
        while True:
            if self.piece is None:
                if (path := next(self.paths, None)) is None:
                    return 0

                self.piece = path.open("rb")

            if read := self.piece.readinto(buffer):
                return read

            self.piece.close()
            self.piece = None


class Pieces(RawIOBase):
    """
    A stream written across numbered files beside `path`, `<name>.1` and on,
    each holding at most `size` bytes, where a stream filling one file alone
    is renamed to `path` once it closes.
    """

    def __init__(self, *, path: Path, size: int):
        """
        Opens the stream, which creates no file before the first bytes
        arrive.
        """
        super().__init__()
        self.filled             = 0
        self.path               = path
        self.paths : list[Path] = []
        self.piece : BinaryIO | None = None
        self.size = size

    def close(self):
        """
        Closes the piece being written and renames a lone piece to `path`.
        """
        if not self.closed:
            if self.piece is not None:
                self.piece.close()
            if len(self.paths) == 1:
                self.paths = [self.paths[0].replace(self.path)]

        super().close()

    def writable(self) -> bool:
        """
        Reads whether the stream takes writes, which it always does.
        """
        return True

    def write(self, data: Buffer) -> int:
        """
        Writes `data` to the piece being written, opening the next piece
        wherever the current one holds `size` bytes.

        Returns:
            How many bytes it wrote, which is every byte of `data`.
        """
        view    = memoryview(data).cast("B")
        written = 0

        while written < view.nbytes:
            if self.piece is None or self.filled == self.size:
                if self.piece is not None:
                    self.piece.close()
                self.paths.append(
                    self.path.with_name(f"{self.path.name}.{len(self.paths) + 1}")
                )
                self.piece  = self.paths[-1].open("wb")
                self.filled = 0

            taken        = view[written : written + self.size - self.filled]
            self.filled += self.piece.write(taken)
            written     += len(taken)

        return written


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
