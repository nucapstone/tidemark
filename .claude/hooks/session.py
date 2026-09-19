"""
Adds the project's standing context when a session starts, tells a session
whose workspace holds no linked `skills` what links them there, and clears
the main agent's ledger after a compaction or a clear so each advisory shows
again once it next applies.
"""

from hooks.paths    import Checkout
from hooks.protocol import Ledger, Request, Verdict


def run(request: Request) -> Verdict:
    """
    Returns the session advisory for a `SessionStart` payload, adding the
    advisory that names the missing entry where the `.claude` above this
    checkout holds no `skills`, and forgetting what the main agent received
    when its context was compacted or cleared.
    """
    if request.source in {"clear", "compact"}:
        Ledger.of(request).forget()

    if (entry := Checkout().entry) and not (entry / "skills").is_dir():
        return Verdict(advice=("session", "entry"))

    return Verdict(advice=("session",))
