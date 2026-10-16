"""
Pins what `hooks.session` adds when a session starts, how it names a missing
entry where the `.claude` above the checkout holds no linked agents or
skills, how it resets the ledger of shown advisories, and how it records a
clear and names the handoff files a clear or a compaction leaves to read.
"""

from common.hooks import Payload, Project
from os           import utime
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param
from re           import fullmatch
from time         import time

from hooks.paths    import Checkout
from hooks.protocol import Verdict


@mark.parametrize("source", ["startup", "resume", "clear", "compact"])
@mark.usefixtures("linked")
def test_session_adds_the_standing_context(source: str):
    """
    Pins the session advisory for every start source, against a workspace
    that already carries the entry a session started there would read.
    """
    assert Payload.session(source).verdict() == Verdict(advice=("session",))


@mark.usefixtures("linked")
def test_session_keeps_the_ledger_across_a_resume():
    """
    Pins that a resumed session, whose transcript still holds the
    advisories, does not see them again.
    """
    Payload.from_agent().context("commit")
    Payload.session("resume", identifier="s1").verdict()
    assert Payload.from_agent().context("commit") is None


@mark.parametrize("present", ["agents", "skills"])
def test_session_names_an_entry_missing_one_link(present: str, workspace: Path):
    """
    Pins that a session is told what relinks the entry where its workspace
    holds one of the `agents` and `skills` links but not the other, since a
    session started there then lists either no skill or no `graybeard`.
    """
    (workspace / ".claude" / present).mkdir(parents=True)

    assert Payload.session().verdict() == Verdict(
        advice = ("session", "entry")
    )


@mark.usefixtures("workspace")
def test_session_names_an_entry_the_workspace_is_missing():
    """
    Pins that a session whose workspace carries no `.claude` is told what
    puts one there, since a session started above the worktrees would
    otherwise read no settings and run under no hook.
    """
    assert Payload.session().verdict() == Verdict(
        advice = ("session", "entry")
    )


def test_session_names_an_entry_whose_links_no_longer_reach_a_checkout(workspace: Path):
    """
    Pins that a session is told what repoints the entry where its workspace
    holds a `.claude` whose links no longer reach a checkout, since that
    directory survives the removal of the worktree it names while every link
    inside it resolves to nothing.
    """
    (workspace / ".claude").mkdir()

    assert Payload.session().verdict() == Verdict(
        advice = ("session", "entry")
    )


@mark.parametrize("source", ["clear", "compact"])
@mark.usefixtures("linked")
def test_session_shows_advisories_again_after_the_context_resets(source: str):
    """
    Pins that a compaction or a clear lets a shown advisory show again.
    """
    shown = [Payload.from_agent().context("commit") is not None for _ in range(2)]
    Payload.session(source, identifier="s1").verdict()
    shown.append(Payload.from_agent().context("commit") is not None)
    assert shown == [True, False, True]


def test_session_names_no_entry_in_a_plain_clone(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Pins that a checkout sitting in no `worktrees` directory takes the
    standing context alone, since nothing sits above a plain clone to link
    into.
    """
    monkeypatch.setattr(
        Checkout,
        "repository",
        classmethod(lambda cls: tmp_path / "checkouts" / "tidemark")
    )

    assert Payload.session().verdict() == Verdict(advice=("session",))


@mark.usefixtures("linked")
def test_a_clear_records_its_time_the_transcript_it_left_and_the_title(
    project: Project
):
    """
    Pins the record a clear writes under the new session id, naming the
    other transcript last written within a minute of the clear, as the one
    the clear left behind.
    """
    left = project.logged("old.jsonl", {"type": "user"})
    project.started("clear").verdict()
    at, previous, title = (project.folder / "clears" / "s2").read_text().splitlines()

    assert (
        bool(fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", at)),
        previous, title
    ) == (True, str(left.resolve()), "tidemark")


@mark.parametrize(
    ("title", "label", "named"),
    [
        param("tidemark", "This session's handoff file", ["tidemark"], id="titled"),
        param("", "The unread files", ["other", "tidemark"], id="untitled")
    ]
)
@mark.usefixtures("linked")
def test_a_clear_names_the_files_it_left_to_read(
    label   : str,
    named   : list[str],
    project : Project,
    title   : str
):
    """
    Pins that a clear names the session's own handoff file where the session
    carries a title, and every current file where it carries none, leaving
    out a previous generation.
    """
    for name in ("other", "tidemark"):
        project.handed(name, "2000-01-01T00:00:00Z")

    (project.folder / "tidemark.prev.md").touch()
    listed = ", ".join(f"`{project.folder / name}.md`" for name in named)

    assert project.started("clear", title).verdict() == Verdict(
        advice  = ("session", "handoff-clear"),
        details = {"handoff-clear": f"{label}: {listed}."}
    )


@mark.parametrize(
    ("previous", "said"),
    [
        param(
            True,
            "The last clear left the previous transcript `{}`.",
            id = "a-previous-transcript"
        ),
        param(
            False,
            "No previous transcript is recorded for the last clear.",
            id = "no-previous-transcript"
        )
    ]
)
@mark.usefixtures("linked")
def test_a_clear_leaving_no_file_to_read_is_lost(
    previous : bool,
    project  : Project,
    said     : str
):
    """
    Pins that a clear made before this session wrote any handoff file adds
    `handoff-lost` beside the previous transcript recorded at the clear, or
    a sentence saying none was.
    """
    left = project.logged("old.jsonl", {"type": "user"}).resolve() if previous else None

    assert project.started("clear").verdict() == Verdict(
        advice  = ("session", "handoff-lost"),
        details = {"handoff-lost": said.format(left)}
    )


@mark.usefixtures("linked")
def test_a_compaction_names_the_session_s_own_file(project: Project):
    """
    Pins that a compaction points the session back at its own handoff file,
    whatever time the file was written, and records no clear.
    """
    written = project.handed("tidemark", "2999-01-01T00:00:00Z")
    verdict = project.started("compact").verdict()

    assert (verdict, (project.folder / "clears").exists()) == (
        Verdict(
            advice  = ("session", "handoff-compact"),
            details = {"handoff-compact": f"This session's handoff file: `{written}`."}
        ),
        False
    )


@mark.usefixtures("linked")
def test_a_clear_names_the_session_s_own_file_whenever_written(project: Project):
    """
    Pins that a clear names the session's own handoff file whatever time
    its `Written` row holds, leaving the choice between reading the file and
    rebuilding it to the skill.
    """
    written = project.handed("tidemark", "2999-01-01T00:00:00Z")

    assert project.started("clear").verdict() == Verdict(
        advice  = ("session", "handoff-clear"),
        details = {"handoff-clear": f"This session's handoff file: `{written}`."}
    )


@mark.parametrize("source", ["startup", "resume", "compact"])
@mark.usefixtures("linked")
def test_a_start_with_no_file_to_name_adds_no_handoff_advisory(
    project : Project,
    source  : str
):
    """
    Pins that a fresh start, a resume, and a compaction with no file of the
    session's add nothing about a handoff, since only a clear can lose one.
    """
    assert project.started(source).verdict() == Verdict(advice=("session",))


@mark.usefixtures("linked")
def test_a_start_removes_each_clear_recorded_more_than_a_week_ago(project: Project):
    """
    Pins that every start removes the clears recorded more than a week ago
    and keeps the recent ones.
    """
    stale = project.cleared("old", "2000-01-01T00:00:00Z")
    fresh = project.cleared("new", "2026-10-16T12:00:00Z")
    older = time() - 8 * 86400
    newer = time() - 6 * 86400
    utime(stale, (older, older))
    utime(fresh, (newer, newer))
    project.started("startup").verdict()

    assert (stale.exists(), fresh.exists()) == (False, True)
