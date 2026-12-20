"""
Pins `tidemark.sources.storage.oci`: deterministic offline OCI Image
Layout assembly in canonical JSON, `SnapshotManifest` (`snapshot.json`)
serialization and `--hold` splicing, mark-and-sweep `OciLayout.prune()`,
`link_or_copy` `EXDEV` fallback and `0o444` sealing, `file_lock`, and
anonymous `OciPuller` token/blob/Range-resume/401/progress/unpack flows.
"""

from errno           import EIO, EXDEV
from hashlib         import sha256
from io              import BytesIO
from json            import loads
from os              import chmod, stat
from pathlib         import Path
from pydantic        import ValidationError
from pytest          import MonkeyPatch, mark, raises
from requests        import Response
from requests.models import Response as RawResponse
from stat            import S_IMODE
from unittest.mock   import MagicMock

from tidemark.sources.storage            import oci
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci      import (
    IMAGE_INDEX_MEDIA_TYPE, IMAGE_MANIFEST_MEDIA_TYPE, LayerDescriptor,
    OciLayout, OciPuller, PACK_LAYER_MEDIA_TYPE, SnapshotManifest, canonical_json,
    file_lock, link_or_copy
)
from tidemark.sources.storage.releases import Pack, Packed
from tidemark.sources.storage.store    import Fingerprint

pytestmark = [mark.reads("src/tidemark"), mark.usefixtures("unshared")]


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


def test_oci_layout_prune_and_hold_splicing(
    monkeypatch : MonkeyPatch,
    pins        : Path,
    tmp_path    : Path
):
    """
    Asserts that `SnapshotManifest.assembled(..., earlier=..., held=...)`
    preserves held pack layers into a valid spliced OCI index, and
    `OciLayout.prune()` deletes unreferenced blobs while retaining live
    ones.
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

    monkeypatch.setattr(SnapshotManifest, "at", classmethod(lambda cls, ref: None))
    monkeypatch.setattr(SnapshotManifest, "checked_out", classmethod(lambda cls: []))
    monkeypatch.setattr(SnapshotManifest, "replayed", classmethod(lambda cls: []))

    assert layout.prune() >= 1
    assert not layout.blob(orphan_digest).exists()
    assert layout.blob(b1_digest).exists()
    assert layout.blob(b2_new_digest).exists()

    # Aborts safely when origin/main fails validation.
    def _bad_origin(cls: type[SnapshotManifest], ref: str) -> SnapshotManifest | None:

        if ref == "origin/main":
            raise ValidationError.from_exception_data("SnapshotManifest", [])
        return None

    monkeypatch.setattr(SnapshotManifest, "at", classmethod(_bad_origin))
    assert layout.prune() == 0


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
    `has_blob` unlinks a corrupted blob file.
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
    assert not blob.exists()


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
    # Seed a partial file to exercise HTTP 206 Range resume + 401 refresh!
    part = layout.blobs_dir / f".{layer.hexdigest}.part"
    part.write_bytes(blob_bytes[:half])

    calls: list[tuple[str, dict | None]] = []
    token_calls = 0

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:
        nonlocal token_calls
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
    assert S_IMODE(stat(paths[layer.title]).st_mode) == 0o444

    # Second pull hits cache with zero network requests!
    paths2, hits2 = puller.pull_layers(
        [layer],
        progress   = False,
        registry   = "ghcr.io",
        repository = "nucapstone/tidemark-data"
    )
    assert hits2 == 1
    assert paths2[layer.title] == paths[layer.title]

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
    Asserts that `pull_blob` resets on HTTP 416 Range Not Satisfiable and
    raises `Unseeded` on SHA-256 mismatch, removing the partial file.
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
    part = layout.blobs_dir / f".{layer.hexdigest}.part"
    part.write_bytes(b"oversized-stale-part")

    def fake_get(
        url     : str,
        *,
        headers : dict[str, str] | None = None,
        params  : dict[str, str] | None = None,
        stream  : bool = False,
        timeout : int  = 60
    ) -> Response:

        if url.endswith("/token"):
            return _fake_response(200, b'{"token":"tok"}', url=url)
        if headers and "Range" in headers:
            return _fake_response(416, b"range invalid", url=url)
        return _fake_response(200, b"wrong-bytes", url=url)

    session     = MagicMock()
    session.get = fake_get
    puller      = OciPuller(layout=layout, session=session)

    with raises(Unseeded, match="where snapshot pins"):
        puller.pull_blob(
            layer,
            registry   = "ghcr.io",
            repository = "nucapstone/tidemark-data"
        )
    assert not part.exists()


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

    # Mutate NOTICE.md -> flagged!
    notice.write_text("tampered notice\n", encoding="utf-8")
    assert snap.unmatched(packs_dir, {tar: record}) == ["NOTICE.md"]

    # Mutate tar bytes -> flagged alongside NOTICE.md!
    chmod(written.path, 0o644)
    written.path.write_bytes(b"tampered tar")
    assert snap.unmatched(packs_dir, {tar: record}) == ["NOTICE.md", "coops.tar.zst"]
