"""
Denies every `EnterWorktree` call with the advisory naming the project's own
worktree recipe.
"""

from hooks.protocol import Request, Verdict


def run(request: Request) -> Verdict:
    """
    Returns the denial for an `EnterWorktree` payload, whatever it names.
    """
    return Verdict(deny="enter-worktree")
