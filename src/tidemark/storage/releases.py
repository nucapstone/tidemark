"""
Reads the newest release the project's repository has published through
`gh`, as `Release`, beside `Asset`, one file it carries, and `Pack`, the
Zstandard tar a gauge source's files or one SWOT Level 2 file's travel in,
which seeds a store from the newest release and travels in `Pieces` wherever
it is too large for one release file. `tidemark pack`, which the `data:pack`
task runs, writes the tars the `🌊 Data` workflow attaches to each weekly
release, and `tidemark fetch` seeds from them.
"""

from collections.abc  import Buffer, Callable, Collection, Iterable, Iterator, Mapping, Sequence
from compression.zstd import CompressionParameter, ZstdError, ZstdFile
from contextlib       import contextmanager
from datetime         import UTC, datetime
from enum             import StrEnum, auto
from hashlib          import file_digest
from io               import RawIOBase
from itertools        import count, takewhile
from pathlib          import Path
from pydantic         import AwareDatetime, BaseModel, Field
from shutil           import copyfileobj
from subprocess       import run
from tarfile          import ReadError, TarInfo, open as opened
from tempfile         import TemporaryDirectory
from typing           import BinaryIO, ClassVar, Self
from urllib.parse     import urlparse

from tidemark.gauges.schemas     import Fetched
from tidemark.storage.exceptions import Unseeded
from tidemark.storage.store      import Store


class Asset(BaseModel, extra="ignore", frozen=True):
    """
    One file a release carries, as `gh release view` lists it, beside the
    SHA-256 digest GitHub lists for it, such as `sha256:4f2a...`, which an
    asset uploaded before GitHub recorded digests carries none of.
    """

    digest : str | None
    name   : str

    def check(self, path: Path):
        """
        Compares the SHA-256 digest of the file at `path` with the one
        GitHub lists for the asset.

        Raises:
            Unseeded: When the two differ or GitHub lists none.
        """
        with path.open("rb") as downloaded:
            read = f"sha256:{file_digest(downloaded, 'sha256').hexdigest()}"

        if read != self.digest:
            raise Unseeded(
                f"{self.name} reads as {read}, where GitHub lists "
                f"{self.digest or 'no digest'}"
            )


class Pack(StrEnum):
    """
    The tar a release carries for each source a fetch reads, named for the
    service its files come from, and for the SWOT passes, one for each file
    of PO.DAAC's Level 2 product the fetch keeps, holding each file under
    its path below `data/`.

    No tar holds a pass of AVISO's Level 3 product, since the project reads
    §3.2 of the AVISO License, which forbids sharing its original files
    unmodified through a platform meant for onward mass distribution without
    the written authorization of CNES, as keeping every Level 3 part out of
    a release, so a clone fetches those passes itself.
    """

    COOPS           = auto()
    ERDDAP          = auto()
    SWOT_EXPERT     = "swot-expert"
    SWOT_UNSMOOTHED = "swot-unsmoothed"

    @property
    def asset(self) -> str:
        """
        Names the file the tar is attached to a release as, such as
        `coops.tar.zst`, and the name each of its pieces extends.
        """
        return f"{self}.tar.zst"

    @property
    def units(self) -> tuple[str, str]:
        """
        Names what one file of the tar holds and what several do, such as
        `NOAA month` and `NOAA months`.
        """
        return {
            Pack.COOPS           : ("NOAA month", "NOAA months"),
            Pack.ERDDAP          : ("ERDDAP range", "ERDDAP ranges"),
            Pack.SWOT_EXPERT     : ("Level 2 Expert pass", "Level 2 Expert passes"),
            Pack.SWOT_UNSMOOTHED : (
                "Level 2 Unsmoothed pass", "Level 2 Unsmoothed passes"
            )
        }[self]

    def counted(self, files: int) -> str:
        """
        Counts `files` of the tar in the unit each one holds, such as `1,561
        NOAA months` or `1 Level 2 Expert pass`.
        """
        return f"{files:,} {self.units[files != 1]}"

    def held(self, sizes: Mapping[str, int]) -> bool:
        """
        Reads whether the files `sizes` names, beside how many bytes each
        holds, carry the whole tar, as the tar itself or as pieces whose
        last holds fewer bytes than a release file allows, since `write`
        fills each piece to that size before it opens the next.
        """
        pieces = self.pieces(sizes)

        return pieces == [self.asset] or (
            bool(pieces) and sizes[pieces[-1]] < Release.largest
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
        take    : Callable[[Sequence[T], Path], int]
    ) -> str | None:
        """
        Seeds what a store lacks from the tar of this pack the newest
        release the repository has published carries, downloading the tar
        only where `lagging` names any record given the instant the release
        was published, and handing `take` those records beside the directory
        the tar is unpacked in under `data/`.

        Args:
            lagging : Names the records lacking what a release published at
                      the instant given could hold.
            take    : Moves what each of those records lacks out of the
                      unpacked tar, returning how many files it moved.

        Returns:
            The line naming the release, how long ago it was published, and
            how many files it seeded, or, where `Unseeded` stopped the seed,
            why it seeded none, and `None` where `lagging` names no record.
        """
        try:
            release = Release.newest()

            if not (wanted := lagging(release.published)):
                return None

            with release.unpacked(self, Store().root) as staged:
                taken = take(wanted, staged)
        except Unseeded as why:
            return f"Seeded no {self.units[0]}, since {why}"

        return f"Seeded {self.counted(taken)} from {release.named}"

    def write(
        self,
        files     : Iterable[Path],
        *,
        directory : Path,
        root      : Path
    ) -> list[Path]:
        """
        Removes every file an earlier pack of the tar left in `directory`,
        then packs `files` into the tar named `asset` there, each under its
        path below `root` and in the order of those paths. A tar reaching
        the 2 GiB GitHub allows a release file is written across numbered
        pieces, as `Pieces` sets out. The tar's zstd frame closes on the
        checksum of its content, which `Release.unpacked` reads.

        Returns:
            The tar, or its pieces in order.
        """
        directory.mkdir(exist_ok=True, parents=True)

        for stale in directory.glob(f"{self.asset}*"):
            stale.unlink()

        with Pieces(path=directory / self.asset, size=Release.largest) as written:
            # Level 10 packs the ERDDAP gauges 12% smaller than zstd's default of 3.
            with opened(
                fileobj = written,
                mode    = "w:zst",
                options = {
                    CompressionParameter.checksum_flag     : True,
                    CompressionParameter.compression_level : 10
                }
            ) as tar:
                for file in sorted(files):
                    tar.add(
                        file,
                        arcname = file.relative_to(root),
                        filter  = self.normalized
                    )

        return written.paths


class Release(BaseModel, extra="ignore", frozen=True):
    """
    The newest release the project's repository has published, as `gh
    release view` reads it, which GitHub takes to be its latest published
    release that is not a prerelease.
    """

    # GitHub takes a release file under 2 GiB.
    largest: ClassVar[int] = 2**31 - 1

    assets    : list[Asset]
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
    def newest(cls) -> Self:
        """
        Reads the newest release through `gh release view`.

        Raises:
            Unseeded: When `gh` cannot read it, as `gh` sets out.
        """
        return cls.model_validate_json(
            cls.gh("release", "view", "--json", "assets,publishedAt,tagName")
        )

    @staticmethod
    def repository() -> str:
        """
        Reads the repository's owner and name off the `Repository` address
        `[project.urls]` names, such as `nucapstone/tidemark`.
        """
        return urlparse(Fetched.addresses()["Repository"]).path.strip("/")

    @contextmanager
    def unpacked(self, pack: Pack, root: Path) -> Iterator[Path]:
        """
        Downloads the release's tar of `pack`, or each of its pieces,
        through `gh release download` into a staging directory under `root`,
        and checks each against the digest GitHub lists. It then joins
        the pieces as `Pieces.joined` sets out and unpacks the tar there,
        reading its zstd frame to the end, and removes the directory once
        the block ends, however it ends.

        Yields:
            The staging directory, holding each file of the tar under its
            path below `data/`.

        Raises:
            Unseeded: When the release carries no tar of `pack`, `gh` fails
                      to download it, as `gh` sets out, a digest differs
                      from the listed one, or the joined tar ends early
                      or differs from the checksum its frame closes on, as
                      where the release holds some of its pieces or pieces
                      of two packs.
        """
        if not (pieces := pack.pieces(self.carried)):
            raise Unseeded(f"{self.named}, carries no {pack.asset}")

        root.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=root, prefix=".seed-") as staging:
            staged = Path(staging)
            self.gh(
                "release",
                "download",
                self.tag,
                "--dir",
                staging,
                "--pattern",
                f"{pack.asset}*"
            )

            for name in pieces:
                self.carried[name].check(staged / name)

            joined = Pieces.joined(
                into   = staged / pack.asset,
                pieces = [staged / name for name in pieces]
            )

            try:
                with ZstdFile(joined) as whole:
                    with opened(fileobj=whole, mode="r:") as tar:
                        tar.extractall(staged, filter="data")
                    # The checksum ends the frame, past the tar's last block.
                    whole.read()
            except (EOFError, ReadError, ZstdError) as error:
                raise Unseeded(
                    f"{self.named}, carries no whole {pack.asset}"
                ) from error

            yield staged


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

    @staticmethod
    def joined(*, into: Path, pieces: Sequence[Path]) -> Path:
        """
        Joins `pieces` in their order into `into`, removing each piece once
        it is copied, and leaves a lone piece already named `into` as it is.

        Returns:
            `into`, holding the whole stream.
        """
        if [*pieces] == [into]:
            return into

        with into.open("wb") as whole:
            for piece in pieces:
                with piece.open("rb") as part:
                    copyfileobj(part, whole)
                piece.unlink()

        return into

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
