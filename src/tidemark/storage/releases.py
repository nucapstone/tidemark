"""
Reads a release the project's repository has published through `gh`, as
`Release`, beside `Asset`, one file it carries, and `Pack`, the Zstandard
tar one source's files or one SWOT file's travel in, which seeds a store
from the newest release carrying it, printing what it seeded as `Seeded`,
carries the `Credit` of its source, and travels in `Pieces` wherever it is
too large for one release file. `tidemark pack`, which the `data:pack` task
runs, writes the tars `gha:attach` puts on each weekly draft release, and
`tidemark fetch` seeds from them.
"""

from collections.abc  import Buffer, Callable, Collection, Iterable, Iterator, Mapping, Sequence
from compression.zstd import CompressionParameter, ZstdError, ZstdFile
from contextlib       import contextmanager
from datetime         import UTC, date, datetime, time
from enum             import StrEnum, auto
from io               import BytesIO, RawIOBase
from itertools        import count, takewhile
from operator         import attrgetter
from pathlib          import Path
from pydantic         import AwareDatetime, BaseModel, Field, TypeAdapter, ValidationError
from re               import escape, fullmatch
from rich.table       import Table
from rich.text        import Text
from subprocess       import run
from tarfile          import ReadError, TarInfo, open as opened
from tempfile         import TemporaryDirectory
from typing           import BinaryIO, ClassVar, Self
from urllib.parse     import urlparse

from tidemark.citations.schemas  import Bibliography
from tidemark.gauges.schemas     import Fetched
from tidemark.identity.terminal  import Status, Unit, indented
from tidemark.storage.exceptions import Unseeded
from tidemark.storage.store      import Fingerprint, Store


class Asset(BaseModel, extra="ignore", frozen=True):
    """
    One file a release carries, as `gh release view` lists it, beside the
    SHA-256 digest GitHub lists for it, such as `sha256:4f2a...`, which an
    asset uploaded before GitHub recorded digests carries none of.
    """

    digest : str | None
    name   : str

    @property
    def hexdigest(self) -> str | None:
        """
        Reads the hexadecimal SHA-256 out of the digest GitHub lists, the
        name the download cache files the asset under, or `None` where
        GitHub lists none.
        """
        return self.digest.removeprefix("sha256:") if self.digest else None

    def check(self, path: Path):
        """
        Compares the SHA-256 digest of the file at `path` with the one
        GitHub lists for the asset.

        Raises:
            Unseeded: When the two differ or GitHub lists none.
        """
        if (read := f"sha256:{Fingerprint.digest(path)}") != self.digest:
            raise Unseeded(
                f"{self.name} reads as {read}, where GitHub lists "
                f"{self.digest or 'no digest'}"
            )


class Credit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The credit a tar carries for the source its files come from, which
    `Pack.write` writes into the tar as `path`, a file no seed moves into
    `data/`, declared once for each source on the record that fetches it.
    """

    path: ClassVar[str] = "CREDITS.md"

    cut: str
    """
    How the fetch cut the files the tar holds from what the source serves.
    """

    producer: str
    """
    Who produced the data and who distributes them, as the source names
    them.
    """

    quoted: tuple[str, ...]
    """
    Each passage of the source's terms a copy shared onward keeps, quoted
    as the terms state it.
    """

    source: str
    """
    The source, as the file's heading names it.
    """

    terms: str
    """
    The address the source publishes its terms at.
    """

    cited: tuple[str, ...] = ()
    """
    The key of each entry in `docs/references.bib` citing the products the
    tar holds, none where the bibliography holds no entry for them.
    """

    @property
    def entry(self) -> tuple[TarInfo, BytesIO]:
        """
        Builds the tar entry of the credits file, `path` holding `text`,
        with no time, owner, or group of its own, beside the stream of its
        bytes.
        """
        text      = self.text.encode()
        info      = TarInfo(self.path)
        info.size = len(text)

        return info, BytesIO(text)

    @property
    def text(self) -> str:
        """
        Writes the credits file as Markdown, its heading naming the source
        above how the fetch cut the files, who produced them, the citation
        of each product `cited` names as its entry's definition gives it,
        and each passage of the terms quoted beneath their address.
        """
        entries = Bibliography.shipped().entries
        return "\n\n".join(
            [
                f"# Credits for {self.source}",
                self.cut, self.producer,
                *(entries[key].reference for key in self.cited),
                f"The terms at <{self.terms}> read, in part:",
                *(f"> {passage}" for passage in self.quoted)
            ]
        ) + "\n"


class Pack(StrEnum):
    """
    The tar a release carries for each source a fetch reads, holding each
    file under its path below `data/`, named for the service its files
    come from where two services share a directory under `data/`, for that
    directory where one service fills it, and for the SWOT passes, one
    for each file of PO.DAAC's Level 2 product the fetch keeps and one for
    AVISO's Level 3 Unsmoothed file, each holding the file's manifest and
    its parts, since a fetch reads each part's samples again from the part.

    A Level 3 part holds only the lines and the pixels of a pass within
    reach of a gauge and the variables the tables read, which the project
    reads as a Value-Added Product, modified from the product while keeping
    its data structure (§1c of the AVISO License). §3.2 restricts sharing
    the original, unmodified files alone, so a release carries the parts,
    credited as §3.1 asks.
    """

    COOPS              = auto()
    ERDDAP             = auto()
    GEOID              = auto()
    GNSS               = auto()
    SWOT_EXPERT        = "swot-expert"
    SWOT_L3_UNSMOOTHED = "swot-l3-unsmoothed"
    SWOT_UNSMOOTHED    = "swot-unsmoothed"

    @property
    def asset(self) -> str:
        """
        Names the file the tar is attached to a release as, such as
        `coops.tar.zst`, and the name each of its pieces extends.
        """
        return f"{self}.tar.zst"

    @property
    def fetch(self) -> str:
        """
        Writes the command that fetches the files the tar holds into `data/`
        from their source, which `gha:attach` runs before it packs and a
        pack finding none of them names, answering the SWOT fetch's prompt
        ahead of time and asking NGL for its newest table.
        """
        return {
            Pack.COOPS              : "mise run data:fetch:gauges",
            Pack.ERDDAP             : "mise run data:fetch:gauges",
            Pack.GEOID              : "mise run data:fetch:geoid",
            Pack.GNSS               : "mise run data:fetch:gnss --refresh",
            Pack.SWOT_EXPERT        : "mise run data:fetch:swot --yes",
            Pack.SWOT_L3_UNSMOOTHED : "mise run data:fetch:swot l3 --yes",
            Pack.SWOT_UNSMOOTHED    : "mise run data:fetch:swot --yes"
        }[self]

    @property
    def unit(self) -> tuple[str, Unit]:
        """
        Names what one file of the tar holds, as its source beside the unit
        it counts in, such as `NOAA` beside `Unit.MONTH`.
        """
        return {
            Pack.COOPS              : ("NOAA", Unit.MONTH),
            Pack.ERDDAP             : ("ERDDAP", Unit.RANGE),
            Pack.GEOID              : ("GEOID18", Unit.GRID),
            Pack.GNSS               : ("NGL", Unit.TABLE),
            Pack.SWOT_EXPERT        : ("Level 2 Expert", Unit.PASS),
            Pack.SWOT_L3_UNSMOOTHED : ("Level 3 Unsmoothed", Unit.PASS),
            Pack.SWOT_UNSMOOTHED    : ("Level 2 Unsmoothed", Unit.PASS)
        }[self]

    def counted(self, files: int) -> str:
        """
        Counts `files` of the tar in the unit each one holds, such as `1,561
        NOAA months` or `1 Level 2 Expert pass`.
        """
        return f"{files:,} {self.named(files)}"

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
        Picks out of `names` the files a release carries the tar in, the
        tar itself where `names` holds it and otherwise each piece `write`
        numbers, such as `swot-unsmoothed.tar.zst.1`, from the first up to
        the first number `names` lacks.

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
        named   : str | None = None
    ) -> Seeded | None:
        """
        Seeds what a store lacks from the tar of this pack the newest
        release carrying it holds, as `Release.carrying` reads it, or the
        release `named` names, as `Release.chosen` reads it, downloading
        the tar only where `lagging` names any record given the instant the
        release was published, and handing `take` those records beside the
        directory the tar is unpacked in under `data/`.

        Args:
            lagging : Names the records lacking what a release published at
                      the instant given could hold.
            take    : Moves what each of those records lacks out of the
                      unpacked tar, returning how many files it moved.
            named   : The tag of the release to seed from, or a day for the
                      newest release published by its end, or nothing for
                      the newest release carrying the tar.

        Returns:
            How many files it seeded beside the release, or, where `Unseeded`
            stopped the seed, why it seeded none, and `None` where `lagging`
            names no record.
        """
        try:
            release = Release.carrying(self) if named is None else Release.chosen(
                named,
                self
            )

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
        credit    : Credit,
        directory : Path,
        root      : Path
    ) -> list[Path]:
        """
        Packs into the tar named `asset` in `directory` the text of `credit`
        as `Credit.path`, followed by `files`, each under its path below
        `root` and in the order of those paths. A tar reaching the 2 GiB
        GitHub allows a release file is written across numbered pieces, as
        `Pieces` sets out. The tar's zstd frame closes on the checksum of
        its content, which `Release.unpacked` reads.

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
                tar.addfile(*credit.entry)

                for file in sorted(files):
                    tar.add(
                        file,
                        arcname = file.relative_to(root),
                        filter  = self.normalized
                    )

        return written.paths


class Release(BaseModel, extra="ignore", frozen=True):
    """
    One release the project's repository has published, as `gh release view`
    reads it, or as `gh release list` lists it, carrying none of its files.
    """

    # GitHub takes a release file under 2 GiB.
    largest: ClassVar[int] = 2**31 - 1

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
        days = (datetime.now(UTC) - self.published).days
        ago  = "today" if not days else f"{days} {'day' if days == 1 else 'days'} ago"

        return f"release {self.tag}, published {ago}"

    @staticmethod
    def cache() -> Path:
        """
        Locates `.cache/releases/`, where each file a seed downloads is kept
        under its SHA-256, as `Store.cache` resolves it.
        """
        return Store.cache("releases")

    @classmethod
    def carrying(cls, pack: Pack) -> Self:
        """
        Reads the newest release the repository has published that carries
        the tar of `pack`, whole or in pieces, through `gh release view` on
        each release `listed` names, so a release published without the tar
        is passed over.

        Raises:
            Unseeded: When `gh` cannot read a release, as `gh` sets out,
                      or no release the repository has published carries
                      the tar.
        """
        for listed in cls.listed():
            release = cls.tagged(listed.tag)

            if pack.pieces(release.carried):
                return release

        raise Unseeded(f"no release the repository has published carries {pack.asset}")

    @classmethod
    def chosen(cls, named: str, pack: Pack) -> Self:
        """
        Reads the release `named` names, by its tag, or by a day written
        as `2026-10-29` for the newest release the repository has published
        by the end of that day in UTC, through `gh`, leaving out drafts
        and prereleases.

        Raises:
            Unseeded: When `gh` cannot read the release, no release was
                      published by the end of the day named, the release is
                      unpublished, or it carries no tar of `pack`, whole or
                      in pieces.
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

        release = cls.tagged(tag)

        if not pack.pieces(release.carried):
            raise Unseeded(f"release {release.tag} carries no {pack.asset}")

        return release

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
        with whichever login `gh` holds.

        Returns:
            What `gh` printed.

        Raises:
            Unseeded: When `gh` cannot run, or answers with an error, such
                      as a login that cannot read the private repository
                      or a repository with no published release, naming the
                      first line of what it answered.
        """
        try:
            ran = run(
                ["gh", *arguments, "--repo", cls.repository()],
                capture_output = True,
                encoding       = "utf-8"
            )
        except OSError as error:
            raise Unseeded(f"gh could not run ({error})") from error

        if ran.returncode:
            answered = ran.stderr.strip() or f"exit status {ran.returncode}"
            raise Unseeded(f"gh answered {answered.splitlines()[0]}")

        return ran.stdout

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
