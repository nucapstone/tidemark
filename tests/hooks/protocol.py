"""
Pins the replies `Verdict.reply` builds, the ledger that shows each advisory
once per session and agent, and the checks that reject a malformed payload,
rule, or table on read.
"""

from common.hooks import Payload
from pytest       import MonkeyPatch, mark, param, raises

from hooks.protocol import Advice, Rule, Verdict


def test_a_rule_key_the_table_lacks_is_rejected():
    """
    Pins that a path rule naming a `[context]` key the table does not carry
    fails on load, so a misspelled key never raises inside a running hook.
    """
    declared = {
        "anywhere"  : [],
        "context"   : {"real": "x"},
        "deny"      : {},
        "routes"    : [],
        "rules"     : [{"advice": "absent", "patterns": ["a"]}],
        "scratch"   : {
            "busy_minutes" : 1,
            "floor_gib"    : 1,
            "idle_days"    : 1,
            "builds"       : []
        },
        "workspace" : []
    }

    with raises(ValueError):
        Advice.parsed(declared)


def test_reply_appends_an_advisorys_details_after_its_own_text():
    """
    Pins that the text a verdict holds under an advisory's key follows that
    advisory's own text in the reply, while an advisory holding none reads
    alone.
    """
    context = Advice.declared().context
    verdict = Verdict(
        advice  = ("disk", "commit"),
        details = {"disk": "The largest are `x`."}
    )
    reply = Payload.from_agent().reply(verdict)

    assert reply["hookSpecificOutput"]["additionalContext"] == (
        f"{context['disk']} The largest are `x`. {context['commit']}"
    )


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


def test_reply_records_nothing_until_the_caller_delivers_it():
    """
    Pins that rendering a reply leaves the ledger untouched, so a caller
    that only inspects one does not consume the advisory, and that
    `delivered` is what marks it.
    """
    verdict  = Verdict(advice=("commit",))
    rendered = [Payload.from_agent().reply(verdict) for _ in range(2)]
    marked   = Payload.from_agent().context("commit")

    assert (rendered[0] == rendered[1] is not None, marked is not None) == (True, True)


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


@mark.parametrize(
    "outcomes",
    [{}, {"advice": "commit", "deny": "push"}],
    ids = ["neither", "both"]
)
def test_a_rule_names_exactly_one_outcome(outcomes: dict):
    """
    Pins that a rule naming no outcome and one naming both are each rejected
    on load, so neither reaches a running hook as a missing key.
    """
    with raises(ValueError):
        Rule(patterns=("x",), **outcomes)


@mark.parametrize(
    "body",
    [
        param({"tool_name": 1}, id="a-top-level-field"),
        param({"tool_input": {"command": ["git", "stash"]}}, id="a-tool-input-field"),
        param({"cwd": 1}, id="the-working-directory")
    ]
)
def test_a_payload_field_that_is_not_a_string_is_rejected(body: dict):
    """
    Pins that a field a hook reads as a string fails on read when the
    payload carries another type there, so a malformed payload raises before
    any hook reads it.
    """
    with raises(ValueError):
        Payload(body).request


def test_reply_shows_every_advisory_without_a_ledger(monkeypatch: MonkeyPatch):
    """
    Pins that the advisories repeat when `HOOKS_STATE_DIR` is unset.
    """
    monkeypatch.delenv("HOOKS_STATE_DIR")
    verdict = Verdict(advice=("commit",))
    replies = [Payload.from_agent().reply(verdict) for _ in range(2)]

    assert replies[0] == replies[1] is not None
