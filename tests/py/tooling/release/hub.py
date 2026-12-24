"""
Tests `tidemark.tooling.release.hub`, covering data models, `DefaultShell`,
GraphQL batched milestone mutations (and REST fallback), workflow run/job
inspection, artifact download, release publishing, and Sigstore attestation
verification.
"""

from base64            import b64decode
from collections.abc   import Callable
from graphql           import build_schema, parse, validate
from json              import dumps, loads
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, mark, param, raises
from pytest_subprocess import FakeProcess
from stat              import S_IMODE
from subprocess        import CalledProcessError

from tidemark.tooling.release import hub as release_hub
from tidemark.tooling.release.hub import (
    DefaultShell, DraftAsset, DraftRelease, GitHubHub, JobInfo, MilestoneItem,
    WorkflowRunInfo, _graphql_move_mutation, described
)


def test_default_shell_runs_git_and_subprocesses(fp: FakeProcess):
    """
    Check the shell's git output and subprocess result.
    """
    shell = DefaultShell()
    fp.register(["git", "rev-parse", "HEAD"], stdout="abc123\n")
    fp.register(["echo", "ok"], stdout="ok\n")

    assert shell.git("rev-parse", "HEAD") == "abc123"
    result = shell.run(["echo", "ok"], env={"FOO": "1"})
    assert result.returncode == 0 and result.stdout == "ok\n"


@mark.parametrize("ci", [True, False])
@mark.parametrize("fails", [True, False])
def test_oras_copy_uses_private_temporary_credentials(
    ci          : bool,
    fails       : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Only the destination config carries the credential, even on failure.
    """
    if ci:
        monkeypatch.setenv("GITHUB_TOKEN", "workflow")
    else:
        monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    monkeypatch.setenv("GH_TOKEN", "cli")
    configs: list[Path] = []
    destination         = "ghcr.io/nucapstone/tidemark-data:2.0.0"
    digest              = f"sha256:{'a' * 64}"

    def output(
        argv     : list[str],
        *,
        encoding : str,
        stderr   : int,
        env      : dict[str, str] | None = None
    ) -> str:

        if argv == ["gh", "auth", "token"]:
            assert not ci
            return "local\n"
        assert argv[:4] == ["oras", "cp", "--from-oci-layout", "--to-registry-config"]
        assert argv[5:] == [f"{tmp_path}@{digest}", destination]
        assert env is not None and {"GH_TOKEN", "GITHUB_TOKEN"}.isdisjoint(env)
        config = Path(argv[4])
        configs.append(config)
        assert S_IMODE(config.stat().st_mode) == 0o600
        credentials = loads(config.read_text(encoding=encoding))
        expected    = b"x-access-token:workflow" if ci else b"x-access-token:local"
        assert b64decode(credentials["auths"]["ghcr.io"]["auth"]) == expected
        if fails:
            raise CalledProcessError(1, argv)
        return "Copied\n"

    monkeypatch.setattr(release_hub, "check_output", output)
    shell = DefaultShell()
    if fails:
        with raises(CalledProcessError):
            shell.oras_copy(destination=destination, digest=digest, layout=tmp_path)
    else:
        assert shell.oras_copy(
            destination = destination,
            digest      = digest,
            layout      = tmp_path
        ) == "Copied"
    assert len(configs) == 1 and not configs[0].exists()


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
                "head=nucapstone:731/version-bump&base=main"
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
                "head=nucapstone:740/version-bump&base=main"
            )
        ],
        stdout = dumps([])
    )
    fp.register(
        [
            "gh", "pr", "create", "--repo", "nucapstone/tidemark",
            "--base", "main", "--head", "731/version-bump", "--title",
            "chore(build): bump", "--body", "body", "--assignee", "@me",
            "--draft", "--milestone", "2.1", "--label", "⛵ tooling"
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
    assert hub.find_open_pull_request(head="731/version-bump") == "https://ex/pull/710"
    assert hub.find_open_pull_request(head="740/version-bump") is None
    assert (
        hub.create_pull_request(
            base      = "main",
            body      = "body",
            head      = "731/version-bump",
            labels    = ("⛵ tooling",),
            milestone = "2.1",
            title     = "chore(build): bump"
        )
        == "https://ex/pull/711"
    )
    hub.upload_asset("2.0.0", path=tmp_path / "site.tar")
    hub.delete_asset("2.0.0", name="stale.bin")
    assert hub.publish_release("2.0.0", "headsha") == "https://ex/2.0.0"
    hub.verify_release_attestation("2.0.0")
    assert hub.create_milestone("2.1", description="next").number == 8
    assert hub.milestone_node_id(8) == "MI_8"

    fallback_item = MilestoneItem(is_pr=False, node_id="", number=99)
    moved         = hub.move_items_to_milestone([*items, fallback_item], "MI_8", 8)
    assert moved == [10, 11, 99]
    hub.close_milestone(7, description="closed")

    mutation = _graphql_move_mutation(items, "MI_8")
    assert "updateIssue" in mutation and "updatePullRequest" in mutation


@mark.parametrize(
    ("refusals", "said", "calls"),
    [
        param(2, "no attestations for tag 2.0.0", 3, id="served-on-the-third"),
        param(10, "no attestations for tag 2.0.0", 10, id="never-served"),
        param(2, "release not found", 3, id="release-not-yet-readable"),
        param(1, "HTTP 401: Bad credentials", 1, id="another-failure")
    ]
)
def test_release_attestation_is_retried_only_while_none_is_served(
    calls       : int,
    refusals    : int,
    said        : str,
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts `gh release verify` runs again, up to ten times in all, only
    while it finds no release or no attestation, saying once what it waits
    for, and otherwise raises with what it printed.
    """
    command = ["gh", "release", "verify", "2.0.0", "--repo", "nucapstone/tidemark"]
    waits: list[float] = []
    monkeypatch.setattr(GitHubHub.patience, "sleep", waits.append)
    for _ in range(refusals):
        fp.register(command, returncode=1, stderr=said)
    if refusals < calls:
        fp.register(command)
    verify = GitHubHub(repository="nucapstone/tidemark").verify_release_attestation

    if refusals < calls:
        verify("2.0.0")
    else:
        with raises(CalledProcessError) as refused:
            verify("2.0.0")
        assert refused.value.stderr == said

    assert fp.call_count(command) == calls
    assert len(waits) == calls - 1
    assert capsys.readouterr().out == (
        "Waiting up to about four minutes for GitHub to serve release 2.0.0 and "
        "its attestation.\n"
        if waits
        else ""
    )


@mark.parametrize(
    ("command", "start"),
    [
        param(
            ["git", "fetch"],
            lambda: DefaultShell().git("fetch"),
            id = "git"
        ),
        param(
            ["gh", "auth", "token"],
            lambda: DefaultShell().oras_copy(
                destination = "ghcr.io/nucapstone/data",
                digest      = "sha256:0",
                layout      = Path("oci")
            ),
            id = "token"
        ),
        param(
            [
                "gh", "release", "edit", "2.0.0", "--repo",
                "nucapstone/tidemark", "--draft=false", "--target", "headsha"
            ],
            lambda: GitHubHub(repository="nucapstone/tidemark").publish_release(
                "2.0.0",
                "headsha"
            ),
            id = "gh"
        )
    ]
)
def test_a_failed_command_carries_what_it_printed(
    command     : list[str],
    start       : Callable[[], str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts a command the shell or hub runs keeps its standard error on the
    error it raises.
    """
    monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    fp.register(command, returncode=1, stderr="fatal: refused\n")

    with raises(CalledProcessError) as refused:
        start()

    assert refused.value.stderr == "fatal: refused\n"


@mark.parametrize(
    ("error", "said"),
    [
        param(
            CalledProcessError(1, "gh", output="out\n", stderr="err\n"),
            "Command 'gh' returned non-zero exit status 1.\nout\nerr",
            id = "exit-status"
        ),
        param(
            CalledProcessError(-11, "gh", stderr=""),
            "Command 'gh' died with <Signals.SIGSEGV: 11>.",
            id = "signal"
        ),
        param(ValueError("unreadable"), "unreadable", id="no-command")
    ]
)
def test_described_names_the_status_or_signal_above_both_streams(
    error : Exception,
    said  : str
):
    """
    Asserts a failed command is described by how it ended and what it
    printed, and any other error by its message.
    """
    assert described(error) == said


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


def test_the_milestone_move_matches_githubs_schema():
    """
    Asserts the batched mutation moving issues and pull requests sends only
    the input fields GitHub's schema declares, with each one it requires.
    """
    schema = build_schema(
        (Path(__file__).parent / "fixtures" / "github.graphql").read_text("utf-8")
    )
    mutation = _graphql_move_mutation(
        [
            MilestoneItem(node_id="I_1", number=1),
            MilestoneItem(is_pr=True, node_id="PR_2", number=2)
        ],
        "MI_8"
    )

    assert validate(schema, parse(mutation)) == []
