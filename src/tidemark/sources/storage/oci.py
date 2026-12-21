"""
Build and verify OCI 1.1 image manifests pinned by the packaged data.toml.
"""

from collections.abc     import Callable, Collection, Iterable, Iterator, Mapping, Sequence
from compression.zstd    import ZstdError, ZstdFile
from concurrent.futures  import ThreadPoolExecutor
from contextlib          import contextmanager, suppress
from enum                import StrEnum, auto
from errno               import EACCES, ENOTSUP, EPERM, EXDEV
from fcntl               import LOCK_EX, LOCK_UN, flock
from hashlib             import sha256
from importlib.resources import files
from json                import dumps, loads
from os      import O_RDONLY, chmod, close, environ, link, open as os_open, replace
from pathlib import Path
from pydantic import (
    AwareDatetime, BaseModel, Field, ValidationError, field_validator, model_validator
)
from re       import fullmatch
from requests import ConnectionError as Unreachable, HTTPError, Response, Session, Timeout
from requests.exceptions import ChunkedEncodingError
from rich.progress      import (
    BarColumn, DownloadColumn, Progress, TextColumn, TimeRemainingColumn,
    TransferSpeedColumn
)
from shutil    import copyfile
from tarfile   import ReadError, TarInfo, data_filter, open as opened
from tempfile  import TemporaryDirectory, mkstemp
from tenacity  import Retrying, retry_if_exception, stop_after_attempt, stop_any
from threading import Lock
from time      import monotonic
from tomlkit   import dumps as format_toml
from tomllib   import loads as parse_toml
from typing    import Annotated, ClassVar, Self

from tidemark.sources.services.pacing    import Deadline, Pace
from tidemark.sources.services.schemas   import Fetched, causes
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.shipped    import Shipped, Worktrees
from tidemark.sources.storage.store      import Fingerprint, Store

CHUNK_SIZE                = 1024 * 1024
DATA_ARTIFACT_TYPE        = "application/vnd.tidemark.data.v1"
DEFAULT_REGISTRY          = "ghcr.io"
DEFAULT_REPOSITORY        = "nucapstone/tidemark-data"
IMAGE_INDEX_MEDIA_TYPE    = "application/vnd.oci.image.index.v1+json"
IMAGE_MANIFEST_MEDIA_TYPE = "application/vnd.oci.image.manifest.v1+json"
NOTICE_LAYER_MEDIA_TYPE   = "application/vnd.tidemark.notice.v1+markdown"
OCI_LAYOUT_VERSION        = "1.0.0"
PACK_LAYER_MEDIA_TYPE     = "application/vnd.tidemark.pack.v1.tar+zstd"
PARTS_LAYER_MEDIA_TYPE    = "application/vnd.tidemark.parts.v1+json"
EMPTY_CONFIG              = {
    "digest"    : f"sha256:{sha256(b'{}').hexdigest()}",
    "mediaType" : "application/vnd.oci.empty.v1+json",
    "size"      : 2
}
SOURCE                = "org.opencontainers.image.source"
SOURCE_URL            = "https://github.com/nucapstone/tidemark"
TITLE                 = "org.opencontainers.image.title"
COPY_FALLBACK_ERRNOS  = frozenset({EACCES, ENOTSUP, EPERM, EXDEV})
RETRY_STATUSES        = frozenset({429, 500, 502, 503, 504})
SHA256_DIGEST_PATTERN = r"^sha256:[0-9a-f]{64}$"
SHA256_HEX_PATTERN    = r"^[0-9a-f]{64}$"


class LayerDescriptor(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Metadata for one immutable layer inside a data snapshot, kept open on
    `pack` and `segment` so historical and future snapshot layouts validate
    without code changes.
    """

    media_type: str
    """
    OCI media type for the layer blob.
    """

    title: str
    """
    Filename from the standard OCI title annotation.
    """

    digest: str = Field(pattern=SHA256_DIGEST_PATTERN)
    """
    SHA-256 digest of the stored bytes, prefixed with `sha256:`.
    """

    files: int = Field(default=1, ge=0)
    """
    Number of files in the layer, including historical credits.
    """

    pack: str | None = None
    """
    Pack name, absent on the notice and parts layers.
    """

    segment: str | None = None
    """
    Cycle, range of cycles, or CalVal label for a segmented pack.
    """

    size: int = Field(ge=0)
    """
    Stored size of the layer in bytes.
    """

    uncompressed_size: int = Field(ge=0)
    """
    Expanded size in bytes for the disk space check before extraction.
    """

    @classmethod
    def descriptor(cls, raw: dict) -> Self:
        """
        Decode a native descriptor, deriving metadata sizes from the blob.
        """
        labels = raw["annotations"]
        if (
            not isinstance(labels, dict)
            or not all(isinstance(v, str) for v in labels.values())
        ):
            raise ValueError("Invalid OCI annotations")
        if type(raw["size"]) is not int:
            raise ValueError("Invalid OCI descriptor size")
        packed = raw["mediaType"] == PACK_LAYER_MEDIA_TYPE
        return cls(
            digest            = raw["digest"],
            files             = labels["vnd.tidemark.files"] if packed else 1,
            media_type        = raw["mediaType"],
            pack              = labels.get("vnd.tidemark.pack"),
            segment           = labels.get("vnd.tidemark.segment"),
            size              = raw["size"],
            title             = labels[TITLE],
            uncompressed_size =
                labels["vnd.tidemark.uncompressed.size"] if packed else raw["size"]
        )

    @model_validator(mode="after")
    def _kind(self) -> Self:
        """
        Only pack layers carry pack and segment identifiers.
        """
        metadata = {
            "NOTICE.md"  : NOTICE_LAYER_MEDIA_TYPE,
            "parts.json" : PARTS_LAYER_MEDIA_TYPE
        }
        if self.title in metadata:
            if (
                self.media_type     != metadata[self.title]
                or self.pack    is not None
                or self.segment is not None
            ):
                raise ValueError("Invalid metadata descriptor")
        elif (
            self.media_type != PACK_LAYER_MEDIA_TYPE
            or not self.pack
            or self.segment == ""
        ):
            raise ValueError("Invalid pack descriptor")
        return self

    @field_validator("title")
    @classmethod
    def _valid_title(cls, value: str) -> str:
        """
        Rejects empty titles, path separators, or parent-directory
        references.
        """
        if not value or "/" in value or "\\" in value or ".." in value:
            raise ValueError(
                f"layer title {value!r} must be a filename without path separators "
                "or '..'"
            )
        return value

    @property
    def hexdigest(self) -> str:
        """
        Reads the hexadecimal SHA-256 digest without its `sha256:` prefix.
        """
        return self.digest.removeprefix("sha256:")

    @property
    def oci_descriptor(self) -> dict[str, object]:
        """
        Formats this layer as a deterministic OCI content descriptor with
        canonical annotations.
        """
        annotations = {TITLE: self.title}
        if self.media_type == PACK_LAYER_MEDIA_TYPE:
            annotations["vnd.tidemark.files"]             = str(self.files)
            annotations["vnd.tidemark.uncompressed.size"] = str(self.uncompressed_size)
        if self.pack is not None:
            annotations["vnd.tidemark.pack"] = self.pack
        if self.segment is not None:
            annotations["vnd.tidemark.segment"] = self.segment

        return {
            "annotations" : annotations,
            "digest"      : self.digest,
            "mediaType"   : self.media_type,
            "size"        : self.size
        }


@contextmanager
def file_lock(path: Path) -> Iterator[None]:
    """
    Guards a critical section over `path` (a directory or file) with an
    exclusive advisory `fcntl.flock` lock, creating parent directories as
    needed.

    Args:
        path: The directory or lockfile path to acquire exclusively.

    Yields:
        Nothing, holding the exclusive lock for the duration of the block.
    """
    if path.is_dir():
        fd = os_open(path, O_RDONLY)
        try:
            flock(fd, LOCK_EX)
            try:
                yield
            finally:
                flock(fd, LOCK_UN)
        finally:
            close(fd)
        return

    path.parent.mkdir(exist_ok=True, parents=True)

    with path.open("a+b") as handle:
        flock(handle.fileno(), LOCK_EX)
        try:
            yield
        finally:
            flock(handle.fileno(), LOCK_UN)


def _dated_filter(entry: TarInfo, staged: str) -> TarInfo:
    """
    Applies tar's `data` filter while clearing packed epoch timestamps so
    extracted files keep the wall-clock mtime of extraction.
    """
    return data_filter(entry, staged).replace(deep=False, mtime=None)


def canonical_json(payload: object) -> bytes:
    """
    Serializes `payload` as canonical, deterministic UTF-8 JSON with sorted
    keys, compact separators, and ASCII escaping so identical structures
    always hash to the same SHA-256 digest.

    Args:
        payload: The JSON-serializable object to encode.

    Returns:
        The canonical JSON bytes.
    """
    return dumps(
        payload,
        ensure_ascii = True,
        separators   = (",", ":"),
        sort_keys    = True
    ).encode("utf-8")


class Provenance(StrEnum):
    """
    Names where the layers of an archived release's snapshot come from, for
    a release whose tag predates `data.toml`:

    - `ASSETS`: the tars its GitHub release carries, its tag shipping
      neither `parts.json` nor a notice, so the parts layer holds the empty
      JSON object `{}` and the notice layer holds no bytes
    - `METADATA`: empty parts and notice layers for the first site, whose
      checks need no external data
    - `PACKS`: the files its tag's `packs.json` pins, each matching the
      digest and size GitHub lists, beside its tag's `parts.json`
    - `PARTS`: the tars and notice its GitHub release carries, beside its
      tag's `parts.json`
    - `SCHEDULE`: the Expert layer from 1.0.0, trimmed in the clone to
      the last pass in the tag's schedule
    """

    ASSETS   = auto()
    METADATA = auto()
    PACKS    = auto()
    PARTS    = auto()
    SCHEDULE = auto()


class OciLayout(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    An OCI Image Layout directory (`oci-layout`, `index.json`, and read-only
    content-addressed `blobs/sha256/<hex>`) shared across worktrees under
    `.cache/oci/` (or `ORAS_CACHE`).
    """

    root: Path = Field(default_factory=lambda: OciLayout.default_root())
    """
    Directory holding `oci-layout`, `index.json`, and `blobs/sha256/`.
    """

    @property
    def blobs_dir(self) -> Path:
        """
        Locates `blobs/sha256/` inside the OCI layout.
        """
        return self.root / "blobs" / "sha256"

    @property
    def index_path(self) -> Path:
        """
        Locates `index.json` inside the OCI layout.
        """
        return self.root / "index.json"

    @property
    def layout_path(self) -> Path:
        """
        Locates `oci-layout` inside the OCI layout.
        """
        return self.root / "oci-layout"

    def assemble(
        self,
        layers     : Sequence[LayerDescriptor],
        *,
        provenance : Provenance | None = None,
        ref_name   : str | None        = None,
        through    : str | None        = None
    ) -> tuple[str, int]:
        """
        Store one canonical manifest. Only the layout index carries a tag.
        """
        SnapshotManifest.unique_titles(tuple(layers))
        self.put_bytes(b"{}")
        labels = {SOURCE: SOURCE_URL}
        if provenance is not None:
            labels["vnd.tidemark.provenance"] = str(provenance)
        if through is not None:
            labels["vnd.tidemark.through"] = through

        digest, size = self.put_bytes(
            canonical_json(
                payload = {
                    "annotations"   : labels,
                    "artifactType"  : DATA_ARTIFACT_TYPE,
                    "config"        : EMPTY_CONFIG,
                    "layers"        : [
                        item.oci_descriptor for item in sorted(
                            layers,
                            key = lambda item: item.title
                        )
                    ],
                    "mediaType"     : IMAGE_MANIFEST_MEDIA_TYPE,
                    "schemaVersion" : 2
                }
            )
        )
        descriptor: dict[str, object] = {
            "digest"    : digest,
            "mediaType" : IMAGE_MANIFEST_MEDIA_TYPE,
            "size"      : size
        }
        if ref_name:
            descriptor["annotations"] = {"org.opencontainers.image.ref.name": ref_name}
        with Store.replacing(self.index_path) as partial:
            partial.write_bytes(
                canonical_json(
                    payload = {
                        "mediaType"     : IMAGE_INDEX_MEDIA_TYPE,
                        "schemaVersion" : 2,
                        "manifests"     : [descriptor]
                    }
                )
            )
        return digest, size

    def blob(self, digest: str) -> Path:
        """
        Locates the blob file for `digest` (with or without `sha256:`
        prefix), rejecting path separators, `..`, or non-SHA-256 values.

        Args:
            digest: A SHA-256 digest string, with or without `sha256:`.

        Returns:
            The path under `blobs/sha256/`.

        Raises:
            ValueError: When `digest` is not a valid 64-character lowercase
                        hexadecimal SHA-256 digest.
        """
        hex_part = digest.removeprefix("sha256:")
        if (
            "/"     in hex_part
            or "\\" in hex_part
            or ".." in hex_part
            or not fullmatch(SHA256_HEX_PATTERN, hex_part)
        ):
            raise ValueError(f"invalid SHA-256 digest {digest!r}")
        return self.blobs_dir / hex_part

    @staticmethod
    def default_root() -> Path:
        """
        Resolves the OCI layout cache directory, honoring `ORAS_CACHE`
        when set and otherwise placing `.cache/oci/` beside the shared git
        directory every worktree of the clone shares.
        """
        if configured := environ.get("ORAS_CACHE"):
            return Path(configured)

        return Worktrees.read(Store.repository()).root / ".cache" / "oci"

    def ensure(self):
        """
        Initializes the OCI Image Layout directory and writes `oci-layout`
        if absent or differing.
        """
        for directory in (
            self.root, self.blobs_dir.parent, self.blobs_dir,
            self.root / ".locks"
        ):
            if directory.is_symlink():
                raise Unseeded(f"Refusing linked cache directory {directory}")
        self.blobs_dir.mkdir(exist_ok=True, parents=True)
        marker = canonical_json({"imageLayoutVersion": OCI_LAYOUT_VERSION})
        if not self.layout_path.is_file() or self.layout_path.read_bytes() != marker:
            with Store.replacing(self.layout_path) as partial:
                partial.write_bytes(marker)

    def has_blob(self, digest: str, *, verify: bool = True) -> bool:
        """
        Checks whether the blob for `digest` is present in the layout,
        optionally verifying its SHA-256 content without changing the
        layout.

        Args:
            digest: The expected SHA-256 digest (with or without `sha256:`).
            verify: Whether to hash the file and compare against `digest`.

        Returns:
            True when the blob exists and (if `verify`) matches `digest`.
        """
        path = self.blob(digest)
        return path.is_file(follow_symlinks=False) and (
            not verify or Fingerprint.digest(path) == digest.removeprefix("sha256:")
        )

    @contextmanager
    def lock(self, digest: str) -> Iterator[None]:
        """
        Serialize repairs to one digest without blocking unrelated
        downloads.
        """
        with file_lock(self.root / ".locks" / self.blob(digest).name):
            yield

    def prune(self, retain_digests: Iterable[str] = ()) -> int:
        """
        Mark-and-sweep garbage collection over `blobs/sha256/`, retaining
        all blobs referenced by `retain_digests`, `HEAD`, `origin/main`,
        active worktrees, and `.cache/replay/*` snapshots.

        Args:
            retain_digests: Extra root digests (manifest or layer) to keep.

        Returns:
            Number of unreferenced blob files deleted.
        """
        if (
            not self.blobs_dir.is_dir(follow_symlinks=False)
            or self.root.is_symlink()
            or self.blobs_dir.parent.is_symlink()
            or (self.root / ".locks").is_symlink()
        ):
            return 0

        roots = set(retain_digests)
        try:
            for pins in DataPins.retained():
                roots.add(pins.digest)
                roots.update(entry.digest for entry in pins.archive.values())
        except (ValidationError, ValueError, OSError):
            return 0

        marked  = self.reachable(roots)
        removed = 0

        for path in self.blobs_dir.iterdir():
            if path.name not in marked and fullmatch(SHA256_HEX_PATTERN, path.name):
                with self.lock(path.name):
                    if path.is_file(follow_symlinks=False):
                        path.unlink()
                        removed += 1

        return removed

    def put_bytes(self, data: bytes) -> tuple[str, int]:
        """
        Stores `data` as an immutable read-only (`0o444`) blob in the
        layout.

        Args:
            data: Raw bytes to store content-addressed under SHA-256.

        Returns:
            A `(digest, size)` tuple with `digest` prefixed by `sha256:`.
        """
        self.ensure()
        hexdigest = sha256(data).hexdigest()
        target    = self.blob(hexdigest)

        with self.lock(hexdigest):
            if not self.has_blob(hexdigest):
                with Store.replacing(target) as staged:
                    if staged.write_bytes(data) != len(data):
                        raise OSError(f"Short write to {target}")
                    chmod(staged, 0o444)

        return f"sha256:{hexdigest}", len(data)

    def put_file(
        self,
        source          : Path,
        *,
        expected_digest : str | None = None,
        verified_digest : str | None = None
    ) -> tuple[str, int]:
        """
        Copies `source` into a private cache inode, verifies it and seals it
        at `0o444`.

        Args:
            source: Local file to ingest.
            expected_digest: Optional expected SHA-256 digest to assert.
            verified_digest: Optional already-verified SHA-256 digest of
                             `source`, avoiding redundant hashing.

        Returns:
            A `(digest, size)` tuple with `digest` prefixed by `sha256:`.

        Raises:
            Unseeded: When `expected_digest` does not match `source`'s
                      digest.
        """
        self.ensure()
        hexdigest = (
            verified_digest.removeprefix("sha256:")
            if verified_digest is not None else Fingerprint.digest(source)
        )
        target = self.blob(hexdigest)
        digest = f"sha256:{hexdigest}"

        if expected_digest is not None and hexdigest != expected_digest.removeprefix(
            "sha256:"
        ):
            raise Unseeded(
                f"{source.name} reads as {digest}, where {expected_digest} was expected"
            )

        with self.lock(hexdigest):
            if not self.has_blob(hexdigest):
                # Keep the cache inode independent of mutable or user-supplied input.
                with Store.replacing(target) as staged:
                    copyfile(source, staged)
                    if Fingerprint.digest(staged) != hexdigest:
                        raise Unseeded(f"{source} does not match {digest}")
                    chmod(staged, 0o444)
            size = target.stat().st_size
        return digest, size

    def reachable(self, roots: Iterable[str]) -> set[str]:
        """
        Walks OCI Image Index and Image Manifest JSON blobs inside this
        layout starting from `roots`, returning every reachable hex digest.

        Args:
            roots: Initial SHA-256 digests (with or without `sha256:`).

        Returns:
            Set of all reachable lowercase hex digests.
        """
        marked: set[str] = set()
        queue            = [root.removeprefix("sha256:") for root in roots if root]

        while queue:
            current = queue.pop()
            if current in marked or not fullmatch(SHA256_HEX_PATTERN, current):
                continue
            marked.add(current)

            path = self.blob(current)
            if not path.is_file():
                continue

            # Only parse small JSON descriptor/manifest blobs (< 16 MiB).
            if path.stat().st_size > 16 * 1024 * 1024:
                continue

            with suppress(OSError, UnicodeDecodeError, ValueError):
                doc = loads(path.read_bytes().decode("utf-8"))
                if not isinstance(doc, dict):
                    continue
                for key in ("manifests", "layers"):
                    for entry in doc.get(key, ()):
                        if isinstance(entry, dict) and isinstance(
                            digest := entry.get("digest"),
                            str
                        ):
                            queue.append(digest.removeprefix("sha256:"))
                config = doc.get("config")
                if isinstance(config, dict) and isinstance(
                    digest := config.get("digest"),
                    str
                ):
                    queue.append(digest.removeprefix("sha256:"))

        return marked

    def verified(self, layer: LayerDescriptor) -> bool:
        """
        Verify both fields even for an existing cache entry.
        """
        return (
            self.has_blob(layer.digest)
            and self.blob(layer.digest).stat().st_size == layer.size
        )


class OciPuller:
    """
    Anonymous OCI Distribution v2 puller over `requests.Session`, fetching
    anonymous pull tokens without any `Authorization` header (immune to
    stale Docker credentials), streaming missing blobs concurrently into
    `OciLayout` with HTTP `Range:` resume, SHA-256 verification, `0o444`
    sealing, `Pace`/tenacity retries, and Rich progress bars.
    """

    deadline : ClassVar[float]    = 900
    patience : ClassVar[Retrying] = Retrying(reraise=True)

    def __init__(
        self,
        layout      : OciLayout | None = None,
        *,
        concurrency : int            = 6,
        session     : Session | None = None
    ):
        """
        Initializes the puller against `layout`.

        Args:
            layout: Local OCI layout cache, defaulting to `OciLayout()`.
            concurrency: Maximum concurrent blob downloads.
            session: Optional `requests.Session` (for testing or custom
                     pooling).
        """
        self.concurrency = max(concurrency, 1)
        self.layout      = layout or OciLayout()
        self._lock       = Lock()
        self._session    = session or self._new_session()
        self._tokens: dict[tuple[str, str], tuple[str, float]] = {}

    @staticmethod
    def _new_session() -> Session:
        """
        Opens a clean anonymous `requests.Session` carrying no `.netrc` or
        Docker credentials.
        """
        session           = Session()
        session.trust_env = False
        session.headers["User-Agent"] = "tidemark (+{Repository})".format_map(
            Fetched.addresses()
        )
        return session

    def download(
        self,
        layer      : LayerDescriptor,
        on_bytes   : Callable[[int], None] | None,
        registry   : str,
        repository : str
    ) -> tuple[Path, bool]:
        """
        Recheck the destination after acquiring the digest lock.
        """
        target = self.layout.blob(layer.hexdigest)

        if self.layout.has_blob(layer.hexdigest, verify=True):
            if target.stat().st_size != layer.size:
                raise Unseeded(f"Incorrect size for {layer.title}")
            if on_bytes is not None:
                on_bytes(layer.size)
            return target, True

        deadline     = Deadline(self.deadline)
        url          = f"https://{registry}/v2/{repository}/blobs/{layer.digest}"
        pace         = Pace.of(registry)
        fd, raw_part = mkstemp(
            dir    = self.layout.blobs_dir,
            prefix = f".{layer.hexdigest}.",
            suffix = ".part"
        )
        close(fd)
        part     = Path(raw_part)
        replaced = False
        reported = 0

        try:
            for attempt in self.patience.copy(
                retry = retry_if_exception(self.refused),
                stop  = stop_any(lambda state: pace.silent, stop_after_attempt(10)),
                wait  = lambda state: deadline.limit(pace.waiting)
            ):
                with attempt:
                    refreshed = False
                    bearer    = self.token(registry, repository, deadline=deadline)

                    while True:
                        need_refresh = False
                        with pace.sending(self.refused, deadline):
                            offset  = part.stat().st_size if part.is_file() else 0
                            headers = {"Authorization": f"Bearer {bearer}"}
                            if offset > 0:
                                headers["Range"] = f"bytes={offset}-"

                            response: Response = deadline.get(
                                self._session,
                                url,
                                headers = headers
                            )
                            if response.status_code == 401 and not refreshed:
                                with suppress(AttributeError):
                                    response.close()
                                need_refresh = True
                            else:
                                if response.status_code == 416 and offset > 0:
                                    with suppress(AttributeError):
                                        response.close()
                                    part.write_bytes(b"")
                                    offset = 0
                                    headers.pop("Range", None)
                                    response = deadline.get(
                                        self._session,
                                        url,
                                        headers = headers
                                    )

                                try:
                                    response.raise_for_status()

                                    if offset > 0 and response.status_code == 206:
                                        mode    = "ab"
                                        written = offset
                                    else:
                                        mode    = "wb"
                                        written = 0

                                    with part.open(mode) as handle:
                                        for chunk in deadline.chunks(
                                            response,
                                            CHUNK_SIZE
                                        ):
                                            if chunk:
                                                handle.write(chunk)
                                                written += len(chunk)
                                                if (
                                                    on_bytes    is not None
                                                    and written      > reported
                                                ):
                                                    on_bytes(written - reported)
                                                    reported = written
                                finally:
                                    with suppress(AttributeError):
                                        response.close()

                        if need_refresh:
                            refreshed = True
                            bearer    = self.token(
                                registry,
                                repository,
                                deadline = deadline,
                                refresh  = True
                            )
                            continue
                        break

            deadline.limit()
            actual = Fingerprint.digest(part)
            if actual != layer.hexdigest:
                raise Unseeded(
                    f"{layer.title} reads as sha256:{actual}, where snapshot pins "
                    f"{layer.digest}"
                )

            if part.stat().st_size != layer.size:
                raise Unseeded(f"Incorrect size for {layer.title}")
            chmod(part, 0o444)
            replace(part, target)
            replaced = True
            return target, False
        except Unseeded:
            raise
        except Exception as error:
            raise Unseeded(
                f"failed pulling {layer.title} from {registry}/{repository} ({error})"
            ) from error
        finally:
            if not replaced:
                part.unlink(missing_ok=True)

    def pull_blob(
        self,
        layer      : LayerDescriptor,
        *,
        registry   : str,
        repository : str,
        on_bytes   : Callable[[int], None] | None = None
    ) -> tuple[Path, bool]:
        """
        Ensures `layer` is cached and verified in `self.layout`, streaming
        from the registry with HTTP `Range:` resume on retries if absent.

        Args:
            layer: Descriptor of the layer to fetch.
            registry: OCI registry host.
            repository: OCI repository path.
            on_bytes: Optional callback receiving byte count increments.

        Returns:
            A `(blob_path, cache_hit)` pair.

        Raises:
            Unseeded: When download fails or SHA-256 verification
                      mismatches.
        """
        self.layout.ensure()
        with self.layout.lock(layer.hexdigest):
            return self.download(layer, on_bytes, registry, repository)

    def pull_layers(
        self,
        layers     : Sequence[LayerDescriptor],
        *,
        registry   : str,
        repository : str,
        progress   : bool = False
    ) -> tuple[dict[str, Path], int]:
        """
        Pulls all `layers` concurrently into `self.layout`, optionally
        rendering a Rich progress bar showing throughput, asset counts,
        cache hits, and remaining time.

        Args:
            layers: Layer descriptors to ensure locally.
            registry: OCI registry host.
            repository: OCI repository path.
            progress: Whether to display a Rich progress bar.

        Returns:
            A `(paths_by_title, cache_hits)` tuple.
        """
        if len({layer.title for layer in layers}) != len(layers):
            raise Unseeded("Duplicate layer title")
        total_bytes  = sum(layer.size for layer in layers)
        total_assets = len(layers)
        hits         = 0
        done         = 0
        state_lock   = Lock()
        results: dict[str, Path] = {}

        if not layers:
            return results, 0

        bar = Progress(
            TextColumn("[bold]{task.description}"),
            BarColumn(),
            DownloadColumn(),
            TransferSpeedColumn(),
            TimeRemainingColumn(),
            TextColumn("{task.fields[summary]}"),
            disable   = not progress,
            transient = True
        )

        with bar:
            task_id = bar.add_task(
                "Pulling snapshot",
                summary = f"0/{total_assets} assets (0 cached)",
                total   = max(total_bytes, 1)
            )

            def advance(delta: int):
                bar.update(task_id, advance=delta)

            def fetch_one(layer: LayerDescriptor) -> tuple[str, Path, bool]:
                nonlocal done, hits
                path, hit = self.pull_blob(
                    layer,
                    on_bytes   = advance,
                    registry   = registry,
                    repository = repository
                )
                with state_lock:
                    done += 1
                    if hit:
                        hits += 1
                    bar.update(
                        task_id,
                        summary = f"{done}/{total_assets} assets ({hits} cached)"
                    )
                return layer.title, path, hit

            workers = min(self.concurrency, len(layers))
            with ThreadPoolExecutor(max_workers=workers) as pool:
                for title, path, _ in pool.map(fetch_one, layers):
                    results[title] = path

        return results, hits

    @staticmethod
    def refused(error: BaseException) -> bool:
        """
        Checks whether `error` is a transient HTTP or transport failure
        worth retrying.

        Args:
            error: Exception raised during token or blob retrieval.

        Returns:
            True for HTTP 429/5xx, timeouts, chunked errors, and socket resets.
        """
        if isinstance(error, HTTPError):
            return getattr(error.response, "status_code", None) in RETRY_STATUSES

        return isinstance(error, (ChunkedEncodingError, Timeout)) or (
            isinstance(error, Unreachable)
            and any(isinstance(cause, ConnectionError) for cause in causes(error))
        )

    def token(
        self,
        registry   : str,
        repository : str,
        *,
        deadline   : Deadline | None = None,
        refresh    : bool            = False
    ) -> str:
        """
        Fetches an anonymous pull Bearer token from the registry `/token`
        endpoint for `repository:pull` without sending any `Authorization`
        header.

        Args:
            registry: Registry host such as `ghcr.io`.
            repository: Repository path such as `nucapstone/tidemark-data`.
            refresh: Forces fetching a fresh token even if cached.

        Returns:
            The anonymous Bearer token string.

        Raises:
            Unseeded: When the registry refuses or returns no token.
        """
        deadline = deadline or Deadline(self.deadline)
        key      = (registry, repository)
        with self._lock:
            cached = self._tokens.get(key)
            if not refresh and cached is not None and monotonic() < cached[1]:
                return cached[0]

        url  = f"https://{registry}/token"
        pace = Pace.of(registry)

        try:
            for attempt in self.patience.copy(
                retry = retry_if_exception(self.refused),
                stop  = stop_any(lambda state: pace.silent, stop_after_attempt(10)),
                wait  = lambda state: deadline.limit(pace.waiting)
            ):
                with attempt, pace.sending(self.refused, deadline):
                    response = deadline.get(
                        self._session,
                        url,
                        params = {
                            "scope"   : f"repository:{repository}:pull",
                            "service" : registry
                        }
                    )
                    with response:
                        response.raise_for_status()
                        payload = loads(b"".join(deadline.chunks(response, CHUNK_SIZE)))
                    deadline.limit()
        except Exception as error:
            raise Unseeded(
                f"could not obtain anonymous OCI pull token from {registry} ({error})"
            ) from error

        value = payload.get("token") or payload.get("access_token")
        if not isinstance(value, str) or not value:
            raise Unseeded(f"{registry} returned no anonymous OCI pull token")

        ttl = max(int(payload.get("expires_in", 300)) - 30, 30)
        with self._lock:
            self._tokens[key] = (value, monotonic() + ttl)

        return value

    @staticmethod
    def unpack_layer(blob: Path, staged: Path) -> list[Path]:
        """
        Extracts a single `.tar.zst` blob into `staged`, draining the Zstd
        stream to verify its trailing frame checksum.

        Args:
            blob: Local `.tar.zst` blob path.
            staged: Destination directory for extracted files.

        Raises:
            Unseeded: When the archive is truncated or fails Zstd/tar
                      checks.
        """
        try:
            with blob.open("rb") as raw, ZstdFile(raw) as whole:
                with opened(fileobj=whole, mode="r|") as tar:
                    extracted = []
                    for entry in tar:
                        path = staged / entry.name
                        if (
                            not entry.isfile()
                            or path.exists(follow_symlinks=False)
                            or Path(entry.name).is_absolute()
                            or ".." in Path(entry.name).parts
                        ):
                            raise Unseeded(
                                f"Unexpected or duplicate archive member {entry.name}"
                            )
                        tar.extract(entry, staged, filter=_dated_filter)
                        extracted.append(path)
                whole.read()
                return extracted
        except (EOFError, ReadError, ZstdError) as error:
            raise Unseeded(f"{blob.name} is not a whole tar.zst archive") from error

    def verify_public(
        self,
        reference  : str,
        *,
        registry   : str = DEFAULT_REGISTRY,
        repository : str = DEFAULT_REPOSITORY
    ) -> str:
        """
        Verifies via an unauthenticated anonymous OCI Distribution v2 `HEAD
        /v2/<repository>/manifests/<reference>` request that the manifest is
        publicly reachable without GitHub credentials, preventing a release
        from locking onto a private GHCR package.

        Args:
            reference: Manifest digest (`sha256:...`) or tag (such as
                       `2.0.0`).
            registry: OCI registry host.
            repository: OCI repository path.

        Returns:
            The `Docker-Content-Digest` header returned by the registry, or
            `reference` when the header is omitted.

        Raises:
            Unseeded: When anonymous token retrieval fails, the manifest is
                      unreachable anonymously (for example HTTP 401, 403,
                      or 404), or a pinned digest mismatches the registry's
                      `Docker-Content-Digest` header.
        """
        url    = f"https://{registry}/v2/{repository}/manifests/{reference}"
        accept = IMAGE_MANIFEST_MEDIA_TYPE
        pace   = Pace.of(registry)

        try:
            returned = None
            for attempt in self.patience.copy(
                retry = retry_if_exception(self.refused),
                stop  = stop_any(lambda state: pace.silent, stop_after_attempt(10)),
                wait  = lambda state: pace.waiting
            ):
                with attempt:
                    refreshed = False
                    bearer    = self.token(registry, repository, refresh=False)

                    while True:
                        need_refresh = False
                        with pace.sending(self.refused):
                            headers = {
                                "Accept"        : accept,
                                "Authorization" : f"Bearer {bearer}"
                            }
                            response: Response = self._session.head(
                                url,
                                headers = headers,
                                timeout = 60
                            )
                            if response.status_code == 401 and not refreshed:
                                with suppress(AttributeError):
                                    response.close()
                                need_refresh = True
                            else:
                                try:
                                    response.raise_for_status()
                                    returned = response.headers.get(
                                        "Docker-Content-Digest"
                                    )
                                finally:
                                    with suppress(AttributeError):
                                        response.close()

                        if need_refresh:
                            refreshed = True
                            bearer    = self.token(
                                registry,
                                repository,
                                refresh = True
                            )
                            continue
                        break
        except Unseeded:
            raise
        except Exception as error:
            raise Unseeded(
                f"{registry}/{repository}@{reference} is not anonymously reachable "
                f"({error})"
            ) from error

        if (
            returned is not None
            and reference.startswith("sha256:")
            and returned != reference
        ):
            raise Unseeded(
                f"{registry}/{repository}@{reference} answered digest {returned}"
            )

        return returned or reference


class SnapshotManifest(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Verified in-memory view of a native OCI image manifest.
    """

    digest     : Annotated[str, Field(pattern=SHA256_DIGEST_PATTERN)]
    layers     : tuple[LayerDescriptor, ...]
    provenance : Provenance | None = None
    registry   : str               = DEFAULT_REGISTRY
    repository : str               = DEFAULT_REPOSITORY
    through    : AwareDatetime | None = None

    @property
    def notice(self) -> LayerDescriptor:
        return self.by_title["NOTICE.md"]

    @property
    def parts_sha256(self) -> str:
        return self.by_title["parts.json"].hexdigest

    @property
    def compressed_bytes(self) -> int:
        return sum(layer.size for layer in self.layers)

    @property
    def uncompressed_bytes(self) -> int:
        return sum(layer.uncompressed_size for layer in self.layers)

    @field_validator("layers")
    @classmethod
    def unique_titles(cls, layers: tuple[LayerDescriptor, ...]) -> tuple[LayerDescriptor, ...]:
        """
        A title must identify exactly one layer.
        """
        if len({layer.title for layer in layers}) != len(layers):
            raise ValueError("Duplicate layer title")
        pairs = [(item.pack, item.segment) for item in layers if item.pack]
        if len(set(pairs)) != len(pairs):
            raise ValueError("Duplicate pack segment")
        if not {"NOTICE.md", "parts.json"} <= {layer.title for layer in layers}:
            raise ValueError("Missing metadata layer")
        return layers

    @property
    def by_title(self) -> dict[str, LayerDescriptor]:
        """
        Maps each layer's `title` to its descriptor.
        """
        return {layer.title: layer for layer in self.layers}

    @property
    def reference(self) -> str:
        """
        Immutable OCI digest reference such as
        `ghcr.io/nucapstone/tidemark-data@sha256:<digest>`.
        """
        return f"{self.registry}/{self.repository}@{self.digest}"

    def agrees(self, parts: Path) -> bool:
        """
        Checks whether `parts` hashes to `parts_sha256`.

        Args:
            parts: Path to `parts.json`.

        Returns:
            True when the SHA-256 of `parts` equals `parts_sha256`.
        """
        return Fingerprint.digest(parts) == self.parts_sha256

    @classmethod
    def assembled(
        cls,
        pack_layers : Sequence[LayerDescriptor],
        *,
        layout      : OciLayout,
        notice_path : Path,
        parts_path  : Path,
        earlier     : Self | None     = None,
        held        : Collection[str] = (),
        registry    : str             = DEFAULT_REGISTRY,
        repository  : str             = DEFAULT_REPOSITORY
    ) -> Self:
        """
        Splices any `held` packs' descriptors from `earlier`, ingests
        `notice_path` and `parts_path` into `layout`, assembles the
        deterministic OCI image manifest, and returns the resulting
        `SnapshotManifest`.

        Args:
            pack_layers: Newly built or kept pack layer descriptors.
            layout: Target `OciLayout` receiving blobs and canonical index.
            notice_path: Path to `NOTICE.md` to ingest.
            parts_path: Path to `parts.json` to ingest.
            earlier: Optional prior `SnapshotManifest` supplying `held`
                     packs.
            held: Pack names whose layer descriptors are carried forward
                  from `earlier`.
            registry: OCI registry host.
            repository: OCI repository name.

        Returns:
            The assembled `SnapshotManifest`.
        """
        held_set = set(held)
        selected = [layer for layer in pack_layers if layer.pack not in held_set]
        if earlier is not None and held_set:
            selected.extend(earlier.pack_layers(held_set))
        selected.sort(key=lambda item: (item.pack or "", item.title))

        notice_digest, notice_size = layout.put_bytes(notice_path.read_bytes())
        notice_layer               = LayerDescriptor(
            digest            = notice_digest,
            files             = 1,
            media_type        = NOTICE_LAYER_MEDIA_TYPE,
            pack              = None,
            segment           = None,
            size              = notice_size,
            title             = notice_path.name,
            uncompressed_size = notice_size
        )

        parts_digest, parts_size = layout.put_bytes(parts_path.read_bytes())
        parts_layer              = LayerDescriptor(
            digest            = parts_digest,
            files             = 1,
            media_type        = PARTS_LAYER_MEDIA_TYPE,
            pack              = None,
            segment           = None,
            size              = parts_size,
            title             = parts_path.name,
            uncompressed_size = parts_size
        )

        digest, _ = layout.assemble((*selected, notice_layer, parts_layer))
        return cls.read(digest, layout=layout, registry=registry, repository=repository)

    @classmethod
    def read(
        cls,
        digest     : str,
        *,
        layout     : OciLayout,
        registry   : str  = DEFAULT_REGISTRY,
        remote     : bool = False,
        repository : str  = DEFAULT_REPOSITORY
    ) -> Self:
        """
        Authenticate the original bytes before interpreting any descriptor.
        """
        layout.ensure()
        path = layout.blob(digest)
        try:
            if path.is_file(follow_symlinks=False):
                raw = path.read_bytes()
            elif remote:
                puller = OciPuller(layout=layout)
                with puller._session.get(
                    f"https://{registry}/v2/{repository}/manifests/{digest}",
                    headers = {
                        "Accept"        : IMAGE_MANIFEST_MEDIA_TYPE,
                        "Authorization" : f"Bearer {puller.token(registry, repository)}"
                    },
                    timeout = 60
                ) as response:
                    response.raise_for_status()
                    raw = response.content
            else:
                raise Unseeded(f"Missing local manifest {digest}")
            if f"sha256:{sha256(raw).hexdigest()}" != digest:
                raise Unseeded(f"Incorrect manifest digest for {digest}")
            doc    = loads(raw)
            labels = doc["annotations"]
            if (
                doc["schemaVersion"]   != 2
                or doc["mediaType"]    != IMAGE_MANIFEST_MEDIA_TYPE
                or doc["artifactType"] != DATA_ARTIFACT_TYPE
                or labels[SOURCE]      != SOURCE_URL
                or doc["config"]       != EMPTY_CONFIG
            ):
                raise ValueError("Invalid OCI data manifest")
            snapshot = cls(
                digest = digest,
                layers = tuple(
                    LayerDescriptor.descriptor(item) for item in doc["layers"]
                ),
                registry   = registry,
                repository = repository,
                provenance = labels.get("vnd.tidemark.provenance"),
                through    = labels.get("vnd.tidemark.through")
            )
            config = layout.blob(EMPTY_CONFIG["digest"])
            if remote and not config.exists():
                layout.put_bytes(b"{}")
            if (
                not config.is_file(follow_symlinks=False)
                or config.read_bytes() != b"{}"
            ):
                raise Unseeded("Missing or corrupt empty OCI config")
            if not path.exists():
                layout.put_bytes(raw)
            return snapshot
        except (KeyError, ValueError, TypeError, AttributeError, OSError) as error:
            raise Unseeded(f"Invalid OCI manifest {digest} ({error})") from error

    @classmethod
    def at(cls, ref: str, *, layout: OciLayout | None = None) -> Self | None:
        """
        Read a release candidate from the checkout's local OCI layout.
        """
        pins = DataPins.at(ref)
        if pins is None:
            return None
        parts = Shipped(checkout=Store.repository(), ref=ref).read("parts.json")
        if pins.parts != f"sha256:{sha256(parts).hexdigest()}":
            raise Unseeded(f"data.toml disagrees with parts.json at {ref}")
        return pins.resolve(layout=layout, remote=False)

    @classmethod
    def destination(cls) -> Path:
        return files("tidemark.sources.swot") / "manifests" / "data.toml"

    def pack_layers(
        self,
        packs: Collection[str] | None = None
    ) -> list[LayerDescriptor]:
        """
        Selects data pack layers, optionally filtered to packs named in
        `packs`.

        Args:
            packs: Optional collection of pack names to include; `None`
                   keeps all.

        Returns:
            Matching layer descriptors in manifest order.
        """
        allowed = None if packs is None else set(packs)
        return [
            layer
            for layer in self.layers
            if layer.pack is not None and (allowed is None or layer.pack in allowed)
        ]

    def packed(
        self,
        directory : Path,
        held      : Collection[str] = ()
    ) -> dict[str, str]:
        """
        Reads the SHA-256 of each file packed into each non-held pack layer
        from the `Packed` JSON sidecars in `directory`, keyed by path below
        `data/`.

        Args:
            directory: Directory holding packed archives and `.json`
                       sidecars.
            held: Pack names held back from this pack run.

        Returns:
            Mapping of `data/`-relative POSIX paths to hexadecimal SHA-256 digests.
        """
        from tidemark.sources.storage.releases import Packed

        held_set                = set(held)
        digests: dict[str, str] = {}

        for layer in self.layers:
            if layer.pack is None or layer.pack in held_set:
                continue

            sidecar = directory / f"{layer.title.removesuffix('.tar.zst')}.json"
            try:
                record = Packed.model_validate_json(sidecar.read_bytes())
            except (FileNotFoundError, ValidationError):
                continue

            for folder, fingerprint in record.fingerprints.items():
                for name, digest in fingerprint.digests.items():
                    digests[f"{folder}/{name}"] = digest

        return digests

    @classmethod
    def resolved(
        cls, tag: str, *, layout: OciLayout | None = None, require_oci: bool = False
    ) -> Self | None:
        """
        Use a tag's own immutable pin or its historical archive entry. Only
        unpublished archives may still need the original release assets.
        """
        if pins := DataPins.at(tag):
            return pins.resolve(layout=layout, remote=layout is None)
        pins = DataPins.shipped()
        if pins is None or tag not in pins.archive:
            raise Unseeded(f"{tag} has no pinned OCI snapshot")
        entry = pins.archive[tag]
        store = layout or OciLayout()
        if not entry.published and not require_oci and layout is None:
            if not store.blob(entry.digest).exists():
                return None
            snapshot = pins.resolve(entry, layout=store, remote=False)
            if any(not store.blob(layer.digest).exists() for layer in snapshot.layers):
                return None
            return snapshot
        return pins.resolve(entry, layout=store, remote=layout is None)

    @classmethod
    def shipped(cls, *, layout: OciLayout | None = None) -> Self | None:
        pins = DataPins.shipped()
        return pins.resolve(layout=layout, remote=layout is None) if pins else None

    def uncompressed_for(self, packs: Collection[str] | None = None) -> int:
        """
        Sums uncompressed bytes across the selected pack layers for offline
        disk-space preflight.

        Args:
            packs: Optional collection of pack names; `None` sums all packs.

        Returns:
            Total uncompressed byte count.
        """
        return sum(layer.uncompressed_size for layer in self.pack_layers(packs))

    def problems(self, layout: OciLayout) -> list[str]:
        """
        Reopen the pinned local manifest and check every referenced blob.
        """
        try:
            native = self.read(
                self.digest,
                layout     = layout,
                registry   = self.registry,
                repository = self.repository
            )
        except Unseeded as error:
            return [str(error)]
        if native != self:
            return ["Descriptors differ from the pinned OCI manifest"]
        return [layer.title for layer in self.layers if not layout.verified(layer)]

    def unmatched(
        self,
        directory : Path,
        records   : Mapping[object, object]
    ) -> list[str]:
        """
        Verifies each pack tar in `directory` against its `Packed` record
        and pinned SHA-256 digest, plus `NOTICE.md` against `self.notice`.

        Args:
            directory: Directory holding packed archives, sidecars, and
                       `NOTICE.md`.
            records: Expected `Tar -> Packed` mapping from current `data/`.

        Returns:
            Sorted list of unmatched asset titles (including `NOTICE.md`).
        """
        from tidemark.sources.storage.releases import Packed

        by_title  = {layer.title: layer for layer in self.pack_layers()}
        by_record = {tar.asset: (tar, record) for tar, record in records.items()}
        paths     = [
            path
            for title in by_title
            if (path := directory / title).is_file()
        ]
        if (notice_path := directory / self.notice.title).is_file():
            paths.append(notice_path)

        digests       = Fingerprint.read(directory, paths).digests
        bad: set[str] = set()

        for title in by_title.keys() | by_record.keys():
            if title not in by_title or title not in by_record:
                bad.add(title)
                continue

            tar, expected = by_record[title]
            recorded      = Packed.recorded(directory, tar)
            if (
                recorded                 is None
                or recorded.fingerprints != expected.fingerprints
                or digests.get(title)    != by_title[title].hexdigest
            ):
                bad.add(title)

        if digests.get(self.notice.title) != self.notice.hexdigest:
            bad.add(self.notice.title)

        return sorted(bad)

    def payload(self, layer: LayerDescriptor) -> LayerDescriptor:
        """
        Archives through 1.2.0 count a root CREDITS.md in each tar.
        """
        if self.provenance in {
            Provenance.ASSETS, Provenance.PARTS, Provenance.SCHEDULE
        }:
            return layer.model_copy(update={"files": layer.files - 1})
        return layer

    def combined_gauges(self, tag: str | None) -> bool:
        """
        Only the 1.0.0 release assets stored USGS tide gauges in ERDDAP.
        """
        return self.provenance is Provenance.ASSETS and tag == "1.0.0"

    def extract(
        self,
        blob  : Path,
        layer : LayerDescriptor,
        root  : Path,
        *,
        tag   : str | None
    ):
        """
        Check each verified tar's inventory before committing staged data.
        """
        from tidemark.sources.storage.releases import Credit, Pack

        paths   = OciPuller.unpack_layer(blob, root)
        payload = self.payload(layer)
        if payload is not layer:
            credit = root / Credit.path
            if credit not in paths:
                raise Unseeded(f"{layer.title} lacks {Credit.path}")
            paths.remove(credit)
            with TemporaryDirectory(dir=root.parent) as omitted:
                credit.replace(Path(omitted, credit.name))
        Pack(layer.pack).validate_layer(
            payload,
            paths,
            root,
            combined_gauges = self.combined_gauges(tag),
            tag             = "1.0.0" if self.provenance is Provenance.SCHEDULE else tag
        )

    @contextmanager
    def unpacked(self, pack: str, root: Path, *, tag: str | None = None) -> Iterator[Path]:
        """
        Pulls each layer of `pack` this snapshot pins into the shared OCI
        layout where it lacks one, as `OciPuller.pull_layers` pulls them,
        and unpacks them into a staging directory under `root`.

        Yields:
            The staging directory, holding each file of the layers under its
            path below `data/`.

        Raises:
            Unseeded: When this snapshot pins no layer of `pack`, or a layer
                      cannot be pulled or verified.
        """
        if not (layers := self.pack_layers([pack])):
            raise Unseeded(f"{self.reference} pins no layer of {pack}")

        blobs, _ = OciPuller().pull_layers(
            layers,
            registry   = self.registry,
            repository = self.repository
        )
        root.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=root, prefix=".staged-") as landing:
            staged = Path(landing)
            for layer in layers:
                self.extract(blobs[layer.title], layer, staged, tag=tag)
            from tidemark.sources.storage.releases import Pack

            Pack(pack).validate_inventory(
                staged,
                combined_gauges = self.combined_gauges(tag),
                tag = "1.0.0" if self.provenance is Provenance.SCHEDULE else tag
            )
            yield staged

    def verify_public(self, puller: OciPuller | None = None) -> str:
        """
        Verifies via an unauthenticated anonymous OCI `HEAD` request that
        this snapshot's pinned OCI image manifest is publicly reachable on
        `registry`/`repository`.

        Args:
            puller: Optional `OciPuller` instance to use.

        Returns:
            The verified `sha256:...` digest string.
        """
        return (puller or OciPuller()).verify_public(
            self.digest,
            registry   = self.registry,
            repository = self.repository
        )

    def write(self, path: Path | None = None):
        """
        Replace the current pin without changing the historical entries.
        """
        target = path or self.destination()
        target.parent.mkdir(exist_ok=True, parents=True)
        prior = DataPins.parse(target.read_bytes()) if target.is_file() else None
        pins  = DataPins(
            archive    = prior.archive if prior else frozendict(),
            digest     = self.digest,
            parts      = f"sha256:{self.parts_sha256}",
            repository = f"{self.registry}/{self.repository}"
        )
        with Store.replacing(target) as staged:
            staged.write_text(
                format_toml(pins.model_dump(exclude_none=True, mode="json")),
                encoding = "utf-8"
            )


def link_or_copy(source: Path, target: Path, *, mode: int = 0o444) -> Path:
    """
    Places `source` at `target` atomically, preferring a hard link and
    falling back to a copy when crossing filesystems (`EXDEV`) or where hard
    linking is disallowed, then seals `target` read-only at `mode`.

    Args:
        source: The existing file to link or copy.
        target: The destination path.
        mode: The file permission bits applied before renaming into place.

    Returns:
        `target` once sealed and atomically installed.
    """
    target.parent.mkdir(exist_ok=True, parents=True)
    fd, raw_temp = mkstemp(dir=target.parent, prefix=f".{target.name}.", suffix=".part")
    close(fd)
    temp = Path(raw_temp)
    temp.unlink(missing_ok=True)

    try:
        try:
            if source.stat().st_mode & 0o7777 == mode:
                link(source, temp)
            else:
                copyfile(source, temp)
        except OSError as error:
            if error.errno not in COPY_FALLBACK_ERRNOS:
                raise
            copyfile(source, temp)

        if not temp.samefile(source):
            chmod(temp, mode)
        replace(temp, target)
    except BaseException:
        temp.unlink(missing_ok=True)
        raise

    return target


class ArchivedSnapshot(BaseModel, frozen=True, extra="forbid"):
    """
    Historical release pin and recovery instructions.
    """

    provenance : Provenance
    published  : bool
    digest     : str = Field(pattern=SHA256_DIGEST_PATTERN)
    through    : AwareDatetime | None = None

    @model_validator(mode="after")
    def _pinned(self) -> Self:

        if (self.through is not None) != (self.provenance is Provenance.SCHEDULE):
            raise ValueError("only recovered schedules require a pass cutoff")
        return self


class DataPins(BaseModel, frozen=True, extra="forbid"):
    """
    Compact packaged pins. Reading pins alone never contacts the registry.
    """

    archive    : frozendict[str, ArchivedSnapshot] = frozendict()
    digest     : str = Field(pattern=SHA256_DIGEST_PATTERN)
    parts      : str = Field(pattern=SHA256_DIGEST_PATTERN)
    repository : str = Field(pattern=r"^[a-z0-9.-]+/[a-z0-9._-]+/[a-z0-9._-]+$")

    @classmethod
    def at(cls, ref: str) -> Self | None:
        raw = Shipped(checkout=Store.repository(), ref=ref).read("data.toml")
        return cls.parse(raw) if raw else None

    @classmethod
    def parse(cls, raw: bytes) -> Self:
        return cls.model_validate(parse_toml(raw.decode()))

    def resolve(
        self,
        entry  : ArchivedSnapshot | None = None,
        *,
        layout : OciLayout | None = None,
        remote : bool             = True
    ) -> SnapshotManifest:
        registry, repository = self.repository.split("/", 1)
        snapshot             = SnapshotManifest.read(
            entry.digest if entry else self.digest,
            layout     = layout or OciLayout(),
            registry   = registry,
            remote     = remote,
            repository = repository
        )
        if entry:
            if (
                snapshot.provenance, snapshot.through
            ) != (entry.provenance, entry.through):
                raise Unseeded("Historical metadata disagrees with data.toml")
        elif (
            snapshot.provenance
            or snapshot.through
            or snapshot.by_title["parts.json"].digest != self.parts
        ):
            raise Unseeded("Manifest parts.json disagrees with data.toml")
        return snapshot

    @classmethod
    def retained(cls) -> Iterator[Self]:
        """
        Keep shared cache roots offline, including pins in other worktrees.
        """
        if pins := cls.shipped():
            yield pins
        for ref in ("HEAD", "origin/main"):
            if pins := cls.at(ref):
                yield pins
        path = SnapshotManifest.destination()
        repo = Store.repository()
        if path.is_relative_to(repo):
            for tree in Worktrees.read(repo).paths:
                if (target := tree / path.relative_to(repo)).is_file():
                    yield cls.parse(target.read_bytes())
        replays = Store.cache("replay")
        if replays.is_dir():
            for folder in replays.iterdir():
                if folder.is_dir() and (pins := cls.at(folder.name)):
                    yield pins

    @classmethod
    def shipped(cls) -> Self | None:
        path = SnapshotManifest.destination()
        return cls.parse(path.read_bytes()) if path.is_file() else None
