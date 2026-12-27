"""
Resolves each source's directory under the repository's `data/` from any
working directory, records in each fetched directory the `Request` that
filled it beside the `Replacements` its fetches made once the source revised
what the directory held, and reads the `Fingerprint` of what a fetch keeps
there, hashing only the files whose `Stamps` no longer match them, which
an analysis step reads the directory through as a `Snapshot`, beside the
`Pinned` readings of a series a table records it read, which a check keeps
as `PinnedFiles` beside the files it read them from and the code pinning
them. Fetches build a new directory before replacing what readers see.
Cleanup removes only recognized outputs, keeping provided files, run records
and active generations.
"""

import os

from abc                import abstractmethod
from collections.abc    import Buffer, Callable, Iterable, Iterator, Mapping
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from datetime           import date
from enum               import StrEnum, auto
from functools          import cache, cached_property
from hamilton.caching   import fingerprinting
from hashlib            import file_digest, sha256
from importlib.metadata import distribution, distributions
from importlib.util     import find_spec
from json               import dumps
from math               import nan
from numpy              import ndarray, packbits
from operator           import attrgetter
from os                 import close, stat_result
from pathlib            import Path
from polars             import Categorical, DataFrame, DataType, Datetime, Enum, Expr, Int64, LazyFrame, List, Series
from polars             import String, UInt32, UInt64, arg_sort_by, col, concat_str, element, int_range, lit, when
from polars             import zeros
from pydantic           import AwareDatetime, BaseModel, Field, RootModel, ValidationError
from pydantic_core      import from_json
from re                 import fullmatch
from shutil             import rmtree
from stat               import S_ISDIR, S_ISLNK, S_ISREG
from subprocess         import run
from sys                import platform, stdin, version
from tempfile           import TemporaryDirectory, mkstemp
from threading          import Lock
from time               import time_ns
from typing             import ClassVar, Self

from tidemark.site.identity.terminal   import Item, Sheet
from tidemark.sources.storage.atomic   import locked, mutation, publish, refreshing, version as revision
from tidemark.sources.storage.releases import Pack, Seeded


class Evidence(StrEnum):
    """
    What showed a fetch that the source revised a range of a gauge's series
    or a SWOT pass the directory held, which `Replacement` records:

    - `COUNTER`, a Level 2 file of the pass under the same CRID and another
      product counter
    - `CRID`, a Level 2 file of the pass under another CRID
    - `MEAN`, a verified monthly mean of a NOAA month other than the one the
      station recorded
    - `MODIFIED`, a USGS reading modified after the newest modification the
      gauge held, on a day before the one holding its newest reading
    - `REPROC`, a Level 3 pass the catalog lists under `reproc` whose part
      reads `forward`
    - `TALLY`, a tally of an ERDDAP day other than the one the gauge's
      readings make
    - `VERIFIED`, a NOAA month holding a reading past the newest verified
      one the station held, which the CO-OPS data inventory lists verified
    """

    COUNTER  = auto()
    CRID     = auto()
    MEAN     = auto()
    MODIFIED = auto()
    REPROC   = auto()
    TALLY    = auto()
    VERIFIED = auto()


class Request(BaseModel, extra="forbid", frozen=True, strict=True):
    """
    The parameters every file a fetch writes into one directory shares,
    which `Store.prepare` records as the `manifest.json` of that directory,
    with each fetch declaring a subclass that names its own fields.

    The record is strict, so a field typed as a list or a tuple refuses a
    `set`, a field typed as `Names` from `tidemark.analysis.pipeline.config`
    refuses a list out of sorted order, and a record nested in a request
    subclasses `Request` too, as `Reach` does inside `Subset`.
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

    COAST    = auto()
    GAUGES   = auto()
    GEOID    = auto()
    GNSS     = auto()
    PROVIDED = auto()
    SWOT     = auto()


class Download(Request):
    """
    A request for the one file a fetch downloads from `address` into the
    directory under `data/` its `source` names, which `GeoidGrid` and
    `Dated` each subclass, naming their source and what the file holds,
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
        Locates the files `Store.records` names in the directory and the
        file, each where a fetch has written it, which `tidemark pack`
        packs.
        """
        return [*Store.records(self.directory), *filter(Path.is_file, [self.path])]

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

        with Store.refresh(self.directory, type(self).recorded(unpacked)) as staged:
            carried.replace(staged / self.path.name)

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
        Publish the file and its request together.
        """
        with Store.refresh(self.directory, self) as staged:
            if (staged / self.path.name).write_bytes(content) != len(content):
                raise OSError(f"Short write to {self.path}")


class Replacement(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One range of a gauge's series or one SWOT pass a fetch replaced once its
    source revised it.
    """

    evidence: Evidence
    """
    What showed the source revised it.
    """

    fetched: AwareDatetime
    """
    The instant the fetch replaced it, in UTC.
    """

    revised: str
    """
    The range of the series, its two instants joined as the name of a
    range's file joins them, or the file of the pass the directory holds in
    its place.
    """

    replaced: str | None = None
    """
    The file of the pass the fetch removed, where the source made a new
    file of the pass, and empty where the pass's file kept its name.
    """


class Dated(Download):
    """
    A request for a file its source rewrites on a schedule of its own,
    recording the day the file a directory holds was written and taking a
    directory holding the same request on any day, subclassed by `Coastline`
    and `MidasTable`.
    """

    each: ClassVar[str]
    """
    What one row of the file holds, as the ledger names it.
    """

    written: ClassVar[str]
    """
    How the ledger names the day the source wrote the file, ahead of it.
    """

    published: date | None = None
    """
    The day the source wrote the file the directory holds.
    """

    @property
    def ledger(self) -> Sheet:
        """
        Lists the file as the one row of the ledger its fetch closes on,
        counting its rows beside the day the source wrote it.
        """
        recorded = type(self).recorded(self.directory)

        return Sheet.tables(
            [
                Item(
                    count = self.read().height,
                    label = self.path.name,
                    link  = self.path,
                    rest  = (self.each, f"{self.written} {recorded.published}")
                )
            ]
        )

    @abstractmethod
    def read(self) -> DataFrame:
        """
        Reads the file the directory holds, one row for each thing `each`
        names.
        """

    def takes(self, directory: Path) -> bool:
        """
        Reads whether the `manifest.json` of `directory` records this
        request, whatever day it names.
        """
        return (
            (recorded := type(self).recorded(directory)) is not None
            and recorded.model_copy(update={"published": None})
                == self.model_copy(update={"published": None})
        )


class Replacements(RootModel[list[Replacement]]):
    """
    Every range or pass the fetches of one directory replaced once its
    source revised it, oldest first, kept in the file `Store.revisions`
    names beside the directory's `manifest.json`, which a release's tar
    carries with it.
    """

    def __iter__(self) -> Iterator[Replacement]:
        """
        Yields each replacement, oldest first.
        """
        return iter(self.root)

    @classmethod
    def merge(cls, directory: Path, replaced: Iterable[Replacement]):
        """
        Merge the latest revision history while the directory is locked.
        """
        held   = cls.read(directory).root
        merged = sorted(
            dict.fromkeys([*held, *replaced]),
            key = attrgetter("fetched", "revised")
        )

        if merged == held:
            return

        with Store.replacing(Store.revisions(directory)) as partial:
            partial.write_text(cls(merged).model_dump_json(indent=2), encoding="utf-8")

    @classmethod
    def read(cls, directory: Path) -> Self:
        """
        Reads the replacements the file `Store.revisions` names in
        `directory` records, none where no fetch has written it.
        """
        try:
            return cls.model_validate_json(Store.revisions(directory).read_bytes())
        except FileNotFoundError:
            return cls([])

    @classmethod
    def record(cls, directory: Path, replaced: Iterable[Replacement]):
        """
        Adds to the file `Store.revisions` names in `directory` each of
        `replaced` it does not hold yet, ordered by the instant each was
        fetched and then by what it names, as `Store.replacing` writes a
        file, and leaving it as it stands where nothing is added.
        """
        with locked(directory):
            cls.merge(directory, replaced)


class Fingerprint(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    What one fetched directory holds, read from the files the record that
    fetched it names, which any two reads compare equal for exactly where
    the directory's `manifest.json` reads the same, every other file holds
    the same bytes, and any `readings` pinned read the same.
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

    readings: Pinned | None = None
    """
    The readings of a gauge's series a table was built from, which a record
    keeps in place of the digest of each file holding them, or none for a
    directory read file by file.
    """

    @staticmethod
    def code(modules: Iterable[str]) -> str:
        """
        Fingerprints what a result computed by the code of `modules` rests
        on beyond its inputs, meaning the SHA-256 of every `.py` file of
        the package each module belongs to under its path in that package,
        the name and version of each installed distribution, and the
        interpreter's version.

        Returns:
            The fingerprint Hamilton takes of the three, as `hash_value`
            takes one of a mapping.
        """
        sources = {
            name: Fingerprint.digest(path)
            for package in {module.partition(".")[0] for module in modules}
            for name, path in Fingerprint.located(package).items()
        }
        installed = {held.name: held.version for held in distributions()}

        return fingerprinting.hash_value(
            {"distributions": installed, "interpreter": version, "sources": sources}
        )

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

    @staticmethod
    def located(package: str) -> dict[str, Path]:
        """
        Finds the `.py` files of `package`, or the one file of a module
        that is no package, each under its path in the package, such as
        `tidemark/analysis/pipeline/keys.py`.
        """
        spec = find_spec(package)

        if spec.submodule_search_locations is None:
            origin = Path(spec.origin)
            return {origin.name: origin}

        return {
            f"{package}/{path.relative_to(root).as_posix()}": path
            for root in map(Path, spec.submodule_search_locations)
            for path in root.rglob("*.py")
        }

    @classmethod
    def read(cls, directory: Path, files: Iterable[Path]) -> Self:
        """
        Reads the fingerprint of `files`, each sitting in `directory`,
        taking each file's digest from the `Stamps` of `directory` wherever
        the file stats as its stamp records, and hashing every other one
        but the directory's `manifest.json` on a pool of threads, which
        `hashlib` releases the GIL to while it hashes, then stamping those.

        Returns:
            The fingerprint, holding no digest where `files` names only the
            manifest or nothing at all.
        """
        written  = Store.manifest(directory)
        manifest = written.read_bytes() if written.is_file() else None
        stamps   = Stamps.read(directory)
        stats    = {path: path.stat() for path in files if path != written}
        names    = {path: path.relative_to(directory).as_posix() for path in stats}
        hashed   = [path for path, stat in stats.items() if not stamps.holds(
            names[path],
            stat
        )]

        with ThreadPoolExecutor() as threads:
            digests = dict(zip(hashed, threads.map(cls.digest, hashed), strict=True))

        for path, before in stats.items():
            if revision(before) != revision(path.stat()):
                raise RuntimeError(f"{path} changed while fingerprinting")

        if manifest != (written.read_bytes() if written.is_file() else None):
            raise RuntimeError(f"{written} changed while fingerprinting")

        stamps.stamped(
            directory,
            {path: (digests[path], stats[path]) for path in hashed}
        )

        return cls(
            digests = frozendict(
                {
                    name: digests.get(path) or stamps.root[name].digest
                    for path, name in names.items()
                }
            ),
            manifest = manifest.decode() if manifest is not None else None
        )


class Stamp(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The SHA-256 of one file beside what `os.stat` read of it before it was
    hashed, which a later read takes in place of hashing the file again for
    as long as the file stats the same.
    """

    changed: int
    """
    The instant the file's inode last changed, in nanoseconds since the
    epoch. Writes within one filesystem clock tick can share this value.
    """

    digest: str
    """
    The SHA-256 digest of the file, in hexadecimal.
    """

    inode: int
    """
    The file's inode number, which a write through a rename changes.
    """

    modified: int
    """
    The instant the file was last modified, in nanoseconds since the epoch.
    """

    size: int
    """
    How many bytes the file holds.
    """

    def holds(self, stat: stat_result) -> bool:
        """
        Reads whether `stat`, what `os.stat` reads of the file now, matches
        what the stamp recorded.
        """
        return (self.changed, self.inode, self.modified, self.size) == (
            stat.st_ctime_ns, stat.st_ino, stat.st_mtime_ns, stat.st_size
        )


class Stamps(RootModel[frozendict[str, Stamp]]):
    """
    The `Stamp` of each file of one directory `Fingerprint.read` hashed,
    under the file's name, kept under `.cache/stamps/` outside the directory
    and every tar a release packs from it.
    """

    # A filesystem keeps a file's modification time to within 2 seconds at worst.
    settling: ClassVar[int] = 2 * 10**9

    def holds(self, path: str, stat: stat_result) -> bool:
        """
        Reads whether the stamp of the file at `path` matches `stat`, what
        `os.stat` reads of it now.
        """
        return (stamp := self.root.get(path)) is not None and stamp.holds(stat)

    @staticmethod
    def path(directory: Path) -> Path:
        """
        Locates the file keeping the stamps of `directory`, named for the
        SHA-256 of its resolved path under `Store.cache`.
        """
        return Store.cache(
            "stamps"
        ) / f"{sha256(str(directory.resolve()).encode()).hexdigest()}.json"

    @classmethod
    def read(cls, directory: Path) -> Self:
        """
        Reads the stamps of `directory`, none where none were kept or the
        file holding them no longer reads as stamps.
        """
        try:
            return cls.model_validate_json(cls.path(directory).read_bytes())
        except FileNotFoundError, ValidationError:
            return cls(frozendict())

    def stamped(self, directory: Path, hashed: Mapping[Path, tuple[str, stat_result]]):
        """
        Writes the stamps of `directory` again, adding each file of `hashed`
        beside its digest and what `os.stat` read of it before it was
        hashed, as `Store.replacing` writes a file, and dropping the stamp
        of each file no longer in `directory`. Both the modification and
        inode change times must have settled, since a writer can restore an
        old modification time within the same filesystem clock tick.
        """
        settled = time_ns() - self.settling
        added   = {
            path.relative_to(directory).as_posix(): Stamp(
                changed  = stat.st_ctime_ns,
                digest   = digest,
                inode    = stat.st_ino,
                modified = stat.st_mtime_ns,
                size     = stat.st_size
            )
            for path, (digest, stat) in hashed.items()
            if max(stat.st_mtime_ns, stat.st_ctime_ns) < settled
        }

        if not added:
            return

        kept = self.path(directory)
        kept.parent.mkdir(exist_ok=True, parents=True)
        held = {
            name: stamp
            for name, stamp in self.root.items()
            if (directory / name).is_file()
        }

        with Store.replacing(kept) as partial:
            partial.write_text(
                type(self)(held | added).model_dump_json(),
                encoding = "utf-8"
            )


class Pinned(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The readings of a series a table was built from, one row per reading
    as the series' `distinct` keeps them, held as the instant of the newest
    reading beside the SHA-256 of every reading up to it.

    A fetch that only adds readings after that instant leaves the pin as
    it stands, whichever files hold the readings and however many copies or
    earlier revisions of a reading they hold.

    Each digest reads the values alone, whatever order the rows come in,
    however the frame is chunked, and whichever Parquet file held them,
    through the bytes `encoded` lays out, which no Polars release changes.
    """

    columns: frozendict[str, str]
    """
    The SHA-256 digest of each column's values, sorted on their own by the
    key `ranked` writes and laid out as `encoded` lays them out, in
    hexadecimal, under the column's name, or none where `read` took the pin
    without them.
    """

    digest: str
    """
    The SHA-256 digest of every reading, the rows sorted by the key `ranked`
    writes of `time` and then of each other column in the order of their
    names, and each column laid out under its name as `encoded` lays it out,
    in hexadecimal.
    """

    rows: int
    """
    How many readings the pin covers.
    """

    through: AwareDatetime
    """
    The `time` of the newest reading.
    """

    def against(self, now: Self | None) -> str:
        """
        Names how the readings `now` pins up to `through` differ from these,
        how many each holds where the counts differ, and otherwise each
        column whose values differ.

        Returns:
            The words following a gauge's directory in a check's failure
            line, such as `holds 1,204 readings up to 2026-11-01 00:00:00 UTC
            where 1,210 were recorded`, or `holds 1,210 readings up to
            2026-11-01 00:00:00 UTC differing in failed, level`.
        """
        through = f"{self.through:%Y-%m-%d %H:%M:%S} UTC"

        if now is None:
            return f"holds no readings up to {through}, where readings were recorded"

        held = f"holds {now.rows:,} readings up to {through}"

        if self.rows != now.rows:
            return f"{held} where {self.rows:,} were recorded"

        differing = [
            name
            for name in sorted(self.columns.keys() | now.columns.keys())
            if self.columns.get(name) != now.columns.get(name)
        ]

        return (
            f"{held} differing in {', '.join(differing)}"
            if differing
            else f"{held} other than the ones recorded"
        )

    @classmethod
    def canonical(cls, dtype: DataType, values: Expr) -> Expr:
        """
        Writes `values`, a column of `dtype`, as the values a digest reads,
        so each sorts and lays out as the value it equals:

        - Every NaN as the one NaN Python writes, and `-0.0` as `0.0`
        - An integer as a 64-bit one, signed where `dtype` is
        - An instant in nanoseconds, in the time zone `dtype` names
        - A categorical or an enum as its strings
        - Each list's items the same way
        """
        if dtype.is_float():
            return (
                when(values.is_nan())
                .then(lit(nan, dtype))
                .when(values == 0)
                .then(lit(0.0, dtype))
                .otherwise(values)
            )

        if dtype.is_integer():
            return values.cast(Int64 if dtype.is_signed_integer() else UInt64)

        if isinstance(dtype, Datetime):
            return values.cast(Datetime("ns", dtype.time_zone))

        if isinstance(dtype, Categorical | Enum):
            return values.cast(String)

        if isinstance(dtype, List):
            return values.list.eval(cls.canonical(dtype.inner, element()))

        return values

    @classmethod
    def encoded(cls, values: Series) -> Iterator[Buffer]:
        """
        Lays out `values` as the bytes a digest reads, which depend on the
        values and their order alone:

        - The null of each row as one bit, through `numpy.packbits`
        - For a string, the length in bytes of each as a little-endian
          unsigned 64-bit integer, then every string's UTF-8 in turn
        - For a list, the length of each the same way, then the items of
          every list in turn, laid out as a column of their own
        - For any other column, each value's physical form in little-endian
          order, such as nanoseconds since the epoch for an instant
          or one byte for a boolean

        A null holds zero for its length or its value.

        Yields:
            Each part, in order.
        """
        yield packbits(values.is_null().to_numpy())

        if values.dtype == String:
            yield cls.little(values.str.len_bytes().cast(UInt64))
            yield (
                values.str.join("")
                      .item()
                      .encode()
            )
        elif isinstance(values.dtype, List):
            yield cls.little(values.list.len().cast(UInt64))
            yield from cls.encoded(
                values.filter(values.list.len() > 0).list.explode()
            )
        else:
            yield cls.little(values.to_physical())

    @classmethod
    def hashed(cls, columns: Iterable[Series]) -> str:
        """
        Hashes `columns` through SHA-256, each as the length in bytes of its
        name as a little-endian unsigned 64-bit integer, the name's UTF-8,
        and the bytes `encoded` lays out.

        Returns:
            The digest, in hexadecimal.
        """
        digest = sha256()

        for values in columns:
            name = values.name.encode()
            digest.update(len(name).to_bytes(8, "little"))
            digest.update(name)

            for part in cls.encoded(values):
                digest.update(part)

        return digest.hexdigest()

    @staticmethod
    def little(values: Series) -> ndarray:
        """
        Lays out `values`, a column of numbers, booleans, or instants, in
        their physical form and little-endian order, each null as zero.
        """
        held = (
            values.to_physical()
                  .fill_null(strategy="zero")
                  .to_numpy()
        )

        return held.astype(held.dtype.newbyteorder("<"), copy=False)

    @classmethod
    def ranked(cls, dtype: DataType, values: Expr) -> Expr:
        """
        Writes `values`, a column of `dtype`, as the key a pin sorts it by,
        which is the column itself for anything but a list. A list sorts by
        one string per row joining the text of each item after its length
        in bytes and a colon, with a null item written as `N`, since Polars
        releases order lists differently while ordering strings alike.
        """
        if not isinstance(dtype, List):
            return values

        text = cls.ranked(dtype.inner, element()).cast(String)

        return values.list.eval(
            (
                when(text.is_null())
                .then(lit("N"))
                .otherwise(
                    concat_str(text.str.len_bytes().cast(String), lit(":"), text)
                )
            )
        ).list.join("")

    @classmethod
    def read(cls, readings: LazyFrame, *, columns: bool = True) -> Self | None:
        """
        Reads the readings `readings` holds, each carrying its instant under
        `time`, ordering them for `digest` by `time` and sorting on every
        other column only the readings sharing an instant, and hashing each
        column apart only where `columns` is set.

        Returns:
            Their pin, or `None` where `readings` holds none.
        """
        frame = readings.select(
            cls.canonical(dtype, col(name)).alias(name)
            for name, dtype in readings.collect_schema().items()
        ).collect()

        if frame.is_empty():
            return None

        named = sorted(frame.columns, key=lambda name: (name != "time", name))
        keys  = {name: cls.ranked(frame.schema[name], col(name)) for name in named}
        tied  = (
            frame.with_row_index("row")
                 .filter(col("time").is_duplicated())
                 .sort([keys[name] for name in named], nulls_last=True)
                 .get_column("row")
        )
        order = frame.select(
            arg_sort_by(
                "time",
                zeros(frame.height, UInt32, eager=True).scatter(
                    tied,
                    int_range(tied.len(), dtype=UInt32, eager=True)
                ),
                nulls_last = True
            )
        ).to_series()

        return cls(
            columns = frozendict(
                {
                    name: cls.hashed(
                        frame.select(name).sort(keys[name], nulls_last=True)
                    )
                    for name in named
                    if columns
                }
            ),
            digest = cls.hashed(frame.get_column(name).gather(order) for name in named),
            rows    = frame.height,
            through = frame["time"].max()
        )

    def same(self, other: Self | None) -> bool:
        """
        Reads whether `other` pins the same readings up to the same instant,
        comparing the digest of every reading and the instant alone.
        """
        return (
            other             is not None
            and other.digest      == self.digest
            and other.through     == self.through
        )


class PinnedFiles(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    The pin a check took of one series without the digest of each column,
    beside the `Fingerprint` of the files it read the series from and the
    fingerprint of the code that took it, kept under `.cache/pins/`, which
    a later check reads in place of pinning the series again for as long as
    both read the same.
    """

    basis: str
    """
    The `Fingerprint.code` of the package when the pin was taken.
    """

    files: Fingerprint
    """
    The fingerprint of the files holding the series when the pin was taken.
    """

    pinned: Pinned | None
    """
    The pin, or none where the series held no readings.
    """

    lock: ClassVar[Lock] = Lock()
    """
    The lock a check holds while it reads `code`, so the threads pinning
    series at once compute it once between them.
    """

    @classmethod
    def checked(
        cls,
        files    : Fingerprint,
        name     : str,
        readings : LazyFrame,
        current  : Callable[[], Fingerprint] | None = None
    ) -> Pinned | None:
        """
        Pins `readings` without the digest of each column, reading the pin
        kept under `name` wherever it was taken from files fingerprinted as
        `files` by code that `code` reads the same, and otherwise pinning
        them and keeping that pin under `name` in place of the one kept
        before, as `Store.replacing` writes a file.

        Returns:
            The pin, or `None` where `readings` holds none.
        """
        path = cls.path(name)

        with cls.lock:
            basis = cls.code()

        try:
            kept = cls.model_validate_json(path.read_bytes())
        except FileNotFoundError, ValidationError:
            kept = None

        cached = kept is not None and (kept.basis, kept.files) == (basis, files)
        pinned = kept.pinned if cached else Pinned.read(readings, columns=False)
        if current is not None and current() != files:
            raise RuntimeError(f"Files changed while pinning {name}")
        if cached:
            return pinned
        path.parent.mkdir(exist_ok=True, parents=True)

        with Store.replacing(path) as partial:
            partial.write_text(
                cls(basis=basis, files=files, pinned=pinned).model_dump_json(),
                encoding = "utf-8"
            )

        return pinned

    @staticmethod
    @cache
    def code() -> str:
        """
        Reads the `Fingerprint.code` of the package taking every pin, once
        per process.
        """
        return Fingerprint.code([__name__])

    @staticmethod
    def path(name: str) -> Path:
        """
        Locates the file keeping the pin kept under `name`, under
        `Store.cache`.
        """
        return Store.cache("pins") / f"{name}.json"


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
    lists beyond the directory's records.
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

    narrowed: bool = False
    """
    Whether the caller deliberately selected only some files.
    """

    @property
    def paths(self) -> list[Path]:
        """
        Lists the verified files in record order, excluding the metadata
        files named by `Store.records`. A narrowed snapshot ignores files
        added later. A full snapshot rejects such additions.
        """
        self.verify()
        directory = getattr(self.record, "directory", None)
        return [
            path
            for path in self.record.files
            if (path.relative_to(directory).as_posix() if directory else path.name)
            in self.fingerprint.digests and path not in Store.records(path.parent)
        ]

    @classmethod
    def of(cls, record: R) -> Self:
        """
        Takes a snapshot of the files `record` names, reading their
        fingerprint through its `fingerprint` property.
        """
        return cls(fingerprint=record.fingerprint, record=record)

    @contextmanager
    def reading(self) -> Iterator[None]:
        """
        Require the complete file set to stay unchanged while reading.
        """
        yield
        if self.record.fingerprint != self.fingerprint:
            raise RuntimeError("Stored files changed while reading the snapshot")

    def verify(self):
        """
        Check every captured file, allowing additional files outside a
        narrowed snapshot.
        """
        current = self.record.fingerprint
        if not self.narrowed and current != self.fingerprint:
            raise RuntimeError("Stored files changed after the snapshot was taken")
        if self.fingerprint.manifest != current.manifest or any(
            current.digests.get(name) != digest
            for name, digest in self.fingerprint.digests.items()
        ):
            raise RuntimeError("Stored files changed after the snapshot was taken")


@cache
def _origin() -> str:
    """
    Reads the URL of the install record once for the life of the process.
    """
    return distribution("tidemark").origin.url


class Store(BaseModel, extra="forbid"):
    """
    The repository's `data/` directory, under which each source keeps its
    own directory, each fetch its own manifest, and each run its record
    under `runs/`.
    """

    incomplete: ClassVar[str] = ".part"
    """
    The suffix a file is written under until it is whole.
    """

    spanned: ClassVar[str] = (
        r"[0-9]{8}T[0-9]{6}(?:[.][0-9]{1,6})?Z--[0-9]{8}T[0-9]{6}(?:[.][0-9]{1,6})?Z"
    )
    """
    The pattern a range's file name holds before `.parquet`, two instants
    in the basic format of ISO 8601 joined by a double hyphen, each with
    or without a fraction of a second of one to six digits, as many as the
    `%f` directive of `datetime.strptime` reads.
    """

    root: Path = Field(default_factory=lambda: Store.repository() / "data")

    @property
    def packs(self) -> Path:
        """
        Locates the directory `tidemark pack` writes the tar of each source
        into, beside the record of what each was packed from.

        Returns:
            `data/packs/`, where `clean` removes recognized packs.
        """
        return self.root / "packs"

    @property
    def provided(self) -> Path:
        """
        Locates the directory holding the files the stakeholder shares by
        hand.

        Returns:
            `data/provided/`, which `clean` leaves in place.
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

    @staticmethod
    @contextmanager
    def building(directory: Path, request: Request) -> Iterator[Path]:
        """
        Resume an inactive generation or privately rebuild the active
        one. Recover legacy migrations only when their link names a local
        generation.
        """
        built = Store.generation(directory, request.manifest)
        link  = directory.with_name(directory.name + Store.incomplete)

        if link.is_symlink():
            target = link.readlink()
            if (
                not directory.exists(follow_symlinks=False)
                and target.parent == Path(".")
                and target.stem   == directory.name
                and fullmatch("[a-f0-9]{64}", target.suffix[1:])
                and (directory.parent / target).is_dir(follow_symlinks=False)
            ):
                link.replace(directory)
            else:
                link.unlink()

        if directory.is_dir(follow_symlinks=False):
            written = Store.manifest(directory)
            moved   = Store.generation(
                directory,
                written.read_text(encoding="utf-8") if written.is_file() else ""
            )
            # The link resolves to the old folder as soon as the exchange commits.
            if not (moved.is_symlink() and moved.readlink() == Path(moved.name)):
                moved.symlink_to(moved.name)
            publish(directory, moved)

        if built.is_symlink():
            raise ValueError(f"Refusing linked generation {built}")

        if directory.is_symlink() and directory.readlink() == Path(built.name):
            with Store.refresh(built, request) as staged:
                yield staged
            return

        Store.prepare(built, request)
        yield built

        previous = directory.readlink() if directory.is_symlink() else None
        with TemporaryDirectory(
            dir    = directory.parent,
            prefix = f".{directory.name}."
        ) as scratch:
            link = Path(scratch, directory.name)
            link.symlink_to(built.name)
            link.replace(directory)
        if (
            previous
            and previous.parent == Path(".")
            and previous.stem   == directory.name
            and fullmatch("[a-f0-9]{64}", previous.suffix[1:])
        ):
            folder = directory.parent / previous
            if (
                folder.is_dir(follow_symlinks=False)
                and Store.manifest(folder).is_file()
            ):
                rmtree(folder)

    @classmethod
    def cache(cls, tool: str) -> Path:
        """
        Locates the folder `tool` keeps what it caches in, under the
        repository's `.cache/`, which `.gitignore` leaves out, resolved
        through the installed package so it reads the same from any working
        directory.
        """
        return cls.repository() / ".cache" / tool

    def clean(self, *, yes: bool = False):
        """
        Require consent for this checkout's data root and delete relative to
        its open descriptor.
        """
        if self.root != self.repository() / "data":
            raise ValueError(f"Refusing substituted data root {self.root}")
        try:
            identity = self.root.lstat()
        except FileNotFoundError:
            return
        if not S_ISDIR(identity.st_mode):
            raise ValueError(f"Refusing linked or invalid data root {self.root}")

        descriptor = os.open(self.root, os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY)
        try:
            if (
                not yes
                and not (stdin.isatty() and (
                    input(f"Remove fetched files in {self.root}? [y/N] ")
                    .strip()
                    .lower()
                ) in {"y", "yes"})
            ):
                raise PermissionError("Cleanup requires confirmation or --yes")
            if (
                not os.path.samestat(identity, os.fstat(descriptor))
                or not os.path.samestat(identity, self.root.lstat())
            ):
                raise ValueError(f"Data root changed during cleanup: {self.root}")

            from tidemark.sources.gauges.catalog import Catalog
            from tidemark.sources.gauges.frames  import KEY

            catalog  = Catalog.shipped().stations
            stations = frozenset(catalog[KEY]) | frozenset(
                catalog["coops_id"].drop_nulls()
            )
            owned = {*Source, "packs"} - {Source.PROVIDED}
            for name in owned.intersection(os.listdir(descriptor)):
                if not os.path.samestat(identity, self.root.lstat()):
                    raise ValueError(f"Data root changed during cleanup: {self.root}")
                self.remove_owned(name, descriptor, stations)
        finally:
            close(descriptor)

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
    def generation(directory: Path, manifest: str) -> Path:
        """
        Places the folder holding what one request filled `directory` with,
        beside it, under the name of `directory` and the SHA-256 of the
        `manifest` text that request writes, in hexadecimal.

        Returns:
            That folder, whether or not `rebuilding` has created it yet.
        """
        return directory.with_name(
            f"{directory.name}.{sha256(manifest.encode()).hexdigest()}"
        )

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
    def owned(path: Path, stations: frozenset[str] = frozenset()) -> bool:
        """
        Match outputs by their source and filename, including cached request
        bodies.
        """
        source, *folders, name = path.parts
        if source == "packs":
            if folders:
                return False
            archive = f"{path.stem}.tar.zst" if path.suffix == ".json" else name
            return (
                name == "NOTICE.md"
                or any(fullmatch(pack.pattern, archive) for pack in Pack)
            )
        record = name in {"manifest.json", "revisions.json"}
        if source == Source.SWOT:
            if folders not in (
                ["l2", "expert"],
                ["l2", "unsmoothed"],
                ["l3", "unsmoothed"]
            ):
                return False
            return record or bool(fullmatch(r"SWOT_L[23]_.+[.](?:nc|parquet)", name))
        if source == Source.GAUGES:
            if folders == ["catalog"]:
                return (
                    record
                    or name == "answers.json"
                    or bool(fullmatch("[a-f0-9]{64}", name))
                )
            if folders == ["ec2015"]:
                return record or name in {
                    "constants.parquet", "elements.parquet", "nodes.parquet"
                }
            if len(folders) == 2 and folders[0] in {"gomofs", "predictions"}:
                if folders[1] not in stations:
                    return False
            elif not folders or folders[0] not in stations:
                return False
            if len(folders) == 2 and folders[0] == "predictions":
                return record or bool(fullmatch(r"[0-9]{4}[.]parquet", name))
            if len(folders) == 2 and folders[0] == "gomofs":
                return (
                    record
                    or name == "cells.parquet"
                    or bool(fullmatch(r"[0-9]{8}T[0-9]{2}[.]parquet", name))
                )
            if len(folders) != 1 and not (len(folders) == 2 and folders[1] == "air"):
                return False
            return record or name in {"means.parquet", "series.parquet"} or bool(
                fullmatch(rf"{Store.spanned}[.]parquet", name)
            )
        if folders:
            return False
        if record:
            return True
        return name == {
            Source.COAST : "coastline.parquet",
            Source.GEOID : "us_noaa_g2018u0.tif",
            Source.GNSS  : "midas.IGS.txt"
        }.get(source)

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
            directory: A fetched directory under `data/`, such as a
                       collection's directory beneath the SWOT directory.
            request: The record of what the fetch sends, each value a JSON
                     type or a date, which `to_text` writes as its `str`.

        Raises:
            TypeError: When `request` holds a `set` or another value that
                       is neither a JSON type nor a date, before anything in
                       `directory` is removed.
        """
        if not Store.matches(directory, request):
            with Store.refresh(directory, request):
                pass
        else:
            Store.write_manifest(directory, request)

    @staticmethod
    @contextmanager
    def rebuilding(directory: Path, request: Request) -> Iterator[Path]:
        """
        Serialize builds of one samples tree, including first-time
        migration. A stopped build leaves the active generation available
        to readers.
        """
        directory.parent.mkdir(exist_ok=True, parents=True)
        with (
            mutation(directory),
            locked(directory.parent),
            Store.building(directory, request) as staged
        ):
            yield staged

    @staticmethod
    def records(directory: Path) -> list[Path]:
        """
        Locates the files recording what filled `directory`, its
        `manifest.json` and the file `revisions` names, each where a fetch
        has written it, which `tidemark pack` packs beside what the fetch
        kept.
        """
        return list(
            filter(
                Path.is_file,
                [Store.manifest(directory), Store.revisions(directory)]
            )
        )

    @staticmethod
    @contextmanager
    def refresh(directory: Path, request: Request) -> Iterator[Path]:
        """
        Commit the validated files and their request together.
        """
        with refreshing(
            directory,
            keep = lambda: Store.matches(directory, request)
        ) as staged:
            Store.write_manifest(staged, request)
            yield staged

    @classmethod
    def remove_owned(
        cls,
        name     : str,
        parent   : int,
        stations : frozenset[str],
        folder   : Path = Path()
    ):
        """
        Walk by descriptor, leaving unknown files and generation trees
        alone.
        """
        info = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if S_ISLNK(info.st_mode):
            if not folder.parts or cls.owned(folder / name, stations):
                os.unlink(name, dir_fd=parent)
        elif (
            S_ISDIR(info.st_mode)
            and not fullmatch(r".+[.][a-f0-9]{64}", name)
            and not name.startswith(".")
        ):
            child = os.open(
                name,
                os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY,
                dir_fd = parent
            )
            try:
                if not os.path.samestat(info, os.fstat(child)):
                    raise ValueError(f"Directory changed during cleanup: {name}")
                entries = os.listdir(child)
                for entry in entries:
                    cls.remove_owned(entry, child, stations, folder / name)
                if (entries or not folder.parts) and not os.listdir(child):
                    os.rmdir(name, dir_fd=parent)
            finally:
                close(child)
        elif (
            S_ISREG(info.st_mode)
            and folder.parts
            and cls.owned(folder / name, stations)
        ):
            os.unlink(name, dir_fd=parent)

    @staticmethod
    @contextmanager
    def replacing(path: Path) -> Iterator[Path]:
        """
        Opens a block writing a file `mkstemp` names for this block alone
        beside `path`, its name opening on that of `path` and ending in
        `.part`, and renames that file over `path` once the block ends
        without an error, removing it otherwise, so an interrupted write
        never leaves a partial file under the name and two writers of one
        path never share a temporary file.

        Yields:
            The temporary name to write.
        """
        descriptor, name = mkstemp(
            dir    = path.parent,
            prefix = f"{path.name}.",
            suffix = Store.incomplete
        )
        close(descriptor)
        partial = Path(name)

        try:
            yield partial
            partial.replace(path)
        finally:
            partial.unlink(missing_ok=True)

    @classmethod
    def repository(cls) -> Path:
        """
        Finds the clone that `uv sync` installed the package from, reading
        the `direct_url.json` that PEP 610 defines.

        Returns:
            The repository root, which is what makes every directory below
            it resolve the same from any working directory.
        """
        return Path.from_uri(_origin())

    @staticmethod
    def revisions(directory: Path) -> Path:
        """
        Locates the file recording what the fetches of `directory` replaced
        once their source revised it, as `Replacements` reads it.

        Returns:
            The `revisions.json` of that directory, whether or not a fetch
            has written it yet.
        """
        return directory / "revisions.json"

    def staged(self, directory: Path, staging: Path) -> Path:
        """
        Places `directory`, one under `data/`, beneath `staging`, where a
        release's tar unpacked there holds the same directory.
        """
        return staging / directory.relative_to(self.root)

    @staticmethod
    def write_manifest(directory: Path, request: Request):
        """
        Replace the complete manifest, never truncate the current one.
        """
        with Store.replacing(Store.manifest(directory)) as partial:
            manifest = request.manifest
            if partial.write_text(manifest, encoding="utf-8") != len(manifest):
                raise OSError(f"Short write to {Store.manifest(directory)}")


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
