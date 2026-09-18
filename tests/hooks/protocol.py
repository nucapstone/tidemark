"""
Pins the replies `Verdict.reply` builds and the ledger that shows each
advisory once per session and agent.
"""

from common.hooks import Payload
from pytest       import MonkeyPatch

from hooks.protocol import Advice, Verdict


def test_reply_denies_with_the_reason_from_advice():
    """
    Pins the shape of a denial and the text it carries.
    """
    denial = {
        "hookEventName"            : "PreToolUse",
        "permissionDecision"       : "deny",
        "permissionDecisionReason" : Advice.declared().deny["push"]
    }
    assert Payload.from_agent().reply(Verdict(deny="push")) == {
        "hookSpecificOutput": denial
    }


def test_reply_joins_advisories_under_the_payload_event():
    """
    Pins the shape of added context, its event, and the order of its texts.
    """
    context   = Advice.declared().context
    expansion = Payload({"hook_event_name": "UserPromptExpansion"})
    assert expansion.reply(Verdict(advice=("skill", "session"))) == {
        "hookSpecificOutput": {
            "additionalContext" : f"{context['skill']} {context['session']}",
            "hookEventName"     : "UserPromptExpansion"
        }
    }


def test_reply_repeats_a_denial():
    """
    Pins that every blocked call carries its reason.
    """
    blocked = Verdict(deny="stash")
    assert Payload.from_agent().reply(blocked) == Payload.from_agent().reply(blocked)


def test_reply_returns_nothing_for_an_empty_verdict():
    """
    Pins that a verdict with nothing to say prints nothing.
    """
    assert Payload.from_agent().reply(Verdict()) is None


def test_reply_shows_each_advisory_once_per_session_and_agent():
    """
    Pins that a repeated advisory is dropped within one agent's session,
    while a subagent and a new session each see it once.
    """
    shown = [
        Payload.from_agent().context("commit"),
        Payload.from_agent().context("commit"),
        Payload.from_agent().context("commit", "skill"),
        Payload.from_agent(agent_id="a1").context("commit"),
        Payload.from_agent(session_id="s2").context("commit")
    ]
    texts = Advice.declared().context
    assert shown == [
        texts["commit"],
        None,
        texts["skill"],
        texts["commit"],
        texts["commit"]
    ]


def test_reply_shows_every_advisory_without_a_ledger(monkeypatch: MonkeyPatch):
    """
    Pins that the advisories repeat when `HOOKS_STATE_DIR` is unset.
    """
    monkeypatch.delenv("HOOKS_STATE_DIR")
    verdict = Verdict(advice=("commit",))
    replies = [Payload.from_agent().reply(verdict) for _ in range(2)]

    assert replies[0] == replies[1] is not None
