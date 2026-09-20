"""
Pins what `hooks.route` prints for one payload on standard input, covering a
routed call that adds context, a routed call with nothing to add, and a tool
no module handles.

The command `.claude/settings.json` runs is exercised end to end in
`settings.py` through a subprocess, which measures nothing, so these cases
run `main` in process over payloads of the same shape.
"""

from common.hooks import Payload, ROOT
from io           import StringIO
from json         import dumps, loads
from pytest       import CaptureFixture, MonkeyPatch

from hooks.protocol import Advice
from hooks.route    import main


def printed(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    payload     : Payload
) -> dict | None:
    """
    Runs `main` over `payload` on a stand-in standard input and returns the
    reply it printed, or `None` where it printed nothing.
    """
    monkeypatch.setattr("hooks.route.stdin", StringIO(dumps(payload.body)))
    main()
    written = capsys.readouterr().out.strip()

    return loads(written) if written else None


def test_route_prints_nothing_for_a_tool_no_module_handles(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that a tool the routing table does not name prints nothing.
    """
    assert printed(capsys, monkeypatch, Payload.tool_call("Read", {})) is None


def test_route_prints_nothing_when_the_verdict_adds_nothing(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that a routed payload whose file matches no rule prints nothing.
    """
    payload = Payload.edit(ROOT / "LICENSE.md", "Edit")
    assert printed(capsys, monkeypatch, payload) is None


def test_route_prints_the_reply_the_module_renders(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that a routed payload prints the denial its module returns.
    """
    assert printed(capsys, monkeypatch, Payload.bash("git push --force", ROOT)) == {
        "hookSpecificOutput": {
            "hookEventName"            : "PreToolUse",
            "permissionDecision"       : "deny",
            "permissionDecisionReason" : Advice.declared().deny["push"]
        }
    }
