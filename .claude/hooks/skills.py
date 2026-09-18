"""
Adds the skill advisory when a project skill runs, whether the model called
it through the `Skill` tool or the user typed it as a slash command, which
Claude Code reports through `UserPromptExpansion` with no tool call.
"""

from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict


def name(request: Request) -> str:
    """
    Returns the skill a payload runs, read from the `Skill` tool's input or
    from a slash command's name, and an empty string for an expansion that
    is not a slash command.
    """
    if request.event != "UserPromptExpansion":
        return request.arguments.skill
    if request.expansion != "slash_command":
        return ""

    return request.slash.removeprefix("/")


def run(request: Request) -> Verdict:
    """
    Returns the skill advisory when the payload runs a project skill,
    meaning one carrying a `SKILL.md` under `.claude/skills/`, and no
    advisory for any other name.
    """
    skill = name(request)

    if not skill or not all(char.isalnum() or char in "-_" for char in skill):
        return Verdict()

    brief = Checkout().skills / skill / "SKILL.md"

    return Verdict(advice=("skill",)) if brief.is_file() else Verdict()
