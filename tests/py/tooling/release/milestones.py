"""
Tests `tidemark.tooling.release.milestones`, covering `Tidings` &
`Description` drafting and linting, successor validation, static
`releases.json` updates, and idempotent post-publish rollover with batched
GraphQL moves and next `.dev0` bumping.
"""

from collections.abc      import Mapping, Sequence
from common.release_stubs import StubHub, StubShell
from json                 import loads
from packaging.version    import Version
from pathlib              import Path
from pytest               import raises
from subprocess           import CompletedProcess

from tidemark.sources.storage.releases import Milestone
from tidemark.tooling.release.hub      import MilestoneItem
from tidemark.tooling.release.milestones import (
    Description, RELEASES_JSON, Tidings, next_dev_version,
    next_milestone_title, rollover_milestones, update_releases_manifest
)
from tidemark.tooling.release.state      import RolloverState


class BumpShell(StubShell):
    """
    Injected shell simulating `uv version` and git commit/push for rollover.
    """

    def __init__(self, checkout: Path):
        self.checkout = checkout
        self.git_calls : list[tuple[str, ...]] = []
        self.run_calls : list[tuple[str, ...]] = []
        self.dirty = True

    def git(self, *arguments: str, cwd: Path | None = None) -> str:
        self.git_calls.append(arguments)
        if arguments[:2] == ("status", "--porcelain"):
            return " M pyproject.toml\n" if self.dirty else ""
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
        if list(argv[:2]) == ["uv", "version"]:
            (self.checkout / "pyproject.toml").write_text(
                f'[project]\nversion = "{argv[2]}"\n',
                encoding = "utf-8"
            )
        return CompletedProcess(list(argv), 0, "", "")


class RolloverHub(StubHub):
    """
    Injected hub tracking milestone creation, GraphQL moves, and closes.
    """

    def __init__(
        self,
        *,
        milestones : list[Milestone] | None     = None,
        open_items : list[MilestoneItem] | None = None
    ):
        self._milestones = list(milestones or [])
        self._open_items = list(open_items or [])
        self.created : list[tuple[str, str]]       = []
        self.moved   : list[tuple[list[int], int]] = []
        self.closed  : list[tuple[int, str]]       = []

    def close_milestone(self, number: int, *, description: str):
        self.closed.append((number, description))

    def create_milestone(self, title: str, *, description: str) -> Milestone:
        self.created.append((title, description))
        created = Milestone(description=description, number=21, title=title)
        self._milestones.append(created)
        return created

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
    (checkout / "pyproject.toml").write_text('[project]\nversion = "2.1.0.dev0"\n')
    existing_next = Milestone(description="already", number=30, title="2.1")
    hub           = RolloverHub(milestones=[existing_next], open_items=[])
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
    assert state.bumped_version == "2.1.0.dev0"


def test_rollover_milestones_is_idempotent_across_retries(tmp_path: Path):
    """
    Asserts `rollover_milestones` opens the next milestone, moves open
    issues and PRs via GraphQL, closes the released milestone, records
    `pages_run_id`, updates `releases.json`, bumps `main` to `2.1.0.dev0`,
    and performs zero duplicate API calls or pushes when retried.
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
        )
    ]
    hub   = RolloverHub(open_items=items)
    shell = BumpShell(checkout)

    first = rollover_milestones(
        checkout     = checkout,
        closing_text = "Closing 2.0",
        hub          = hub,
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
    assert first.moved_items == (50, 51)
    assert first.milestone_closed is True
    assert first.bumped_version == "2.1.0.dev0"
    assert first.bumped_commit == "c" * 40
    assert (checkout / RELEASES_JSON).is_file()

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
    assert len(shell.run_calls) == 1


def test_successor_validation_next_dev_and_releases_manifest(tmp_path: Path):
    """
    Asserts successor validation rejects bad or non-increasing
    versions, `next_dev_version` formats PEP 440 `.dev0`, and
    `update_releases_manifest` sorts newest-first idempotently.
    """
    released = Milestone(description=None, number=10, title="2.0")
    assert next_milestone_title(released, None) == "2.1"
    assert next_milestone_title(released, Version("2.0.1")) == "2.0.1"
    assert next_milestone_title(released, Version("3.0.0")) == "3.0"
    assert next_dev_version("2.1") == "2.1.0.dev0"
    assert next_dev_version("2.0.1") == "2.0.1.dev0"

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
