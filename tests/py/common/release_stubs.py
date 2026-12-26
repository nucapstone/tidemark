"""
Holds shared, fully typed `ReleaseHub` and `ReleaseShell` stubs and an OCI
snapshot fixture builder used by the `tidemark.tooling.release` test suite.
"""

from collections.abc import Mapping, Sequence
from pathlib         import Path
from subprocess      import CompletedProcess

from tidemark.sources.storage.oci      import (
    LayerDescriptor, NOTICE_LAYER_MEDIA_TYPE, OciLayout, PACK_LAYER_MEDIA_TYPE,
    PARTS_LAYER_MEDIA_TYPE, SnapshotManifest
)
from tidemark.sources.storage.releases import Milestone
from tidemark.tooling.release.hub      import (
    DraftRelease, JobInfo, MilestoneItem, WorkflowRunInfo
)


class StubHub:
    """
    Minimal default `ReleaseHub` base class whose methods return empty
    collections unless overridden by a test case.
    """

    def close_milestone(self, number: int, *, description: str):
        """
        Records or ignores a milestone close.
        """

    def create_issue(
        self,
        *,
        body      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> int:
        """
        Returns a placeholder number for a filed issue.
        """
        return 101

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        """
        Returns a placeholder milestone for `title`.
        """
        return Milestone(description=description, number=99, title=title)

    def create_pull_request(
        self,
        *,
        base      : str,
        body      : str,
        head      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> str:
        """
        Returns a placeholder pull request URL for `head`.
        """
        return f"https://example.invalid/pull/{head}"

    def delete_asset(self, tag: str, *, name: str):
        """
        Records or ignores a draft asset deletion.
        """

    def download_artifact(self, run_id: int, *, into: Path, name: str) -> Path:
        """
        Returns `into` unchanged.
        """
        return into

    def download_release_asset(self, tag: str, *, into: Path, name: str) -> Path:
        """
        Writes a placeholder asset file into `into` if missing.
        """
        into.mkdir(exist_ok=True, parents=True)
        target = into / name
        if not target.is_file():
            target.write_bytes(b"")
        return target

    def find_open_pull_request(self, *, head: str) -> str | None:
        """
        Returns `None` (no open pull request) by default.
        """
        return None

    def merged_milestone_items(self, milestone_number: int) -> list[MilestoneItem]:
        """
        Returns no merged milestone items by default.
        """
        return []

    def milestone_node_id(self, number: int) -> str:
        """
        Returns a deterministic placeholder GraphQL node ID.
        """
        return f"MI_{number}"

    def move_items_to_milestone(
        self,
        items             : Sequence[MilestoneItem],
        milestone_node_id : str,
        milestone_number  : int
    ) -> list[int]:
        """
        Returns the item numbers passed to the milestone move.
        """
        return [item.number for item in items]

    def open_items(self) -> list[MilestoneItem]:
        """
        Returns no open items by default.
        """
        return []

    def open_milestones(self) -> list[Milestone]:
        """
        Returns no open milestones by default.
        """
        return []

    def publish_release(self, tag: str, target_commit: str) -> str:
        """
        Returns a placeholder published release URL.
        """
        return f"https://example.invalid/releases/tag/{tag}"

    def releases_for(self, tag: str) -> list[DraftRelease]:
        """
        Returns no releases by default.
        """
        return []

    def run_artifacts(self, run_id: int) -> list[str]:
        """
        Returns no workflow artifacts by default.
        """
        return []

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        """
        Returns no workflow jobs by default.
        """
        return []

    def upload_asset(self, tag: str, *, path: Path):
        """
        Records or ignores an asset upload.
        """

    def verify_release_attestation(self, tag: str):
        """
        Accepts the release attestation by default.
        """

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        """
        Returns no workflow runs for `head` by default.
        """
        return []

    def workflow_runs_for_tree(
        self,
        workflow_file : str,
        *,
        tree          : str
    ) -> list[WorkflowRunInfo]:
        """
        Returns no tree-matched workflow runs by default.
        """
        return []


class StubShell:
    """
    Minimal default `ReleaseShell` base class for tests.
    """

    def git(self, *arguments: str, cwd: Path | None = None) -> str:
        """
        Returns empty stdout by default.
        """
        return ""

    def oras_copy(self, *, destination: str, digest: str, layout: Path) -> str:
        """
        Returns empty stdout by default.
        """
        return ""

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:
        """
        Raises `AssertionError` when an unexpected subprocess is invoked.
        """
        raise AssertionError(f"unexpected run: {argv}")


def make_snapshot(
    root         : Path,
    *,
    notice_bytes : bytes = b"NOTICE text",
    pack_bytes   : bytes = b"tar-payload"
) -> tuple[OciLayout, SnapshotManifest]:
    """
    Writes a minimal valid local `OciLayout` and `SnapshotManifest` under
    `root / "oci"` carrying one pack layer, one notice layer, and one parts
    index layer.
    """
    layout       = OciLayout(root=root / "oci")
    tar_d, tar_s = layout.put_bytes(pack_bytes)
    not_d, not_s = layout.put_bytes(notice_bytes)
    prt_d, prt_s = layout.put_bytes(b"{}")
    layers       = (
        LayerDescriptor(
            digest            = tar_d,
            files             = 1,
            media_type        = PACK_LAYER_MEDIA_TYPE,
            pack              = "gnss",
            size              = tar_s,
            title             = "gnss.tar.zst",
            uncompressed_size = tar_s
        ),
        LayerDescriptor(
            digest            = not_d,
            files             = 1,
            media_type        = NOTICE_LAYER_MEDIA_TYPE,
            size              = not_s,
            title             = "NOTICE.md",
            uncompressed_size = not_s
        ),
        LayerDescriptor(
            digest            = prt_d,
            files             = 1,
            media_type        = PARTS_LAYER_MEDIA_TYPE,
            size              = prt_s,
            title             = "parts.json",
            uncompressed_size = prt_s
        )
    )
    digest, _ = layout.assemble(layers)
    return layout, SnapshotManifest.read(digest, layout=layout)


def stand_in_uv_version(argv: Sequence[str], *, checkout: Path) -> bool:
    """
    Writes the version a `uv version` call names into the `pyproject.toml`
    under `checkout`, leaving any other command alone.

    Returns:
        Whether `argv` was a `uv version` call.
    """
    if list(argv[:2]) != ["uv", "version"]:
        return False

    (checkout / "pyproject.toml").write_text(
        f'[project]\nversion = "{argv[2]}"\n',
        encoding = "utf-8"
    )
    return True
