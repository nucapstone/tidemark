"""
Holds what the hook test modules share, meaning the repository root the
hooks resolve, the hook package's folder, a scratch directory outside the
checkout, one payload builder per hook event, and the probe that reads what
the ledger lets through.
"""

from pathlib import Path

from hooks.protocol import Verdict, render

MAIN    = {"hook_event_name": "PreToolUse", "session_id": "s1"}
ROOT    = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / ".claude" / "hooks"
SCRATCH = Path("/tmp/tidemark-scratch.abc123")


def bash(command: str, cwd: Path) -> dict:
    """
    Returns a `Bash` payload running `command` from `cwd`.
    """
    return tool_call("Bash", {"command": command}, cwd=str(cwd))


def context(payload: dict, *keys: str) -> str | None:
    """
    Returns the context `render` adds for the advisories `keys`, or `None`
    when it adds nothing.
    """
    reply = render(payload, Verdict(advice=keys))
    return reply and reply["hookSpecificOutput"]["additionalContext"]


def edit(path: Path, tool: str) -> dict:
    """
    Returns an `Edit`, `Write`, or `NotebookEdit` payload for `path`.
    """
    field = "notebook_path" if tool == "NotebookEdit" else "file_path"
    return tool_call(tool, {field: str(path)})


def session(source: str, *, identifier: str = "") -> dict:
    """
    Returns a `SessionStart` payload from `source`, carrying a session id
    when `identifier` names one.
    """
    return {
        "hook_event_name" : "SessionStart",
        "source"          : source
    } | ({"session_id": identifier} if identifier else {})


def skill(name: str, *, args: str = "") -> dict:
    """
    Returns a `Skill` payload running the skill `name` with `args`.
    """
    return tool_call("Skill", {"args": args, "skill": name})


def slash(name: str, *, args: str = "", kind: str = "slash_command") -> dict:
    """
    Returns a `UserPromptExpansion` payload for typing `/name args`.
    """
    return {
        "command_args"    : args,
        "command_name"    : name,
        "expansion_type"  : kind,
        "hook_event_name" : "UserPromptExpansion",
        "prompt"          : f"/{name} {args}"
    }


def tool_call(tool: str, tool_input: dict, **fields: str) -> dict:
    """
    Returns a `PreToolUse` payload calling `tool` with `tool_input`, beside
    any other top-level `fields` such as `cwd`.
    """
    return {
        "hook_event_name" : "PreToolUse",
        "tool_input"      : tool_input,
        "tool_name"       : tool
    } | fields
