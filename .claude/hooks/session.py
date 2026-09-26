"""
Adds the project's standing context when a session starts, tells a session
whose workspace holds no linked `agents` or `skills` what links them there,
and clears the main agent's ledger after a compaction or a clear so each
advisory shows again once it next applies.
"""

from hooks.paths    import Checkout
from hooks.protocol import Ledger, Request, Verdict


def run(request: Request) -> Verdict:
    """
    Answers a `SessionStart` payload with the session advisory, adds
    the advisory naming the missing entry where the `.claude` above this
    checkout holds no `agents` or no `skills`, and forgets what the main
    agent received when its context was compacted or cleared.

    Returns:
        The verdict carrying every advisory this start shows.
    """
    if request.source in {"clear", "compact"}:
        Ledger.of(request).forget()

    if Checkout().unlinked:
        return Verdict(advice=("session", "entry"))

    return Verdict(advice=("session",))
