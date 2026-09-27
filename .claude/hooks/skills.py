"""
Adds the skill advisory when a project skill runs, whether the model called
it through the `Skill` tool or the user typed it as a slash command, which
Claude Code reports through `UserPromptExpansion` with no tool call.
"""

from re             import fullmatch

from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict


def run(request: Request) -> Verdict:
    """
    Adds the skill advisory when the payload runs a project skill, meaning
    one carrying a `SKILL.md` under `.claude/skills/`, and none for any
    other name. A name listed under a directory prefix, as a session started
    above the worktrees lists `worktrees/24-slug:tighten`, reads as the part
    after its last colon.
    """
    skill = request.skill.rpartition(":")[2]

    if not fullmatch(r"[\w-]+", skill):
        return Verdict()

    brief = Checkout().skills / skill / "SKILL.md"

    return Verdict(advice=("skill",)) if brief.is_file() else Verdict()
