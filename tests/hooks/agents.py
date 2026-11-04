"""
Pins what each agent definition under `.claude/agents/` declares, meaning
the model its work takes, the tools it leaves out, and how long it keeps its
prompt cache.
"""

from common.hooks import ROOT, frontmatter
from pytest       import mark

DEFINED = {
    path.stem: frontmatter(path)
    for path in (ROOT / ".claude" / "agents").glob("*.md")
}
HELD = {
    "Artifact", "ArtifactComments", "ArtifactData",
    "EnterWorktree", "ExitWorktree", "SendMessage"
}


def test_each_definition_names_itself_and_the_model_its_work_takes():
    """
    Pins that builders and reviewers keep Opus and that mechanical work runs
    on Sonnet, where a `name` differing from the file would launch nothing.
    """
    assert {name: (each["name"], each["model"]) for name, each in DEFINED.items()} == {
        "board"     : ("board", "opus"),
        "builder"   : ("builder", "opus"),
        "graybeard" : ("graybeard", "opus"),
        "lookup"    : ("lookup", "sonnet"),
        "mover"     : ("mover", "sonnet")
    }


def test_the_builder_alone_keeps_its_prompt_cache_for_an_hour():
    """
    Pins the one definition setting a cache lifetime, under the
    `experimental` block Claude Code reads it from, leaving every other at
    the default.
    """
    assert {
        name: each["experimental"]
        for name, each in DEFINED.items()
        if "experimental" in each
    } == {"builder": {"cacheTtl": "1h"}}


def withheld(name: str) -> set[str]:
    """
    Reads the tools the definition `name` leaves out into a set.
    """
    return set(DEFINED[name]["disallowedTools"].split(", "))


@mark.parametrize("name", sorted(DEFINED))
def test_no_definition_offers_the_artifact_or_worktree_tools(name: str):
    """
    Pins that no agent is offered a tool no agent of its type calls, since
    the session supervising a build publishes each board and every build
    addresses its worktree by absolute path.
    """
    assert withheld(name) >= HELD


@mark.parametrize("name", ["graybeard", "lookup"])
def test_a_definition_that_only_reads_is_offered_no_edit(name: str):
    """
    Pins that a reviewer and a lookup can change nothing through an editing
    tool, launch no agent of their own, and take no skill.
    """
    assert {"Agent", "Edit", "NotebookEdit", "Skill", "Write"} <= withheld(name)


@mark.parametrize("name", ["lookup", "mover"])
def test_a_mechanical_definition_loads_no_project_instructions(name: str):
    """
    Pins that an agent whose prompt holds all its work starts without
    `CLAUDE.md` and is offered no MCP tool.
    """
    assert (DEFINED[name]["omitClaudeMd"], "mcp__*" in withheld(name)) == (True, True)


@mark.parametrize(
    ("name", "tool"),
    [("mover", "Write"), ("builder", "NotebookEdit"), ("graybeard", "SendMessage")]
)
def test_each_definition_withholds_the_tool_its_work_never_calls(name: str, tool: str):
    """
    Pins one tool each of the mover, the builder, and the graybeard leaves
    out, so dropping it from any one list changes a verdict.
    """
    assert tool in withheld(name)
