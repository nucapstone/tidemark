"""
Pins how `hooks.paths.Checkout` resolves the repository it sits in, the
workspace above it, and the tree a git call has to stay inside to count as
reaching shared state, which the file-editing hook and the `Bash` hook both
read.
"""

from pathlib import Path
from pytest  import mark

from hooks.paths import Checkout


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


CLONES = mark.parametrize(
    ("parent", "resolves"),
    [("worktrees", True), ("checkouts", False)],
    ids = ["under-a-bare-clone", "in-a-plain-clone"]
)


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
