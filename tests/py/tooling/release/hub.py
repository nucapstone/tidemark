"""
Tests `tidemark.tooling.release.hub`, covering data models, `DefaultShell`,
GraphQL batched milestone mutations (and REST fallback), workflow run/job
inspection, artifact download, release publishing, and Sigstore attestation
verification.
"""

from json              import dumps
from pathlib           import Path
from pytest_subprocess import FakeProcess

from tidemark.tooling.release.hub import (
    DefaultShell, DraftAsset, DraftRelease, GitHubHub, JobInfo, MilestoneItem,
    WorkflowRunInfo, _graphql_move_mutation
)


def test_default_shell_runs_git_oras_and_subprocesses(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts `DefaultShell` executes `git`, `oras copy --from-oci-layout`,
    and arbitrary commands cleanly.
    """
    shell = DefaultShell()
    fp.register(["git", "rev-parse", "HEAD"], stdout="abc123\n")
    fp.register(
        [
            "oras", "copy", "--from-oci-layout",
            f"{tmp_path}@sha256:{'a' * 64}",
            "ghcr.io/nucapstone/tidemark-data:2.0.0"
        ],
        stdout = "Copied\n"
    )
    fp.register(["echo", "ok"], stdout="ok\n")

    assert shell.git("rev-parse", "HEAD") == "abc123"
    assert shell.oras_copy(
        destination = "ghcr.io/nucapstone/tidemark-data:2.0.0",
        digest      = f"sha256:{'a' * 64}",
        layout      = tmp_path
    ) == "Copied"
    result = shell.run(["echo", "ok"], env={"FOO": "1"})
    assert result.returncode == 0 and result.stdout == "ok\n"


def test_github_hub_api_methods_and_graphql_batching(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts `GitHubHub` calls the expected `gh` commands for milestones,
    releases, workflows, jobs, artifacts, GraphQL batched moves + REST
    fallback, publish, and Sigstore `gh release verify`.
    """
    hub = GitHubHub(graphql_batch_size=1, repository="nucapstone/tidemark")

    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/milestones?state=open",
            "--paginate", "--slurp"
        ],
        stdout = dumps([[{"description": None, "number": 7, "title": "2.0"}]])
    )
    fp.register(
        ["gh", "api", "repos/nucapstone/tidemark/releases", "--paginate", "--slurp"],
        stdout = dumps(
            [[
                {
                    "draft"    : True,
                    "html_url" : "https://ex/2.0.0",
                    "tag_name" : "2.0.0",
                    "assets"   : []
                },
                {
                    "draft"    : False,
                    "html_url" : "https://ex/1.5.0",
                    "tag_name" : "1.5.0",
                    "assets"   : []
                }
            ]]
        )
    )
    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/issues?state=open",
            "--paginate", "--slurp"
        ],
        stdout = dumps(
            [[
                {
                    "node_id"   : "I_10",
                    "number"    : 10,
                    "title"     : "Open issue",
                    "labels"    : [{"name": "bug"}],
                    "milestone" : {"number": 7}
                },
                {
                    "node_id"      : "PR_11",
                    "number"       : 11,
                    "title"        : "Open PR",
                    "labels"       : [],
                    "pull_request" : {"merged_at": None}
                }
            ]]
        )
    )
    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/issues?milestone=7&state=closed",
            "--paginate", "--slurp"
        ],
        stdout = dumps(
            [[
                {
                    "node_id"      : "PR_12",
                    "number"       : 12,
                    "title"        : "[1] Merged",
                    "labels"       : [],
                    "pull_request" : {"merged_at": "2026-12-01T00:00:00Z"}
                }
            ]]
        )
    )
    fp.register(
        [
            "gh", "api",
            "repos/nucapstone/tidemark/actions/runs?head_sha=headsha&per_page=100"
        ],
        stdout = dumps(
            {
                "workflow_runs": [
                    {
                        "conclusion"  : "success",
                        "head_sha"    : "headsha",
                        "html_url"    : "https://ex/50",
                        "id"          : 50,
                        "name"        : "🌊 Pages",
                        "path"        : ".github/workflows/pages.yml",
                        "status"      : "completed",
                        "head_commit" : {"tree_id": "treesha"}
                    }
                ]
            }
        )
    )
    fp.register(
        [
            "gh", "api",
            "repos/nucapstone/tidemark/actions/workflows/ci.yml/runs?per_page=50"
        ],
        stdout = dumps(
            {
                "workflow_runs": [
                    {
                        "conclusion"  : "success",
                        "head_sha"    : "other",
                        "id"          : 60,
                        "name"        : "🌊 CI",
                        "path"        : ".github/workflows/ci.yml",
                        "status"      : "completed",
                        "head_commit" : {"tree_id": "treesha"}
                    },
                    {
                        "conclusion"  : "failure",
                        "head_sha"    : "other2",
                        "id"          : 61,
                        "name"        : "🌊 CI",
                        "path"        : ".github/workflows/ci.yml",
                        "status"      : "completed",
                        "head_commit" : {"tree_id": "different"}
                    }
                ]
            }
        )
    )
    fp.register(
        ["gh", "api", "repos/nucapstone/tidemark/actions/runs/50/jobs?per_page=100"],
        stdout = dumps(
            {
                "jobs": [{
                    "conclusion" : "success",
                    "id"         : 1,
                    "name"       : "🪸 Build",
                    "status"     : "completed"
                }]
            }
        )
    )
    fp.register(
        ["gh", "api", "repos/nucapstone/tidemark/actions/runs/50/artifacts"],
        stdout = dumps(
            {
                "artifacts": [
                    {"expired": False, "name": "github-pages"},
                    {"expired": True, "name": "old"}
                ]
            }
        )
    )
    fp.register(
        [
            "gh", "run", "download", "50", "--repo", "nucapstone/tidemark", "--dir",
            str(tmp_path / "dl"),
            "--name", "github-pages"
        ],
        stdout = ""
    )
    fp.register(
        [
            "gh", "release", "download", "2.0.0",
            "--repo", "nucapstone/tidemark", "--dir",
            str(tmp_path / "assets"),
            "--pattern", "talk-2.0.webm", "--clobber"
        ],
        stdout = ""
    )
    fp.register(
        [
            "gh",
            "api",
            (
                "repos/nucapstone/tidemark/pulls?state=open&"
                "head=nucapstone:release/bump-2.1.0.dev0&base=main"
            )
        ],
        stdout = dumps([{"html_url": "https://ex/pull/710"}])
    )
    fp.register(
        [
            "gh",
            "api",
            (
                "repos/nucapstone/tidemark/pulls?state=open&"
                "head=nucapstone:release/bump-2.2.0.dev0&base=main"
            )
        ],
        stdout = dumps([])
    )
    fp.register(
        [
            "gh", "pr", "create", "--repo", "nucapstone/tidemark",
            "--base", "main", "--head", "release/bump-2.1.0.dev0", "--title",
            "chore(build): bump", "--body", "body", "--label", "⛵ tooling"
        ],
        stdout = "https://ex/pull/711\n"
    )
    fp.register(
        [
            "gh", "release", "upload", "2.0.0",
            str(tmp_path / "site.tar"),
            "--repo", "nucapstone/tidemark", "--clobber"
        ],
        stdout = ""
    )
    fp.register(
        [
            "gh", "release", "delete-asset", "2.0.0",
            "stale.bin", "--repo", "nucapstone/tidemark", "--yes"
        ],
        stdout = ""
    )
    fp.register(
        [
            "gh", "release", "edit", "2.0.0", "--repo",
            "nucapstone/tidemark", "--draft=false", "--target", "headsha"
        ],
        stdout = "https://ex/2.0.0\n"
    )
    fp.register(
        ["gh", "release", "verify", "2.0.0", "--repo", "nucapstone/tidemark"],
        returncode = 0
    )
    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/milestones", "--method",
            "POST", "--input", "-"
        ],
        stdout = dumps({"description": "next", "number": 8, "title": "2.1"})
    )
    fp.register(
        ["gh", "api", "repos/nucapstone/tidemark/milestones/8"],
        stdout = dumps({"node_id": "MI_8"})
    )
    fp.register(["gh", "api", "graphql", "-f", fp.any()], occurrences=2, stdout="{}")
    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/issues/99", "--method",
            "PATCH", "--input", "-"
        ],
        stdout = "{}"
    )
    fp.register(
        [
            "gh", "api", "repos/nucapstone/tidemark/milestones/7", "--method",
            "PATCH", "--input", "-"
        ],
        stdout = "{}"
    )

    assert [m.title for m in hub.open_milestones()] == ["2.0"]
    assert [r.tag_name for r in hub.releases_for("2.0.0")] == ["2.0.0"]
    items = hub.open_items()
    assert [i.number for i in items] == [10, 11]
    assert hub.merged_milestone_items(7)[0].merged is True
    assert hub.workflow_runs_for_commit("headsha")[0].id == 50
    assert [r.id for r in hub.workflow_runs_for_tree("ci.yml", tree="treesha")] == [60]
    assert hub.run_jobs(50)[0].passed is True
    assert hub.run_artifacts(50) == ["github-pages"]
    assert (
        hub.download_artifact(50, into=tmp_path / "dl", name="github-pages")
        == tmp_path / "dl"
    )
    assert (
        hub.download_release_asset(
            "2.0.0",
            into = tmp_path / "assets",
            name = "talk-2.0.webm"
        )
        == tmp_path / "assets" / "talk-2.0.webm"
    )
    assert (
        hub.find_open_pull_request(head="release/bump-2.1.0.dev0")
        == "https://ex/pull/710"
    )
    assert hub.find_open_pull_request(head="release/bump-2.2.0.dev0") is None
    assert (
        hub.create_pull_request(
            base   = "main",
            body   = "body",
            head   = "release/bump-2.1.0.dev0",
            labels = ("⛵ tooling",),
            title  = "chore(build): bump"
        )
        == "https://ex/pull/711"
    )
    hub.upload_asset("2.0.0", path=tmp_path / "site.tar")
    hub.delete_asset("2.0.0", name="stale.bin")
    assert hub.publish_release("2.0.0", "headsha") == "https://ex/2.0.0"
    assert hub.verify_release_attestation("2.0.0") is True
    assert hub.create_milestone("2.1", description="next").number == 8
    assert hub.milestone_node_id(8) == "MI_8"

    fallback_item = MilestoneItem(is_pr=False, node_id="", number=99)
    moved         = hub.move_items_to_milestone([*items, fallback_item], "MI_8", 8)
    assert moved == [10, 11, 99]
    hub.close_milestone(7, description="closed")

    mutation = _graphql_move_mutation(items, "MI_8")
    assert "updateIssue" in mutation and "updatePullRequest" in mutation


def test_hub_models_properties():
    """
    Asserts helper properties on `DraftAsset`, `DraftRelease`, `JobInfo`,
    `WorkflowRunInfo`, and `MilestoneItem`.
    """
    digest = "f" * 64
    asset  = DraftAsset(digest=f"sha256:{digest}", name="site.tar", size=10)
    assert asset.whole
    assert asset.hexdigest == digest
    assert asset.holds(digest)
    assert not asset.holds("0" * 64)

    draft = DraftRelease(
        assets   = (asset,),
        draft    = True,
        html_url = "https://example.invalid/draft",
        tag_name = "2.0.0"
    )
    assert not draft.published
    assert draft.by_name["site.tar"] == asset

    job_ok = JobInfo(
        conclusion = "success",
        id         = 1,
        name       = "Build",
        status     = "completed"
    )
    job_fail = JobInfo(
        conclusion = "failure",
        id         = 2,
        name       = "Build",
        status     = "completed"
    )
    job_run = JobInfo(id=3, name="Build", status="in_progress")
    assert (job_ok.passed, job_ok.failed, job_fail.failed, job_run.finished) == (
        True, False, True, False
    )

    run_ok = WorkflowRunInfo(
        conclusion = "success",
        id         = 1,
        status     = "completed",
        workflow   = "🌊 CI"
    )
    run_fail = WorkflowRunInfo(
        conclusion = "failure",
        id         = 2,
        status     = "completed",
        workflow   = "🌊 CI"
    )
    run_wait = WorkflowRunInfo(id=3, status="in_progress", workflow="🌊 Pages")
    run_skip = WorkflowRunInfo(
        conclusion = "skipped",
        id         = 4,
        status     = "completed",
        workflow   = "🌊 Draft"
    )
    assert [run_ok.shown, run_fail.shown, run_wait.shown, run_skip.shown] == [
        "passed", "failed", "in progress", "skipped"
    ]

    issue = MilestoneItem(is_pr=False, milestone_number=5, number=10)
    pr    = MilestoneItem(
        is_pr            = True,
        merged           = True,
        milestone_number = None,
        number           = 11
    )
    assert issue.issue and issue.within(5) and not issue.within(6)
    assert not pr.issue and not pr.within(5)
