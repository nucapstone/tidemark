"""
Pins what `hooks.session` adds when a session starts and how it resets the
ledger of shown advisories.
"""

from common.hooks import MAIN, context, session
from pytest       import mark

from hooks.protocol import Verdict
from hooks.session  import run


@mark.parametrize("source", ["startup", "resume", "clear", "compact"])
def test_session_adds_the_standing_context(source: str):
    """
    Pins the session advisory for every start source.
    """
    assert run(session(source)) == Verdict(advice=("session",))


@mark.parametrize("source", ["clear", "compact"])
def test_session_shows_advisories_again_after_the_context_resets(source: str):
    """
    Pins that a compaction or a clear lets a shown advisory show again.
    """
    shown = [context(MAIN, "commit") is not None for _ in range(2)]
    run(session(source, identifier="s1"))
    shown.append(context(MAIN, "commit") is not None)
    assert shown == [True, False, True]


def test_session_keeps_the_ledger_across_a_resume():
    """
    Pins that a resumed session, whose transcript still holds the
    advisories, does not see them again.
    """
    context(MAIN, "commit")
    run(session("resume", identifier="s1"))
    assert context(MAIN, "commit") is None
