"""
Pins the skill advisory `hooks.skills` returns, for a skill the model runs
through the `Skill` tool and for one a user types as a slash command.
"""

from common.hooks import Payload
from pytest       import mark, param

from hooks.paths    import Checkout
from hooks.protocol import Verdict

OUTSIDE = [
    param("code-review", id="skill-from-outside-the-project"),
    param("../skills/tighten", id="name-leaving-the-skills-folder"),
    param("plugin:pdf", id="plugin-skill")
]
SKILLS = sorted(path.parent.name for path in Checkout().skills.glob("*/SKILL.md"))


def test_a_directory_scoped_skill_gets_the_skill_advisory():
    """
    Pins the advisory for a project skill named with the directory prefix a
    session started above the worktrees lists it under.
    """
    assert Payload.skill("worktrees/24-slug:tighten").verdict() == Verdict(
        advice = ("skill",)
    )


def test_a_slash_command_name_keeps_its_leading_slash_out():
    """
    Pins that a leading slash on the command name is dropped.
    """
    assert Payload.slash("/tighten", args="12").verdict() == Verdict(advice=("skill",))


@mark.parametrize("name", SKILLS)
def test_every_project_skill_gets_the_skill_advisory(name: str):
    """
    Pins the advisory for each project skill, through either route.
    """
    advisory = Verdict(advice=("skill",))
    assert (
        Payload.skill(name, args="12").verdict(),
        Payload.slash(name, args="12").verdict()
    ) == (advisory, advisory)


@mark.parametrize("name", OUTSIDE)
def test_a_name_outside_the_project_skills_adds_nothing(name: str):
    """
    Pins that a skill from outside the project and a name leaving the skills
    folder each add no advisory, through either route.
    """
    assert (
        Payload.skill(name, args="12").verdict(),
        Payload.slash(name, args="12").verdict()
    ) == (Verdict(), Verdict())


def test_an_expansion_missing_its_type_reads_as_a_slash_command():
    """
    Pins that a payload omitting `expansion_type` takes the default, since
    Claude Code sends the field only when the expansion is not a command.
    """
    bare = {"command_name": "tighten", "hook_event_name": "UserPromptExpansion"}
    assert Payload(bare).verdict() == Verdict(advice=("skill",))


def test_an_expansion_other_than_a_slash_command_adds_nothing():
    """
    Pins that an MCP prompt named like a skill adds nothing.
    """
    assert Payload.slash("tighten", args="12", kind="mcp_prompt").verdict() == Verdict()


def test_skills_folder_holds_the_project_skills():
    """
    Pins every skill the project ships, so deleting one fails here rather
    than leaving the cases above to run over a shorter list.
    """
    assert {
        "adjudicate", "build", "cleanup", "commit", "deliver", "style", "tighten"
    } <= set(SKILLS)
