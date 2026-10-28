"""
Resolves each source's directory under the repository's `data/` from any
working directory, records in each fetched directory the `Request` that
filled it, and reads the `Fingerprint` of what a fetch keeps there, which
an analysis step reads the directory through as a `Snapshot`. A fetch whose
request differs from the recorded one, the two compared as parsed JSON,
empties the directory first. `tidemark clean`, which the `data:clean` task
runs, removes everything under `data/` except the stakeholder's files and
the record of each run.
"""

from collections.abc    import Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime           import date
from enum               import StrEnum, auto
from functools          import cached_property
from hashlib            import file_digest
from importlib.metadata import distribution
from json               import dumps
from pathlib            import Path
from pydantic           import BaseModel, Field, ValidationError
from pydantic_core      import from_json
from shutil             import rmtree
from subprocess         import run
from sys                import platform
from typing             import ClassVar, Self

from tidemark.storage.releases import Seeded


class Request(BaseModel, extra="forbid", frozen=True, strict=True):
    """
    The parameters every file a fetch writes into one directory shares,
    which `Store.prepare` records as the `manifest.json` of that directory,
    with each fetch declaring a subclass that names its own fields.

    The record is strict, so a field typed as a list or a tuple refuses a
    `set`, a field typed as `Names` from `tidemark.pipeline.config` refuses
    a list out of sorted order, and a record nested in a request subclasses
    `Request` too, as `Reach` does inside `Subset`.
    """

    @property
    def manifest(self) -> str:
        """
        Writes the fields the request dumps as JSON with sorted keys, so the
        same request writes the same text on every fetch, a value JSON has
        no type for passing through `to_text`, which refuses a set.

        Raises:
            TypeError: When the request holds a `set` or another value that
                       is neither a JSON type nor a date.
        """
        return dumps(self.model_dump(), default=to_text, indent=2, sort_keys=True)

    @classmethod
    def recorded(cls, directory: Path) -> Self | None:
        """
        Reads the request `Store.prepare` recorded in `directory`.

        Returns:
            That request, or `None` where the directory holds no
            `manifest.json` or one this record cannot read.
        """
        try:
            return cls.model_validate_json(Store.manifest(directory).read_bytes())
        except (FileNotFoundError, ValidationError):
            return None


class Source(StrEnum):
    """
    Names each source whose files land in their own directory under `data/`,
    `PROVIDED` holding the files the stakeholder shares by hand and every
    other member holding what a fetch wrote.
    """

    GAUGES   = auto()
    GEOID    = auto()
    GNSS     = auto()
    PROVIDED = auto()
    SWOT     = auto()


class Download(Request):
    """
    A request for the one file a fetch downloads from `address` into the
    directory under `data/` its `source` names, which `GeoidGrid` and
    `MidasTable` each subclass, naming their source and what the file holds,
    beside the tar a release carries the directory in.
    """

    holds: ClassVar[str]
    """
    What the file holds, as a failure naming it gives it.
    """

    source: ClassVar[Source]
    """
    The source whose directory under `data/` holds the file, and the noun
    of the `data:fetch` task that fetches it.
    """

    address: str
    """
    Where the file is served.
    """

    @cached_property
    def directory(self) -> Path:
        """
        Places the file under the directory `source` names.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(self.source)

    @property
    def files(self) -> list[Path]:
        """
        Locates the directory's `manifest.json` and the file, each where a
        fetch has written it, which `tidemark pack` packs.
        """
        return list(filter(Path.is_file, [Store.manifest(self.directory), self.path]))

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.directory, self.files)

    @property
    def kept(self) -> bool:
        """
        Reads whether the directory holds the file under a request `takes`
        reads as this one, which a fetch keeps rather than downloading
        again.
        """
        return self.takes(self.directory) and self.path.is_file()

    @property
    def path(self) -> Path:
        """
        Names the file after the last part of its address.

        Returns:
            The file under `directory`, whether or not a fetch has written
            it yet.
        """
        return self.directory / self.address.rsplit("/", 1)[-1]

    def held(self) -> Path:
        """
        Locates the file a fetch wrote.

        Returns:
            The file under `directory`.

        Raises:
            FileNotFoundError: When `directory` does not hold the file,
                               naming the task that fetches it.
        """
        if not self.path.is_file():
            raise FileNotFoundError(
                f"{self.path} does not hold {self.holds}, which "
                f"`mise run data:fetch:{self.source}` fetches"
            )

        return self.path

    def seed(self, staged: Path) -> int:
        """
        Moves into `directory` the file a release's tar unpacked under
        `staged` holds, beside its `manifest.json`, where `takes` reads that
        manifest as recording this request.

        Args:
            staged: The directory a release's tar was unpacked in, holding
                    each file under its path below `data/`.

        Returns:
            1 where it moved the file, and 0 otherwise.
        """
        unpacked = Store().staged(self.directory, staged)

        if not (
            self.takes(unpacked) and (carried := unpacked / self.path.name).is_file()
        ):
            return 0

        Store.prepare(self.directory, type(self).recorded(unpacked))
        carried.replace(self.path)

        return 1

    def seeded(self) -> Seeded | None:
        """
        Seeds the file from the tar of `pack`, which each subclass names,
        the newest release carrying it holds, as `Pack.seed` sets out, where
        the directory does not keep it.

        Returns:
            What `Pack.seed` returns, or `None` where the directory keeps
            the file.
        """
        if self.kept:
            return None

        return self.pack.seed(
            lagging = lambda instant: [self],
            take    = lambda chosen, staged: self.seed(staged)
        )

    def takes(self, directory: Path) -> bool:
        """
        Reads whether the `manifest.json` of `directory` records this
        request, as `Store.matches` compares them.
        """
        return Store.matches(directory, self)

    def write(self, content: bytes):
        """
        Writes `content` beside the file under a `.part` suffix and renames
        it over the file, so an interrupted write never leaves a partial
        file under the file's name.
        """
        partial = self.path.with_suffix(".part")
        partial.write_bytes(content)
        partial.replace(self.path)


class Fingerprint(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    What one fetched directory holds, read from the files the record that
    fetched it names, which any two reads compare equal for exactly where
    the directory's `manifest.json` reads the same and every other file
    holds the same bytes.
    """

    digests: frozendict[str, str]
    """
    The SHA-256 digest of each file the record names beside its
    `manifest.json`, in hexadecimal, under the file's name.
    """

    manifest: str | None
    """
    The text of the directory's `manifest.json`, or none where no fetch has
    written one.
    """

    @staticmethod
    def digest(path: Path) -> str:
        """
        Hashes the file at `path` through SHA-256, the digest GitHub lists
        for each file a release carries.

        Returns:
            The digest, in hexadecimal.
        """
        with path.open("rb") as read:
            return file_digest(read, "sha256").hexdigest()

    @classmethod
    def read(cls, directory: Path, files: Iterable[Path]) -> Self:
        """
        Reads the fingerprint of `files`, each sitting in `directory`,
        hashing every one but the directory's `manifest.json` on a pool of
        threads, which `hashlib` releases the GIL to while it hashes.

        Returns:
            The fingerprint, holding no digest where `files` names only the
            manifest or nothing at all.
        """
        written = Store.manifest(directory)
        hashed  = [path for path in files if path != written]

        with ThreadPoolExecutor() as threads:
            digests = threads.map(cls.digest, hashed)

        return cls(
            digests = frozendict(
                zip((path.name for path in hashed), digests, strict=True)
            ),
            manifest = written.read_text(
                encoding = "utf-8"
            ) if written.is_file() else None
        )


class Snapshot[R: BaseModel](
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    A record naming the files of one directory under `data/` beside the
    `Fingerprint` of those files, read once, which an analysis step reads
    the directory through, so the step's result is kept under what the
    directory held and the step reads exactly the files the fingerprint
    lists.
    """

    fingerprint: Fingerprint
    """
    The fingerprint of the files `record` names, as `record` read it when
    the snapshot was taken.
    """

    record: R
    """
    The record naming the directory and its files, such as the fetch that
    filled it.
    """

    @property
    def paths(self) -> list[Path]:
        """
        Locates each file `record` names that the fingerprint holds a digest
        of, in the order `record` names them, so a file added since the
        snapshot was taken is left out.
        """
        digests = self.fingerprint.digests

        return [path for path in self.record.files if path.name in digests]

    @classmethod
    def of(cls, record: R) -> Self:
        """
        Takes a snapshot of the files `record` names, reading their
        fingerprint through its `fingerprint` property.
        """
        return cls(fingerprint=record.fingerprint, record=record)


class Store(BaseModel, extra="forbid"):
    """
    The repository's `data/` directory, under which each source keeps its
    own directory, each fetch its own manifest, and each run its record
    under `runs/`.
    """

    root: Path = Field(default_factory=lambda: Store.repository() / "data")

    @property
    def packs(self) -> Path:
        """
        Locates the directory `tidemark pack` writes the tar of each source
        into, beside the record of what each was packed from.

        Returns:
            `data/packs/`, which `clean` removes with every other packed or
            fetched directory.
        """
        return self.root / "packs"

    @property
    def provided(self) -> Path:
        """
        Locates the directory holding the files the stakeholder shares by
        hand.

        Returns:
            `data/provided/`, which `clean` leaves in place while it
            removes everything beside it.
        """
        return self.directory(Source.PROVIDED)

    @property
    def runs(self) -> Path:
        """
        Locates the directory holding the record of each run `tidemark run`
        computed.

        Returns:
            `data/runs/`, which `clean` leaves in place beside
            `data/provided/`.
        """
        return self.root / "runs"

    @property
    def synced(self) -> Path | None:
        """
        Finds the folder a file provider such as iCloud Drive syncs that
        holds `root`, reading the extended attributes macOS sets on each
        folder from `root` up through `xattr`, where the nearest folder
        carrying `com.apple.fileprovider.ignore#P` is left out of the sync
        and the nearest carrying `com.apple.file-provider-domain-id` is the
        folder a provider syncs.

        Returns:
            That folder, or `None` where no provider syncs `root`, a folder
            above it is left out of the sync, or the system is not macOS.
        """
        if platform != "darwin":
            return None

        for folder in (self.root, *self.root.parents):
            if not folder.exists():
                continue

            names = run(
                ["/usr/bin/xattr", str(folder)],
                capture_output = True,
                text           = True
            ).stdout.split()

            if "com.apple.fileprovider.ignore#P" in names:
                return None
            if "com.apple.file-provider-domain-id" in names:
                return folder

        return None

    def clean(self):
        """
        Removes every entry under `data/` except `data/provided/`, which
        holds the stakeholder's files, `data/runs/`, which holds the record
        of each run, and `.gitkeep`, which keeps the directory in git.

        A symlinked entry is removed as a link, leaving what it points to
        in place.
        """
        keep = {self.provided, self.root / ".gitkeep", self.runs}

        for path in self.root.iterdir():
            if path in keep:
                continue
            if path.is_dir(follow_symlinks=False):
                rmtree(path)
            else:
                path.unlink()

    def directory(self, source: Source) -> Path:
        """
        Places `source` under `data/` in a directory named for the member
        in lowercase.

        Args:
            source: The service, or the stakeholder, whose files land there.

        Returns:
            That source's directory, whether or not a fetch has created it
            yet.
        """
        return self.root / source

    @staticmethod
    def manifest(directory: Path) -> Path:
        """
        Locates the file recording the request that filled `directory`.

        Returns:
            The `manifest.json` of that directory, whether or not a fetch
            has written it yet.
        """
        return directory / "manifest.json"

    @staticmethod
    def matches(directory: Path, request: Request) -> bool:
        """
        Reads whether the `manifest.json` of `directory` records `request`,
        comparing the JSON the manifest parses to with the JSON the request
        writes, so a manifest written with other spacing, another order of
        keys, or a trailing newline still matches, and a field a request
        leaves out of its manifest, such as the gauges of a `Reach`, plays
        no part.

        Returns:
            Whether the two match, which they do not where the directory
            holds no `manifest.json` or one that is not JSON.

        Raises:
            TypeError: When `request` holds a value `Request.manifest`
                       refuses.
        """
        try:
            recorded = from_json(Store.manifest(directory).read_bytes())
        except (FileNotFoundError, ValueError):
            recorded = None

        return recorded == from_json(request.manifest)

    @staticmethod
    def prepare(directory: Path, request: Request):
        """
        Readies `directory` for the fetch `request` describes, removing the
        directory first when `matches` reads its `manifest.json` as missing
        or as recording a different request.

        It then writes `Request.manifest` there, so a manifest that records
        the same request in other text is rewritten as the request writes
        it. A fetch that calls this before writing therefore finds the files
        an earlier fetch of the same request left, including a partial one.

        Args:
            directory : A fetched directory under `data/`, such as a
                        collection's directory beneath the SWOT directory.
            request   : The record of what the fetch sends, each value a
                        JSON type or a date, which `to_text` writes as its
                        `str`.

        Raises:
            TypeError: When `request` holds a `set` or another value that
                       is neither a JSON type nor a date, before anything in
                       `directory` is removed.
        """
        if not Store.matches(directory, request):
            if directory.exists():
                rmtree(directory)
            directory.mkdir(parents=True)

        Store.manifest(directory).write_text(request.manifest, encoding="utf-8")

    @classmethod
    def repository(cls) -> Path:
        """
        Finds the clone that `uv sync` installed the package from, reading
        the `direct_url.json` that PEP 610 defines.

        Returns:
            The repository root, which is what makes every directory below
            it resolve the same from any working directory.
        """
        return Path.from_uri(distribution("tidemark").origin.url)

    def staged(self, directory: Path, staging: Path) -> Path:
        """
        Places `directory`, one under `data/`, beneath `staging`, where a
        release's tar unpacked there holds the same directory.
        """
        return staging / directory.relative_to(self.root)


def to_text(value: object) -> str:
    """
    Converts a `date` or a `datetime` for the manifest, and raises
    `TypeError` for any other value JSON has no type for.

    A `set` is one such value, because Python salts the hash of a string
    with a random value in each process, so a set of strings prints its
    items in a different order from one run to the next. `json.dumps` calls
    this for every value it cannot write itself, and since Python 3.14 it
    adds a note to the error naming the field that holds the value.

    Returns:
        The value's `str`, such as `2024-01-01` for a date or
        `2024-02-01 00:00:00+00:00` for a UTC `datetime`.
    """
    if isinstance(value, date):
        return str(value)
    raise TypeError(
        f"a manifest records JSON values and dates alone, not a value of "
        f"type {type(value).__module__}.{type(value).__qualname__}, and a set "
        f"enters a request as sorted(...)"
    )
