"""
Adds the skill advisory when a project skill runs, whether the model called
it through the `Skill` tool or the user typed it as a slash command, which
Claude Code reports through `UserPromptExpansion` with no tool call.
"""

from re import fullmatch

from hooks          import paths
from hooks.protocol import Verdict


def name(payload: dict) -> str:
    """
    Returns the skill a payload runs, read from the `Skill` tool's input or
    from a slash command's name, and an empty string for an expansion that
    is not a slash command.
    """
    if payload.get("hook_event_name") != "UserPromptExpansion":
        return payload.get("tool_input", {}).get("skill", "")
    if payload.get("expansion_type", "slash_command") != "slash_command":
        return ""
    return payload.get("command_name", "").lstrip("/")


def run(payload: dict) -> Verdict:
    """
    Returns the skill advisory when the payload runs a project skill,
    meaning one carrying a `SKILL.md` under `.claude/skills/`, and no
    advisory for any other name.
    """
    skill = name(payload)
    if not fullmatch(r"[\w-]+", skill):
        return Verdict()
    brief = paths.root() / ".claude" / "skills" / skill / "SKILL.md"
    return Verdict(advice=("skill",)) if brief.is_file() else Verdict()
