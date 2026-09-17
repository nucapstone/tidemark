"""
Maps a file to the rule that governs writing it, meaning a denial for any
notebook and otherwise the advisory of the first pattern its place matches,
for the `files` and `bash` hooks.

The patterns sit beside the advisory text in `advice.toml`, under `rules`
for a path inside the repository and under `workspace` for one in the
untracked trees that sit beside a bare clone's worktrees.
"""

from functools import cache
from pathlib   import Path

from hooks.protocol import ADVICE, Verdict


def advisory(relative: Path, rules: list[dict]) -> Verdict:
    """
    Returns the advisory of the first rule one of whose patterns matches
    `relative`, or no advisory where none of them does. Each rule names its
    advisory under `advice` and its globs under `patterns`.
    """
    for rule in rules:
        if any(relative.full_match(pattern) for pattern in rule["patterns"]):
            return Verdict(advice=(rule["advice"],))
    return Verdict()


@cache
def root() -> Path:
    """
    Returns the repository root, two levels above this module, since the
    package sits at `.claude/hooks/` inside the checkout, resolved once per
    process. A session launched in a worktree and one launched in a plain
    clone each resolve their own checkout.
    """
    return Path(__file__).resolve().parents[2]


def rule(path: Path) -> Verdict:
    """
    Returns the verdict for writing the resolved `path`, a denial for a
    notebook anywhere, otherwise the advisory the repository rules give it,
    and otherwise the advisory the workspace rules give a path that sits
    above the checkout.
    """
    if path.suffix == ".ipynb":
        return Verdict(deny="notebook")
    base = root()
    if path.is_relative_to(base):
        return advisory(path.relative_to(base), ADVICE["rules"])
    above = workspace()
    if above and path.is_relative_to(above):
        return advisory(path.relative_to(above), ADVICE["workspace"])
    return Verdict()


def workspace() -> Path | None:
    """
    Returns the directory holding every worktree of the bare clone, two
    levels above the repository root, or `None` for a checkout that is not
    one of those worktrees and so has no parent-level material beside it.
    """
    base = root()
    return base.parents[1] if base.parent.name == "worktrees" else None
