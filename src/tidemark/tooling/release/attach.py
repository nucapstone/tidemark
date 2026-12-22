"""
Stages release assets under `.cache/release/<version>/staging/`, seals an
immutable `0o444` `manifest.json`, pushes the OCI data snapshot to GHCR and
verifies the digest and version tag, retrieves `site.tar` as soon as `🌊
Pages` `build` completes, and attaches verified anchor assets to the draft
release while failing closed on unrecognized draft assets.
"""

from collections.abc import Callable, Collection
from datetime        import UTC, datetime
from hashlib         import sha256
from pathlib         import Path
from requests        import HTTPError
from shutil          import copyfile
from time            import sleep
from typing          import Literal

from tidemark.site.citations.licenses    import Licensing
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import (
    Access, DataPins, OciLayout, OciPuller, SnapshotManifest, link_or_copy
)
from tidemark.sources.storage.releases import Release
from tidemark.sources.storage.store    import Fingerprint
from tidemark.tooling.release.hub      import DraftRelease, ReleaseHub, ReleaseShell
from tidemark.tooling.release.preflight import (
    BUILD_JOB_KEY, CI_WORKFLOW, DRAFT_WORKFLOW, PAGES_ARTIFACT, PAGES_WORKFLOW,
    classify_draft_assets, is_media_asset, select_run
)
from tidemark.tooling.release.state    import AssetEntry, ReleaseManifest

PRIVATE_VERSION = "2.0.0"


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


def _asset_role(name: str) -> Literal["media", "notice", "site"]:
    """
    Classifies a recognized anchor asset filename into its manifest role.
    """
    if name == Release.site:
        return "site"
    if name == Release.notice:
        return "notice"
    if not is_media_asset(name):
        raise AttachmentError(f"Invalid release asset {name}")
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
    `NOTICE.md`, and declared `talk-*.webm` media), failing closed on any
    unrecognized draft asset unless named in `drop_assets`.

    Returns:
        `(deleted_names, uploaded_names)`.

    Raises:
        AttachmentError: When an unrecognized draft asset is present or a
                         manifest file is missing from `staging`.
    """
    for entry in manifest.assets:
        if (
            _asset_role(entry.name) != entry.role
            or licensing.lacking(assets=[entry.name], files=())
        ):
            raise AttachmentError(f"Invalid release asset {entry.name}")
    _, unrecognized = classify_draft_assets(
        draft,
        licensing,
        adopted_assets = adopted_assets,
        drop_assets    = drop_assets
    )
    if unrecognized:
        raise AttachmentError(
            f"refusing to attach with unrecognized draft assets: "
            f"{', '.join(unrecognized)} (pass --drop-asset)"
        )

    carried              = draft.by_name
    allowed_names        = manifest.asset_names
    drop_set             = set(drop_assets)
    deleted  : list[str] = []
    uploaded : list[str] = []

    for name in sorted(carried):
        if name in drop_set or (
            name     not in allowed_names
            and not is_media_asset(name)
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
    layout        : OciLayout,
    shell         : ReleaseShell,
    snapshot      : SnapshotManifest,
    version       : str,
    allow_private : bool             = False,
    puller        : OciPuller | None = None
) -> str:
    """
    Push a versioned snapshot and verify both references at the registry.
    """
    if allow_private and version != PRIVATE_VERSION:
        raise AttachmentError(f"--allow-private applies only to {PRIVATE_VERSION}")
    shell.oras_copy(
        destination = f"{snapshot.registry}/{snapshot.repository}:{version}",
        digest      = snapshot.digest,
        layout      = layout.root
    )
    return verify_snapshot(
        allow_private = allow_private,
        layout        = layout,
        puller        = puller,
        snapshot      = snapshot,
        version       = version
    )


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
    draft       : DraftRelease | None = None,
    draft_media : Collection[str]     = (),
    hub         : ReleaseHub | None   = None,
    media_files : Collection[Path]    = (),
    now         : datetime | None     = None,
    seal        : bool                = True
) -> tuple[ReleaseManifest, Path]:
    """
    Populates `stage_dir / 'staging'` with verified `site.tar`, `NOTICE.md`,
    pack archives (linked/copied from `layout` for offline `tidemark replay
    --from <staging>`), and local or draft-carried media (`talk-*.webm`),
    then seals an immutable `0o444` `manifest.json` at `stage_dir /
    'manifest.json'`, writing no manifest where `seal` is off.

    Returns:
        `(manifest, manifest_path)`.
    """
    staging = stage_dir / "staging"
    staging.mkdir(exist_ok=True, parents=True)

    # Place site.tar
    staged_site = staging / Release.site
    if site_tar.resolve() != staged_site.resolve():
        copyfile(site_tar, staged_site)

    # Place NOTICE.md verified against snapshot.notice.hexdigest
    staged_notice = staging / Release.notice
    notice_source = packs_dir / Release.notice
    if layout.verified(snapshot.notice):
        copyfile(layout.blob(snapshot.notice.hexdigest), staged_notice)
    elif notice_source.is_file():
        if Fingerprint.digest(notice_source) != snapshot.notice.hexdigest:
            raise AttachmentError(
                f"{Release.notice} at {notice_source} does not match "
                f"{snapshot.notice.digest}"
            )
        copyfile(notice_source, staged_notice)
    else:
        raise AttachmentError(
            f"cannot stage {Release.notice}: missing from {packs_dir} and {layout.root}"
        )

    # Link pack archives into staging for offline `tidemark replay --from`.
    for layer in snapshot.pack_layers():
        if not layout.verified(layer):
            raise AttachmentError(
                f"OCI layout {layout.root} lacks verified blob for {layer.title}"
            )
        target = staging / layer.title
        if (
            not target.is_file(follow_symlinks=False)
            or Fingerprint.digest(target) != layer.hexdigest
        ):
            link_or_copy(layout.blob(layer.hexdigest), target, mode=0o444)

    # Stage local and draft-carried media (`talk-*.webm`).
    staged_by_name: dict[str, Path] = {
        staged_notice.name : staged_notice,
        staged_site.name   : staged_site
    }
    for name in [*draft_media, *(path.name for path in media_files)]:
        if not is_media_asset(name):
            raise AttachmentError(f"Invalid release media {name}")
    for media in sorted(media_files, key=lambda path: path.name):
        target = staging / media.name
        if media.resolve() != target.resolve():
            copyfile(media, target)
        staged_by_name[media.name] = target

    for name in sorted(draft_media):
        if name in staged_by_name:
            continue
        target   = staging / name
        expected = (
            draft.by_name[name].hexdigest
            if draft is not None and name in draft.by_name
            else None
        )
        if target.is_file() and (
            expected is None or Fingerprint.digest(target) == expected
        ):
            staged_by_name[name] = target
            continue
        if hub is None or draft is None:
            raise AttachmentError(
                f"cannot stage draft asset {name} without hub and draft"
            )
        downloaded_dir = staging / ".draft-download"
        downloaded     = hub.download_release_asset(
            draft.tag_name,
            into = downloaded_dir,
            name = name
        )
        if not downloaded.is_file():
            raise AttachmentError(
                f"downloaded draft asset {name} is missing from {downloaded_dir}"
            )
        if expected is not None and Fingerprint.digest(downloaded) != expected:
            raise AttachmentError(
                f"downloaded draft asset {name} digest differs from "
                f"sha256:{expected}"
            )
        downloaded.replace(target)
        staged_by_name[name] = target

    entries = tuple(
        AssetEntry(
            name   = path.name,
            role   = _asset_role(path.name),
            sha256 = Fingerprint.digest(path),
            size   = path.stat().st_size
        )
        for path in sorted(staged_by_name.values(), key=lambda item: item.name)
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
    if not seal:
        manifest.sealed(manifest_path)
        return manifest, manifest_path
    manifest.write_immutable(manifest_path)

    # Mirror manifest.json into staging/ as well for self-contained verification
    staged_manifest = staging / "manifest.json"
    if not staged_manifest.exists():
        manifest.write_immutable(staged_manifest)

    return manifest, manifest_path


def verify_archive(
    *,
    layout        : OciLayout,
    pins          : DataPins | None,
    allow_private : bool             = False,
    puller        : OciPuller | None = None
) -> tuple[str, ...]:
    """
    Reads every archived release's pinned manifest from the registry.

    Returns:
        One line for each digest the registry lacks or could not be asked
        about, and one where there are no `pins` to read.
    """
    if pins is None:
        return ("could not check archived releases: no data.toml at the head",)
    client               = puller or OciPuller(layout)
    access               = Access.AUTHENTICATED if allow_private else Access.ANONYMOUS
    registry, repository = pins.repository.split("/", 1)
    held: dict[str, list[str]] = {}
    for version, entry in sorted(pins.archive.items()):
        held.setdefault(entry.digest, []).append(version)
    errors: list[str] = []
    for digest, versions in held.items():
        try:
            client.manifest(
                digest,
                access     = access,
                registry   = registry,
                repository = repository
            )
        except (OSError, Unseeded) as error:
            cause = error.__cause__
            names = ", ".join(versions)
            errors.append(
                f"{names}: missing from the registry as {pins.repository}@{digest}. "
                "Push that snapshot, then rerun."
                if isinstance(cause, HTTPError)
                and cause.response.status_code == 404
                and "/manifests/"              in cause.response.url
                else f"{names}: could not check the registry ({error}). "
                "Rerun once it can be read, with --allow-private if the 2.0.0 "
                "package is still private."
            )
    return tuple(errors)


def verify_snapshot(
    *,
    layout        : OciLayout,
    snapshot      : SnapshotManifest,
    version       : str,
    allow_private : bool             = False,
    puller        : OciPuller | None = None
) -> str:
    """
    Read both registry references without consulting cached manifests.
    Require the original byte count and SHA-256 under each reference.
    """
    if allow_private and version != PRIVATE_VERSION:
        raise AttachmentError(f"--allow-private applies only to {PRIVATE_VERSION}")
    client = puller or OciPuller(layout)
    size   = layout.blob(snapshot.digest).stat().st_size
    access = Access.AUTHENTICATED if allow_private else Access.ANONYMOUS
    for reference in (snapshot.digest, version):
        raw = client.manifest(
            reference,
            access     = access,
            registry   = snapshot.registry,
            repository = snapshot.repository
        )
        if len(raw) != size or f"sha256:{sha256(raw).hexdigest()}" != snapshot.digest:
            raise AttachmentError(f"GHCR manifest mismatch for {reference}")
    return snapshot.digest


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
            downloaded   = staging / ".pages-download"
            artifact_tar = downloaded / "artifact.tar"
            artifact_tar.unlink(missing_ok=True)
            hub.download_artifact(pages.id, into=downloaded, name=PAGES_ARTIFACT)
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


def wait_for_workflows(
    *,
    head          : str,
    hub           : ReleaseHub,
    tree          : str,
    max_polls     : int   = 180,
    no_wait       : bool  = False,
    poll_interval : float = 5.0,
    sleeper       : Callable[[float], None] = sleep
):
    """
    Polls in-progress `🌊 CI` (tree-matched on `tree`) and `🌊 Draft` (on
    `head`) workflow runs until both pass, failing immediately when either
    is missing or finishes with a non-passing conclusion.

    Raises:
        AttachmentError: When `🌊 CI` or `🌊 Draft` is absent or finishes
                         non-passing (`failure`, `cancelled`, `skipped`,
                         `neutral`).
        WaitingError: When either run is still in progress and `no_wait` is
                      set, or polling exceeds `max_polls`.
    """
    for attempt in range(max_polls):
        ci_run = select_run(hub.workflow_runs_for_tree(CI_WORKFLOW, tree=tree))
        if ci_run is None:
            raise AttachmentError(f"no 🌊 CI run found for tree {tree[:12]}")
        if ci_run.finished and not ci_run.passed:
            raise AttachmentError(
                f"🌊 CI run {ci_run.id} did not pass ({ci_run.shown})"
            )

        commit_runs = hub.workflow_runs_for_commit(head)
        draft_run   = select_run(
            [run for run in commit_runs if Path(run.path).name == DRAFT_WORKFLOW]
        )
        if draft_run is None:
            raise AttachmentError(f"no 🌊 Draft run found for {head}")
        if draft_run.finished and not draft_run.passed:
            raise AttachmentError(
                f"🌊 Draft run {draft_run.id} did not pass ({draft_run.shown})"
            )

        if ci_run.passed and draft_run.passed:
            return

        if no_wait:
            raise WaitingError(
                f"🌊 CI or 🌊 Draft is still in progress for {head}"
            )
        if attempt + 1 < max_polls:
            sleeper(poll_interval)

    raise WaitingError(f"timed out waiting for 🌊 CI and 🌊 Draft on {head}")
