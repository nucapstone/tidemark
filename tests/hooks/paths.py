"""
Pins how `hooks.paths.Checkout` resolves the repository it sits in, the
workspace above it, the entry a session started there reads, the worktree
beside it that holds a written file, and the tree a git call has to stay
inside to count as reaching shared state, which the file-editing hook and
the `Bash` hook both read.
"""

from pathlib import Path
from pytest  import mark, param

from hooks.paths import Checkout

CLONES = mark.parametrize(
    ("parent", "resolves"),
    [("worktrees", True), ("checkouts", False)],
    ids = ["under-a-bare-clone", "in-a-plain-clone"]
)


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


def test_sibling_names_nothing_in_a_plain_clone(tmp_path: Path):
    """
    Pins that a checkout with no workspace above it matches no worktree
    beside it, since a plain clone sits in no `worktrees` directory.
    """
    checkout = Checkout(root=tmp_path / "checkouts" / "tidemark")
    assert checkout.sibling(tmp_path / "checkouts" / "other" / "pyproject.toml") is None
