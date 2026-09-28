"""
Pins the `tidemark timetable` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from collections.abc import Callable
from common.cli      import invoke
from pathlib         import Path
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark

from tidemark.storage.cache  import Store
from tidemark.swot.timetable import Timetable


@fixture
def rebuilding(monkeypatch: MonkeyPatch) -> Callable[[Timetable], None]:
    """
    Hands a test the means to pose what a rebuild would compute, without
    reading a fetched pass.

    Returns:
        A function pointing `Timetable.computed` at the record it is given.
    """
    def point(live: Timetable):
        """
        Points `Timetable.computed` at `live`.
        """
        monkeypatch.setattr(
            Timetable,
            "computed",
            classmethod(lambda cls, config=None: live)
        )

    return point


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
def test_the_timetable_command_exits_on_whether_the_record_matches(
    capsys     : CaptureFixture,
    dropped    : int,
    rebuilding : Callable,
    timetabled : Path
):
    """
    Asserts that `tidemark timetable --check` exits zero when a rebuild
    matches the record the package ships and 1 when a look has gone from it,
    printing a line for the table that differs.
    """
    shipped = Timetable.shipped()
    rebuilding(shipped.model_copy(update={"looks": shipped.looks.slice(dropped)}))

    assert invoke("timetable", "--check").code == dropped
    assert ("looks holds" in capsys.readouterr().out) == bool(dropped)


def test_the_timetable_command_refuses_a_fetch_that_kept_no_pass(
    capsys     : CaptureFixture,
    data       : Store,
    timetabled : Path
):
    """
    Asserts that the command exits 1 over a clone that fetched no pass,
    saying so and writing nothing, so a rebuild never empties the record the
    package ships.
    """
    before = (timetabled / "looks.parquet").read_bytes()

    assert invoke("timetable").code == 1
    assert "kept no pass" in capsys.readouterr().out
    assert (timetabled / "looks.parquet").read_bytes() == before


def test_the_timetable_command_writes_only_when_it_is_not_checking(
    rebuilding : Callable,
    timetabled : Path
):
    """
    Asserts that a rebuild writes the record it computed and names the looks
    it wrote, and that the check mode leaves every file as it found it.
    """
    shipped = Timetable.shipped()
    looks   = shipped.looks.slice(1)
    before  = (timetabled / "looks.parquet").read_bytes()

    rebuilding(shipped.model_copy(update={"looks": looks}))
    invoke("timetable", "--check")

    assert (timetabled / "looks.parquet").read_bytes() == before
    assert invoke("timetable").unwrapped == (
        f"Wrote {len(looks)} looks, {looks['seen'].sum()} of them in the record"
    )
    assert Timetable.shipped().looks.equals(looks)
