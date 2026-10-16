"""
Pins the replies `Verdict.reply` builds, the ledger that shows each advisory
once per session and agent, the checks that reject a malformed payload,
rule, or table on read, and the handoff folder and the clear records it
keeps beside a session's transcript.
"""

from common.hooks import Payload, Project
from datetime     import UTC, datetime, timedelta
from os           import utime
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param, raises

from hooks.protocol import Advice, Clear, Handoff, Rule, Verdict


def test_a_clear_is_recorded_and_read_back(project: Project):
    """
    Pins the round trip `record` writes and `recorded` reads, and the empty
    record a session with no clear or no id reads.
    """
    handoff = Handoff(project.transcript)
    handoff.record("s2", "tidemark")

    assert (
        handoff.recorded("s2").title,
        handoff.recorded("s3"),
        handoff.recorded(""),
        Handoff().recorded("s2")
    ) == ("tidemark", Clear(), Clear(), Clear())


def test_a_clear_record_that_cannot_be_read_is_empty(tmp_path: Path):
    """
    Pins that a missing record reads as an empty one rather than failing the
    session's start.
    """
    assert Clear.read(tmp_path / "absent") == Clear()


def test_a_repeated_advisory_shows_on_every_reply():
    """
    Pins that an advisory `advice.toml` lists under `repeated` reaches every
    reply, while the ledger still drops a counted one it carries beside it.
    """
    texts = Advice.declared().context
    shown = [Payload.from_agent().context("handoff", "commit") for _ in range(2)]

    assert shown == [f"{texts['handoff']} {texts['commit']}", texts["handoff"]]


def test_a_repeated_key_naming_no_advisory_is_rejected():
    """
    Pins that a `repeated` entry naming no `[context]` key fails on load.
    """
    declared = {
        "anywhere"  : [],
        "context"   : {"real": "x"},
        "deny"      : {},
        "repeated"  : ["absent"],
        "routes"    : [],
        "rules"     : [],
        "scratch"   : {
            "busy_minutes" : 1,
            "floor_gib"    : 1,
            "idle_days"    : 1,
            "builds"       : []
        },
        "workspace" : []
    }

    with raises(ValueError):
        Advice.parsed(declared)


def test_a_rule_key_the_table_lacks_is_rejected():
    """
    Pins that a path rule naming a `[context]` key the table does not carry
    fails on load, so a misspelled key never raises inside a running hook.
    """
    declared = {
        "anywhere"  : [],
        "context"   : {"real": "x"},
        "deny"      : {},
        "routes"    : [],
        "rules"     : [{"advice": "absent", "patterns": ["a"]}],
        "scratch"   : {
            "busy_minutes" : 1,
            "floor_gib"    : 1,
            "idle_days"    : 1,
            "builds"       : []
        },
        "workspace" : []
    }

    with raises(ValueError):
        Advice.parsed(declared)


def test_reply_appends_the_details_of_an_advisory_after_its_own_text():
    """
    Pins that the text a verdict holds under an advisory's key follows that
    advisory's own text in the reply, while an advisory holding none reads
    alone.
    """
    context = Advice.declared().context
    verdict = Verdict(
        advice  = ("disk", "commit"),
        details = {"disk": "The largest are `x`."}
    )
    reply = Payload.from_agent().reply(verdict)

    assert reply["hookSpecificOutput"]["additionalContext"] == (
        f"{context['disk']} The largest are `x`. {context['commit']}"
    )


def test_reply_denies_with_the_reason_from_advice():
    """
    Pins the shape of a denial and the text it carries.
    """
    denial = {
        "hookEventName"            : "PreToolUse",
        "permissionDecision"       : "deny",
        "permissionDecisionReason" : Advice.declared().deny["push"]
    }
    assert Payload.from_agent().reply(Verdict(deny="push")) == {
        "hookSpecificOutput": denial
    }


def test_reply_joins_advisories_under_the_payload_event():
    """
    Pins the shape of added context, its event, and the order of its texts.
    """
    context   = Advice.declared().context
    expansion = Payload({"hook_event_name": "UserPromptExpansion"})
    assert expansion.reply(Verdict(advice=("skill", "session"))) == {
        "hookSpecificOutput": {
            "additionalContext" : f"{context['skill']} {context['session']}",
            "hookEventName"     : "UserPromptExpansion"
        }
    }


@mark.parametrize(
    "outcomes",
    [{}, {"advice": "commit", "deny": "push"}],
    ids = ["neither", "both"]
)
def test_a_rule_names_exactly_one_outcome(outcomes: dict):
    """
    Pins that a rule naming no outcome and one naming both are each rejected
    on load, so neither reaches a running hook as a missing key.
    """
    with raises(ValueError):
        Rule(patterns=("x",), **outcomes)


@mark.parametrize(
    "body",
    [
        param({"tool_name": 1}, id="a-top-level-field"),
        param({"tool_input": {"command": ["git", "stash"]}}, id="a-tool-input-field"),
        param({"cwd": 1}, id="the-working-directory")
    ]
)
def test_a_payload_field_that_is_not_a_string_is_rejected(body: dict):
    """
    Pins that a field a hook reads as a string fails on read when the
    payload carries another type there, so a malformed payload raises before
    any hook reads it.
    """
    with raises(ValueError):
        Payload(body).request


def test_reply_records_nothing_until_the_caller_delivers_it():
    """
    Pins that building a reply leaves the ledger untouched, so a caller that
    only inspects one does not consume the advisory, and that `delivered` is
    what marks it.
    """
    verdict = Verdict(advice=("commit",))
    built   = [Payload.from_agent().reply(verdict) for _ in range(2)]
    marked  = Payload.from_agent().context("commit")

    assert (built[0] == built[1] is not None, marked is not None) == (True, True)


@mark.parametrize(
    ("logged", "transcript"),
    [
        param("own.jsonl", Path("/work/own.jsonl"), id="a-relative-path"),
        param(
            "/elsewhere/own.jsonl",
            Path("/elsewhere/own.jsonl"),
            id = "an-absolute-path"
        ),
        param("", None, id="no-path")
    ]
)
def test_a_transcript_path_reads_against_the_session_s_directory(
    logged     : str,
    transcript : Path | None
):
    """
    Pins that the payload's transcript joins its own `cwd`, since the hook
    runs inside the checkout rather than where the session works, and that a
    payload naming none carries none.
    """
    body = {"cwd": "/work", "session_title": "tidemark"} | (
        {"transcript_path": logged} if logged else {}
    )

    request = Payload(body).request

    assert (request.transcript, request.title) == (transcript, "tidemark")


@mark.parametrize(
    ("text", "clear"),
    [
        param(
            "t\n/x/old.jsonl\nname",
            Clear(at="t", previous="/x/old.jsonl", title="name"),
            id = "whole"
        ),
        param("t", Clear(at="t"), id="a-time-alone"),
        param("t\n\nname", Clear(at="t", title="name"), id="no-previous-transcript")
    ]
)
def test_a_clear_record_reads_back_as_written(clear: Clear, text: str, tmp_path: Path):
    """
    Pins that a record reads back from the lines it writes, each missing
    line read as an empty string.
    """
    path = tmp_path / "s1"
    path.write_text(text, encoding="utf-8")

    assert (Clear.read(path), clear.body) == (clear, text)


def test_reply_repeats_a_denial():
    """
    Pins that every blocked call carries its reason.
    """
    blocked = Verdict(deny="stash")
    assert Payload.from_agent().reply(blocked) == Payload.from_agent().reply(blocked)


def test_reply_returns_nothing_for_an_empty_verdict():
    """
    Pins that a verdict with nothing to say prints nothing.
    """
    assert Payload.from_agent().reply(Verdict()) is None


def test_reply_shows_each_advisory_once_per_session_and_agent():
    """
    Pins that a repeated advisory is dropped within one agent's session,
    while a subagent and a new session each see it once.
    """
    shown = [
        Payload.from_agent().context("commit"),
        Payload.from_agent().context("commit"),
        Payload.from_agent().context("commit", "skill"),
        Payload.from_agent(agent_id="a1").context("commit"),
        Payload.from_agent(session_id="s2").context("commit")
    ]
    texts = Advice.declared().context
    assert shown == [
        texts["commit"],
        None,
        texts["skill"],
        texts["commit"],
        texts["commit"]
    ]


@mark.parametrize(
    ("rows", "stamp"),
    [
        param("| Written | 2026-10-16T12:00:00Z |", "2026-10-16T12:00:00Z", id="a-row"),
        param(
            "| Written    |   2026-10-16T12:00:00Z   |",
            "2026-10-16T12:00:00Z",
            id = "padded"
        ),
        param("| Session | x |", "", id="no-row")
    ]
)
def test_the_written_time_reads_from_the_header_table(
    rows     : str,
    stamp    : str,
    tmp_path : Path
):
    """
    Pins the time the `Written` row holds, padding and all, and an empty
    string for a file carrying no such row.
    """
    path = tmp_path / "x.md"
    path.write_text(f"| Header | Value |\n|---|---|\n{rows}\n", encoding="utf-8")

    assert Handoff.stamp(path) == stamp


@mark.parametrize(
    ("title", "cleared", "kept"),
    [
        param(
            "tidemark",
            "2026-10-16T12:00:00Z",
            ["tidemark"],
            id = "written-before-the-clear"
        ),
        param("tidemark", "2026-10-16T10:00:00Z", [], id="written-after-the-clear"),
        param("tidemark", "", ["tidemark"], id="no-clear-recorded"),
        param("", "2026-10-16T12:00:00Z", ["other", "tidemark"], id="no-title")
    ]
)
def test_a_clear_keeps_each_file_written_before_it(
    cleared : str,
    kept    : list[str],
    project : Project,
    title   : str
):
    """
    Pins which files a clear leaves to read back, the session's own where it
    carries a title and every current one where it does not, leaving out a
    file written after the clear and keeping one carrying no `Written` row.
    """
    project.handed("tidemark", "2026-10-16T11:00:00Z")
    project.handed("other")

    if cleared:
        project.cleared("s2", cleared)

    assert [path.stem for path in Handoff(project.transcript).kept("s2", title)] == kept


@mark.parametrize(
    ("offsets", "previous"),
    [
        param({"near.jsonl": 30}, "near.jsonl", id="one-near-the-clear"),
        param({"near.jsonl": 30, "nearer.jsonl": 5}, "nearer.jsonl", id="the-newest"),
        param({"far.jsonl": -600}, None, id="none-within-a-minute")
    ]
)
def test_the_transcript_a_clear_left_is_the_newest_near_it(
    offsets  : dict[str, int],
    previous : str | None,
    project  : Project
):
    """
    Pins that the transcript a clear left behind is the newest other one
    last written within a minute of the clear, leaving out this session's
    own and any written long before.
    """
    cleared = datetime(2026, 10, 16, 12, tzinfo=UTC)

    for name, seconds in offsets.items():
        moment = (cleared - timedelta(seconds=seconds)).timestamp()
        utime(project.logged(name, {"type": "user"}), (moment, moment))

    moment = cleared.timestamp()
    utime(project.transcript, (moment, moment))
    found = Handoff(project.transcript).outgoing(cleared)

    assert (found and found.name) == previous


def test_reply_shows_every_advisory_without_a_ledger(monkeypatch: MonkeyPatch):
    """
    Pins that the advisories repeat when `HOOKS_STATE_DIR` is unset.
    """
    monkeypatch.delenv("HOOKS_STATE_DIR")
    verdict = Verdict(advice=("commit",))
    replies = [Payload.from_agent().reply(verdict) for _ in range(2)]

    assert replies[0] == replies[1] is not None


def test_the_current_files_leave_out_each_previous_generation(project: Project):
    """
    Pins that a `.prev.md` generation and a file that is not Markdown are
    never current, and that the rest list in name order.
    """
    files = [project.handed(name) for name in ("zeta", "alpha")]
    (project.folder / "alpha.prev.md").touch()
    (project.folder / "notes.txt").touch()

    assert Handoff(project.transcript).current == sorted(files)


def test_the_handoff_folder_sits_beside_the_resolved_transcript(
    project  : Project,
    tmp_path : Path
):
    """
    Pins that the folder follows a link to the transcript's real folder, and
    that a payload naming no transcript has no folder.
    """
    linked = tmp_path / "linked.jsonl"
    linked.symlink_to(project.transcript)

    assert (Handoff(linked).folder, Handoff().folder) == (
        project.transcript.resolve().parent / "handoff",
        None
    )


def test_the_transcript_a_clear_left_passes_over_what_it_cannot_read(project: Project):
    """
    Pins that a dangling link among the transcripts is passed over rather
    than failing the clear, and that a payload naming no transcript finds
    none.
    """
    cleared = datetime(2026, 10, 16, 12, tzinfo=UTC)
    moment  = cleared.timestamp()
    utime(project.logged("near.jsonl", {"type": "user"}), (moment, moment))
    (project.root / "gone.jsonl").symlink_to(project.root / "absent.jsonl")
    found = Handoff(project.transcript).outgoing(cleared)

    assert (found and found.name, Handoff().outgoing(cleared)) == ("near.jsonl", None)


def test_the_written_time_of_a_file_that_cannot_be_read_is_empty(tmp_path: Path):
    """
    Pins that a missing file reads as carrying no `Written` time.
    """
    assert Handoff.stamp(tmp_path / "absent.md") == ""
