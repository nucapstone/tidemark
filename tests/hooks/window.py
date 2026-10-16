"""
Pins the advisory `hooks.window` adds as the context fills, reading the
input token counts of the last assistant message in the main conversation
from the tail of a posed transcript, and the silence it keeps wherever the
transcript carries no usage it can read.
"""

from common.hooks import Payload, Project, assistant
from pytest       import MonkeyPatch, mark, param

from hooks.protocol import Verdict
from hooks.window   import Fill

BOUNDARY = {"subtype": "compact_boundary", "type": "system"}
USER     = {"type": "user", "message": {"content": "next"}}


@mark.parametrize(
    ("entries", "tokens"),
    [
        param([assistant(10, 500_000, 20)], 500_030, id="the-three-counts-summed"),
        param([assistant(1), USER, assistant(7)], 7, id="the-last-assistant-message"),
        param([assistant(9), assistant(0)], 9, id="past-a-synthetic-message"),
        param(
            [assistant(9), assistant(4, isSidechain=True)],
            9,
            id = "past-a-subagent-line"
        ),
        param([assistant(9), BOUNDARY, USER], None, id="after-a-compaction"),
        param([{"type": "assistant", "message": {"usage": {}}}], None, id="no-counts"),
        param(
            [assistant(9), {"type": "assistant", "message": {"usage": {}}}],
            None,
            id = "a-later-message-lacking-its-counts"
        ),
        param([USER], None, id="no-assistant-message"),
        param([], None, id="an-empty-transcript")
    ]
)
def test_usage_reads_the_last_assistant_message(
    entries : list[dict],
    project : Project,
    tokens  : int | None
):
    """
    Pins which line the usage comes from, and that a compaction boundary
    after it or a message lacking its counts leaves no usage.
    """
    fill = Fill.read(project.logged("own.jsonl", *entries))

    assert (fill and fill.tokens) == tokens


def test_each_band_shows_once_per_context(project: Project):
    """
    Pins that a band's advisory reaches the session once, however many
    prompts follow at the same fill, through the ledger every advisory goes
    through.
    """
    project.logged("own.jsonl", assistant(550_000))
    payload = Payload.prompt(session_id="s1", transcript_path=str(project.transcript))
    shown   = [payload.verdict().delivered(payload.request) for _ in range(2)]

    assert (shown[0] is not None, shown[1]) == (True, None)


@mark.parametrize(
    ("filler", "tokens"),
    [param(1, 3, id="within-the-tail"), param(40, None, id="past-the-tail")]
)
def test_usage_reads_no_further_back_than_the_tail(
    filler      : int,
    monkeypatch : MonkeyPatch,
    project     : Project,
    tokens      : int | None
):
    """
    Pins that the read covers the last `tail` bytes alone, so an assistant
    message further back than that leaves no usage rather than a stale one.
    """
    monkeypatch.setattr(Fill, "tail", 1024)
    fill = Fill.read(project.logged("own.jsonl", assistant(3), *[USER] * filler))

    assert (fill and fill.tokens) == tokens


def test_the_prompt_is_silent_without_a_transcript():
    """
    Pins that a payload naming no transcript adds nothing.
    """
    assert Payload.prompt().verdict() == Verdict()


@mark.parametrize(
    ("tokens", "advice"),
    [
        param(499_999, (), id="just-under-half"),
        param(500_000, ("handoff-50",), id="half"),
        param(599_999, ("handoff-50",), id="just-under-60"),
        param(600_000, ("handoff-60",), id="sixty-percent"),
        param(990_000, ("handoff-60",), id="nearly-full")
    ]
)
def test_the_prompt_takes_the_highest_band_reached(
    advice  : tuple[str, ...],
    project : Project,
    tokens  : int
):
    """
    Pins the band each fill reaches, the percentage the details carry, and
    no advisory below half.
    """
    project.logged("own.jsonl", assistant(tokens))
    percent = tokens * 100 // Fill.window

    assert Payload.prompt(transcript_path=str(project.transcript)).verdict() == Verdict(
        advice  = advice,
        details = {key: f"It stands at {percent}%." for key in advice}
    )


def test_usage_is_none_for_a_missing_transcript(project: Project):
    """
    Pins that a transcript the hook cannot open leaves no usage rather than
    failing the prompt.
    """
    assert Fill.read(project.root / "absent.jsonl") is None


def test_usage_passes_over_a_line_that_is_not_json(project: Project):
    """
    Pins that a torn or foreign line between the assistant message and the
    transcript's end leaves the usage readable.
    """
    path = project.logged("own.jsonl", assistant(12))

    with path.open("a", encoding="utf-8") as stream:
        stream.write("{not json\n")

    assert Fill.read(path) == Fill(12)
