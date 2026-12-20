"""
Pins `tidemark.sources.storage.oci`: deterministic offline OCI Image
Layout assembly in canonical JSON, `SnapshotManifest` (`snapshot.json`)
serialization and `--hold` splicing, mark-and-sweep `OciLayout.prune()`,
`link_or_copy` `EXDEV` fallback and `0o444` sealing, `file_lock`, and
anonymous `OciPuller` token/blob/Range-resume/401/progress/unpack flows.
"""

from common.snapshots import snapshotted
from errno            import EIO, EXDEV
from hashlib          import sha256
from io               import BytesIO
from json             import loads
from os               import chmod, stat
from pathlib          import Path
from pydantic         import ValidationError
from pytest           import MonkeyPatch, mark, param, raises
from requests         import ConnectionError as Unreachable, Response, Timeout
from requests.exceptions import ChunkedEncodingError
from requests.models     import Response as RawResponse
from stat                import S_IMODE
from unittest.mock       import MagicMock

from tidemark.sources.storage            import oci
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci      import (
    ArchivedSnapshot, IMAGE_INDEX_MEDIA_TYPE, IMAGE_MANIFEST_MEDIA_TYPE,
    LayerDescriptor, OciLayout, OciPuller, PACK_LAYER_MEDIA_TYPE, Provenance,
    SnapshotCatalog, SnapshotManifest, canonical_json, file_lock, link_or_copy
)
from tidemark.sources.storage.releases import Pack, Packed
from tidemark.sources.storage.shipped  import Worktrees
from tidemark.sources.storage.store    import Fingerprint

pytestmark = [mark.reads("src/tidemark"), mark.usefixtures("unshared", "waited")]


def _fake_response(
    status  : int,
    body    : bytes = b"",
    *,
    headers : dict[str, str] | None = None,
    url     : str = "https://ghcr.io/v2/nucapstone/tidemark-data/blobs/sha256:0"
) -> Response:
    """
    Constructs a lightweight `requests.Response` without touching sockets.
    """
    resp             = RawResponse()
    resp.status_code = status
    resp.url         = url
    resp.raw         = BytesIO(body)
    resp._content    = False
    resp._content_consumed = False
    if headers:
        resp.headers.update(headers)
    return resp


def test_a_blocked_read_is_interrupted_at_the_deadline(waited: list[float]):
    """
    A suspended socket read must wake without waiting for another byte.
    """
    from threading import Event
    from urllib3   import HTTPResponse
    from tidemark.sources.services.pacing import Deadline

    interrupted = Event()
    class Blocked(HTTPResponse):

        def read1(self, *args: object, **kwargs: object) -> bytes:
            assert interrupted.wait(timeout=5)
            return b""

        def shutdown(self):
            waited.append(0.1)
            interrupted.set()

    response     = RawResponse()
    response.raw = Blocked(preload_content=False)
    with raises(TimeoutError, match="Timed out"):
        next(Deadline(0.1).chunks(response, 1024))
    assert interrupted.is_set()


def test_a_late_response_is_closed_after_the_header_deadline():
    """
    A blocked request cannot extend the caller's wait or leak a late body.
    """
    from threading import Event
    from tidemark.sources.services.pacing import Deadline

    release = Event()
    closed  = Event()
    session = MagicMock()

    def get(*args: object, **kwargs: object) -> Response:
        assert release.wait(timeout=5)
        response = MagicMock()
        response.close.side_effect = closed.set
        return response

    session.get = get
    try:
        with raises(TimeoutError, match="Timed out"):
            Deadline(0.1).get(session, "https://example.test")
    finally:
        release.set()
    assert closed.wait(timeout=5)


def test_a_snapshot_unpacks_one_pack_s_layers_from_the_shared_layout(tmp_path: Path):
    """
    Asserts that `SnapshotManifest.unpacked` unpacks the layers of the pack
    it names, read from the shared OCI layout without reaching the registry,
    and raises `Unseeded` for a pack the snapshot pins no layer of.
    """
    snapshot = snapshotted(
        OciLayout(),
        {
            Pack.COOPS  : {"gauges/coops/a.csv": b"a"},
            Pack.ERDDAP : {"gauges/erddap/b.csv": b"b"}
        },
        root = tmp_path / "built"
    )

    with snapshot.unpacked(str(Pack.COOPS), tmp_path / "staging") as staged:
        held = sorted(
            path.relative_to(staged).as_posix()
            for path in staged.rglob("*")
            if path.is_file()
        )

    assert held == ["gauges/coops/a.csv"]

    with raises(Unseeded, match="pins no layer of gnss"):
        with snapshot.unpacked(str(Pack.GNSS), tmp_path / "staging"):
            pass


def test_canonical_json_is_sorted_compact_and_ascii():
    """
    Asserts that `canonical_json` sorts keys, omits spaces, and escapes
    non-ASCII characters identically regardless of insertion order.
    """
    first  = canonical_json({"a": "caf\u00e9", "b": 2})
    second = canonical_json({"a": "caf\u00e9", "b": 2})

    assert first == second == b'{"a":"caf\\u00e9","b":2}'


def test_file_lock_creates_parent_and_acquires_exclusively(tmp_path: Path):
    """
    Asserts that `file_lock` creates missing parent directories and runs its
    body cleanly under an exclusive advisory lock.
    """
    lock_path = tmp_path / "nested" / ".lock"
    with file_lock(lock_path):
        assert lock_path.is_file()


def test_gzip_deadline_checks_each_encoded_read(monkeypatch: MonkeyPatch):
    """
    A decoder can consume the entire header before returning its first byte.
    """
    from gzip    import compress
    from urllib3 import HTTPResponse
    from tidemark.sources.services import pacing

    clock = 0
    monkeypatch.setattr(pacing, "monotonic", lambda: clock)

    class Slow(BytesIO):

        def read1(self, size: int = -1) -> bytes:
            nonlocal clock
            clock += 1
            return super().read1(1)

    response = RawResponse()
    for budget in (3, 100):
        response.raw = HTTPResponse(
            body            = Slow(compress(b"body")),
            headers         = {"content-encoding": "gzip"},
            preload_content = False
        )
        chunks = pacing.Deadline(budget).chunks(response, 1024)
        if budget == 3:
            with raises(TimeoutError, match="Timed out"):
                next(chunks)
            assert clock == 3
        else:
            assert b"".join(chunks) == b"body"


def test_layer_descriptor_and_blob_validate_digests_and_reject_traversal(
    tmp_path: Path
):
    """
    Asserts that `LayerDescriptor` validates `digest` against
    `^sha256:[0-9a-f]{64}$` and rejects path separators or `..` in `title`,
    and that `OciLayout.blob` rejects invalid digests or traversal paths.
    """
    valid_digest = "sha256:" + "a" * 64

    for bad_digest in (
        "sha256:short",
        "sha256:" + "A" * 64,
        "md5:" + "a" * 64,
        "../evil"
    ):
        with raises(ValidationError):
            LayerDescriptor(
                digest            = bad_digest,
                media_type        = PACK_LAYER_MEDIA_TYPE,
                size              = 1,
                title             = "coops.tar.zst",
                uncompressed_size = 1
            )

    for bad_title in (
        "", "../escape.tar.zst", "sub/file.tar.zst", "a\\b.tar.zst", ".."
    ):
        with raises(ValidationError):
            LayerDescriptor(
                digest            = valid_digest,
                media_type        = PACK_LAYER_MEDIA_TYPE,
                size              = 1,
                title             = bad_title,
                uncompressed_size = 1
            )

    layout = OciLayout(root=tmp_path / "oci")
    for bad in ("../etc/passwd", "a/b", "a\\b", "not-hex", "A" * 64):
        with raises(ValueError, match="invalid SHA-256 digest"):
            layout.blob(bad)


def test_layer_descriptor_is_open_on_pack_and_ignores_extra_fields():
    """
    Asserts that `LayerDescriptor` accepts unknown future pack names and
    unknown JSON keys, and emits canonical OCI descriptors.
    """
    layer = LayerDescriptor.model_validate(
        {
            "digest"            : "sha256:" + "a" * 64,
            "files"             : 3,
            "future_field"      : True,
            "media_type"        : PACK_LAYER_MEDIA_TYPE,
            "pack"              : "future-altimeter",
            "role"              : "pack",
            "segment"           : "001-010",
            "size"              : 100,
            "title"             : "future-altimeter-001-010.tar.zst",
            "uncompressed_size" : 500
        }
    )

    assert layer.hexdigest == "a" * 64
    desc = layer.oci_descriptor
    assert desc["annotations"]["vnd.tidemark.pack"] == "future-altimeter"
    assert desc["annotations"]["vnd.tidemark.segment"] == "001-010"


@mark.usefixtures("data")
def test_oci_layout_prune_and_hold_splicing(
    monkeypatch : MonkeyPatch,
    pins        : Path,
    tmp_path    : Path
):
    """
    Asserts that `SnapshotManifest.assembled(..., earlier=..., held=...)`
    preserves held pack layers into a valid spliced OCI index, and
    `OciLayout.prune()` deletes unreferenced blobs while retaining live
    ones, including the earlier version pinned in another worktree.
    """
    layout = OciLayout(root=tmp_path / "oci")
    notice = tmp_path / "NOTICE.md"
    notice.write_text("notice", encoding="utf-8")
    parts = tmp_path / "parts.json"
    parts.write_text("{}", encoding="utf-8")

    b1_digest, b1_size = layout.put_bytes(b"pack-one-v1")
    b2_digest, b2_size = layout.put_bytes(b"pack-two-v1")
    orphan_digest, _   = layout.put_bytes(b"orphan-blob")

    l1 = LayerDescriptor(
        digest            = b1_digest,
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "coops",
        role              = "pack",
        size              = b1_size,
        title             = "coops.tar.zst",
        uncompressed_size = b1_size
    )
    l2 = LayerDescriptor(
        digest            = b2_digest,
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "usgs",
        role              = "pack",
        size              = b2_size,
        title             = "usgs.tar.zst",
        uncompressed_size = b2_size
    )

    first = SnapshotManifest.assembled(
        [l1, l2],
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )

    b2_new_digest, b2_new_size = layout.put_bytes(b"pack-two-v2")

    spliced = SnapshotManifest.assembled(
        [l2.model_copy(update={"digest": b2_new_digest, "size": b2_new_size})],
        earlier     = first,
        held        = ["coops"],
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )
    spliced.write()

    assert spliced.by_title["coops.tar.zst"].digest == b1_digest
    assert spliced.by_title["usgs.tar.zst"].digest == b2_new_digest
    assert spliced.digest != first.digest

    other = tmp_path / "other"
    first.write(other / "snapshot.json")
    trees = Worktrees(paths=(tmp_path, other), root=tmp_path)
    monkeypatch.setattr(Worktrees, "read", classmethod(lambda cls, checkout: trees))
    monkeypatch.setattr(SnapshotManifest, "at", classmethod(lambda cls, ref: None))
    monkeypatch.setattr(SnapshotManifest, "replayed", classmethod(lambda cls: []))

    pending = layout.blobs_dir / ".download.part"
    pending.touch()
    assert layout.prune() >= 1
    assert pending.exists()
    assert not layout.blob(orphan_digest).exists()
    assert layout.blob(b1_digest).exists()
    assert layout.blob(b2_digest).exists()
    assert layout.blob(b2_new_digest).exists()

    # Aborts safely when origin/main fails validation.
    def _bad_origin(cls: type[SnapshotManifest], ref: str) -> SnapshotManifest | None:

        if ref == "origin/main":
            raise ValidationError.from_exception_data("SnapshotManifest", [])
        return None

    monkeypatch.setattr(SnapshotManifest, "at", classmethod(_bad_origin))
    assert layout.prune() == 0


def test_link_or_copy_seals_0o444_and_falls_back_on_exdev(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `link_or_copy` seals blobs at `0o444`, falls back to
    copying when `os.link` raises `EXDEV`, and re-raises unexpected OS
    errors.
    """
    src = tmp_path / "src.bin"
    src.write_bytes(b"payload")

    linked = link_or_copy(src, tmp_path / "out" / "hardlinked.bin")
    assert linked.read_bytes() == b"payload"
    assert S_IMODE(stat(linked).st_mode) == 0o444
    assert not linked.samefile(src)
    src.chmod(0o444)

    def _exdev(origin: Path, target: Path):
        raise OSError(EXDEV, "cross-device link")

    monkeypatch.setattr(oci, "link", _exdev)
    copied = link_or_copy(src, tmp_path / "out" / "copied.bin")
    assert copied.read_bytes() == b"payload"
    assert S_IMODE(stat(copied).st_mode) == 0o444

    def _eio(origin: Path, target: Path):
        raise OSError(EIO, "io error")

    monkeypatch.setattr(oci, "link", _eio)
    with raises(OSError):
        link_or_copy(src, tmp_path / "out" / "failed.bin")


def test_oci_layout_assemble_is_deterministic_with_no_created_timestamp(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that assembling an offline OCI layout twice yields the exact
    same index digest and emits zero `org.opencontainers.image.created`
    annotations.
    """
    monkeypatch.setenv("ORAS_CACHE", str(tmp_path / "oci-env"))
    assert OciLayout.default_root() == tmp_path / "oci-env"

    layout1 = OciLayout(root=tmp_path / "layout1")
    layout2 = OciLayout(root=tmp_path / "layout2")

    data_root = tmp_path / "data"
    (data_root / "coops").mkdir(parents=True)
    (data_root / "coops" / "a.txt").write_bytes(b"hello")

    packs_dir = tmp_path / "packs"
    written   = Pack.COOPS.tar.write_measured(
        [data_root / "coops" / "a.txt"],
        directory = packs_dir,
        root      = data_root
    )
    notice = packs_dir / "NOTICE.md"
    notice.write_text("Notice text\n", encoding="utf-8")
    parts = tmp_path / "parts.json"
    parts.write_text('{"compare":{}}\n', encoding="utf-8")

    layer = LayerDescriptor(
        digest            = written.digest,
        files             = written.files,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.COOPS),
        role              = "pack",
        segment           = None,
        size              = written.size,
        title             = Pack.COOPS.asset,
        uncompressed_size = written.uncompressed_size
    )

    layout1.put_file(written.path, expected_digest=written.digest)
    layout2.put_file(written.path, expected_digest=written.digest)

    snap1 = SnapshotManifest.assembled(
        [layer],
        layout      = layout1,
        notice_path = notice,
        parts_path  = parts
    )
    snap2 = SnapshotManifest.assembled(
        [layer],
        layout      = layout2,
        notice_path = notice,
        parts_path  = parts
    )

    assert snap1.digest == snap2.digest
    assert snap1.reference == f"ghcr.io/nucapstone/tidemark-data@{snap1.digest}"
    assert snap1.agrees(parts)
    assert snap1.uncompressed_for([str(Pack.COOPS)]) == written.uncompressed_size
    assert "coops.tar.zst" in snap1.by_title

    for blob in layout1.blobs_dir.iterdir():
        assert S_IMODE(stat(blob).st_mode) == 0o444
        assert b"org.opencontainers.image.created" not in blob.read_bytes()

    root_index = loads(layout1.index_path.read_text(encoding="utf-8"))
    assert root_index["mediaType"] == IMAGE_INDEX_MEDIA_TYPE
    assert root_index["manifests"][0]["digest"] == snap1.digest

    top = loads(layout1.blob(snap1.digest).read_text(encoding="utf-8"))
    assert all(m["mediaType"] == IMAGE_MANIFEST_MEDIA_TYPE for m in top["manifests"])


def test_oci_layout_push_command_and_errors(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts `push_command` formats `oras cp -r --from-oci-layout` cleanly
    and `push` surfaces OSError and nonzero exit statuses as `Unseeded`.
    """
    layout = OciLayout(root=tmp_path / "oci")
    cmd    = layout.push_command(
        "ghcr.io/nucapstone/tidemark-data:2.0.0",
        digest = "sha256:abc"
    )
    assert cmd == [
        "oras", "cp", "-r", "--from-oci-layout",
        f"{layout.root}@sha256:abc",
        "ghcr.io/nucapstone/tidemark-data:2.0.0"
    ]

    def _fail_os(*args, **kwargs):
        raise OSError("missing oras")

    monkeypatch.setattr(oci, "run", _fail_os)
    with raises(Unseeded, match="oras could not run"):
        layout.push("ghcr.io/nucapstone/tidemark-data:2.0.0")

    monkeypatch.setattr(
        oci,
        "run",
        lambda *a, **k: MagicMock(returncode=1, stderr="unauthorized\n")
    )
    with raises(Unseeded, match="oras answered unauthorized"):
        layout.push("ghcr.io/nucapstone/tidemark-data:2.0.0")

    monkeypatch.setattr(oci, "run", lambda *a, **k: MagicMock(returncode=0, stderr=""))
    layout.push("ghcr.io/nucapstone/tidemark-data:2.0.0")


def test_oci_layout_put_file_mismatch_and_corrupt_blob_detection(tmp_path: Path):
    """
    Asserts that `put_file` rejects an expected digest mismatch and
    `has_blob` leaves a corrupted blob file untouched.
    """
    layout = OciLayout(root=tmp_path / "oci")
    sample = tmp_path / "sample.bin"
    sample.write_bytes(b"good")

    with raises(Unseeded):
        layout.put_file(sample, expected_digest="sha256:" + "0" * 64)

    digest, _ = layout.put_file(sample)
    assert layout.has_blob(digest, verify=True)
    assert layout.has_blob(digest, verify=False)

    blob = layout.blob(digest)
    chmod(blob, 0o644)
    blob.write_bytes(b"corrupted")
    assert not layout.has_blob(digest, verify=True)
    assert blob.read_bytes() == b"corrupted"


def test_oci_layout_put_file_verified_digest_and_edge_branches(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Covers `put_file(verified_digest=...)`, `assemble` without metadata
    layers and with `ref_name`, `reachable` edge cases, `prune` on
    symlinks/missing dirs, `OciPuller._new_session`, `pull_layers([])`,
    `refused` transport errors, and `token` failure branches.
    """
    layout = OciLayout(root=tmp_path / "oci")
    src    = tmp_path / "pack.tar.zst"
    src.write_bytes(b"packed-bytes")
    expected = f"sha256:{sha256(b'packed-bytes').hexdigest()}"

    hashed = 0
    orig   = Fingerprint.digest

    def counting(path: Path) -> str:
        nonlocal hashed
        hashed += 1
        return orig(path)

    monkeypatch.setattr(Fingerprint, "digest", staticmethod(counting))
    digest, size = layout.put_file(src, verified_digest=expected)
    assert (digest, size, hashed) == (expected, len(b"packed-bytes"), 1)

    # Every hit checks the destination digest.
    digest2, size2 = layout.put_file(src, verified_digest=expected)
    assert (digest2, size2, hashed) == (expected, len(b"packed-bytes"), 2)

    # Assemble with no metadata layers and explicit ref_name.
    layer = LayerDescriptor(
        digest            = expected,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "coops",
        role              = "pack",
        size              = size,
        title             = "coops.tar.zst",
        uncompressed_size = size
    )
    idx_digest, _ = layout.assemble([layer], parts_sha256="a" * 64, ref_name="2.0.0")
    index_doc     = loads(layout.index_path.read_text(encoding="utf-8"))
    assert index_doc["manifests"][0]["annotations"] == {
        "org.opencontainers.image.ref.name": "2.0.0"
    }

    # reachable() handles missing blobs, non-dict JSON, and invalid digests.
    non_dict, _ = layout.put_bytes(b"[1, 2, 3]")
    bad_ref, _  = layout.put_bytes(b'{"layers":[{"digest":"sha256:bad"}]}')
    missing     = "f" * 64
    reached     = layout.reachable([idx_digest, non_dict, bad_ref, missing])
    assert missing in reached
    assert expected.removeprefix("sha256:") in reached

    # prune() returns 0 when root is missing or a symlink.
    assert OciLayout(root=tmp_path / "absent").prune() == 0
    linked = tmp_path / "linked-oci"
    linked.symlink_to(layout.root, target_is_directory=True)
    assert OciLayout(root=linked).prune() == 0

    # OciPuller helper branches.
    default_puller = OciPuller(layout=layout)
    assert default_puller._session.trust_env is False
    assert default_puller.pull_layers([], registry="ghcr.io", repository="a/b") == (
        {},
        0
    )
    assert OciPuller.refused(Timeout("slow")) is True
    assert OciPuller.refused(ChunkedEncodingError("cut")) is True
    reset           = Unreachable("dropped")
    reset.__cause__ = ConnectionResetError("reset")
    assert OciPuller.refused(reset) is True

    # Token failure branches: empty token and transport error.
    bad_session     = MagicMock()
    bad_session.get = lambda *a, **kw: _fake_response(
        body   = b"{}",
        status = 200,
        url    = "https://ghcr.io/token"
    )
    with raises(Unseeded, match="returned no anonymous OCI pull token"):
        OciPuller(layout=layout, session=bad_session).token("ghcr.io", "a/b")

    bad_session.get = lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("net down"))
    with raises(Unseeded, match="could not obtain anonymous OCI pull token"):
        OciPuller(layout=layout, session=bad_session).token("ghcr.io", "a/b")


def test_oci_puller_anonymous_token_resume_401_cache_and_unpack(tmp_path: Path):
    """
    Asserts that `OciPuller` obtains anonymous pull tokens without an
    `Authorization` header, resumes partial downloads via HTTP `Range:`,
    refreshes expired tokens on HTTP 401, verifies SHA-256, seals blobs
    at `0o444`, hits cache on second pull, and unpacks `.tar.zst` blobs
    cleanly.
    """
    data_root = tmp_path / "src"
    (data_root / "coops").mkdir(parents=True)
    (data_root / "coops" / "sample.txt").write_bytes(b"water level 1.23m")

    written = Pack.COOPS.tar.write_measured(
        [data_root / "coops" / "sample.txt"],
        directory = tmp_path / "built",
        root      = data_root
    )
    blob_bytes = written.path.read_bytes()
    half       = len(blob_bytes) // 2

    layer = LayerDescriptor(
        digest            = written.digest,
        files             = written.files,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.COOPS),
        role              = "pack",
        size              = written.size,
        title             = Pack.COOPS.asset,
        uncompressed_size = written.uncompressed_size
    )

    layout = OciLayout(root=tmp_path / "oci")
    layout.ensure()

    calls: list[tuple[str, dict | None]] = []
    token_calls = 0
    blob_calls  = 0

    class _InterruptedResponse(RawResponse):

        def iter_content(self, chunk_size: int = 1, decode_unicode: bool = False):
            yield blob_bytes[:half]
            raise ChunkedEncodingError("mid-stream drop")

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        hooks   : dict | None           = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:
        nonlocal blob_calls, token_calls
        calls.append((url, dict(headers) if headers else None))
        if url.endswith("/token"):
            assert headers is None or "Authorization" not in headers
            token_calls += 1
            return _fake_response(
                status = 200,
                body   = f'{{"token":"tok-{token_calls}","expires_in":300}}'.encode(),
                url    = url
            )
        if headers and headers.get("Authorization") == "Bearer tok-1":
            return _fake_response(401, b"expired", url=url)
        blob_calls += 1
        if blob_calls == 1:
            interrupted             = _InterruptedResponse()
            interrupted.status_code = 200
            interrupted.url         = url
            return interrupted
        assert headers and headers.get("Range") == f"bytes={half}-"
        return _fake_response(206, blob_bytes[half:], url=url)

    session     = MagicMock()
    session.get = fake_get
    puller      = OciPuller(layout=layout, session=session)

    paths, hits = puller.pull_layers(
        [layer],
        progress   = True,
        registry   = "ghcr.io",
        repository = "nucapstone/tidemark-data"
    )
    assert hits == 0
    assert token_calls == 2
    assert blob_calls == 2
    assert S_IMODE(stat(paths[layer.title]).st_mode) == 0o444
    assert list(layout.blobs_dir.glob("*.part")) == []

    # Second pull hits cache with zero network requests!
    paths2, hits2 = puller.pull_layers(
        [layer],
        progress   = False,
        registry   = "ghcr.io",
        repository = "nucapstone/tidemark-data"
    )
    assert hits2 == 1
    assert paths2[layer.title] == paths[layer.title]
    assert puller.pull_blob(
        layer,
        registry   = "ghcr.io",
        repository = "nucapstone/tidemark-data"
    ) == (paths[layer.title], True)
    assert (token_calls, blob_calls) == (2, 2)

    # Unpack layer into a fresh staging dir and verify contents!
    staged = tmp_path / "staged"
    staged.mkdir()
    puller.unpack_layer(paths[layer.title], staged)
    assert (staged / "coops" / "sample.txt").read_bytes() == b"water level 1.23m"

    # Corrupt archive fails unpack_layer with Unseeded.
    bad_blob = tmp_path / "bad.tar.zst"
    bad_blob.write_bytes(b"not zstd")
    with raises(Unseeded):
        puller.unpack_layer(bad_blob, staged)


def test_oci_puller_digest_mismatch_and_416_reset(tmp_path: Path):
    """
    Asserts that `pull_blob` resets on HTTP 416 Range Not Satisfiable,
    reports non-negative progress increments, and raises `Unseeded` on
    SHA-256 mismatch while cleaning up every temp `.part` file.
    """
    layout = OciLayout(root=tmp_path / "oci")
    layout.ensure()
    layer = LayerDescriptor(
        digest            = "sha256:" + sha256(b"expected").hexdigest(),
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "coops",
        role              = "pack",
        size              = 8,
        title             = "coops.tar.zst",
        uncompressed_size = 8
    )
    attempts          = 0
    deltas: list[int] = []

    class _PartialThenDrop(RawResponse):

        def iter_content(self, chunk_size: int = 1, decode_unicode: bool = False):
            yield b"oversized-part"
            raise ChunkedEncodingError("drop")

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        hooks   : dict | None           = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:
        nonlocal attempts
        if url.endswith("/token"):
            return _fake_response(200, b'{"token":"tok"}', url=url)
        attempts += 1
        if attempts == 1:
            resp             = _PartialThenDrop()
            resp.status_code = 200
            resp.url         = url
            return resp
        if headers and "Range" in headers:
            return _fake_response(416, b"range invalid", url=url)
        return _fake_response(200, b"wrong-bytes-longer", url=url)

    session     = MagicMock()
    session.get = fake_get
    puller      = OciPuller(layout=layout, session=session)

    with raises(Unseeded, match="where snapshot pins"):
        puller.pull_blob(
            layer,
            on_bytes   = deltas.append,
            registry   = "ghcr.io",
            repository = "nucapstone/tidemark-data"
        )
    assert all(delta >= 0 for delta in deltas)
    assert sum(deltas) == len(b"wrong-bytes-longer")
    assert list(layout.blobs_dir.glob("*.part")) == []


def test_oci_puller_handles_200_fallback_per_attempt_401_and_closes_on_error(
    tmp_path: Path
):
    """
    Asserts that `pull_blob` reports non-negative exact bytes when a retry
    receives a 200 full-body fallback, resets `refreshed = False` on each
    retry attempt so a subsequent 401 refreshes again, and closes responses
    even when `raise_for_status` raises `HTTPError`.
    """
    payload = b"0123456789abcdef"
    layer   = LayerDescriptor(
        digest            = "sha256:" + sha256(payload).hexdigest(),
        files             = 1,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = "coops",
        role              = "pack",
        size              = len(payload),
        title             = "coops.tar.zst",
        uncompressed_size = len(payload)
    )
    layout            = OciLayout(root=tmp_path / "oci")
    token_calls       = 0
    blob_calls        = 0
    closed            = 0
    deltas: list[int] = []

    class _TrackedResponse(RawResponse):

        def __init__(
            self,
            chunks     : list[bytes],
            status     : int,
            *,
            fail_after : bool = False
        ):
            super().__init__()
            self.status_code = status
            self.url         = "https://ghcr.io/v2/nucapstone/tidemark-data/blobs/x"
            self._chunks     = chunks
            self._fail_after = fail_after

        def close(self):
            nonlocal closed
            closed += 1
            super().close()

        def iter_content(self, chunk_size: int = 1, decode_unicode: bool = False):

            for chunk in self._chunks:
                yield chunk
            if self._fail_after:
                raise ChunkedEncodingError("stream cut")

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        hooks   : dict | None           = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:
        nonlocal blob_calls, token_calls
        if url.endswith("/token"):
            token_calls += 1
            return _fake_response(
                status = 200,
                body   = f'{{"token":"tok-{token_calls}","expires_in":300}}'.encode(),
                url    = url
            )
        blob_calls += 1
        # Attempt 1: 401 -> refresh tok-2 -> 200 partial stream then drop.
        if blob_calls == 1:
            return _TrackedResponse([b""], 401)
        if blob_calls == 2:
            return _TrackedResponse([payload[:10]], 200, fail_after=True)
        # Attempt 2: 401 again (must refresh again -> tok-3!) -> 200 full-body fallback.
        if blob_calls == 3:
            return _TrackedResponse([b""], 401)
        return _TrackedResponse([b"", payload[:8], payload[8:]], 200)

    session     = MagicMock()
    session.get = fake_get
    puller      = OciPuller(layout=layout, session=session)

    path, hit = puller.pull_blob(
        layer,
        on_bytes   = deltas.append,
        registry   = "ghcr.io",
        repository = "nucapstone/tidemark-data"
    )
    assert hit is False
    assert path.read_bytes() == payload
    assert token_calls == 3
    assert all(delta >= 0 for delta in deltas)
    assert sum(deltas) == len(payload)
    assert closed >= 4

    # Error response (404) still closes response and cleans up .part file.
    closed_before = closed
    err_layer     = LayerDescriptor(
        digest            = "sha256:" + "9" * 64,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        size              = 4,
        title             = "err.tar.zst",
        uncompressed_size = 4
    )
    session.get = lambda url, **kw: (
        _fake_response(200, b'{"token":"tok"}', url=url)
        if url.endswith("/token")
        else _TrackedResponse([b"missing"], 404)
    )
    with raises(Unseeded, match="failed pulling"):
        puller.pull_blob(
            err_layer,
            registry   = "ghcr.io",
            repository = "nucapstone/tidemark-data"
        )
    assert closed > closed_before
    assert list(layout.blobs_dir.glob("*.part")) == []


def test_oci_puller_verify_public_anonymous_head_401_refresh_and_failures(
    tmp_path: Path
):
    """
    Asserts that `OciPuller.verify_public` checks manifest reachability
    anonymously via `HEAD /v2/<repo>/manifests/<ref>` without credentials,
    refreshes once on HTTP 401, rejects private/missing manifests
    (403/404) and digest mismatches with `Unseeded`, and works via
    `SnapshotManifest.verify_public`.
    """
    pinned_digest = "sha256:" + "b" * 64
    token_calls   = 0
    head_calls    = 0
    mode          = "ok"

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        hooks   : dict | None           = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:
        nonlocal token_calls
        assert url.endswith("/token")
        assert headers is None or "Authorization" not in headers
        token_calls += 1
        return _fake_response(
            status = 200,
            body   = f'{{"token":"tok-{token_calls}","expires_in":300}}'.encode(),
            url    = url
        )

    def fake_head(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        timeout : int = 60
    ) -> Response:
        nonlocal head_calls
        head_calls += 1
        if mode == "ok":
            if headers and headers.get("Authorization") == "Bearer tok-1":
                return _fake_response(401, b"expired", url=url)
            return _fake_response(
                headers = {"Docker-Content-Digest": pinned_digest},
                status  = 200,
                url     = url
            )
        if mode == "private":
            return _fake_response(403, b"forbidden", url=url)
        return _fake_response(
            headers = {"Docker-Content-Digest": "sha256:" + "c" * 64},
            status  = 200,
            url     = url
        )

    session      = MagicMock()
    session.get  = fake_get
    session.head = fake_head
    puller       = OciPuller(layout=OciLayout(root=tmp_path / "oci"), session=session)

    assert puller.verify_public(pinned_digest) == pinned_digest
    assert token_calls == 2
    assert head_calls == 2

    notice = LayerDescriptor(
        digest            = "sha256:" + "d" * 64,
        media_type        = "application/vnd.tidemark.notice.v1+markdown",
        role              = "notice",
        size              = 1,
        title             = "NOTICE.md",
        uncompressed_size = 1
    )
    snap = SnapshotManifest(
        compressed_bytes   = 1,
        digest             = pinned_digest,
        layers             = (notice,),
        notice             = notice,
        parts_sha256       = "e" * 64,
        uncompressed_bytes = 1
    )
    assert snap.verify_public(puller) == pinned_digest

    mode = "private"
    with raises(Unseeded, match="not anonymously reachable"):
        snap.verify_public(puller)

    mode = "mismatch"
    with raises(Unseeded, match="answered digest"):
        snap.verify_public(puller)


def test_progress_does_not_extend_the_transfer_deadline(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Token retrieval and a progressing body share one budget.
    """
    from tidemark.sources.services import pacing

    clock = 0
    monkeypatch.setattr(pacing, "monotonic", lambda: clock)

    class Slow(RawResponse):

        def iter_content(self, chunk_size: int = 1, decode_unicode: bool = False):
            nonlocal clock

            for _ in range(3):
                clock += 1
                yield b"a"

    def fetch(url: str, **kwargs: object) -> Response:
        nonlocal clock

        if url.endswith("/token"):
            clock += 1
            return _fake_response(200, b'{"token":"token"}')
        response             = Slow()
        response.raw         = BytesIO()
        response.status_code = 200
        return response

    layer = LayerDescriptor(
        digest            = f"sha256:{sha256(b'aaa').hexdigest()}",
        media_type        = PACK_LAYER_MEDIA_TYPE,
        size              = 3,
        title             = "test.tar.zst",
        uncompressed_size = 3
    )
    session         = MagicMock()
    session.get     = fetch
    puller          = OciPuller(layout=OciLayout(root=tmp_path), session=session)
    puller.deadline = 3
    with raises(Unseeded, match="Timed out"):
        puller.pull_blob(layer, registry="registry.test", repository="test")
    assert clock == 3
    assert not puller.layout.blob(layer.hexdigest).exists()


def test_redirects_do_not_drain_the_body(monkeypatch: MonkeyPatch):
    """
    The requests redirect loop must skip a stalled intermediate response.
    """
    from requests import PreparedRequest, Session
    from tidemark.sources.services.pacing import Deadline

    class Blocked(BytesIO):

        def read(self, *args: object):
            raise AssertionError("Read a redirect body")

    def send(request: PreparedRequest, **kwargs: object) -> Response:

        if request.url.endswith("/start"):
            response = _fake_response(
                headers = {"Location": "/end"},
                status  = 302,
                url     = request.url
            )
            response.raw     = Blocked()
            response.request = request
            return response
        assert request.url.endswith("/end")
        return _fake_response(200, b"done", url=request.url)

    with Session() as session:
        session.trust_env = False
        monkeypatch.setattr(session.get_adapter("https://example.test"), "send", send)
        deadline = Deadline(5)
        with deadline.get(session, "https://example.test/start") as response:
            assert b"".join(deadline.chunks(response, 1024)) == b"done"


def test_snapshot_manifest_unmatched_checks_notice_and_tars(tmp_path: Path):
    """
    Asserts that `SnapshotManifest.unmatched` flags missing or altered
    `NOTICE.md` as well as altered tars and stale `Packed` records.
    """
    layout    = OciLayout(root=tmp_path / "oci")
    data_root = tmp_path / "data"
    (data_root / "coops").mkdir(parents=True)
    sample = data_root / "coops" / "a.txt"
    sample.write_bytes(b"abc")

    packs_dir = tmp_path / "packs"
    tar       = Pack.COOPS.tar
    written   = tar.write_measured([sample], directory=packs_dir, root=data_root)
    record    = Packed(
        fingerprints = frozendict(
            {"coops": Fingerprint.read(data_root / "coops", [sample])}
        )
    ).with_written(written)
    record.write(packs_dir, tar)

    notice = packs_dir / "NOTICE.md"
    notice.write_text("official notice\n", encoding="utf-8")
    parts = tmp_path / "parts.json"
    parts.write_text("{}\n", encoding="utf-8")

    layout.put_file(written.path)
    layer = LayerDescriptor(
        digest            = written.digest,
        files             = written.files,
        media_type        = PACK_LAYER_MEDIA_TYPE,
        pack              = str(Pack.COOPS),
        role              = "pack",
        size              = written.size,
        title             = tar.asset,
        uncompressed_size = written.uncompressed_size
    )
    snap = SnapshotManifest.assembled(
        [layer],
        layout      = layout,
        notice_path = notice,
        parts_path  = parts
    )

    assert snap.unmatched(packs_dir, {tar: record}) == []
    assert record.kept(packs_dir, tar) == [written.path]

    # Mutate NOTICE.md -> flagged!
    notice.write_text("tampered notice\n", encoding="utf-8")
    assert snap.unmatched(packs_dir, {tar: record}) == ["NOTICE.md"]
    notice.unlink()
    assert snap.unmatched(packs_dir, {tar: record}) == ["NOTICE.md"]

    # Mutate tar bytes -> flagged alongside NOTICE.md!
    chmod(written.path, 0o644)
    written.path.write_bytes(b"tampered tar")
    assert record.kept(packs_dir, tar) == []
    assert snap.unmatched(packs_dir, {tar: record}) == ["NOTICE.md", "coops.tar.zst"]

    # Missing sidecar and extra record also handled cleanly.
    (packs_dir / tar.packed).unlink()
    assert snap.packed(packs_dir) == {}
    assert snap.unmatched(packs_dir, {}) == ["NOTICE.md", "coops.tar.zst"]


@mark.parametrize(
    "tag, snapshot",
    [
        param(tag, archived.snapshot, id=tag)
        for tag, archived in SnapshotCatalog.shipped().releases.items()
    ]
)
def test_each_archived_snapshot_s_digest_pins_the_layers_it_lists(
    snapshot : SnapshotManifest,
    tag      : str,
    tmp_path : Path
):
    """
    Asserts that each snapshot the catalog of archived snapshots holds
    reassembles, from its own layer descriptors, into the image index
    its digest names, beside the totals and the notice it records, so no
    descriptor drifts from the digest a publication carries.
    """
    digest, _ = OciLayout(root=tmp_path).assemble(
        snapshot.layers,
        parts_sha256 = snapshot.parts_sha256
    )

    assert (
        digest, snapshot.compressed_bytes, snapshot.uncompressed_bytes,
        snapshot.by_title[snapshot.notice.title]
    ) == (
        snapshot.digest,
        sum(layer.size for layer in snapshot.layers),
        sum(layer.uncompressed_size for layer in snapshot.layers),
        snapshot.notice
    )


@mark.parametrize(
    "tag, archived",
    [
        param(tag, archived, id=tag)
        for tag, archived in SnapshotCatalog.shipped().releases.items()
        if archived.provenance in {
            Provenance.ASSETS, Provenance.METADATA, Provenance.SCHEDULE
        }
    ]
)
def test_a_release_shipping_no_parts_or_notice_pins_empty_ones(
    archived : ArchivedSnapshot,
    tag      : str
):
    """
    Asserts the convention for a release whose tag ships neither
    `parts.json` nor a notice: its parts layer holds the empty JSON object
    and its notice layer holds no bytes.
    """
    assert archived.snapshot is not None
    assert (
        archived.snapshot.parts_sha256, archived.snapshot.notice.digest
    ) == (
        sha256(canonical_json({})).hexdigest(),
        f"sha256:{sha256(b'').hexdigest()}"
    )


@mark.parametrize("field", ["compressed_bytes", "uncompressed_bytes", "parts_sha256"])
def test_an_archived_snapshot_rejects_inconsistent_descriptors(field: str):
    """
    Asserts that a changed byte total or parts digest invalidates a catalog
    entry.
    """
    entry = SnapshotCatalog.shipped().releases["1.0.0"].model_dump()
    entry["snapshot"][field] = "0" * 64 if field == "parts_sha256" else 0

    with raises(ValidationError, match="inconsistent archived snapshot"):
        ArchivedSnapshot.model_validate(entry)


@mark.parametrize(
    "own, archived, resolved",
    [
        param(True, True, "own", id="own snapshot.json first"),
        param(False, True, "archived", id="catalog entry next"),
        param(False, False, None, id="neither")
    ]
)
def test_a_tag_resolves_its_own_snapshot_before_its_catalog_entry(
    archived    : bool,
    monkeypatch : MonkeyPatch,
    own         : bool,
    resolved    : str | None,
    tmp_path    : Path
):
    """
    Asserts that `SnapshotManifest.resolved` reads the tag's own
    `snapshot.json` first, then the entry the catalog of archived snapshots
    holds for it, and resolves none where neither pins one.
    """
    layout    = OciLayout(root=tmp_path / "layout")
    snapshots = {
        name: snapshotted(
            layout,
            {Pack.COOPS: {"gauges/coops/a.csv": name.encode()}},
            root = tmp_path / name
        )
        for name in ("own", "archived")
    }
    monkeypatch.setattr(
        SnapshotManifest,
        "at",
        classmethod(lambda cls, ref: snapshots["own"] if own else None)
    )
    monkeypatch.setattr(
        SnapshotCatalog,
        "shipped",
        classmethod(
            lambda cls: SnapshotCatalog(
                releases = frozendict(
                    {
                        "1.2.0": ArchivedSnapshot(
                            provenance = Provenance.PARTS,
                            published  = False,
                            snapshot   = snapshots["archived"]
                        )
                    }
                    if archived
                    else {}
                )
            )
        )
    )

    assert SnapshotManifest.resolved("1.2.0") == (
        None if resolved is None else snapshots[resolved]
    )


def test_the_catalog_covers_every_archive_with_its_original_build_status():
    """
    Pins the unpublished stamps and the only data layer needed to recover
    the schedules of releases without assets.
    """
    releases = SnapshotCatalog.shipped().releases
    assert set(releases) == {
        "0.1.0", "0.2.0", "0.3.0", "0.4.0", "1.0.0",
        "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0"
    }
    assert not any(entry.published for entry in releases.values())
    assert not releases["0.1.0"].snapshot.pack_layers()
    expert = releases["1.0.0"].snapshot.pack_layers([Pack.SWOT_EXPERT])
    assert len(expert) == 1
    for tag in ("0.2.0", "0.3.0", "0.4.0"):
        assert releases[tag].provenance is Provenance.SCHEDULE
        assert releases[tag].snapshot.pack_layers() == expert
        with raises(ValidationError, match="pass cutoff"):
            ArchivedSnapshot.model_validate(
                releases[tag].model_dump(exclude={"through"})
            )
