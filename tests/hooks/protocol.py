"""
Pins the replies `hooks.protocol.render` builds and the ledger that shows
each advisory once per session and agent.
"""

from common.hooks import MAIN, context
from pytest       import MonkeyPatch

from hooks.protocol import ADVICE, Verdict, render


def test_render_denies_with_the_reason_from_advice():
    """
    Pins the shape of a denial and the text it carries.
    """
    denial = {
        "hookEventName"            : "PreToolUse",
        "permissionDecision"       : "deny",
        "permissionDecisionReason" : ADVICE["deny"]["push"]
    }
    assert render(MAIN, Verdict(deny="push")) == {"hookSpecificOutput": denial}


def test_render_joins_advisories_under_the_payload_event():
    """
    Pins the shape of added context, its event, and the order of its texts.
    """
    joined = f"{ADVICE['context']['skill']} {ADVICE['context']['session']}"
    reply  = {
        "hookSpecificOutput": {
            "additionalContext" : joined,
            "hookEventName"     : "UserPromptExpansion"
        }
    }
    assert render(
        {"hook_event_name": "UserPromptExpansion"},
        Verdict(advice=("skill", "session"))
    ) == reply


def test_render_repeats_a_denial():
    """
    Pins that every blocked call carries its reason.
    """
    assert render(MAIN, Verdict(deny="stash")) == render(MAIN, Verdict(deny="stash"))


def test_render_returns_nothing_for_an_empty_verdict():
    """
    Pins that a verdict with nothing to say prints nothing.
    """
    assert render(MAIN, Verdict()) is None


def test_render_shows_each_advisory_once_per_session_and_agent():
    """
    Pins that a repeated advisory is dropped within one agent's session,
    while a subagent and a new session each see it once.
    """
    shown = [
        context(MAIN, "commit"),
        context(MAIN, "commit"),
        context(MAIN, "commit", "skill"),
        context(MAIN | {"agent_id": "a1"}, "commit"),
        context(MAIN | {"session_id": "s2"}, "commit")
    ]
    commit, skill = ADVICE["context"]["commit"], ADVICE["context"]["skill"]
    assert shown == [commit, None, skill, commit, commit]


def test_render_shows_every_advisory_without_a_ledger(monkeypatch: MonkeyPatch):
    """
    Pins that the advisories repeat when `HOOKS_STATE_DIR` is unset.
    """
    monkeypatch.delenv("HOOKS_STATE_DIR")
    replies = [render(MAIN, Verdict(advice=("commit",))) for _ in range(2)]
    assert replies[0] == replies[1] is not None
