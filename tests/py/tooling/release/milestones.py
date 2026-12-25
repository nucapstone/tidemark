"""
Tests `tidemark.tooling.release.milestones`, covering `Tidings` &
`Description` drafting and linting, successor validation, static
`releases.json` updates, and idempotent post-publish rollover with batched
GraphQL moves and version bumps.
"""

from collections.abc      import Mapping, Sequence
from common.release_stubs import StubHub, StubShell, stand_in_uv_version
from functools            import partial
from json                 import loads
from packaging.version    import Version
from pathlib              import Path
from pytest               import MonkeyPatch, mark, param, raises
from subprocess           import CalledProcessError, CompletedProcess

from tidemark.sources.storage.releases import Milestone
from tidemark.tooling.release.hub      import MilestoneItem
from tidemark.tooling.release.milestones import (
    Description, RELEASES_JSON, Tidings,
    next_milestone_title, rollover_milestones, update_releases_manifest
)
from tidemark.tooling.release.preflight import UnnamedBump
from tidemark.tooling.release.state     import RolloverState

pytestmark = mark.reads("pyproject.toml")
bump       = MilestoneItem(
    node_id = "I_61",
    number  = 61,
    title   = "Bump the package to `2.1.0`"
)


class BumpShell(StubShell):
    """
    Injected shell simulating `uv version` and branch-based git commit/push
    for rollover.
    """

    def __init__(
        self,
        checkout        : Path,
        *,
        ahead           : str        = "",
        branch_releases : str        = "[]",
        branch_toml     : str        = "",
        main_releases   : str        = "[]",
        remote_branch   : str        = "",
        remote_main     : str        = "0" * 40,
        remote_toml     : str | None = None
    ):
        self.checkout        = checkout
        self.ahead           = ahead
        self.branch_releases = branch_releases
        self.branch_toml     = branch_toml
        self.main_releases   = main_releases
        self.remote_branch   = remote_branch
        self.remote_main     = remote_main
        self.remote_toml     = remote_toml
        self.git_calls : list[tuple[str, ...]] = []
        self.run_calls : list[tuple[str, ...]] = []
        self.dirty = True

    def git(self, *arguments: str, cwd: Path | None = None) -> str:
        self.git_calls.append(arguments)
        if arguments[:2] == ("show", "origin/main:pyproject.toml"):
            if self.remote_toml is None:
                raise CalledProcessError(128, ["git", *arguments])
            return self.remote_toml
        if arguments[0] == "show" and arguments[1].startswith("origin/main:"):
            return self.main_releases
        if arguments[:2] == ("show", "FETCH_HEAD:pyproject.toml"):
            return self.branch_toml
        if arguments[:2] == ("ls-remote", "--heads"):
            return self.remote_branch
        if arguments[0] == "show" and arguments[1].startswith("FETCH_HEAD:"):
            return self.branch_releases
        if arguments[0] == "merge-base":
            return arguments[1]
        if arguments[0] == "rev-list" or arguments == ("rev-parse", "FETCH_HEAD"):
            return self.ahead
        if arguments[:2] == ("status", "--porcelain"):
            return " M pyproject.toml\n" if self.dirty else ""
        if arguments[:2] == ("rev-parse", "origin/main"):
            return self.remote_main
        if arguments[:2] == ("rev-parse", "HEAD"):
            return "c" * 40
        if arguments[0] == "commit":
            self.dirty = False
        return ""

    def run(
        self,
        argv  : Sequence[str],
        *,
        check : bool        = False,
        cwd   : Path | None = None,
        env   : Mapping[str, str] | None = None
    ) -> CompletedProcess[str]:
        self.run_calls.append(tuple(argv))
        stand_in_uv_version(argv, checkout=self.checkout)
        return CompletedProcess(list(argv), 0, "", "")


class RolloverHub(StubHub):
    """
    Injected hub tracking milestone creation, GraphQL moves, closes, and
    bump pull requests.
    """

    def __init__(
        self,
        *,
        closed_items : list[MilestoneItem] | None = None,
        milestones   : list[Milestone] | None     = None,
        open_items   : list[MilestoneItem] | None = None,
        open_prs     : dict[str, str] | None      = None
    ):
        self._closed_items                 = list(closed_items or [])
        self.asked : list[str]             = []
        self.filed : list[tuple[str, str]] = []
        self._milestones         = list(milestones or [])
        self._open_items         = [bump] if open_items is None else list(open_items)
        self._open_prs           = dict(open_prs or {})
        self.bodies  : list[str] = []
        self.created : list[tuple[str, str]]           = []
        self.moved   : list[tuple[list[int], int]]     = []
        self.closed  : list[tuple[int, str]]           = []
        self.prs     : list[tuple[str, str, str, str]] = []

    def close_milestone(self, number: int, *, description: str):
        self.closed.append((number, description))

    def create_issue(
        self,
        *,
        body      : str,
        milestone : str,
        title     : str,
        labels    : Sequence[str] = ()
    ) -> int:
        self.asked.append(body)
        self.filed.append((milestone, title))
        self._open_items.append(MilestoneItem(number=101, title=title))
        return 101

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        self.created.append((title, description))
        created = Milestone(description=description, number=21, title=title)
        self._milestones.append(created)
        return created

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
        url = f"https://example.invalid/pull/{head}"
        self.bodies.append(body)
        self.prs.append((base, head, title, milestone))
        self._open_prs[head] = url
        return url

    def find_open_pull_request(self, *, head: str) -> str | None:
        return self._open_prs.get(head)

    def merged_milestone_items(self, milestone_number: int) -> list[MilestoneItem]:
        return self._closed_items

    def move_items_to_milestone(
        self,
        items             : Sequence[MilestoneItem],
        milestone_node_id : str,
        milestone_number  : int
    ) -> list[int]:
        nums = [item.number for item in items]
        self.moved.append((nums, milestone_number))
        return nums

    def open_items(self) -> list[MilestoneItem]:
        return self._open_items

    def open_milestones(self) -> list[Milestone]:
        return self._milestones


@mark.parametrize(
    ("closed", "listed", "asked"),
    [
        param([], [bump], [], id="open-bump-issue"),
        param([bump], [], [], id="closed-by-a-hand-merge"),
        param(
            [],
            [],
            [
                "`main` already declares `2.1.0`, so record `2.0.0` in "
                f"`{RELEASES_JSON}` for the site."
            ],
            id = "no-bump-issue"
        )
    ]
)
def test_a_bumped_main_that_lacks_the_release_takes_its_entry(
    asked    : list[str],
    closed   : list[MilestoneItem],
    listed   : list[MilestoneItem],
    tmp_path : Path
):
    """
    Asserts a `main` already declaring the next version is still proposed
    the published release's `releases.json` entry, under a body naming no
    bump, through the bump issue open or closed by a hand merge, or one
    filed for the record alone.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.1.0"\n')
    hub = RolloverHub(closed_items=closed, open_items=listed)

    rollover_milestones(
        checkout     = tmp_path,
        closing_text = "Closing 2.0",
        hub          = hub,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        rollover     = RolloverState(),
        shell        = BumpShell(
            tmp_path,
            remote_toml = '[project]\nversion = "2.1.0"\n'
        ),
        successor   = "2.1",
        total_bytes = 4096
    )

    assert f"Adds `2.0.0` to `{RELEASES_JSON}`" in hub.bodies[0]
    assert "Bumps the package" not in hub.bodies[0]
    assert "pyproject.toml" not in hub.bodies[0]
    assert hub.asked == asked


@mark.parametrize(
    ("declared", "owed"),
    [
        param(
            "2.1.0",
            f". `main` already declares `2.1.0`, but its `{RELEASES_JSON}` lacks "
            "`2.0.0`, which a pull request closing that issue records",
            id = "bumped-main"
        ),
        param("2.0.0", "", id="unbumped-main")
    ]
)
def test_several_bump_issues_refuse_and_say_what_is_owed(
    declared : str,
    owed     : str,
    tmp_path : Path
):
    """
    Asserts a rollover finding two issues titled for the next version writes
    no pull request, closes no milestone, and says why one issue is still
    needed where `main` already declares that version.
    """
    hub = RolloverHub(
        open_items = [bump, MilestoneItem(number=62, title=bump.title)]
    )

    with raises(UnnamedBump) as refused:
        rollover_milestones(
            checkout     = tmp_path,
            closing_text = "c",
            hub          = hub,
            opening_text = "o",
            pages_run_id = 10,
            published_at = "2026-12-20T06:00:00Z",
            released     = Milestone(description=None, number=10, title="2.0"),
            rollover     = RolloverState(),
            shell        = BumpShell(
                tmp_path,
                remote_toml = f'[project]\nversion = "{declared}"\n'
            ),
            successor   = "2.1",
            total_bytes = 100
        )

    assert str(refused.value) == (
        'the version bump takes one issue titled "Bump the package to `2.1.0`", '
        f"and #61, #62 are{owed}"
    )
    assert (hub.closed, hub.prs) == ([], [])


def test_a_closed_bump_issue_is_not_filed_again(tmp_path: Path):
    """
    Asserts the bump issue closed in the next milestone numbers the branch,
    with no second issue filed.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    hub = RolloverHub(closed_items=[bump], open_items=[])

    state = rollover_milestones(
        checkout     = tmp_path,
        closing_text = "Closing 2.0",
        hub          = hub,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        rollover     = RolloverState(),
        shell        = BumpShell(tmp_path),
        successor    = "2.1",
        total_bytes  = 4096
    )

    assert hub.filed == []
    assert state.bumped_branch == "61/version-bump"


@mark.parametrize(
    ("ahead", "base"),
    [
        param("", "origin/main", id="holds-none"),
        param("d" * 40, "FETCH_HEAD", id="holds-commits-main-lacks")
    ]
)
def test_rollover_commits_the_bump_on_what_the_branch_holds(
    ahead    : str,
    base     : str,
    tmp_path : Path
):
    """
    Asserts a bump branch `origin` holds without the new version takes
    the bump commit on a detached head, from `main` where it holds nothing
    further, as `gh issue develop` leaves it, and from its own head
    otherwise.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')
    shell = BumpShell(
        tmp_path,
        ahead         = ahead,
        branch_toml   = '[project]\nversion = "2.0.0"\n',
        remote_branch = f"{'d' * 40}\trefs/heads/61/version-bump"
    )

    state = rollover_milestones(
        checkout     = tmp_path,
        closing_text = "c",
        hub          = RolloverHub(),
        opening_text = "o",
        pages_run_id = 10,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        rollover     = RolloverState(),
        shell        = shell,
        successor    = "2.1",
        total_bytes  = 100
    )

    assert state.bumped_commit == "c" * 40
    assert ("checkout", "--detach", base) in shell.git_calls
    assert [args[0] for args in shell.git_calls if args[0] in {"commit", "push"}] == [
        "commit", "push"
    ]


def test_description_edge_cases_and_reusing_existing_successor_milestone(
    tmp_path: Path
):
    """
    Covers Description with no Tidings heading, freshly drafted over-bounds
    review remedy, valid non-drafted description, and rollover reusing an
    already-open successor milestone with clean git tree.
    """
    note = tmp_path / "note.md"
    note.write_text("Plain summary without heading.\n", encoding="utf-8")
    plain = Description(
        linted = True,
        path   = note,
        text   = note.read_text(),
        told   = 0
    )
    assert plain.themes == 0
    assert plain.wrong == ""
    assert plain.condition.standing == "ready"

    drafted_over = Description(
        linted = True,
        path   = note,
        text   = "Intro\n\n### 🌊 Tidings\n\n" + "\n".join(
            f"- item {i}" for i in range(7)
        ),
        told = None
    )
    assert drafted_over.condition.standing == "review"
    assert "Merge its bullets" in drafted_over.condition.remedy

    # Reuse already-open successor milestone and clean git checkout
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.1.0"\n')
    existing_next = Milestone(description="already", number=30, title="2.1")
    hub           = RolloverHub(milestones=[existing_next])
    shell         = BumpShell(checkout)
    shell.dirty   = False

    state = rollover_milestones(
        checkout     = checkout,
        closing_text = "Closing",
        hub          = hub,
        opening_text = "Opening",
        pages_run_id = 12,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        rollover     = RolloverState(),
        shell        = shell,
        successor    = "2.1",
        total_bytes  = 100
    )
    assert state.next_milestone_number == 30
    assert hub.created == []
    assert state.bumped_version == "2.1.0"


def test_rollover_bump_pr_idempotency_across_remote_retry_states(tmp_path: Path):
    """
    Asserts branch-based bump rollover handles already-bumped `origin/main`,
    an existing open bump PR, an already-pushed remote bump branch, and
    empty/corrupt remote TOML.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.1.0"\n')
    released      = Milestone(description=None, number=10, title="2.0")
    base_rollover = RolloverState(
        milestone_closed      = True,
        moved_items           = (50,),
        next_milestone        = "2.1",
        next_milestone_number = 21,
        pages_run_id          = 10
    )

    # origin/main already declares 2.1.0 and records 2.0.0 -> no branch or PR.
    main_shell = BumpShell(
        checkout,
        main_releases = '[{"tag": "2.0.0"}]',
        remote_main   = "e" * 40,
        remote_toml   = '[project]\nversion = "2.1.0"\n'
    )
    main_hub   = RolloverHub()
    main_state = rollover_milestones(
        checkout     = checkout,
        closing_text = "c",
        hub          = main_hub,
        opening_text = "o",
        pages_run_id = 10,
        published_at = "2026-12-20T06:00:00Z",
        released     = released,
        rollover     = base_rollover,
        shell        = main_shell,
        successor    = "2.1",
        total_bytes  = 100
    )
    assert main_state.bumped_version == "2.1.0"
    assert main_state.bumped_commit == "e" * 40
    assert main_state.bumped_pr_url is None and main_hub.prs == []

    # Existing open bump PR -> record URL without pushing or creating a second PR.
    pr_hub = RolloverHub(
        open_prs = {"61/version-bump": "https://ex/pull/709"}
    )
    pr_shell = BumpShell(
        checkout,
        ahead           = "f" * 40,
        branch_releases = '[{"tag": "2.0.0"}]',
        branch_toml     = '[project]\nversion = "2.1.0"\n',
        remote_branch   = f"{'f' * 40}\trefs/heads/61/version-bump",
        remote_toml     = "not valid toml [[["
    )
    pr_state = rollover_milestones(
        checkout     = checkout,
        closing_text = "c",
        hub          = pr_hub,
        opening_text = "o",
        pages_run_id = 10,
        published_at = "2026-12-20T06:00:00Z",
        released     = released,
        rollover     = base_rollover,
        shell        = pr_shell,
        successor    = "2.1",
        total_bytes  = 100
    )
    assert pr_state.bumped_pr_url == "https://ex/pull/709"
    assert pr_state.bumped_commit == "f" * 40
    assert pr_hub.prs == []

    # Remote branch already pushed (no PR yet) -> open PR without committing/pushing.
    pushed_hub   = RolloverHub()
    pushed_shell = BumpShell(
        checkout,
        ahead           = "d" * 40,
        branch_releases = '[{"tag": "2.0.0"}]',
        branch_toml     = '[project]\nversion = "2.1.0"\n',
        remote_branch   = f"{'d' * 40}\trefs/heads/61/version-bump",
        remote_toml     = ""
    )
    pushed_state = rollover_milestones(
        checkout     = checkout,
        closing_text = "c",
        hub          = pushed_hub,
        opening_text = "o",
        pages_run_id = 10,
        published_at = "2026-12-20T06:00:00Z",
        released     = released,
        rollover     = base_rollover,
        shell        = pushed_shell,
        successor    = "2.1",
        total_bytes  = 100
    )
    assert pushed_state.bumped_commit == "d" * 40
    assert [pr[3] for pr in pushed_hub.prs] == ["2.1"]
    assert not any(args[0] == "push" for args in pushed_shell.git_calls)


@mark.parametrize("failing", ["create_pull_request", "close_milestone"])
def test_a_rerun_without_saved_progress_files_one_issue_and_one_pull_request(
    failing     : str,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rollover rerun with no record of its earlier writes finds the
    issue and the pull request already made rather than making a second.
    """
    (tmp_path / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')

    def _refused(*_args: object, **_fields: object) -> str:
        """
        Fails as `gh` does.
        """
        raise CalledProcessError(1, "gh")

    hub    = RolloverHub(open_items=[])
    rolled = partial(
        rollover_milestones,
        checkout     = tmp_path,
        closing_text = "Closing 2.0",
        hub          = hub,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        rollover     = RolloverState(),
        shell        = BumpShell(tmp_path),
        successor    = "2.1",
        total_bytes  = 4096
    )
    with monkeypatch.context() as patched:
        patched.setattr(hub, failing, _refused)
        with raises(CalledProcessError):
            rolled()
    rolled()
    rolled()

    assert hub.filed == [
        ("2.1", "Bump the package to `2.1.0` so each merge refreshes the release draft")
    ]
    assert [head for _, head, _, _ in hub.prs] == ["101/version-bump"]
    assert ["move it to `2.1.0`" in body for body in hub.asked] == [True]


def test_rollover_keeps_the_milestone_open_until_the_bump_lands(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts a rollover whose bump pull request fails leaves the released
    milestone open, and that a retry from the recorded progress closes it.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')

    def _refused(**_fields: object) -> str:
        """
        Fails as `gh pr create` does.
        """
        raise CalledProcessError(1, "gh")

    hub = RolloverHub()
    snapshots: list[RolloverState] = []
    rolled = partial(
        rollover_milestones,
        checkout     = checkout,
        closing_text = "Closing 2.0",
        hub          = hub,
        on_step      = snapshots.append,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = Milestone(description=None, number=10, title="2.0"),
        shell        = BumpShell(checkout),
        successor    = "2.1",
        total_bytes  = 4096
    )
    with monkeypatch.context() as patched:
        patched.setattr(hub, "create_pull_request", _refused)
        with raises(CalledProcessError):
            rolled(rollover=RolloverState())
    assert hub.closed == []

    assert rolled(rollover=snapshots[-1]).milestone_closed
    assert len(hub.closed) == 1


def test_rollover_milestones_is_idempotent_across_retries(tmp_path: Path):
    """
    Asserts `rollover_milestones` opens the next milestone, moves open
    issues and PRs via GraphQL, closes the released milestone, records
    `pages_run_id`, updates `releases.json`, bumps `main` to `2.1.0`, and
    performs zero duplicate API calls or pushes when retried.
    """
    checkout = tmp_path / "repo"
    checkout.mkdir()
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.0.0"\n')

    released = Milestone(description=None, number=10, title="2.0")
    items    = [
        MilestoneItem(milestone_number=10, node_id="I_50", number=50),
        MilestoneItem(
            is_pr            = True,
            milestone_number = None,
            node_id          = "PR_51",
            number           = 51
        ),
        bump
    ]
    hub   = RolloverHub(open_items=items)
    shell = BumpShell(checkout)

    snapshots: list[RolloverState] = []
    first = rollover_milestones(
        checkout     = checkout,
        closing_text = "Closing 2.0",
        hub          = hub,
        on_step      = snapshots.append,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = released,
        rollover     = RolloverState(),
        shell        = shell,
        successor    = "2.1",
        total_bytes  = 4096
    )
    assert first.pages_run_id == 321
    assert first.next_milestone == "2.1"
    assert first.next_milestone_number == 21
    assert first.moved_items == (50, 51, 61)
    assert hub.prs == [
        ("main", "61/version-bump", "[61] Bump the package to `2.1.0`", "2.1")
    ]
    assert hub.bodies[0].endswith("### 🪢 Related Issues\n\n- Closes #61\n")
    assert first.milestone_closed is True
    assert first.bumped_version == "2.1.0"
    assert first.bumped_branch == "61/version-bump"
    assert first.bumped_commit == "c" * 40
    assert first.bumped_pr_url == "https://example.invalid/pull/61/version-bump"
    assert len(snapshots) == 5
    assert (checkout / RELEASES_JSON).is_file()
    assert not any("HEAD:main" in args for args in shell.git_calls)
    assert any(
        "HEAD:refs/heads/61/version-bump" in args for args in shell.git_calls
    )
    assert len(hub.prs) == 1
    assert (
        "add", "--", "pyproject.toml", "uv.lock",
        str(RELEASES_JSON)
    ) in shell.git_calls
    assert "Bumps the package to `2.1.0`" in hub.bodies[0]
    assert f"Adds `2.0.0` to `{RELEASES_JSON}`" in hub.bodies[0]

    # Retrying with recorded RolloverState executes zero duplicate writes.
    second = rollover_milestones(
        checkout     = checkout,
        closing_text = "Closing 2.0",
        hub          = hub,
        opening_text = "Opening 2.1",
        pages_run_id = 321,
        published_at = "2026-12-20T06:00:00Z",
        released     = released,
        rollover     = first,
        shell        = shell,
        successor    = "2.1",
        total_bytes  = 4096
    )
    assert second == first
    assert len(hub.created) == 1
    assert len(hub.moved) == 1
    assert len(hub.closed) == 1
    assert len(hub.prs) == 1
    assert len(shell.run_calls) == 1


def test_successor_validation_and_releases_manifest(tmp_path: Path):
    """
    Asserts successor validation rejects bad or non-increasing versions and
    `update_releases_manifest` sorts newest-first idempotently.
    """
    released = Milestone(description=None, number=10, title="2.0")
    assert next_milestone_title(released, None) == "2.1"
    assert next_milestone_title(released, Version("2.0.1")) == "2.0.1"
    assert next_milestone_title(released, Version("3.0.0")) == "3.0"

    with raises(ValueError, match="major.minor"):
        next_milestone_title(released, Version("2.1.0a1"))
    with raises(ValueError, match="later than"):
        next_milestone_title(released, Version("2.0"))

    path = update_releases_manifest(
        checkout    = tmp_path,
        published   = "2026-12-04T05:53:56Z",
        tag         = "1.5.0",
        total_bytes = 100
    )
    update_releases_manifest(
        checkout    = tmp_path,
        published   = "2026-12-20T06:00:00Z",
        tag         = "2.0.0",
        total_bytes = 200
    )
    entries = loads(path.read_text(encoding="utf-8"))
    assert [e["tag"] for e in entries] == ["2.0.0", "1.5.0"]


def test_tidings_and_description_drafting_and_bounds(tmp_path: Path):
    """
    Asserts `Tidings` filters untold categories, drafts clean Markdown, and
    `Description` validates `drafts:lint` and bullet bounds.
    """
    release_yml = tmp_path / "release.yml"
    release_yml.write_text(
        "changelog:\n"
        "  categories:\n"
        "    - title: '⛵ Tooling'\n"
        "      labels: ['tooling']\n"
        "    - title: '🌊 Features'\n"
        "      labels: ['feature']\n",
        encoding = "utf-8"
    )
    tidings = Tidings.read(release_yml)
    items   = [
        MilestoneItem(labels=("tooling",), number=1, title="[1] Internal script"),
        MilestoneItem(labels=("feature",), number=2, title="[2] Add coastal gauge")
    ]
    assert [i.number for i in tidings.told(items)] == [2]

    text = tidings.written(items, "2.0")
    assert "### 🌊 Tidings" in text and "- Add coastal gauge" in text

    note_path = tmp_path / "closing.md"
    assert Description.drafted(note_path, text) is True
    assert Description.drafted(note_path, "ignored") is False

    drafted = Description.read(note_path, None)
    assert drafted.themes == 1
    assert drafted.condition.standing == "review"
    assert "  The 2.0 release" in drafted.indented

    too_many = Description(
        linted = True,
        path   = note_path,
        text   = "Intro\n\n### 🌊 Tidings\n\n" + "\n".join(
            f"- item {i}" for i in range(7)
        ),
        told = 7
    )
    assert too_many.over and "more than the 6" in too_many.wrong

    too_few = Description(
        linted = True,
        path   = note_path,
        text   = "Intro\n\n### 🌊 Tidings\n\n- one\n",
        told   = 6
    )
    assert "fewer than the 5" in too_few.wrong

    missing = Description.read(tmp_path / "missing.md", 1)
    assert not missing.linted and missing.text == ""
