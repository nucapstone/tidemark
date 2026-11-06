"""
Pins the skill advisory `hooks.skills` returns, for a skill the model runs
through the `Skill` tool and for one a user types as a slash command, and
the facts it adds on every run of `/handoff`.
"""

from common.hooks import Payload, Project
from pathlib      import Path
from pytest       import mark, param

from hooks.paths    import Checkout
from hooks.protocol import Advice, Verdict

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
    assert Payload.slash("/tighten").verdict() == Verdict(advice=("skill",))


@mark.parametrize("name", SKILLS)
def test_every_project_skill_gets_the_skill_advisory(name: str):
    """
    Pins the advisory for each project skill, through either route.
    """
    advisory = Verdict(advice=("skill",))
    assert (
        Payload.skill(name).verdict(),
        Payload.slash(name).verdict()
    ) == (advisory, advisory)


@mark.parametrize("name", OUTSIDE)
def test_a_name_outside_the_project_skills_adds_nothing(name: str):
    """
    Pins that a skill from outside the project and a name leaving the skills
    folder each add no advisory, through either route.
    """
    assert (
        Payload.skill(name).verdict(),
        Payload.slash(name).verdict()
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
    assert Payload.slash("tighten", kind="mcp_prompt").verdict() == Verdict()


def test_handoff_facts_reach_every_run(project: Project):
    """
    Pins that the facts reach a second `/handoff` in the same context, since
    the mode each run picks reads them, while the skill advisory shows once.
    """
    payload       = project.typed("s1")
    sent          = [payload.verdict().delivered(payload.request) for _ in range(2)]
    first, second = (one["hookSpecificOutput"]["additionalContext"] for one in sent)
    context       = Advice.declared().context

    assert (
        first.startswith(f"{context['skill']} {context['handoff']}"),
        second.startswith(context["handoff"])
    ) == (True, True)


def test_handoff_names_the_folder_and_that_no_clear_is_recorded(project: Project):
    """
    Pins the facts a `/handoff` run before any clear adds, naming the folder
    beside the transcript, the session id, and the empty folder.
    """
    transcript = project.transcript

    assert project.typed().verdict() == Verdict(
        advice  = ("skill", "handoff"),
        details = {
            "handoff": (
                f"The handoff folder is `{project.folder}`, beside this session's "
                f"transcript `{transcript}`. This session's id is `s2`. No clear is "
                "recorded for this session. The folder holds no current handoff file."
            )
        }
    )


@mark.parametrize(
    ("title", "files"),
    [
        param(
            "tidemark",
            "This session's handoff file carries this `Written` time: "
            "`tidemark.md` at 2026-10-16T11:00:00Z.",
            id = "titled"
        ),
        param(
            "",
            "The folder's current files carry these `Written` times: "
            "`other.md` with none, `tidemark.md` at 2026-10-16T11:00:00Z.",
            id = "untitled"
        )
    ]
)
def test_handoff_names_the_last_clear_and_each_file_s_written_time(
    files   : str,
    project : Project,
    title   : str
):
    """
    Pins the facts a `/handoff` run after a recorded clear adds, naming
    the clear's time, title, and previous transcript beside the `Written`
    time of the session's own file, or of each current file where the clear
    recorded no title, a file carrying no such row read as having none.
    """
    project.handed("tidemark", "2026-10-16T11:00:00Z")
    project.handed("other")
    project.cleared("s2", "2026-10-16T12:00:00Z", "/x/old.jsonl", title)
    verdict = Payload.skill(
        "handoff",
        session_id      = "s2",
        transcript_path = str(project.transcript)
    ).verdict()
    under = f" under the title `{title}`" if title else ""

    assert verdict.details["handoff"].endswith(
        f"This session was last cleared at 2026-10-16T12:00:00Z{under}. The last clear "
        f"left the previous transcript `/x/old.jsonl`. {files}"
    )


def test_skills_folder_holds_the_project_skills():
    """
    Pins every skill the project ships, so deleting one fails here rather
    than leaving the cases above to run over a shorter list.
    """
    assert {
        "adjudicate", "build", "cleanup", "commit",
        "deliver", "handoff", "style", "tighten"
    } <= set(SKILLS)


@mark.parametrize(
    ("session", "title", "said"),
    [
        param("", "", "The payload names no session id.", id="no-session-id"),
        param(
            "s2",
            "tidemark",
            "The folder holds no handoff file named for that title.",
            id = "a-title-with-no-file"
        )
    ]
)
def test_handoff_says_which_facts_are_missing(
    project : Project,
    said    : str,
    session : str,
    title   : str
):
    """
    Pins the sentence naming a fact the run lacks, meaning a payload naming
    no session id and a clear recorded under a title no file carries.
    """
    project.cleared(session or "s0", "2026-10-16T12:00:00Z", "", title)

    assert said in project.typed(session).verdict().details["handoff"]


@mark.parametrize(
    "name",
    [name for name in SKILLS if name not in {"commit", "handoff"}]
)
def test_no_other_skill_names_an_open_step_in_a_build(building: Path, name: str):
    """
    Pins that the open steps of a `--no-user` build reach `/commit` alone,
    so every other skill run in that checkout gets the skill advisory only.
    """
    assert (
        Payload.skill(name, cwd=str(building)).verdict(),
        Payload.slash(name, cwd=str(building)).verdict()
    ) == (Verdict(advice=("skill",)),) * 2


def test_the_commit_skill_names_each_open_step(building: Path):
    """
    Pins the steps a `--no-user` build holds open when `/commit` runs in its
    checkout, through either route, and nothing beside the skill advisory in
    a checkout with no build.
    """
    expected = Verdict(
        advice  = ("skill", "skipped"),
        details = {"skipped": "The log holds these steps open: `Cruft round 1`."}
    )

    assert (
        Payload.skill("commit", cwd=str(building)).verdict(),
        Payload.slash("commit", cwd=str(building)).verdict(),
        Payload.skill("commit").verdict()
    ) == (expected, expected, Verdict(advice=("skill",)))
