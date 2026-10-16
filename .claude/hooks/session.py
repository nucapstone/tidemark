"""
Adds the project's standing context when a session starts, tells a session
whose workspace holds no linked `agents` or `skills` what links them
there, names what to clear once the data volume runs low, and clears the
stale scratch under `/tmp`. It also clears the main agent's ledger after a
compaction or a clear, so each advisory shows again once it next applies.

After a clear it records the clear in the handoff folder beside the
session's transcript, and after a clear or a compaction it names the
session's own handoff file, or every unread one where the session carries no
title, adding `handoff-lost` where a clear leaves no such file. It removes
each recorded clear older than a week on every start.
"""

from hooks.paths    import Checkout
from hooks.protocol import Handoff, Ledger, Request, Verdict
from hooks.sweep    import Sweep, Volume


def pointer(handoff: Handoff, request: Request) -> Verdict:
    """
    Builds the advisory naming the handoff files a clear or a compaction
    leaves to read, meaning the files `Handoff.kept` lists after a clear
    and those `Handoff.titled` lists after a compaction, and `handoff-lost`
    beside the previous transcript where a clear leaves none.

    Returns:
        The handoff advisory with the files or the transcript as its
        details, and an empty verdict for any other start or where no
        transcript applies.
    """
    if handoff.folder is None or not request.reset:
        return Verdict()

    if request.source == "compact":
        files = handoff.titled(request.title)
    else:
        files = handoff.kept(request.session, request.title)

    if not files and request.source == "compact":
        return Verdict()
    if not files:
        return Verdict(
            advice  = ("handoff-lost",),
            details = {"handoff-lost": handoff.recorded(request.session).left}
        )

    key   = f"handoff-{request.source}"
    label = "This session's handoff file" if request.title else "The unread files"
    named = ", ".join(f"`{path}`" for path in files)

    return Verdict(advice=(key,), details={key: f"{label}: {named}."})


def run(request: Request) -> Verdict:
    """
    Answers a `SessionStart` payload with the session advisory, adds
    the advisory naming the missing entry where the `.claude` above this
    checkout holds no `agents` or no `skills`, adds the disk advisory
    where the data volume runs low, and adds the handoff advisory `pointer`
    builds. It removes the stale scratch in a detached process, forgets
    what the main agent received when its context was compacted or cleared,
    records a clear, and removes the clears recorded more than a week ago.

    Returns:
        The verdict carrying every advisory this start shows.
    """
    handoff = Handoff.of(request)

    if request.reset:
        Ledger.of(request).forget()
    if request.source == "clear":
        handoff.record(request.session, request.title)

    handoff.prune()
    Sweep().clear()

    return Verdict.merged(
        Verdict(advice=("session", "entry") if Checkout().unlinked else ("session",)),
        Volume().verdict,
        pointer(handoff, request)
    )
