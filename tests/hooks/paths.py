"""
Pins how `hooks.paths.Checkout` resolves the repository it sits in, the
workspace above it, the entry a session started there reads, the worktree
beside it that holds a written file, and the tree a git call has to stay
inside to count as reaching shared state, which the file-editing hook and
the `Bash` hook both read.
"""

from pathlib import Path
from pytest  import mark, param

from hooks.paths    import Build, Checkout
from hooks.protocol import Verdict

CLONES = mark.parametrize(
    ("parent", "resolves"),
    [("worktrees", True), ("checkouts", False)],
    ids = ["under-a-bare-clone", "in-a-plain-clone"]
)


def test_build_reads_no_log_for_a_path_outside_every_checkout(tmp_path: Path):
    """
    Pins that a directory holding no `.git` entry reads as a build naming
    no mode.
    """
    assert Checkout.holding(tmp_path).build == Build()


@CLONES
def test_shared_falls_back_to_the_checkout_without_a_workspace(
    parent   : str,
    resolves : bool,
    tmp_path : Path
):
    """
    Pins that the tree a git call counts as shared is the workspace where
    one sits above the checkout, and the checkout itself in a plain clone,
    so a denial guarding the bare clone still guards a single checkout.
    """
    root = tmp_path / parent / "24-slug"
    assert Checkout(root=root).shared == (tmp_path if resolves else root)


@CLONES
def test_workspace_resolves_only_beside_a_bare_clone(
    parent   : str,
    resolves : bool,
    tmp_path : Path
):
    """
    Pins that the workspace sits two levels above the repository root only
    when that root is one of a bare clone's worktrees, so a plain clone
    matches none of the parent-level rules.
    """
    checkout = Checkout(root=tmp_path / parent / "24-slug")
    assert (checkout.workspace == tmp_path) is resolves


@CLONES
def test_entry_resolves_only_beside_a_bare_clone(
    parent   : str,
    resolves : bool,
    tmp_path : Path
):
    """
    Pins that the `.claude` a session started above the worktrees reads sits
    at the workspace root, and that a plain clone names none, since nothing
    sits above one to link into.
    """
    checkout = Checkout(root=tmp_path / parent / "24-slug")
    assert checkout.entry == (tmp_path / ".claude" if resolves else None)


@mark.parametrize(
    ("relative", "worktree"),
    [
        param("worktrees/28-other/pyproject.toml", "28-other", id="a-sibling-worktree"),
        param("worktrees/24-slug/pyproject.toml", "24-slug", id="this-checkout"),
        param("worktrees", None, id="the-directory-holding-them"),
        param("worktrees/README.md", None, id="a-file-directly-inside-it"),
        param("docs/class/cadence.md", None, id="a-tree-beside-the-worktrees")
    ]
)
def test_sibling_names_the_worktree_holding_the_path(
    relative : str,
    tmp_path : Path,
    worktree : str | None
):
    """
    Pins which worktree a written file is matched against, so a file written
    into one worktree from another reads that worktree's own rules.
    """
    checkout = Checkout(root=tmp_path / "worktrees" / "24-slug")
    assert checkout.sibling(tmp_path / relative) == (
        tmp_path / "worktrees" / worktree if worktree else None
    )


def test_build_reads_no_log_off_a_branch_that_is_not_an_issue_slug(building: Path):
    """
    Pins that a branch named `24-slug` rather than `24/slug` carries no
    issue number, so the checkout reads no log.
    """
    named = (building / ".git").read_text(encoding="utf-8").partition(":")[2].strip()
    (Path(named) / "HEAD").write_text("ref: refs/heads/24-slug\n", encoding="utf-8")

    assert Checkout(root=building).build == Build()


@mark.parametrize(
    ("mode", "skipped"),
    [
        param("no-user", ["Cruft"], id="unattended"),
        param("attended", [], id="attended")
    ]
)
def test_skipped_names_each_open_step_ahead_of_the_commit(
    mode    : str,
    skipped : list[str]
):
    """
    Pins that an open step ahead of the one naming `/commit` is named under
    `--no-user` alone, while a completed step, one completed with a note,
    and any step after it are not.
    """
    assert Build(
        mode  = mode,
        tasks = {
            "Cruft"             : "in_progress",
            "Docs"              : "completed",
            "Notes"             : "completed: a one-line note",
            "Proceed → /commit" : "pending",
            "Report"            : "pending"
        }
    ).skipped == skipped


@mark.parametrize(
    "text",
    [None, "{", "not json", "[]", '{"tasks": [{}]}', '{"tasks": [1]}'],
    ids = ["absent", "half-written", "text", "a-list", "no-keys", "not-a-table"]
)
def test_read_gives_a_build_naming_no_mode_for_a_log_it_cannot_parse(
    text     : str | None,
    tmp_path : Path
):
    """
    Pins that a log absent, caught mid-write, or of another shape reads as
    no build, so a commit keeps its verdict.
    """
    log = tmp_path / "24.json"
    if text:
        log.write_text(text, encoding="utf-8")

    assert Build.read(log) == Build()


def test_build_reads_the_log_of_the_branch_a_checkout_stands_on(building: Path):
    """
    Pins that a checkout on an issue's branch reads that issue's log through
    the git directory its `.git` file names.
    """
    assert Checkout(root=building).build.mode == "no-user"


@mark.parametrize(
    "text",
    [
        '{"mode": "no-user", "tasks": []}',
        '{"mode": "no-user", "tasks": [{"state": "pending", "task": "A"}]}'
    ],
    ids = ["empty-list", "no-commit-step"]
)
def test_read_names_every_step_only_ahead_of_a_commit_step(text: str, tmp_path: Path):
    """
    Pins that a log holding no tasks reads as no open step, and that a log
    naming no `/commit` step names each open one it lists.
    """
    log = tmp_path / "24.json"
    log.write_text(text, encoding="utf-8")

    assert Build.read(log).skipped == (["A"] if "pending" in text else [])


def test_read_gives_a_build_with_no_tasks_for_a_log_listing_none(tmp_path: Path):
    """
    Pins that a log starting as `/build` writes it reads as a build with no
    open step.
    """
    log = tmp_path / "24.json"
    log.write_text('{"mode": "no-user", "decisions": []}', encoding="utf-8")

    assert Build.read(log).skipped == []


def test_repository_resolves_the_checkout_holding_the_package():
    """
    Pins that the default root is a checkout carrying both the hook package
    and the manifest, so a session launched in a worktree reads that
    worktree's own tracked conventions rather than another checkout's.
    """
    root = Checkout().root
    assert (
        (root / ".claude" / "hooks" / "paths.py").is_file(),
        (root / "pyproject.toml").is_file()
    ) == (True, True)


@mark.parametrize(
    "head",
    ["ref: refs/heads/main\n", "abc123\n"],
    ids = ["other-branch", "detached"]
)
def test_build_reads_no_log_off_any_other_head(building: Path, head: str):
    """
    Pins that a checkout on no issue's branch reads no log, where
    `Build.advisory` then builds an empty verdict.
    """
    named = (building / ".git").read_text(encoding="utf-8").partition(":")[2].strip()
    (Path(named) / "HEAD").write_text(head, encoding="utf-8")

    assert Checkout(root=building).build.advisory == Verdict()


def test_sibling_names_nothing_in_a_plain_clone(tmp_path: Path):
    """
    Pins that a checkout with no workspace above it matches no worktree
    beside it, since a plain clone sits in no `worktrees` directory.
    """
    checkout = Checkout(root=tmp_path / "checkouts" / "tidemark")
    assert checkout.sibling(tmp_path / "checkouts" / "other" / "pyproject.toml") is None
