"""
Adds the skill advisory when a project skill runs, whether the model called
it through the `Skill` tool or the user typed it as a slash command, which
Claude Code reports through `UserPromptExpansion` with no tool call. On
every run of `handoff` it adds the handoff folder beside the session's
transcript, the session id, what was recorded at the session's last clear,
and the `Written` time of the file named for the title recorded there, or of
each current file where no title was recorded. On every run of `commit` it
adds each step the build on the session's branch has not completed.
"""

from re             import fullmatch

from hooks.paths    import Checkout
from hooks.protocol import Handoff, Request, Verdict


def facts(request: Request) -> Verdict:
    """
    Builds the `handoff` advisory naming the folder, the transcript, the
    session id, the last clear's record, and each file `Handoff.written`
    pairs with its `Written` time, or which of these is missing.

    Returns:
        The advisory with those facts as its details, and an empty verdict
        where the payload names no transcript.
    """
    handoff = Handoff.of(request)

    if handoff.folder is None:
        return Verdict()

    clear  = handoff.recorded(request.session)
    under  = f" under the title `{clear.title}`" if clear.title else ""
    stamps = ", ".join(
        f"`{path.name}` at {stamp}" if stamp else f"`{path.name}` with none"
        for path, stamp in handoff.written(clear.title)
    )
    if clear.title:
        files = (
            f"This session's handoff file carries this `Written` time: {stamps}."
            if stamps
            else "The folder holds no handoff file named for that title."
        )
    else:
        files = (
            f"The folder's current files carry these `Written` times: {stamps}."
            if stamps
            else "The folder holds no current handoff file."
        )

    said = [
        f"The handoff folder is `{handoff.folder}`, beside this session's "
        f"transcript `{request.transcript}`.",
        f"This session's id is `{request.session}`."
        if request.session
        else "The payload names no session id.",
        f"This session was last cleared at {clear.at}{under}. {clear.left}"
        if clear.at
        else "No clear is recorded for this session.",
        files
    ]

    return Verdict(advice=("handoff",), details={"handoff": " ".join(said)})


def run(request: Request) -> Verdict:
    """
    Adds the skill advisory when the payload runs a project skill, meaning
    one carrying a `SKILL.md` under `.claude/skills/`, and none for
    any other name, adding the facts `facts` gathers when the skill is
    `handoff` and the advisory `Build.advisory` builds when it is `commit`.
    A name listed under a directory prefix, as a session started above the
    worktrees lists `worktrees/24-slug:tighten`, reads as the part after its
    last colon.
    """
    skill = request.skill.rpartition(":")[2]

    if not fullmatch(r"[\w-]+", skill):
        return Verdict()
    if not (Checkout().skills / skill / "SKILL.md").is_file():
        return Verdict()

    return Verdict.merged(
        Verdict(advice=("skill",)),
        facts(request) if skill == "handoff" else Verdict(),
        Checkout.holding(request.cwd).build.advisory
        if skill == "commit" else Verdict()
    )
