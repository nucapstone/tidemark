"""
Tests `tidemark.tooling.release.attach`, covering `🌊 Pages` `build`-job
site retrieval (without waiting for deploy), GHCR snapshot push + public
verification, isolated `.cache/release/<version>/` staging + immutable
`0o444` `manifest.json`, and fail-closed draft attachment.
"""

from common.release_stubs import StubHub, StubShell, make_snapshot
from datetime             import UTC, datetime
from pathlib              import Path
from pytest               import raises
from stat                 import S_IMODE

from tidemark.site.citations.licenses import Licensing
from tidemark.sources.storage.oci     import Access, OciLayout
from tidemark.sources.storage.store   import Fingerprint
from tidemark.tooling.release.attach   import (
    AttachmentError, WaitingError, attach_release_assets, push_snapshot,
    stage_release, wait_for_pages_site, wait_for_workflows
)
from tidemark.tooling.release.hub      import (
    DraftAsset, DraftRelease, JobInfo, WorkflowRunInfo
)

NOW  = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
HEAD = "a" * 40
TREE = "b" * 40


class AttachHub(StubHub):
    """
    Injected hub recording asset deletions, uploads, and Pages job polls.
    """

    def __init__(
        self,
        *,
        artifacts : list[str] | None             = None,
        jobs_seq  : list[list[JobInfo]] | None   = None,
        runs      : list[WorkflowRunInfo] | None = None,
        write_tar : bool = True
    ):
        self._artifacts = artifacts if artifacts is not None else ["github-pages"]
        self._jobs_seq  = list(jobs_seq) if jobs_seq is not None else [
            [JobInfo(
                conclusion = "success",
                id         = 1,
                name       = "🪸 Build",
                status     = "completed"
            )]
        ]
        self._runs = runs if runs is not None else [
            WorkflowRunInfo(
                head_sha = HEAD,
                id       = 77,
                path     = ".github/workflows/pages.yml",
                status   = "in_progress",
                workflow = "🌊 Pages"
            )
        ]
        self._write_tar = write_tar
        self.deleted  : list[tuple[str, str]] = []
        self.uploaded : list[tuple[str, str]] = []

    def delete_asset(self, tag: str, *, name: str):
        self.deleted.append((tag, name))

    def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
        into.mkdir(exist_ok=True, parents=True)
        if self._write_tar:
            (into / "artifact.tar").write_bytes(b"built-site-tar")
        return into

    def run_artifacts(self, run_id: int) -> list[str]:
        return self._artifacts

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        return self._jobs_seq.pop(0) if len(self._jobs_seq) > 1 else self._jobs_seq[0]

    def upload_asset(self, tag: str, *, path: Path):
        self.uploaded.append((tag, path.name))

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        return self._runs


class AttachShell(StubShell):
    """
    Injected shell recording `oras_copy` calls.
    """

    def __init__(self):
        self.copies: list[tuple[Path, str, str]] = []

    def oras_copy(self, *, destination: str, digest: str, layout: Path) -> str:
        self.copies.append((layout, digest, destination))
        return "pushed"


class FakePuller:
    """
    Stub `OciPuller` verifying public anonymous reachability without
    network.
    """

    def __init__(self, raw: bytes):
        self.raw                 = raw
        self.verified: list[str] = []

    def manifest(self, reference: str, *, access: Access, **options: str) -> bytes:
        assert access is Access.ANONYMOUS
        self.verified.append(reference)
        return self.raw


def test_attach_edge_cases_and_error_paths(tmp_path: Path):
    """
    Covers fallback Pages status without a named Build job, missing artifact
    listing, polling timeout, `NOTICE.md` from `packs_dir`, missing notice
    or OCI blob during staging, and missing staged file during upload.
    """
    # No named Build job -> failed Pages run raises AttachmentError
    failed_pages = AttachHub(
        jobs_seq = [[]],
        runs     = [
            WorkflowRunInfo(
                conclusion = "failure",
                head_sha   = HEAD,
                id         = 88,
                path       = ".github/workflows/pages.yml",
                status     = "completed",
                workflow   = "🌊 Pages"
            )
        ]
    )
    with raises(AttachmentError, match="failed"):
        wait_for_pages_site(head=HEAD, hub=failed_pages, staging=tmp_path)

    # Build succeeded but github-pages artifact missing
    no_art = AttachHub(artifacts=[])
    with raises(AttachmentError, match="completed without github-pages"):
        wait_for_pages_site(head=HEAD, hub=no_art, staging=tmp_path)

    # Polling timeout
    forever = AttachHub(
        jobs_seq = [[JobInfo(id=1, name="🪸 Build", status="in_progress")]]
    )
    with raises(WaitingError, match="timed out"):
        wait_for_pages_site(
            head      = HEAD,
            hub       = forever,
            max_polls = 1,
            sleeper   = lambda _: None,
            staging   = tmp_path
        )

    # stage_release reading NOTICE.md from packs_dir + idempotent re-stage
    layout, snap = make_snapshot(tmp_path, notice_bytes=b"notice-data")
    packs_dir    = tmp_path / "packs"
    packs_dir.mkdir()
    (packs_dir / "NOTICE.md").write_bytes(b"notice-data")
    site_src = tmp_path / "site.tar"
    site_src.write_bytes(b"site-bytes")
    stage_dir = tmp_path / "rel" / "2.0.0"

    manifest, _ = stage_release(
        checkout  = tmp_path,
        head      = HEAD,
        layout    = layout,
        now       = NOW,
        packs_dir = packs_dir,
        site_tar  = site_src,
        snapshot  = snap,
        stage_dir = stage_dir,
        tree      = TREE,
        version   = "2.0.0"
    )
    # Re-staging same files hits existing-file skip branches cleanly
    stage_release(
        checkout  = tmp_path,
        head      = HEAD,
        layout    = layout,
        now       = NOW,
        packs_dir = packs_dir,
        site_tar  = stage_dir / "staging" / "site.tar",
        snapshot  = snap,
        stage_dir = stage_dir,
        tree      = TREE,
        version   = "2.0.0"
    )

    # Missing notice in both packs_dir and empty layout
    with raises(AttachmentError, match="cannot stage NOTICE.md"):
        stage_release(
            checkout  = tmp_path,
            head      = HEAD,
            layout    = OciLayout(root=tmp_path / "empty-oci"),
            packs_dir = tmp_path / "empty-packs",
            site_tar  = site_src,
            snapshot  = snap,
            stage_dir = tmp_path / "rel-fail",
            tree      = TREE,
            version   = "2.0.0"
        )

    # Missing pack blob in layout when NOTICE.md exists in packs_dir
    with raises(AttachmentError, match="lacks verified blob"):
        stage_release(
            checkout  = tmp_path,
            head      = HEAD,
            layout    = OciLayout(root=tmp_path / "empty-oci-2"),
            packs_dir = packs_dir,
            site_tar  = site_src,
            snapshot  = snap,
            stage_dir = tmp_path / "rel-fail-2",
            tree      = TREE,
            version   = "2.0.0"
        )

    # attach_release_assets raises when staged file is missing
    (stage_dir / "staging" / "site.tar").unlink()
    with raises(AttachmentError, match="lacks site.tar"):
        attach_release_assets(
            draft = DraftRelease(draft=True, html_url="https://ex", tag_name="2.0.0"),
            hub   = AttachHub(),
            licensing = Licensing.shipped(),
            manifest  = manifest,
            staging   = stage_dir / "staging"
        )


def test_push_stage_and_attach_release_assets(tmp_path: Path):
    """
    Asserts `push_snapshot` copies to GHCR and verifies public reachability,
    `stage_release` seals immutable `0o444` `manifest.json` with media
    and pack layers, and `attach_release_assets` skips matching digests,
    uploads missing files, deletes `--drop-asset` items, and fails closed on
    unrecognized draft assets.
    """
    layout, snap = make_snapshot(tmp_path, notice_bytes=b"notice-data")
    shell        = AttachShell()
    puller       = FakePuller(layout.blob(snap.digest).read_bytes())

    digest = push_snapshot(
        layout   = layout,
        puller   = puller,
        shell    = shell,
        snapshot = snap,
        version  = "2.0.0"
    )
    assert digest == snap.digest
    assert len(shell.copies) == 1
    assert puller.verified == [snap.digest, "2.0.0"]

    site_src  = tmp_path / "site.tar"
    media_src = tmp_path / "talk-2.0.webm"
    site_src.write_bytes(b"site-bytes")
    media_src.write_bytes(b"video-bytes")

    stage_dir               = tmp_path / "release" / "2.0.0"
    manifest, manifest_path = stage_release(
        checkout    = tmp_path,
        head        = HEAD,
        layout      = layout,
        media_files = (media_src,),
        now         = NOW,
        packs_dir   = tmp_path / "no-packs-dir",
        site_tar    = site_src,
        snapshot    = snap,
        stage_dir   = stage_dir,
        tree        = TREE,
        version     = "2.0.0"
    )
    assert S_IMODE(manifest_path.stat().st_mode) == 0o444
    assert manifest.asset_names == frozenset(
        {"NOTICE.md", "site.tar", "talk-2.0.webm"}
    )
    assert (stage_dir / "staging" / "gnss.tar.zst").is_file()

    # Fail closed on unrecognized draft asset
    rogue_draft = DraftRelease(
        assets   = (DraftAsset(name="rogue.bin", size=9),),
        draft    = True,
        html_url = "https://ex/2.0.0",
        tag_name = "2.0.0"
    )
    hub = AttachHub()
    with raises(AttachmentError, match="unrecognized draft assets: rogue.bin"):
        attach_release_assets(
            draft     = rogue_draft,
            hub       = hub,
            licensing = Licensing.shipped(),
            manifest  = manifest,
            staging   = stage_dir / "staging"
        )

    # --drop-asset deletes rogue.bin and matching digest skips upload.
    notice_sha  = Fingerprint.digest(stage_dir / "staging" / "NOTICE.md")
    mixed_draft = DraftRelease(
        assets = (
            DraftAsset(digest=f"sha256:{notice_sha}", name="NOTICE.md", size=11),
            DraftAsset(name="rogue.bin", size=9)
        ),
        draft    = True,
        html_url = "https://ex/2.0.0",
        tag_name = "2.0.0"
    )
    deleted, uploaded = attach_release_assets(
        draft       = mixed_draft,
        drop_assets = ("rogue.bin",),
        hub         = hub,
        licensing   = Licensing.shipped(),
        manifest    = manifest,
        staging     = stage_dir / "staging"
    )
    assert deleted == ["rogue.bin"]
    assert sorted(uploaded) == ["site.tar", "talk-2.0.webm"]


def test_stage_draft_media_notice_verification_adopted_preservation_and_workflows(
    tmp_path: Path
):
    """
    Covers tampered `packs_dir / NOTICE.md` rejection, draft-carried
    media and adopted asset staging/verification/preservation, and
    `wait_for_workflows` polling, failure, `--no-wait`, and timeout paths.
    """
    layout, snap = make_snapshot(tmp_path, notice_bytes=b"notice-data")
    site_src     = tmp_path / "site.tar"
    site_src.write_bytes(b"site-bytes")

    # Tampered packs_dir/NOTICE.md fails closed when OCI layout lacks notice blob.
    bad_packs = tmp_path / "bad-packs"
    bad_packs.mkdir()
    (bad_packs / "NOTICE.md").write_bytes(b"tampered-notice")
    with raises(AttachmentError, match="does not match"):
        stage_release(
            checkout  = tmp_path,
            head      = HEAD,
            layout    = OciLayout(root=tmp_path / "empty-oci-notice"),
            packs_dir = bad_packs,
            site_tar  = site_src,
            snapshot  = snap,
            stage_dir = tmp_path / "bad-notice-stage",
            tree      = TREE,
            version   = "2.0.0"
        )

    # Draft-carried media & adopted assets are downloaded, verified, and staged.
    talk_bytes = b"draft-webm-bytes"
    talk_sha   = Fingerprint.digest(
        (tmp_path / "talk-ref").write_bytes(talk_bytes) and tmp_path / "talk-ref"
        or tmp_path / "talk-ref"
    )
    gnss_bytes = b"adopted-gnss-bytes"
    gnss_file  = tmp_path / "gnss-ref"
    gnss_file.write_bytes(gnss_bytes)

    class MediaHub(AttachHub):

        def __init__(self, payload_by_name: dict[str, bytes | None]):
            super().__init__()
            self._payload             = payload_by_name
            self.downloads: list[str] = []

        def download_release_asset(self, tag: str, *, into: Path, name: str) -> Path:
            self.downloads.append(name)
            into.mkdir(exist_ok=True, parents=True)
            target = into / name
            data   = self._payload.get(name)
            if data is not None:
                target.write_bytes(data)
            return target

    draft = DraftRelease(
        assets = (
            DraftAsset(
                digest = f"sha256:{talk_sha}",
                name   = "talk-2.0.webm",
                size   = len(talk_bytes)
            ),
            DraftAsset(
                digest = f"sha256:{Fingerprint.digest(gnss_file)}",
                name   = "gnss.tar.zst",
                size   = len(gnss_bytes)
            )
        ),
        draft    = True,
        html_url = "https://ex/2.0.0",
        tag_name = "2.0.0"
    )
    media_hub   = MediaHub({"gnss.tar.zst": gnss_bytes, "talk-2.0.webm": talk_bytes})
    stage_dir   = tmp_path / "media-stage"
    manifest, _ = stage_release(
        checkout    = tmp_path,
        draft       = draft,
        draft_media = ("talk-2.0.webm",),
        head        = HEAD,
        hub         = media_hub,
        layout      = layout,
        now         = NOW,
        packs_dir   = tmp_path / "no-packs",
        site_tar    = site_src,
        snapshot    = snap,
        stage_dir   = stage_dir,
        tree        = TREE,
        version     = "2.0.0"
    )
    assert manifest.asset_names == {"NOTICE.md", "site.tar", "talk-2.0.webm"}
    assert sorted(media_hub.downloads) == ["talk-2.0.webm"]

    # Re-staging reuses verified files in staging/ without re-downloading, and
    # local media_files take precedence over draft_media with the same name.
    stage_release(
        checkout    = tmp_path,
        draft       = draft,
        draft_media = ("talk-2.0.webm",),
        head        = HEAD,
        hub         = media_hub,
        layout      = layout,
        media_files = (stage_dir / "staging" / "talk-2.0.webm",),
        now         = NOW,
        packs_dir   = tmp_path / "no-packs",
        site_tar    = stage_dir / "staging" / "site.tar",
        snapshot    = snap,
        stage_dir   = stage_dir,
        tree        = TREE,
        version     = "2.0.0"
    )
    assert len(media_hub.downloads) == 1

    # Missing hub/draft, missing downloaded file, and digest mismatch fail closed.
    with raises(AttachmentError, match="without hub and draft"):
        stage_release(
            checkout    = tmp_path,
            draft_media = ("talk-2.0.webm",),
            head        = HEAD,
            layout      = layout,
            packs_dir   = tmp_path / "no-packs",
            site_tar    = site_src,
            snapshot    = snap,
            stage_dir   = tmp_path / "no-hub-stage",
            tree        = TREE,
            version     = "2.0.0"
        )
    with raises(AttachmentError, match="missing from"):
        stage_release(
            checkout    = tmp_path,
            draft       = draft,
            draft_media = ("talk-2.0.webm",),
            head        = HEAD,
            hub         = MediaHub({"talk-2.0.webm": None}),
            layout      = layout,
            packs_dir   = tmp_path / "no-packs",
            site_tar    = site_src,
            snapshot    = snap,
            stage_dir   = tmp_path / "missing-dl-stage",
            tree        = TREE,
            version     = "2.0.0"
        )
    with raises(AttachmentError, match="digest differs"):
        stage_release(
            checkout    = tmp_path,
            draft       = draft,
            draft_media = ("talk-2.0.webm",),
            head        = HEAD,
            hub         = MediaHub({"talk-2.0.webm": b"wrong-bytes"}),
            layout      = layout,
            packs_dir   = tmp_path / "no-packs",
            site_tar    = site_src,
            snapshot    = snap,
            stage_dir   = tmp_path / "bad-dl-stage",
            tree        = TREE,
            version     = "2.0.0"
        )

    with raises(AttachmentError, match="unrecognized"):
        attach_release_assets(
            adopted_assets = ("gnss.tar.zst",),
            draft          = draft,
            hub            = AttachHub(),
            licensing      = Licensing.shipped(),
            manifest       = manifest,
            staging        = stage_dir / "staging"
        )

    # wait_for_workflows polls in-progress CI & Draft to completion.
    class PollWorkflowsHub(StubHub):

        def __init__(
            self,
            ci_seq    : list[list[WorkflowRunInfo]],
            draft_seq : list[list[WorkflowRunInfo]]
        ):
            self._ci    = list(ci_seq)
            self._draft = list(draft_seq)

        def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
            return self._draft.pop(0) if len(self._draft) > 1 else self._draft[0]

        def workflow_runs_for_tree(
            self,
            workflow_file : str,
            *,
            tree          : str
        ) -> list[WorkflowRunInfo]:
            return self._ci.pop(0) if len(self._ci) > 1 else self._ci[0]

    slept: list[float] = []
    poll_hub           = PollWorkflowsHub(
        ci_seq = [
            [WorkflowRunInfo(
                id       = 1,
                path     = ".github/workflows/ci.yml",
                status   = "in_progress",
                tree_id  = TREE,
                workflow = "🌊 CI"
            )],
            [WorkflowRunInfo(
                conclusion = "success",
                id         = 1,
                path       = ".github/workflows/ci.yml",
                status     = "completed",
                tree_id    = TREE,
                workflow   = "🌊 CI"
            )]
        ],
        draft_seq = [
            [WorkflowRunInfo(
                head_sha = HEAD,
                id       = 2,
                path     = ".github/workflows/draft.yml",
                status   = "in_progress",
                workflow = "🌊 Draft"
            )],
            [WorkflowRunInfo(
                conclusion = "success",
                head_sha   = HEAD,
                id         = 2,
                path       = ".github/workflows/draft.yml",
                status     = "completed",
                workflow   = "🌊 Draft"
            )]
        ]
    )
    wait_for_workflows(
        head          = HEAD,
        hub           = poll_hub,
        poll_interval = 0.2,
        sleeper       = slept.append,
        tree          = TREE
    )
    assert slept == [0.2]

    # --no-wait and timeout raise WaitingError; non-passing raises AttachmentError.
    in_prog_hub = PollWorkflowsHub(
        ci_seq = [[WorkflowRunInfo(
            id       = 1,
            path     = ".github/workflows/ci.yml",
            status   = "in_progress",
            tree_id  = TREE,
            workflow = "🌊 CI"
        )]],
        draft_seq = [[WorkflowRunInfo(
            conclusion = "success",
            head_sha   = HEAD,
            id         = 2,
            path       = ".github/workflows/draft.yml",
            status     = "completed",
            workflow   = "🌊 Draft"
        )]]
    )
    with raises(WaitingError):
        wait_for_workflows(
            head    = HEAD,
            hub     = in_prog_hub,
            no_wait = True,
            tree    = TREE
        )
    with raises(WaitingError, match="timed out"):
        wait_for_workflows(
            head      = HEAD,
            hub       = in_prog_hub,
            max_polls = 1,
            sleeper   = lambda _: None,
            tree      = TREE
        )

    with raises(AttachmentError, match="no 🌊 CI run"):
        wait_for_workflows(head=HEAD, hub=PollWorkflowsHub([[]], [[]]), tree=TREE)
    with raises(AttachmentError, match="🌊 CI run 5 did not pass"):
        wait_for_workflows(
            head = HEAD,
            hub  = PollWorkflowsHub(
                [[WorkflowRunInfo(
                    conclusion = "skipped",
                    id         = 5,
                    path       = ".github/workflows/ci.yml",
                    status     = "completed",
                    tree_id    = TREE,
                    workflow   = "🌊 CI"
                )]],
                [[]]
            ),
            tree = TREE
        )
    with raises(AttachmentError, match="no 🌊 Draft run"):
        wait_for_workflows(
            head = HEAD,
            hub  = PollWorkflowsHub(
                [[WorkflowRunInfo(
                    conclusion = "success",
                    id         = 5,
                    path       = ".github/workflows/ci.yml",
                    status     = "completed",
                    tree_id    = TREE,
                    workflow   = "🌊 CI"
                )]],
                [[]]
            ),
            tree = TREE
        )
    with raises(AttachmentError, match="🌊 Draft run 6 did not pass"):
        wait_for_workflows(
            head = HEAD,
            hub  = PollWorkflowsHub(
                [[WorkflowRunInfo(
                    conclusion = "success",
                    id         = 5,
                    path       = ".github/workflows/ci.yml",
                    status     = "completed",
                    tree_id    = TREE,
                    workflow   = "🌊 CI"
                )]],
                [[WorkflowRunInfo(
                    conclusion = "failure",
                    head_sha   = HEAD,
                    id         = 6,
                    path       = ".github/workflows/draft.yml",
                    status     = "completed",
                    workflow   = "🌊 Draft"
                )]]
            ),
            tree = TREE
        )


def test_wait_for_pages_site_downloads_over_a_partial_archive(tmp_path: Path):
    """
    Asserts an `artifact.tar` a lost run left behind does not stop the next
    download, which `gh` refuses to write over a file.
    """

    class ExclusiveHub(AttachHub):

        def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
            into.mkdir(exist_ok=True, parents=True)
            with (into / "artifact.tar").open("xb") as archive:
                archive.write(b"built-site-tar")
            return into

    leftover = tmp_path / ".pages-download" / "artifact.tar"
    leftover.parent.mkdir()
    leftover.write_bytes(b"part")

    _, site = wait_for_pages_site(head=HEAD, hub=ExclusiveHub(), staging=tmp_path)

    assert site.read_bytes() == b"built-site-tar"


def test_wait_for_pages_site_retrieves_site_as_soon_as_build_job_completes(
    tmp_path: Path
):
    """
    Asserts `wait_for_pages_site` polls until `build` completes (without
    waiting for deploy), downloads `site.tar`, raises `WaitingError` under
    `--no-wait`, and raises `AttachmentError` on failed build or missing
    artifact.
    """
    slept: list[float] = []
    hub                = AttachHub(
        jobs_seq = [
            [JobInfo(id=1, name="🪸 Build", status="in_progress")],
            [
                JobInfo(
                    conclusion = "success",
                    id         = 1,
                    name       = "🪸 Build",
                    status     = "completed"
                ),
                JobInfo(id=2, name="🚢 Pages", status="in_progress")
            ]
        ]
    )
    run_id, site = wait_for_pages_site(
        head          = HEAD,
        hub           = hub,
        poll_interval = 0.1,
        sleeper       = slept.append,
        staging       = tmp_path / "staging"
    )
    assert run_id == 77
    assert site.name == "site.tar" and site.read_bytes() == b"built-site-tar"
    assert slept == [0.1]

    # --no-wait raises WaitingError immediately
    waiting_hub = AttachHub(
        jobs_seq = [[JobInfo(id=1, name="🪸 Build", status="in_progress")]]
    )
    with raises(WaitingError):
        wait_for_pages_site(
            head    = HEAD,
            hub     = waiting_hub,
            no_wait = True,
            staging = tmp_path
        )

    # Failed build job raises AttachmentError
    failed_hub = AttachHub(
        jobs_seq = [[JobInfo(
            conclusion = "failure",
            id         = 1,
            name       = "🪸 Build",
            status     = "completed"
        )]]
    )
    with raises(AttachmentError, match="build job failed"):
        wait_for_pages_site(head=HEAD, hub=failed_hub, staging=tmp_path)

    # Missing Pages run raises AttachmentError
    with raises(AttachmentError, match="no 🌊 Pages run"):
        wait_for_pages_site(head=HEAD, hub=AttachHub(runs=[]), staging=tmp_path)

    # Missing artifact.tar raises AttachmentError
    with raises(AttachmentError, match="lacks artifact.tar"):
        wait_for_pages_site(
            head    = HEAD,
            hub     = AttachHub(write_tar=False),
            staging = tmp_path / "missing-tar"
        )
