"""
Stages release assets under `.cache/release/<version>/staging/`, seals an
immutable `0o444` `manifest.json`, pushes the OCI data snapshot to GHCR and
verifies public anonymous reachability, retrieves `site.tar` as soon as `🌊
Pages` `build` completes, and attaches verified anchor assets to the draft
release while failing closed on unrecognized draft assets.
"""

from collections.abc import Callable, Collection
from datetime        import UTC, datetime
from pathlib         import Path
from shutil          import copyfile
from time            import sleep
from typing          import Literal

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.oci      import OciLayout, OciPuller, SnapshotManifest, link_or_copy
from tidemark.sources.storage.releases import Release
from tidemark.sources.storage.store    import Fingerprint
from tidemark.tooling.release.hub      import DraftRelease, ReleaseHub, ReleaseShell
from tidemark.tooling.release.preflight import (
    BUILD_JOB_KEY, PAGES_ARTIFACT, PAGES_WORKFLOW, classify_draft_assets, is_media_asset
)
from tidemark.tooling.release.state    import AssetEntry, ReleaseManifest


class AttachmentError(RuntimeError):
    """
    Raised when staging, GHCR push, site retrieval, or draft attachment
    cannot safely complete.
    """


class WaitingError(RuntimeError):
    """
    Raised when an in-progress workflow run has not finished yet and the
    caller requested `--no-wait`.
    """


def _asset_role(name: str) -> Literal["media", "notice", "site", "snapshot"]:
    """
    Classifies a recognized anchor asset filename into its manifest role.
    """
    if name == Release.site:
        return "site"
    if name == Release.notice:
        return "notice"
    if name == Release.snapshot:
        return "snapshot"
    return "media"


def attach_release_assets(
    *,
    draft          : DraftRelease,
    hub            : ReleaseHub,
    licensing      : Licensing,
    manifest       : ReleaseManifest,
    staging        : Path,
    adopted_assets : Collection[str] = (),
    drop_assets    : Collection[str] = ()
) -> tuple[list[str], list[str]]:
    """
    Synchronizes the draft release's assets to `manifest` (`site.tar`,
    `NOTICE.md`, `snapshot.json`, and declared `talk-*.webm` media),
    failing closed on any unrecognized draft asset unless adopted or named
    in `drop_assets`.

    Returns:
        `(deleted_names, uploaded_names)`.

    Raises:
        AttachmentError: When an unrecognized draft asset is present or a
                         manifest file is missing from `staging`.
    """
    _, unrecognized = classify_draft_assets(
        draft,
        licensing,
        adopted_assets = adopted_assets,
        drop_assets    = drop_assets
    )
    if unrecognized:
        raise AttachmentError(
            f"refusing to attach with unrecognized draft assets: "
            f"{', '.join(unrecognized)} (adopt in licenses.toml or pass --drop-asset)"
        )

    carried              = draft.by_name
    allowed_names        = manifest.asset_names
    drop_set             = set(drop_assets)
    deleted  : list[str] = []
    uploaded : list[str] = []

    for name in sorted(carried):
        if name in drop_set or (
            name not in allowed_names and not is_media_asset(name)
        ):
            hub.delete_asset(draft.tag_name, name=name)
            deleted.append(name)

    for entry in manifest.assets:
        existing = carried.get(entry.name)
        if existing is not None and existing.holds(entry.sha256):
            continue
        staged_file = staging / entry.name
        if not staged_file.is_file():
            raise AttachmentError(
                f"staging directory {staging} lacks {entry.name}"
            )
        hub.upload_asset(draft.tag_name, path=staged_file)
        uploaded.append(entry.name)

    return deleted, uploaded


def push_snapshot(
    *,
    layout   : OciLayout,
    shell    : ReleaseShell,
    snapshot : SnapshotManifest,
    version  : str,
    puller   : OciPuller | None = None
) -> str:
    """
    Pushes the local OCI layout for `snapshot` to GHCR tagged with `version`
    via `oras copy --from-oci-layout` and verifies anonymous public
    reachability via `snapshot.verify_public()`.

    Returns:
        The verified `sha256:...` digest reported by GHCR.
    """
    shell.oras_copy(
        destination = f"{snapshot.registry}/{snapshot.repository}:{version}",
        digest      = snapshot.digest,
        layout      = layout.root
    )
    return snapshot.verify_public(puller=puller)


def stage_release(
    *,
    checkout    : Path,
    head        : str,
    layout      : OciLayout,
    packs_dir   : Path,
    site_tar    : Path,
    snapshot    : SnapshotManifest,
    stage_dir   : Path,
    tree        : str,
    version     : str,
    media_files : Collection[Path] = (),
    now         : datetime | None  = None
) -> tuple[ReleaseManifest, Path]:
    """
    Populates `stage_dir / 'staging'` with verified `site.tar`, `NOTICE.md`,
    `snapshot.json`, pack archives (linked/copied from `layout` for offline
    `tidemark replay --from <staging>`), and first-class non-pack media
    (`talk-*.webm`), then seals an immutable `0o444` `manifest.json` at
    `stage_dir / 'manifest.json'`.

    Returns:
        `(manifest, manifest_path)`.
    """
    staging = stage_dir / "staging"
    staging.mkdir(exist_ok=True, parents=True)

    # Place site.tar
    staged_site = staging / Release.site
    if site_tar.resolve() != staged_site.resolve():
        copyfile(site_tar, staged_site)

    # Place NOTICE.md from packs_dir or OCI layout
    staged_notice = staging / Release.notice
    notice_source = packs_dir / Release.notice
    if notice_source.is_file():
        copyfile(notice_source, staged_notice)
    elif layout.has_blob(snapshot.notice.hexdigest, verify=True):
        copyfile(layout.blob(snapshot.notice.hexdigest), staged_notice)
    else:
        raise AttachmentError(
            f"cannot stage {Release.notice}: missing from {packs_dir} and {layout.root}"
        )

    # Place snapshot.json
    staged_snapshot = staging / Release.snapshot
    snapshot.write(staged_snapshot)

    # Link pack archives into staging for offline `tidemark replay --from`.
    for layer in snapshot.pack_layers():
        if not layout.has_blob(layer.hexdigest, verify=True):
            raise AttachmentError(
                f"OCI layout {layout.root} lacks verified blob for {layer.title}"
            )
        target = staging / layer.title
        if not target.exists():
            link_or_copy(layout.blob(layer.hexdigest), target, mode=0o444)

    # Stage first-class non-pack media (`talk-*.webm`)
    staged_anchors: list[Path] = [staged_site, staged_notice, staged_snapshot]
    for media in sorted(media_files, key=lambda path: path.name):
        target = staging / media.name
        if media.resolve() != target.resolve():
            copyfile(media, target)
        staged_anchors.append(target)

    entries = tuple(
        AssetEntry(
            name   = path.name,
            role   = _asset_role(path.name),
            sha256 = Fingerprint.digest(path),
            size   = path.stat().st_size
        )
        for path in sorted(staged_anchors, key=lambda item: item.name)
    )

    manifest = ReleaseManifest(
        assets             = entries,
        created_at         = now or datetime.now(UTC),
        head               = head,
        snapshot_digest    = snapshot.digest,
        snapshot_reference = snapshot.reference,
        tree               = tree,
        version            = version
    )
    manifest_path = stage_dir / "manifest.json"
    manifest.write_immutable(manifest_path)

    # Mirror manifest.json into staging/ as well for self-contained verification
    staged_manifest = staging / "manifest.json"
    if not staged_manifest.exists():
        manifest.write_immutable(staged_manifest)

    return manifest, manifest_path


def wait_for_pages_site(
    *,
    head          : str,
    hub           : ReleaseHub,
    staging       : Path,
    max_polls     : int   = 180,
    no_wait       : bool  = False,
    poll_interval : float = 5.0,
    sleeper       : Callable[[float], None] = sleep
) -> tuple[int, Path]:
    """
    Waits for `🌊 Pages` `build` job on `head` to complete (without waiting
    for `deploy` or `gate`), downloads the `github-pages` artifact, and
    places `site.tar` in `staging`.

    Raises:
        AttachmentError: When no `🌊 Pages` run exists on `head`, its
                         `build` job fails, or `artifact.tar` is absent.
        WaitingError: When `build` is still running and `no_wait` is set.
    """
    for attempt in range(max_polls):
        runs = [
            run
            for run in hub.workflow_runs_for_commit(head)
            if Path(run.path).name == PAGES_WORKFLOW
        ]
        pages = max(runs, default=None, key=lambda run: run.id)
        if pages is None:
            raise AttachmentError(f"no 🌊 Pages run found for {head}")

        jobs      = hub.run_jobs(pages.id)
        build_job = next(
            (job for job in jobs if BUILD_JOB_KEY.lower() in job.name.lower()),
            None
        )

        if build_job is not None and build_job.failed:
            raise AttachmentError(
                f"🌊 Pages run {pages.id} build job failed ({build_job.conclusion})"
            )
        if build_job is None and pages.failed:
            raise AttachmentError(
                f"🌊 Pages run {pages.id} failed ({pages.conclusion})"
            )

        if build_job.passed if build_job is not None else pages.passed:
            if PAGES_ARTIFACT not in hub.run_artifacts(pages.id):
                raise AttachmentError(
                    f"🌊 Pages run {pages.id} completed without {PAGES_ARTIFACT}"
                )
            staging.mkdir(exist_ok=True, parents=True)
            downloaded = staging / ".pages-download"
            hub.download_artifact(pages.id, into=downloaded, name=PAGES_ARTIFACT)
            artifact_tar = downloaded / "artifact.tar"
            if not artifact_tar.is_file():
                raise AttachmentError(
                    f"downloaded {PAGES_ARTIFACT} artifact lacks artifact.tar"
                )
            target = staging / Release.site
            artifact_tar.replace(target)
            return pages.id, target

        if no_wait:
            raise WaitingError(
                f"🌊 Pages run {pages.id} build job is still in progress"
            )
        if attempt + 1 < max_polls:
            sleeper(poll_interval)

    raise WaitingError(f"timed out waiting for 🌊 Pages build job on {head}")
