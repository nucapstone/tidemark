"""
Pins `Tape`, covering what a recording keeps and leaves out, the response a
replay builds and the address it refuses, the bytes the same answers write,
and how `Fetched.answered` consults the tape `Fetched.taping` holds open.
"""

from common.services import Answered, Answering, taped
from pathlib         import Path
from pytest          import mark, param, raises
from re              import escape

from tidemark.sources.services.exceptions import Unrecorded
from tidemark.sources.services.schemas    import Fetched
from tidemark.sources.services.tapes      import Tape

HOST  = "service.test"
ASKED = f"https://{HOST}/asked"


def test_a_recording_keeps_the_answer_of_a_host_it_names_and_no_other(
    answering : Answering,
    tmp_path  : Path
):
    """
    Asserts that a recording keeps the body and the content type of an
    answer from a host `hosts` names, under the address holding its query,
    and leaves off the tape the answer of any other host, which the caller
    reads all the same.
    """
    answering(
        Fetched,
        Answered(content=b"kept", headers={"Content-Type": "text/csv"}),
        Answered(content=b"left")
    )
    tape = Tape(directory=tmp_path, hosts=frozenset({HOST}))

    with Fetched.taping(tape):
        Fetched.answered(ASKED, station="a b")
        left = Fetched.answered("https://elsewhere.test/asked")

    assert (tape.bodies, tape.kinds, left.content) == (
        {f"{ASKED}?station=a+b": b"kept"},
        {f"{ASKED}?station=a+b": "text/csv"},
        b"left"
    )


def test_a_replay_answers_as_the_service_did_and_sends_nothing(
    answering : Answering,
    tmp_path  : Path
):
    """
    Asserts that a replay hands the caller a response carrying the recorded
    body, content type, and address, asking no session at all, as a read
    through `json`, `text`, and `url` finds it.
    """
    answering(Fetched)
    taped(tmp_path, (f"{ASKED}?station=a", b'{"held": "caf\xc3\xa9"}'))

    with Fetched.taping(Tape.played(tmp_path)):
        answer = Fetched.answered(ASKED, station="a")

    assert (
        answer.json(),
        answer.text, answer.url, answer.status_code,
        answer.headers["Content-Type"],
        answering.calls(Fetched)
    ) == (
        {"held": "café"},
        '{"held": "café"}',
        f"{ASKED}?station=a",
        200, "application/json",
        []
    )


def test_a_tape_is_let_go_once_the_block_ends_however_it_ends(tmp_path: Path):
    """
    Asserts that a request sent after a block raising reaches no tape.
    """
    with raises(ValueError), Fetched.taping(Tape(directory=tmp_path)):
        raise ValueError

    assert Fetched.tape.get() is None


@mark.parametrize(
    "held",
    [
        param((), id="no index"),
        param(((f"{ASKED}?station=other", b"{}"),), id="another address")
    ]
)
def test_a_replay_refuses_an_address_it_holds_no_answer_for(
    held     : tuple[tuple[str, bytes], ...],
    tmp_path : Path
):
    """
    Asserts that a replay naming an address the tape holds no answer for
    raises naming the address, in a directory holding another's answer or no
    index at all, rather than asking a service.
    """
    if held:
        taped(tmp_path, *held)

    with (
        raises(Unrecorded, match=escape(f"{ASKED}?station=a")),
        Fetched.taping(Tape.played(tmp_path))
    ):
        Fetched.answered(ASKED, station="a")


def test_a_tape_writes_over_the_answers_before_it_and_leaves_the_manifest(
    tmp_path: Path
):
    """
    Asserts that writing a tape removes each answer an earlier tape wrote
    that this one no longer holds, keeping the directory's manifest beside
    the new answers, and that `files` names the index and each body.
    """
    (tmp_path / "manifest.json").write_text("{}", encoding="utf-8")
    taped(tmp_path, (f"{ASKED}?gone", b"gone"))
    tape = taped(tmp_path, (f"{ASKED}?kept", b"kept"))

    assert {path.name for path in tmp_path.iterdir()} == {
        "manifest.json",
        Tape.index,
        tape.body(f"{ASKED}?kept").name
    }
    assert Tape.played(tmp_path).files() == [
        tmp_path / Tape.index,
        tape.body(f"{ASKED}?kept")
    ]


def test_the_same_answers_write_the_same_files_whatever_order_they_arrive_in(
    tmp_path: Path
):
    """
    Asserts that two tapes holding the same answers, recorded in opposite
    orders, write the same files holding the same bytes.
    """
    answers = ((f"{ASKED}?a", b"first"), (f"{ASKED}?b", b"second"))

    def held(tape: Tape) -> dict[str, bytes]:
        """
        Reads each file of `tape` under its name.
        """
        return {path.name: path.read_bytes() for path in tape.files()}

    assert held(taped(tmp_path / "one", *answers)) == held(
        taped(tmp_path / "other", *reversed(answers))
    )
