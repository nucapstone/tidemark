"""
Tests `tidemark.tooling.release.preflight`, covering version alignment,
single-draft checks, checkout cleanliness, OCI snapshot & data checks,
first-class `talk-*.webm` media, fail-closed unrecognized draft assets,
tree-matched `🌊 CI` reuse, `🌊 Pages` `build` job readiness, carry-forward
`journal.json` and open milestone item dispositions, and pre-publish TOCTOU
verification.
"""

from common.release_stubs import StubHub, StubShell, make_snapshot
from datetime             import UTC, datetime
from os      import devnull
from pathlib import Path
from pytest  import MonkeyPatch, mark, param, raises

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.releases import Milestone, Pack, Packed, Tar
from tidemark.sources.storage.store    import Fingerprint
from tidemark.tooling.release.hub       import (
    DefaultShell, DraftAsset, DraftRelease, JobInfo, MilestoneItem, WorkflowRunInfo
)
from tidemark.tooling.release.preflight import (
    UnnamedBump, build_dispositions, bump_issue, classify_draft_assets,
    is_media_asset, run_preflight, tagged_commit, verify_pre_publish
)
from tidemark.tooling.release.state     import Journal, Waiver

NOW  = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
HEAD = "a" * 40
TREE = "b" * 40
bump = MilestoneItem(
    milestone_number = 10,
    number           = 61,
    title            = "Bump the package to `2.1.0`"
)
seen       = DraftRelease(draft=True, html_url="https://ex", tag_name="2.0.0")
pytestmark = mark.reads()


class FakeHub(StubHub):
    """
    Minimal injected hub answering preflight queries.
    """

    def __init__(
        self,
        *,
        artifacts   : dict[int, list[str]] | None     = None,
        ci_runs     : list[WorkflowRunInfo] | None    = None,
        commit_runs : list[WorkflowRunInfo] | None    = None,
        jobs        : dict[int, list[JobInfo]] | None = None,
        milestones  : list[Milestone] | None          = None,
        open_items  : list[MilestoneItem] | None      = None,
        releases    : list[DraftRelease] | None       = None
    ):
        self._artifacts = artifacts or {100: ["github-pages"]}
        self._ci_runs   = ci_runs if ci_runs is not None else [
            WorkflowRunInfo(
                conclusion = "success",
                id         = 200,
                path       = ".github/workflows/ci.yml",
                status     = "completed",
                tree_id    = TREE,
                workflow   = "🌊 CI"
            )
        ]
        self._commit_runs = commit_runs if commit_runs is not None else [
            WorkflowRunInfo(
                conclusion = "success",
                head_sha   = HEAD,
                id         = 101,
                path       = ".github/workflows/draft.yml",
                status     = "completed",
                workflow   = "🌊 Draft"
            ),
            WorkflowRunInfo(
                head_sha = HEAD,
                id       = 100,
                path     = ".github/workflows/pages.yml",
                status   = "in_progress",
                workflow = "🌊 Pages"
            )
        ]
        self._jobs = jobs if jobs is not None else {
            100: [
                JobInfo(
                    conclusion = "success",
                    id         = 1,
                    name       = "🪸 Build",
                    status     = "completed"
                ),
                JobInfo(id=2, name="🚢 Pages", status="in_progress")
            ]
        }
        self._milestones = milestones if milestones is not None else [
            Milestone(description=None, number=10, title="2.0")
        ]
        self._open_items = open_items if open_items is not None else [bump]
        self._releases   = releases if releases is not None else [
            DraftRelease(
                assets   = (DraftAsset(name="talk-2.0.webm", size=100),),
                draft    = True,
                html_url = "https://ex/2.0.0",
                tag_name = "2.0.0"
            )
        ]

    def open_items(self) -> list[MilestoneItem]:
        return self._open_items

    def open_milestones(self) -> list[Milestone]:
        return self._milestones

    def releases_for(self, tag: str) -> list[DraftRelease]:
        return [each for each in self._releases if each.tag_name == tag]

    def run_artifacts(self, run_id: int) -> list[str]:
        return self._artifacts.get(run_id, [])

    def run_jobs(self, run_id: int) -> list[JobInfo]:
        return self._jobs.get(run_id, [])

    def workflow_runs_for_commit(self, head: str) -> list[WorkflowRunInfo]:
        return self._commit_runs

    def workflow_runs_for_tree(
        self,
        workflow_file : str,
        *,
        tree          : str
    ) -> list[WorkflowRunInfo]:
        return self._ci_runs


class FakeShell(StubShell):
    """
    Minimal injected shell answering `git` queries deterministically.
    """

    def __init__(
        self,
        *,
        head   : str = HEAD,
        main   : str = HEAD,
        status : str = "",
        tag    : str = "2.0.0",
        tagged : str = ""
    ):
        self.head   = head
        self.main   = main
        self.status = status
        self.tag    = tag
        self.tagged = tagged

    def git(self, *arguments: str, cwd: Path | None = None) -> str:

        if arguments[:2] == ("rev-parse", "HEAD"):
            return self.head
        if arguments[:2] == ("rev-parse", "origin/main"):
            return self.main
        if arguments[:2] == ("status", "--porcelain"):
            return self.status
        if self.tagged and arguments[:3] == (
            "ls-remote", "origin",
            f"refs/tags/{self.tag}"
        ):
            return f"{self.tagged}\t{arguments[2]}"
        return ""


def test_preflight_additional_branches_and_pre_publish_states(tmp_path: Path):
    """
    Covers adopted assets, waived open items, fallback
    `_pages_build_completed` without named build job, failed CI/Pages
    runs, finished Pages without artifact, and `verify_pre_publish` on
    already-published or duplicate drafts.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    milestone = Milestone(description=None, number=10, title="2.0")

    # Only declared talk media may accompany the notice and site
    draft = DraftRelease(
        assets = (
            DraftAsset(name="gnss.tar.zst", size=10),
            DraftAsset(name="talk-2.0.webm", size=10)
        ),
        draft    = True,
        html_url = "https://ex/2.0.0",
        tag_name = "2.0.0"
    )
    media, unknown = classify_draft_assets(
        draft,
        Licensing.shipped(),
        adopted_assets = ("gnss.tar.zst",)
    )
    assert media == ("talk-2.0.webm",) and unknown == ("gnss.tar.zst",)

    # Waived open milestone item
    items = [MilestoneItem(
        is_pr            = True,
        milestone_number = 10,
        number           = 55,
        title            = "PR"
    )]
    waivers = {"item:55": Waiver(id="item:55", reason="tracked", recorded_at=NOW)}
    disps   = build_dispositions(
        journal    = Journal(),
        milestone  = milestone,
        open_items = items,
        waivers    = waivers
    )
    assert disps[0].status == "waived" and "PR #55" in disps[0].summary

    # Failed CI, failed Pages, and finished Pages without artifact
    layout, snap = make_snapshot(tmp_path)
    for pages_status, pages_conc, artifacts, expected_sub in (
        ("completed", "failure", {}, "failed"),
        ("completed", "success", {}, "holds no github-pages")
    ):
        bad_hub = FakeHub(
            artifacts = artifacts,
            ci_runs   = [
                WorkflowRunInfo(
                    conclusion = "failure",
                    id         = 1,
                    path       = ".github/workflows/ci.yml",
                    status     = "completed",
                    tree_id    = TREE,
                    workflow   = "🌊 CI"
                )
            ],
            commit_runs = [
                WorkflowRunInfo(
                    conclusion = "success",
                    head_sha   = HEAD,
                    id         = 2,
                    path       = ".github/workflows/draft.yml",
                    status     = "completed",
                    workflow   = "🌊 Draft"
                ),
                WorkflowRunInfo(
                    conclusion = pages_conc,
                    head_sha   = HEAD,
                    id         = 3,
                    path       = ".github/workflows/pages.yml",
                    status     = pages_status,
                    workflow   = "🌊 Pages"
                )
            ],
            jobs = {3: []}
        )
        rep = run_preflight(
            checkout   = checkout,
            head       = HEAD,
            hub        = bad_hub,
            journal    = Journal(),
            layout     = layout,
            milestone  = milestone,
            open_items = (),
            shell      = FakeShell(),
            snapshot   = snap,
            successor  = "2.1",
            tree       = TREE
        )
        by_code = {c.code: c for c in rep.conditions}
        assert by_code["ci"].refused
        assert expected_sub in by_code["pages"].found

    # verify_pre_publish on already-published and 0-draft releases
    assert any(
        "already published" in err
        for err in verify_pre_publish(
            checkout = checkout,
            draft    = seen,
            head     = HEAD,
            hub      = FakeHub(
                releases = [DraftRelease(
                    draft    = False,
                    html_url = "https://ex",
                    tag_name = "2.0.0"
                )]
            ),
            manifest_assets = {},
            milestone       = milestone,
            shell           = FakeShell(),
            successor       = "2.1",
            tree            = TREE
        )
    )
    assert any(
        "expected 1 draft" in err
        for err in verify_pre_publish(
            checkout        = checkout,
            draft           = seen,
            head            = HEAD,
            hub             = FakeHub(releases=[]),
            manifest_assets = {},
            milestone       = milestone,
            shell           = FakeShell(),
            successor       = "2.1",
            tree            = TREE
        )
    )


def test_preflight_blocks_version_drift_dirty_tree_unknown_assets_and_open_items(
    tmp_path: Path
):
    """
    Asserts preflight fails closed on a version mismatch, dirty tree,
    missing snapshot, unrecognized draft assets, missing workflows, and
    unresolved journal + open milestone items, and clears dispositions with
    `--defer-open` and `--waive`.
    """
    assert is_media_asset("talk-2.0.webm") and not is_media_asset("random.bin")

    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.1"\n')

    hub = FakeHub(
        ci_runs     = [],
        commit_runs = [],
        releases    = [
            DraftRelease(
                assets   = (DraftAsset(name="rogue.bin", size=5),),
                draft    = True,
                html_url = "https://ex/2.0.0",
                tag_name = "2.0.0"
            )
        ]
    )
    journal = Journal().merged(
        commit   = HEAD,
        failures = (("mise run data:fetch:gauges", "down"),),
        held     = ("coops",),
        now      = NOW
    )
    milestone = Milestone(description=None, number=10, title="2.0")
    items     = [
        MilestoneItem(milestone_number=10, number=42, title="Unfinished task"),
        MilestoneItem(milestone_number=99, number=43, title="Other milestone")
    ]

    report = run_preflight(
        checkout   = checkout,
        head       = HEAD,
        hub        = hub,
        journal    = journal,
        milestone  = milestone,
        open_items = items,
        shell      = FakeShell(status=" M file.py"),
        snapshot   = None,
        successor  = "2.1",
        tree       = TREE
    )
    assert {
        "checkout", "ci", "dispositions", "draft-assets",
        "draft-workflow", "pages", "snapshot", "version"
    } <= {cond.code for cond in report.refused}

    # Settling open item via --defer-open and journal via --waive clears dispositions.
    waivers = {
        entry.id: Waiver(id=entry.id, reason="accepted", recorded_at=NOW)
        for entry in journal.unresolved
    }
    settled = build_dispositions(
        defer_open = True,
        journal    = journal,
        milestone  = milestone,
        open_items = items,
        waivers    = waivers
    )
    assert all(d.status in {"deferred", "waived"} for d in settled)

    # Unrecognized asset cleared by --drop-asset.
    media, unknown = classify_draft_assets(
        hub.releases_for("2.0.0")[0],
        Licensing.shipped(),
        drop_assets = ("rogue.bin",)
    )
    assert (media, unknown) == ((), ())


@mark.parametrize(
    ("title", "version"),
    [
        param(
            "Bump the package to `2.1.0` so each merge refreshes the release draft",
            "2.1",
            id = "as-filed"
        ),
        param("bump the package to 2.0.1.", "2.0.1", id="bare-and-ending-a-sentence")
    ]
)
def test_the_bump_issue_is_found_by_its_title(title: str, version: str):
    """
    Asserts the open issue titled for the release of the next milestone is
    the bump issue.
    """
    named = MilestoneItem(number=61, title=title)

    assert bump_issue(
        [MilestoneItem(number=60, title="Other"), named],
        version
    ) == named


@mark.parametrize(
    ("items", "held"),
    [
        param([], "none", id="nothing-open"),
        param([MilestoneItem(number=1, title="Bump ruff to 2.1.0")], "none", id="tool"),
        param(
            [MilestoneItem(number=1, title="Bump the package to `2.1.01`")],
            "none",
            id = "longer-version"
        ),
        param(
            [MilestoneItem(number=1, title="Bump the package to `12.1.0`")],
            "none",
            id = "other-major"
        ),
        param(
            [MilestoneItem(is_pr=True, number=1, title="Bump the package to `2.1.0`")],
            "none",
            id = "pull-request"
        ),
        param(
            [
                MilestoneItem(number=number, title="Bump the package to `2.1.0`")
                for number in (1, 2)
            ],
            "#1, #2",
            id = "two-issues"
        )
    ]
)
def test_the_bump_issue_is_refused_unless_one_is_titled_for_it(
    held  : str,
    items : list[MilestoneItem]
):
    """
    Asserts no other item stands for the bump issue, and that two such
    issues are refused under the title one takes.
    """
    if held == "none":
        assert bump_issue(items, "2.1") is None
        return

    with raises(UnnamedBump) as refused:
        bump_issue(items, "2.1")

    assert str(refused.value).endswith(
        f'"Bump the package to `2.1.0`", and {held} are'
    )


@mark.parametrize(
    ("open_items", "refused", "carried"),
    [
        param((bump,), [], [], id="bump-issue-in-the-released-milestone"),
        param((), [], [], id="no-bump-issue"),
        param(
            (bump, bump.model_copy(update={"number": 62})),
            ["bump", "dispositions"],
            [f"item:{bump.number}", "item:62"],
            id = "two-bump-issues"
        )
    ]
)
def test_preflight_takes_the_bump_issue_for_no_open_work(
    carried    : list[str],
    open_items : tuple[MilestoneItem, ...],
    refused    : list[str],
    tmp_path   : Path
):
    """
    Asserts the milestone check passes over the one bump issue of the
    milestone being released, and that two are refused and carried as open
    work.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    layout, snap = make_snapshot(tmp_path)

    report = run_preflight(
        checkout   = tmp_path,
        head       = HEAD,
        hub        = FakeHub(),
        journal    = Journal(),
        layout     = layout,
        milestone  = Milestone(description=None, number=10, title="2.0"),
        open_items = open_items,
        shell      = FakeShell(),
        snapshot   = snap,
        successor  = "2.1",
        tree       = TREE
    )

    assert [condition.code for condition in report.refused] == refused
    assert [entry.id for entry in report.dispositions] == carried


def test_preflight_passes_when_pages_build_done_even_while_deploy_runs(tmp_path: Path):
    """
    Asserts preflight passes when `🌊 Pages` `build` job completed with
    `github-pages` artifact (without waiting for `deploy`), tree-matched
    `🌊 CI` passed, `talk-2.0.webm` is recognized as licensed media, and
    `pyproject.toml` holds `2.0.0`.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    layout, snap = make_snapshot(tmp_path)

    report = run_preflight(
        checkout   = checkout,
        head       = HEAD,
        hub        = FakeHub(),
        journal    = Journal(),
        layout     = layout,
        milestone  = Milestone(description=None, number=10, title="2.0"),
        open_items = (bump,),
        shell      = FakeShell(),
        snapshot   = snap,
        successor  = "2.1",
        tree       = TREE
    )
    assert not report.blocked
    assert not report.waiting
    assert report.pages_build_done is True
    assert report.media_assets == ("talk-2.0.webm",)
    assert report.unrecognized_assets == ()
    assert all("ready:" in c.shown for c in report.conditions)


def test_preflight_prefers_passing_ci_and_refuses_completed_non_passing_runs(
    tmp_path: Path
):
    """
    Asserts `run_preflight` prefers an earlier passing `🌊 CI` run
    for `tree` over a newer failing/in-progress run, refuses completed
    non-passing (`skipped`, `neutral`, `cancelled`) `🌊 CI` and `🌊 Draft`
    runs instead of treating them as in progress, and accepts callable
    `packed_records`.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    layout, snap = make_snapshot(tmp_path)
    milestone    = Milestone(description=None, number=10, title="2.0")

    # Passing CI run #10 preferred over newer failing/in-progress run #20.
    prefer_hub = FakeHub(
        ci_runs = [
            WorkflowRunInfo(
                conclusion = "success",
                id         = 10,
                path       = ".github/workflows/ci.yml",
                status     = "completed",
                tree_id    = TREE,
                workflow   = "🌊 CI"
            ),
            WorkflowRunInfo(
                conclusion = None,
                id         = 20,
                path       = ".github/workflows/ci.yml",
                status     = "in_progress",
                tree_id    = TREE,
                workflow   = "🌊 CI"
            )
        ]
    )
    rep_ok = run_preflight(
        checkout       = checkout,
        head           = HEAD,
        hub            = prefer_hub,
        journal        = Journal(),
        layout         = layout,
        milestone      = milestone,
        open_items     = (),
        packed_records = lambda: {Tar(pack=Pack.GNSS): Packed(fingerprints={})},
        packs_dir      = tmp_path / "empty-packs",
        shell          = FakeShell(),
        snapshot       = snap,
        successor      = "2.1",
        tree           = TREE
    )
    by_code = {c.code: c for c in rep_ok.conditions}
    assert not by_code["ci"].refused and not by_code["ci"].waiting
    assert rep_ok.ci_run is not None and rep_ok.ci_run.id == 10
    assert by_code["data"].refused

    # Completed non-passing runs (skipped/neutral/cancelled) are REFUSED, not WAITING.
    for conclusion in ("skipped", "neutral", "cancelled"):
        non_pass_hub = FakeHub(
            ci_runs = [
                WorkflowRunInfo(
                    conclusion = conclusion,
                    id         = 30,
                    path       = ".github/workflows/ci.yml",
                    status     = "completed",
                    tree_id    = TREE,
                    workflow   = "🌊 CI"
                )
            ],
            commit_runs = [
                WorkflowRunInfo(
                    conclusion = conclusion,
                    head_sha   = HEAD,
                    id         = 31,
                    path       = ".github/workflows/draft.yml",
                    status     = "completed",
                    workflow   = "🌊 Draft"
                ),
                WorkflowRunInfo(
                    head_sha = HEAD,
                    id       = 100,
                    path     = ".github/workflows/pages.yml",
                    status   = "in_progress",
                    workflow = "🌊 Pages"
                )
            ]
        )
        rep = run_preflight(
            checkout   = checkout,
            head       = HEAD,
            hub        = non_pass_hub,
            journal    = Journal(),
            layout     = layout,
            milestone  = milestone,
            open_items = (),
            shell      = FakeShell(),
            snapshot   = snap,
            successor  = "2.1",
            tree       = TREE
        )
        conds = {c.code: c for c in rep.conditions}
        assert conds["ci"].refused and not conds["ci"].waiting
        assert conds["draft-workflow"].refused and not conds["draft-workflow"].waiting


def test_preflight_short_circuits_on_published_and_handles_waiting_and_failed_runs(
    tmp_path: Path
):
    """
    Asserts preflight recognizes an already-published release
    for rollover, flags in-progress runs as `WAITING`, and flags
    failed/duplicate/wrong-version states as `REFUSED`.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "9.9.0"\n')
    milestone = Milestone(description=None, number=10, title="2.0")

    pub_hub = FakeHub(
        releases = [
            DraftRelease(draft=False, html_url="https://ex/2.0.0", tag_name="2.0.0")
        ]
    )
    pub_report = run_preflight(
        checkout   = checkout,
        head       = HEAD,
        hub        = pub_hub,
        journal    = Journal(),
        milestone  = milestone,
        open_items = (),
        shell      = FakeShell(),
        successor  = "2.1",
        tree       = TREE
    )
    assert pub_report.published_release is not None and not pub_report.blocked

    # Waiting CI/Draft/Pages + duplicate drafts + mismatched data
    layout, snap = make_snapshot(tmp_path)
    wait_hub     = FakeHub(
        artifacts = {},
        ci_runs   = [
            WorkflowRunInfo(
                id       = 1,
                path     = ".github/workflows/ci.yml",
                status   = "in_progress",
                tree_id  = TREE,
                workflow = "🌊 CI"
            )
        ],
        commit_runs = [
            WorkflowRunInfo(
                head_sha = HEAD,
                id       = 2,
                path     = ".github/workflows/draft.yml",
                status   = "in_progress",
                workflow = "🌊 Draft"
            ),
            WorkflowRunInfo(
                head_sha = HEAD,
                id       = 3,
                path     = ".github/workflows/pages.yml",
                status   = "in_progress",
                workflow = "🌊 Pages"
            )
        ],
        jobs     = {3: [JobInfo(id=9, name="🪸 Build", status="in_progress")]},
        releases = [
            DraftRelease(draft=True, html_url="https://ex/a", tag_name="2.0.0"),
            DraftRelease(draft=True, html_url="https://ex/b", tag_name="2.0.0")
        ]
    )
    wait_report = run_preflight(
        checkout       = checkout,
        head           = HEAD,
        hub            = wait_hub,
        journal        = Journal(),
        layout         = layout,
        milestone      = milestone,
        open_items     = (),
        packed_records = {Tar(pack=Pack.GNSS): Packed(fingerprints={})},
        packs_dir      = tmp_path / "empty-packs",
        shell          = FakeShell(head="0" * 40),
        snapshot       = snap,
        successor      = "2.1",
        tree           = TREE
    )
    assert {c.code for c in wait_report.waiting} == {"ci", "draft-workflow", "pages"}
    assert {
        "checkout", "data", "draft", "version"
    } <= {c.code for c in wait_report.refused}


def test_verify_pre_publish_checks_version_milestone_draft_assets_and_head(
    tmp_path: Path
):
    """
    Asserts `verify_pre_publish` passes when every invariant matches and
    catches version mismatch, milestone change, missing digest, and head
    drift.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    digest    = Fingerprint.digest(checkout / "pyproject.toml")
    milestone = Milestone(description=None, number=10, title="2.0")

    ok_hub = FakeHub(
        releases = [
            DraftRelease(
                assets = (DraftAsset(
                    digest = f"sha256:{digest}",
                    name   = "site.tar",
                    size   = 10
                ),),
                draft    = True,
                html_url = "https://ex/2.0.0",
                tag_name = "2.0.0"
            )
        ]
    )
    assert verify_pre_publish(
        checkout        = checkout,
        draft           = seen,
        head            = HEAD,
        hub             = ok_hub,
        manifest_assets = {"site.tar": digest},
        milestone       = milestone,
        shell           = FakeShell(),
        successor       = "2.1",
        tree            = TREE
    ) == []

    # Catch drift + missing asset + version mismatch + milestone shift + CI/Draft
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.1"\n')
    bad_hub = FakeHub(
        ci_runs     = [],
        commit_runs = [],
        milestones  = [Milestone(description=None, number=11, title="2.1")],
        releases    = [
            DraftRelease(
                assets   = (),
                draft    = True,
                html_url = "https://ex/2.0.0",
                tag_name = "2.0.0"
            )
        ]
    )
    errors = verify_pre_publish(
        checkout        = checkout,
        draft           = seen,
        head            = HEAD,
        hub             = bad_hub,
        manifest_assets = {"site.tar": digest},
        milestone       = milestone,
        shell           = FakeShell(main="9" * 40),
        successor       = "2.1",
        tree            = TREE
    )
    assert len(errors) == 6
    assert any("drifted" in err for err in errors)
    assert any("🌊 CI has not passed" in err for err in errors)
    assert any("🌊 Draft has not passed" in err for err in errors)


@mark.parametrize(
    ("open_items", "tagged", "refusals"),
    [
        param([bump], "", [], id="bump-open-and-untagged"),
        param([bump], HEAD, [], id="tag-on-the-checked-commit"),
        param([], "", [], id="no-bump-issue-yet"),
        param(
            [bump, bump.model_copy(update={"number": 62})],
            "",
            [
                "the version bump takes one issue titled "
                '"Bump the package to `2.1.0`", and #61, #62 are'
            ],
            id = "two-bump-issues"
        ),
        param(
            [bump],
            "9" * 40,
            [f"tag 2.0.0 is on {'9' * 40}, not {HEAD}"],
            id = "tag-on-another-commit"
        )
    ]
)
def test_the_last_check_before_publishing_reads_the_bump_issue_and_the_tag(
    open_items : list[MilestoneItem],
    refusals   : list[str],
    tagged     : str,
    tmp_path   : Path
):
    """
    Asserts `verify_pre_publish` refuses a release with two bump issues
    or whose tag names a commit other than the checked one, and passes one
    whose bump issue is filed after publishing.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    assert verify_pre_publish(
        checkout        = tmp_path,
        draft           = seen,
        head            = HEAD,
        hub             = FakeHub(open_items=open_items),
        manifest_assets = {},
        milestone       = Milestone(description=None, number=10, title="2.0"),
        shell           = FakeShell(tagged=tagged),
        successor       = "2.1",
        tree            = TREE
    ) == [*refusals, "draft 2.0.0 holds unexpected assets: talk-2.0.webm"]


taken = mark.parametrize(
    ("released", "tagged", "held"),
    [
        param("2.1.0", "", "a release", id="release"),
        param("2.2.0", HEAD, "a tag", id="tag"),
        param("2.1.0", HEAD, "a release and a tag", id="both")
    ]
)


@taken
def test_preflight_refuses_a_next_version_already_taken(
    held     : str,
    released : str,
    tagged   : str,
    tmp_path : Path
):
    """
    Asserts preflight refuses a `--next` whose version already has a release
    or a tag, naming which.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    layout, snap = make_snapshot(tmp_path)

    report = run_preflight(
        checkout = tmp_path,
        head     = HEAD,
        hub      = FakeHub(
            releases = [
                *FakeHub().releases_for("2.0.0"),
                seen.model_copy(update={"tag_name": released})
            ]
        ),
        journal    = Journal(),
        layout     = layout,
        milestone  = Milestone(description=None, number=10, title="2.0"),
        open_items = (),
        shell      = FakeShell(tag="2.1.0", tagged=tagged),
        snapshot   = snap,
        successor  = "2.1",
        tree       = TREE
    )

    assert [
        (condition.code, condition.found)
        for condition in report.refused
    ] == [("next", f"--next 2.1 already has {held}")]


@mark.parametrize(
    ("open_items", "found"),
    [
        param([bump], "#61 takes the version bump after publishing", id="open"),
        param(
            [],
            "no open issue takes the version bump, so publishing files one unless "
            "milestone 2.1 holds it closed",
            id = "none-open"
        )
    ]
)
def test_preflight_names_the_issue_the_version_bump_takes(
    found      : str,
    open_items : list[MilestoneItem],
    tmp_path   : Path
):
    """
    Asserts preflight names the open bump issue, and where none is open says
    publishing files one unless the next milestone holds it closed.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    layout, snap = make_snapshot(tmp_path)

    report = run_preflight(
        checkout   = tmp_path,
        head       = HEAD,
        hub        = FakeHub(open_items=open_items),
        journal    = Journal(),
        layout     = layout,
        milestone  = Milestone(description=None, number=10, title="2.0"),
        open_items = open_items,
        shell      = FakeShell(),
        snapshot   = snap,
        successor  = "2.1",
        tree       = TREE
    )

    assert [
        condition.found
        for condition in report.conditions
        if condition.code == "bump"
    ] == [found]


@taken
def test_the_last_check_before_publishing_refuses_a_taken_next_version(
    held     : str,
    released : str,
    tagged   : str,
    tmp_path : Path
):
    """
    Asserts `verify_pre_publish` refuses a `--next` whose version took a
    release or a tag after preflight.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')

    errors = verify_pre_publish(
        checkout = tmp_path,
        draft    = seen,
        head     = HEAD,
        hub      = FakeHub(releases=[seen.model_copy(update={"tag_name": released})]),
        manifest_assets = {},
        milestone       = Milestone(description=None, number=10, title="2.0"),
        shell           = FakeShell(tag="2.1.0", tagged=tagged),
        successor       = "2.1",
        tree            = TREE
    )

    assert f"--next 2.1 already has {held}" in errors


@mark.parametrize(
    ("tag", "there"),
    [
        param("2.0.0", True, id="lightweight"),
        param("2.0.1", True, id="annotated"),
        param("2.0.2", False, id="missing")
    ]
)
def test_a_tag_is_read_as_the_commit_it_names_on_origin(
    monkeypatch : MonkeyPatch,
    tag         : str,
    there       : bool,
    tmp_path    : Path
):
    """
    Asserts `tagged_commit` reads the commit under a lightweight or
    annotated tag on `origin`, and nothing for a tag not there.
    """
    for variable, value in (
        ("GIT_AUTHOR_EMAIL", "release@example.invalid"),
        ("GIT_AUTHOR_NAME", "Release"),
        ("GIT_COMMITTER_EMAIL", "release@example.invalid"),
        ("GIT_COMMITTER_NAME", "Release"),
        ("GIT_CONFIG_GLOBAL", devnull),
        ("GIT_CONFIG_SYSTEM", devnull)
    ):
        monkeypatch.setenv(variable, value)
    shell            = DefaultShell()
    origin, checkout = tmp_path / "origin", tmp_path / "checkout"
    for repository in (origin, checkout):
        shell.git("init", "--quiet", str(repository))
    for arguments in (
        ("commit", "--quiet", "--allow-empty", "--message", "release"),
        ("tag", "2.0.0"),
        ("tag", "--annotate", "--message", "release", "2.0.1")
    ):
        shell.git(*arguments, cwd=origin)
    shell.git("remote", "add", "origin", str(origin), cwd=checkout)

    commit = shell.git("rev-parse", "HEAD", cwd=origin)
    assert tagged_commit(checkout, shell, tag) == (commit if there else None)
