"""
Assembles and reads deterministic OCI Image Layouts for Tidemark data
snapshots, pinning each release's pre-commit data digest and layer metadata
in `snapshot.json` and pulling layers anonymously over OCI Distribution v2
through `requests.Session` into the shared `.cache/oci/` (or `ORAS_CACHE`)
store without invoking `oras` during `pack`, `fetch`, or `replay`.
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
from shutil     import copyfile
from subprocess import run
from tarfile    import ReadError, TarInfo, data_filter, open as opened
from tempfile   import TemporaryDirectory, mkstemp
from tenacity   import Retrying, retry_if_exception, stop_after_attempt, stop_any
from threading  import Lock
from time       import monotonic
from typing     import Annotated, ClassVar, Literal, Self

from tidemark.site.docs.outputs          import Document
from tidemark.sources.services.pacing    import Deadline, Pace
from tidemark.sources.services.schemas   import Fetched, causes
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.shipped    import Shipped, Worktrees
from tidemark.sources.storage.store      import Fingerprint, Store

CHUNK_SIZE                 = 1024 * 1024
DEFAULT_REGISTRY           = "ghcr.io"
DEFAULT_REPOSITORY         = "nucapstone/tidemark-data"
IMAGE_INDEX_MEDIA_TYPE     = "application/vnd.oci.image.index.v1+json"
IMAGE_MANIFEST_MEDIA_TYPE  = "application/vnd.oci.image.manifest.v1+json"
NOTICE_LAYER_MEDIA_TYPE    = "application/vnd.tidemark.notice.v1+markdown"
OCI_LAYOUT_VERSION         = "1.0.0"
PACK_ARTIFACT_TYPE         = "application/vnd.tidemark.pack.v1"
PACK_LAYER_MEDIA_TYPE      = "application/vnd.tidemark.pack.v1.tar+zstd"
PARTS_LAYER_MEDIA_TYPE     = "application/vnd.tidemark.parts.v1+json"
SNAPSHOT_CONFIG_MEDIA_TYPE = "application/vnd.tidemark.snapshot.config.v1+json"
SOURCE_URL                 = "https://github.com/nucapstone/tidemark"
COPY_FALLBACK_ERRNOS       = frozenset({EACCES, ENOTSUP, EPERM, EXDEV})
RETRY_STATUSES             = frozenset({429, 500, 502, 503, 504})
SHA256_DIGEST_PATTERN      = r"^sha256:[0-9a-f]{64}$"
SHA256_HEX_PATTERN         = r"^[0-9a-f]{64}$"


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

    size: int
    """
    Compressed size of the layer blob in bytes.
    """

    title: str
    """
    Filename of the layer, such as `coops.tar.zst`, `swot-expert-calval.tar.zst`,
    `NOTICE.md`, or `parts.json`.
    """

    uncompressed_size: int
    """
    Uncompressed size in bytes, used for offline disk-space preflight before
    unpacking without downloading or decompressing the archive.
    """

    digest: str = Field(pattern=SHA256_DIGEST_PATTERN)
    """
    SHA-256 digest of the compressed blob, prefixed with `sha256:`.
    """

    files: int = 1
    """
    Number of files carried inside the layer.
    """

    pack: str | None = None
    """
    Pack identifier owning the layer (open string rather than closed enum),
    or none for snapshot-wide metadata layers such as `NOTICE.md` or `parts.json`.
    """

    role: Literal["notice", "pack", "parts"] = "pack"
    """
    Role of the layer inside the snapshot: `pack`, `notice`, or `parts`.
    """

    segment: str | None = None
    """
    Bucket-agnostic segment label for multi-layer packs (such as `calval`,
    `012`, or `001-010`), or none for a pack's base manifest archive.
    """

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
        annotations: dict[str, str] = {
            "org.opencontainers.image.title" : self.title,
            "vnd.tidemark.files"             : str(self.files),
            "vnd.tidemark.role"              : self.role,
            "vnd.tidemark.uncompressed.size" : str(self.uncompressed_size)
        }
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
    a release whose tag predates `snapshot.json`:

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
        layers       : Sequence[LayerDescriptor],
        *,
        parts_sha256 : str,
        ref_name     : str | None = None,
        source_url   : str        = SOURCE_URL
    ) -> tuple[str, int]:
        """
        Assembles the pre-commit deterministic `data` OCI Image Index
        and per-pack child manifests offline in canonical JSON with zero
        wall-clock timestamps and zero `oras` subprocesses.

        Args:
            layers: All data pack, notice, and parts layer descriptors.
            parts_sha256: Hexadecimal SHA-256 of `parts.json`.
            ref_name: Optional OCI ref annotation placed in `index.json`.
            source_url: Repository URL for
                        `org.opencontainers.image.source`.

        Returns:
            A `(digest, size)` tuple for the top-level pre-commit OCI Image Index.
        """
        SnapshotManifest.unique_titles(tuple(layers))
        self.ensure()
        config_bytes = canonical_json(
            payload = {
                "parts_sha256"   : parts_sha256,
                "schema_version" : 1,
                "source"         : source_url
            }
        )
        config_digest, config_size = self.put_bytes(config_bytes)
        config_descriptor          = {
            "digest"    : config_digest,
            "mediaType" : SNAPSHOT_CONFIG_MEDIA_TYPE,
            "size"      : config_size
        }

        grouped : dict[str, list[LayerDescriptor]] = {}
        meta    : list[LayerDescriptor]            = []

        for layer in layers:
            if layer.role == "pack" and layer.pack is not None:
                grouped.setdefault(layer.pack, []).append(layer)
            else:
                meta.append(layer)

        child_descriptors: list[dict[str, object]] = []

        for pack_name in sorted(grouped):
            pack_layers    = sorted(grouped[pack_name], key=lambda item: item.title)
            manifest_bytes = canonical_json(
                payload = {
                    "artifactType"  : PACK_ARTIFACT_TYPE,
                    "config"        : config_descriptor,
                    "mediaType"     : IMAGE_MANIFEST_MEDIA_TYPE,
                    "layers"        : [item.oci_descriptor for item in pack_layers],
                    "schemaVersion" : 2,
                    "annotations"   : {
                        "org.opencontainers.image.source" : source_url,
                        "vnd.tidemark.pack"               : pack_name
                    }
                }
            )
            manifest_digest, manifest_size = self.put_bytes(manifest_bytes)
            child_descriptors.append(
                {
                    "digest"      : manifest_digest,
                    "mediaType"   : IMAGE_MANIFEST_MEDIA_TYPE,
                    "size"        : manifest_size,
                    "annotations" : {"vnd.tidemark.pack": pack_name}
                }
            )

        if meta:
            sorted_meta = sorted(meta, key=lambda item: (item.role, item.title))
            meta_bytes  = canonical_json(
                payload = {
                    "artifactType"  : PACK_ARTIFACT_TYPE,
                    "config"        : config_descriptor,
                    "mediaType"     : IMAGE_MANIFEST_MEDIA_TYPE,
                    "layers"        : [item.oci_descriptor for item in sorted_meta],
                    "schemaVersion" : 2,
                    "annotations"   : {
                        "org.opencontainers.image.source" : source_url,
                        "vnd.tidemark.pack"               : "meta"
                    }
                }
            )
            meta_digest, meta_size = self.put_bytes(meta_bytes)
            child_descriptors.append(
                {
                    "digest"      : meta_digest,
                    "mediaType"   : IMAGE_MANIFEST_MEDIA_TYPE,
                    "size"        : meta_size,
                    "annotations" : {"vnd.tidemark.pack": "meta"}
                }
            )

        index_bytes = canonical_json(
            payload = {
                "manifests"     : child_descriptors,
                "mediaType"     : IMAGE_INDEX_MEDIA_TYPE,
                "schemaVersion" : 2,
                "annotations"   : {
                    "org.opencontainers.image.source" : source_url,
                    "vnd.tidemark.parts.sha256"       : parts_sha256,
                    "vnd.tidemark.schema"             : "1"
                }
            }
        )
        index_digest, index_size = self.put_bytes(index_bytes)

        root_descriptor: dict[str, object] = {
            "digest"    : index_digest,
            "mediaType" : IMAGE_INDEX_MEDIA_TYPE,
            "size"      : index_size
        }
        if ref_name:
            root_descriptor["annotations"] = {
                "org.opencontainers.image.ref.name": ref_name
            }

        layout_index = canonical_json(
            payload = {
                "mediaType"     : IMAGE_INDEX_MEDIA_TYPE,
                "schemaVersion" : 2,
                "manifests"     : [root_descriptor]
            }
        )
        with Store.replacing(self.index_path) as partial:
            partial.write_bytes(layout_index)

        return index_digest, index_size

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
            retain_digests: Extra root digests (snapshot index or layer)
                            to keep.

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

        snapshots: list[SnapshotManifest] = []
        if (shipped := SnapshotManifest.shipped()) is not None:
            snapshots.append(shipped)
        if (head := SnapshotManifest.at("HEAD")) is not None:
            snapshots.append(head)
        snapshots.extend(SnapshotManifest.checked_out())
        snapshots.extend(SnapshotManifest.replayed())

        try:
            if (origin_main := SnapshotManifest.at("origin/main")) is not None:
                snapshots.append(origin_main)
        except ValidationError:
            return 0

        roots: set[str] = {d.removeprefix("sha256:") for d in retain_digests if d}
        for snapshot in snapshots:
            roots.add(snapshot.digest.removeprefix("sha256:"))
            roots.add(snapshot.notice.hexdigest)
            for layer in snapshot.layers:
                roots.add(layer.hexdigest)

        marked  = self.reachable(roots)
        removed = 0

        for path in self.blobs_dir.iterdir():
            if path.name not in marked and fullmatch(SHA256_HEX_PATTERN, path.name):
                with self.lock(path.name):
                    if path.is_file(follow_symlinks=False):
                        path.unlink()
                        removed += 1

        return removed

    def push(self, reference: str, *, digest: str | None = None):
        """
        Pushes this OCI layout to `reference` through `oras cp -r`.

        Args:
            reference: Destination OCI reference.
            digest: Optional snapshot index digest (`sha256:<hex>`).

        Raises:
            Unseeded: When `oras` cannot run or exits nonzero.
        """
        argv = self.push_command(reference, digest=digest)
        try:
            ran = run(argv, capture_output=True, encoding="utf-8")
        except OSError as error:
            raise Unseeded(f"oras could not run ({error})") from error

        if ran.returncode:
            first = (
                ran.stderr.strip() or f"exit status {ran.returncode}"
            ).splitlines()[0]
            raise Unseeded(f"oras answered {first}")

    def push_command(
        self,
        reference : str,
        *,
        digest    : str | None = None
    ) -> list[str]:
        """
        Builds the `oras cp -r --from-oci-layout` command line that pushes
        this offline OCI layout to `reference` (used by release automation).

        Args:
            reference: Destination OCI reference such as
                       `ghcr.io/nucapstone/tidemark-data:2.0.0`.
            digest: Optional snapshot index digest (`sha256:<hex>`) to copy
                    specifically instead of the layout's default ref.

        Returns:
            The argv list ready for `subprocess.run`.
        """
        source = f"{self.root}@{digest}" if digest else str(self.root)
        return ["oras", "cp", "-r", "--from-oci-layout", source, reference]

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
        accept = f"{IMAGE_INDEX_MEDIA_TYPE}, {IMAGE_MANIFEST_MEDIA_TYPE}"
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
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Tracked manifest (`src/tidemark/sources/swot/manifests/snapshot.json`)
    pinning the deterministic pre-commit OCI data index digest and every
    layer's metadata so offline disk preflight, selective `--only` replay,
    and `--from <staging>` work without network access.
    """

    compressed_bytes: int
    """
    Total compressed size in bytes across all layers in `layers`.
    """

    digest: Annotated[str, Field(pattern=SHA256_DIGEST_PATTERN)]
    """
    Deterministic SHA-256 digest of the pre-commit `data` OCI Image Index
    (`sha256:<64hex>`). Never includes post-commit `site.tar` or talk videos.
    """

    layers: tuple[LayerDescriptor, ...]
    """
    Ordered descriptors of every layer in the snapshot (pack archives,
    `NOTICE.md`, and `parts.json`).
    """

    notice: LayerDescriptor
    """
    Descriptor for `NOTICE.md` carried alongside the data packs.
    """

    parts_sha256: Annotated[str, Field(pattern=SHA256_HEX_PATTERN)]
    """
    Hexadecimal SHA-256 digest of `parts.json` packed alongside this snapshot.
    """

    uncompressed_bytes: int
    """
    Total uncompressed size in bytes across all layers in `layers`.
    """

    registry: str = DEFAULT_REGISTRY
    """
    OCI registry host, defaulting to `ghcr.io`.
    """

    repository: str = DEFAULT_REPOSITORY
    """
    OCI repository path beneath `registry`, defaulting to
    `nucapstone/tidemark-data`.
    """

    schema_version: int = 1
    """
    Snapshot schema version, currently `1`.
    """

    @field_validator("layers")
    @classmethod
    def unique_titles(cls, layers: tuple[LayerDescriptor, ...]) -> tuple[LayerDescriptor, ...]:
        """
        A title must identify exactly one layer.
        """
        if len({layer.title for layer in layers}) != len(layers):
            raise ValueError("Duplicate layer title")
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
        deterministic pre-commit OCI Image Index, and returns the resulting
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
            role              = "notice",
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
            role              = "parts",
            segment           = None,
            size              = parts_size,
            title             = parts_path.name,
            uncompressed_size = parts_size
        )

        all_layers      = (*selected, notice_layer, parts_layer)
        parts_hex       = parts_digest.removeprefix("sha256:")
        index_digest, _ = layout.assemble(all_layers, parts_sha256=parts_hex)

        return cls(
            compressed_bytes   = sum(layer.size for layer in all_layers),
            digest             = index_digest,
            layers             = all_layers,
            notice             = notice_layer,
            parts_sha256       = parts_hex,
            registry           = registry,
            repository         = repository,
            uncompressed_bytes = sum(layer.uncompressed_size for layer in all_layers)
        )

    @classmethod
    def at(cls, ref: str) -> Self | None:
        """
        Reads `snapshot.json` at git commit/tag `ref` through `Shipped`,
        returning `None` where `ref` holds none, and leaving a tag that
        predates `snapshot.json` to `resolved`.

        Args:
            ref: Git ref (tag, branch, or commit SHA).

        Returns:
            The parsed `SnapshotManifest`, or `None` if absent.
        """
        held = Shipped(checkout=Store.repository(), ref=ref).read(
            cls.destination().name
        )
        return cls.model_validate_json(held) if held else None

    @classmethod
    def checked_out(cls) -> list[Self]:
        """
        Reads `snapshot.json` from the working tree of every worktree of the
        clone, skipping worktrees that lack one or hold an unreadable one.
        """
        shipped = cls.destination()
        if not shipped.is_relative_to(repository := Store.repository()):
            return []

        records: list[Self] = []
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
        Locates `snapshot.json` beside `parts.json` inside the installed
        package.
        """
        return files("tidemark.sources.swot") / "manifests" / "snapshot.json"

    def pack_layers(
        self,
        packs: Collection[str] | None = None
    ) -> list[LayerDescriptor]:
        """
        Selects data pack layers (`role == "pack"`), optionally filtered to
        packs named in `packs`.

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
            if layer.role == "pack" and (allowed is None or layer.pack in allowed)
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
            if layer.role != "pack" or layer.pack in held_set:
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
    def replayed(cls) -> list[Self]:
        """
        Reads the `snapshot.json` of each tag directory kept under
        `.cache/replay/`.
        """
        replays = Store.cache("replay")

        return [
            record
            for folder in (replays.iterdir() if replays.is_dir() else ())
            if folder.is_dir() and (record := cls.resolved(folder.name)) is not None
        ]

    @classmethod
    def resolved(cls, tag: str) -> Self | None:
        """
        Reads the snapshot of the release `tag` names, from the tag's own
        `snapshot.json` as `at` reads it, and otherwise from the entry
        `SnapshotCatalog` holds for a tag predating `snapshot.json`.

        Returns:
            The snapshot, or `None` where neither pins one.
        """
        if (own := cls.at(tag)) is not None:
            return own

        archived = SnapshotCatalog.shipped().releases.get(tag)

        return None if archived is None else archived.snapshot

    @classmethod
    def shipped(cls) -> Self | None:
        """
        Reads the `snapshot.json` the package ships, or `None` if absent.
        """
        path = cls.destination()
        return cls.model_validate_json(path.read_bytes()) if path.is_file() else None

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

    @contextmanager
    def unpacked(self, pack: str, root: Path) -> Iterator[Path]:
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
                OciPuller.unpack_layer(blobs[layer.title], staged)
            yield staged

    def verify_public(self, puller: OciPuller | None = None) -> str:
        """
        Verifies via an unauthenticated anonymous OCI `HEAD` request that
        this snapshot's pinned OCI Image Index is publicly reachable on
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
        Writes this manifest as formatted JSON to `path` (or
        `destination()`).

        Args:
            path: Target path, defaulting to `destination()`.
        """
        target = path or self.destination()
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_text(
            Document.laid(f"{self.model_dump_json()}\n"),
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


class ArchivedSnapshot(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One release's entry in the catalog of archived snapshots.
    """

    provenance: Provenance
    """
    Where the layers of the snapshot come from.
    """

    published: bool
    """
    Whether the release's archived site was built with `PUBLISHED` naming
    its tag.
    """

    snapshot: SnapshotManifest
    """
    The immutable index and the layer descriptors needed for this tag.
    """

    through: AwareDatetime | None = None
    """
    Last Level 2 pass start included in a recovered schedule, including
    passes that set cycle timing without crossing a gauge.
    """

    @model_validator(mode="after")
    def _pinned(self) -> Self:
        """
        Checks the metadata and byte totals before replay uses them.
        """
        if (self.through is not None) != (self.provenance is Provenance.SCHEDULE):
            raise ValueError("only recovered schedules require a pass cutoff")

        snapshot = self.snapshot
        layers   = snapshot.by_title
        if (
            len(layers)                    != len(snapshot.layers)
            or layers.get("NOTICE.md")     != snapshot.notice
            or "parts.json"            not in layers
            or layers["parts.json"].digest != f"sha256:{snapshot.parts_sha256}"
            or sum(layer.size for layer in snapshot.layers) != snapshot.compressed_bytes
            or sum(layer.uncompressed_size for layer in snapshot.layers)
                != snapshot.uncompressed_bytes
        ):
            raise ValueError("inconsistent archived snapshot descriptors")

        return self


class SnapshotCatalog(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    The tracked catalog (`archived.json` beside `snapshot.json`) of each
    release whose tag predates `snapshot.json`. The index digests are
    assembled offline, independently of publication.
    """

    releases: frozendict[str, ArchivedSnapshot]
    """
    Each archived release's entry under its tag.
    """

    @classmethod
    def destination(cls) -> Path:
        """
        Locates `archived.json` beside `snapshot.json` inside the installed
        package.
        """
        return files("tidemark.sources.swot") / "manifests" / "archived.json"

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the catalog the package ships.
        """
        return cls.model_validate_json(cls.destination().read_bytes())
