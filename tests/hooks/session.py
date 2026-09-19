"""
Pins what `hooks.session` adds when a session starts, how it names a
workspace that carries no entry for a session started above the worktrees,
and how it resets the ledger of shown advisories.
"""

from common.hooks import Payload
from pathlib      import Path
from pytest       import MonkeyPatch, fixture, mark

from hooks.paths    import Checkout
from hooks.protocol import Verdict


@fixture
def linked(workspace: Path) -> Path:
    """
    Returns a workspace carrying the `.claude` directory a session started
    there reads its settings, hooks, and skills from, which is the state
    every case starts in except the one about a workspace without it.
    """
    (workspace / ".claude").mkdir()

    return workspace


@mark.parametrize("source", ["startup", "resume", "clear", "compact"])
def test_session_adds_the_standing_context(linked: Path, source: str):
    """
    Pins the session advisory for every start source, against a workspace
    that already carries the entry a session started there would read.
    """
    assert Payload.session(source).verdict() == Verdict(advice=("session",))


def test_session_keeps_the_ledger_across_a_resume(linked: Path):
    """
    Pins that a resumed session, whose transcript still holds the
    advisories, does not see them again.
    """
    Payload.from_agent().context("commit")
    Payload.session("resume", identifier="s1").verdict()
    assert Payload.from_agent().context("commit") is None


def test_session_names_an_entry_the_workspace_is_missing(workspace: Path):
    """
    Pins that a session whose workspace carries no `.claude` is told what
    puts one there, since a session started above the worktrees would
    otherwise read no settings and run under no hook.
    """
    assert Payload.session("startup").verdict() == Verdict(
        advice = ("session", "entry")
    )


@mark.parametrize("source", ["clear", "compact"])
def test_session_shows_advisories_again_after_the_context_resets(
    linked : Path,
    source : str
):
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

    assert Payload.session("startup").verdict() == Verdict(advice=("session",))
