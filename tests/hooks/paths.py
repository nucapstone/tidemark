"""
Pins how `hooks.paths` resolves the repository root and the workspace above
it, which the file-editing hook and the `Bash` hook both read.
"""

from common.hooks import ROOT
from pathlib      import Path
from pytest       import MonkeyPatch, mark

from hooks import paths


def test_root_resolves_the_checkout_holding_the_package():
    """
    Pins that the root is the checkout this module sits in, so a session
    launched in a worktree reads that worktree's own tracked conventions.
    """
    assert paths.root() == ROOT


@mark.parametrize(
    ("parent", "resolves"),
    [("worktrees", True), ("checkouts", False)],
    ids = ["under-a-bare-clone", "in-a-plain-clone"]
)
def test_workspace_resolves_only_beside_a_bare_clone(
    monkeypatch : MonkeyPatch,
    parent      : str,
    resolves    : bool,
    tmp_path    : Path
):
    """
    Pins that the workspace sits two levels above the repository root only
    when that root is one of a bare clone's worktrees, so a plain clone
    matches none of the parent-level rules.
    """
    monkeypatch.setattr(paths, "root", lambda: tmp_path / parent / "24-slug")
    assert (paths.workspace() == tmp_path) is resolves
