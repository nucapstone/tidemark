"""
Denies every `EnterWorktree` call with the advisory naming the project's own
worktree recipe.
"""

from hooks.protocol import Verdict


def run(payload: dict) -> Verdict:
    """
    Returns the denial for an `EnterWorktree` payload, whatever it names.
    """
    return Verdict(deny="enter-worktree")
