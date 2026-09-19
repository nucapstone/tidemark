"""
Adds the project's standing context when a session starts, and clears the
main agent's ledger after a compaction or a clear so each advisory shows
again once it next applies.
"""

from hooks.protocol import Ledger, Request, Verdict


def run(request: Request) -> Verdict:
    """
    Returns the session advisory for a `SessionStart` payload, forgetting
    what the main agent received when its context was compacted or cleared.
    """
    if request.source in {"clear", "compact"}:
        Ledger.of(request).forget()

    return Verdict(advice=("session",))
