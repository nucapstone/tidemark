"""
Adds the project's standing context when a session starts, and clears the
main agent's ledger after a compaction or a clear so each advisory shows
again once it next applies.
"""

from hooks.protocol import Verdict, forget


def run(payload: dict) -> Verdict:
    """
    Returns the session advisory for a `SessionStart` payload, forgetting
    what the main agent received when its context was compacted or cleared.
    """
    if payload.get("source") in {"clear", "compact"}:
        forget(payload)
    return Verdict(advice=("session",))
