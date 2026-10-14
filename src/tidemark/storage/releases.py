"""
Reads the newest release the project's repository has published through
`gh`, as `Release`, beside `Asset`, one file it carries, and `Pack`, the
Zstandard tar each source's files travel in, which seeds a store from the
newest release. `tidemark pack`, which the `data:pack` task runs, writes the
tars the `🌊 Data` workflow attaches to each weekly release, and `tidemark
fetch` seeds from them.
"""

from collections.abc import Callable, Iterable, Iterator, Sequence
from contextlib      import contextmanager
from datetime        import UTC, datetime
from enum            import StrEnum, auto
from hashlib         import file_digest
from pathlib         import Path
from pydantic        import AwareDatetime, BaseModel, Field
from subprocess      import run
from tarfile         import TarInfo, open as opened
from tempfile        import TemporaryDirectory
from typing          import ClassVar, Self
from urllib.parse    import urlparse

from tidemark.gauges.schemas     import Fetched
from tidemark.storage.exceptions import Oversized, Unseeded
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
    service its files come from, holding each file under its path below
    `data/`.
    """

    COOPS  = auto()
    ERDDAP = auto()
    SWOT   = auto()

    @property
    def asset(self) -> str:
        """
        Names the file the tar is attached to a release as, such as
        `coops.tar.zst`.
        """
        return f"{self}.tar.zst"

    @property
    def units(self) -> tuple[str, str]:
        """
        Names what one file of the tar holds and what several do, such as
        `NOAA month` and `NOAA months`.
        """
        return {
            Pack.COOPS  : ("NOAA month", "NOAA months"),
            Pack.ERDDAP : ("ERDDAP range", "ERDDAP ranges"),
            Pack.SWOT   : ("SWOT pass", "SWOT passes")
        }[self]

    def counted(self, files: int) -> str:
        """
        Counts `files` of the tar in the unit each one holds, such as `1,561
        NOAA months` or `1 SWOT pass`.
        """
        return f"{files:,} {self.units[files != 1]}"

    @staticmethod
    def normalized(entry: TarInfo) -> TarInfo:
        """
        Clears the time, the owner, and the group of one entry, and gives
        it the permissions a file only its owner writes takes, so the same
        files always pack into the same bytes.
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

    def write(self, files: Iterable[Path], *, directory: Path, root: Path) -> Path:
        """
        Packs `files` into the tar named `asset` in `directory`, each under
        its path below `root` and in the order of those paths.

        Returns:
            The tar.

        Raises:
            Oversized: When the tar reaches 2 GiB, which GitHub refuses to
                       attach to a release.
        """
        path = directory / self.asset
        directory.mkdir(exist_ok=True, parents=True)

        # Level 10 packs the gauges 12% smaller than zstd's default of 3, in seconds.
        with opened(path, "w:zst", level=10) as tar:
            for file in sorted(files):
                tar.add(file, arcname=file.relative_to(root), filter=self.normalized)

        if (size := path.stat().st_size) > Release.largest:
            raise Oversized(
                f"{path.name} holds {size:,} bytes, past the 2 GiB GitHub allows a "
                "release file"
            )

        return path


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
        Downloads the release's tar of `pack` through `gh release download`
        into a staging directory under `root`, checks it against the digest
        GitHub lists, and unpacks it there, removing the directory once the
        block ends, however it ends.

        Yields:
            The staging directory, holding each file of the tar under its
            path below `data/`.

        Raises:
            Unseeded: When the release carries no tar of `pack`, `gh`
                      fails to download it, as `gh` sets out, or its digest
                      differs from the listed one.
        """
        if (asset := self.carried.get(pack.asset)) is None:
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
                asset.name
            )

            asset.check(staged / asset.name)

            with opened(staged / asset.name, "r:zst") as tar:
                tar.extractall(staged, filter="data")

            yield staged
