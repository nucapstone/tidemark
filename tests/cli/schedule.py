"""
Pins the `tidemark schedule` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from collections.abc import Callable
from common.cli      import invoke
from pathlib         import Path
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark

from tidemark.storage.store import Store
from tidemark.swot.schedule import Schedule


@fixture
def rebuilding(monkeypatch: MonkeyPatch) -> Callable[[Schedule], None]:
    """
    Hands a test the means to pose what a rebuild would compute, without
    reading a fetched pass.

    Returns:
        A function pointing `Schedule.computed` at the schedule it is given.
    """
    def point(live: Schedule):
        """
        Points `Schedule.computed` at `live`.
        """
        monkeypatch.setattr(
            Schedule,
            "computed",
            classmethod(lambda cls, config=None: live)
        )

    return point


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
def test_the_schedule_command_exits_on_whether_the_schedule_matches(
    capsys     : CaptureFixture,
    dropped    : int,
    rebuilding : Callable[[Schedule], None],
    scheduled  : Path
):
    """
    Asserts that `tidemark schedule --check` exits zero when a rebuild
    matches the schedule the package ships and 1 when a look has gone from
    it, printing a line for the table that differs.
    """
    shipped = Schedule.shipped()
    rebuilding(shipped.model_copy(update={"looks": shipped.looks.slice(dropped)}))

    assert invoke("schedule", "--check").code == dropped
    assert ("looks holds" in capsys.readouterr().out) == bool(dropped)


def test_the_schedule_command_refuses_a_fetch_that_kept_no_pass(
    capsys    : CaptureFixture,
    data      : Store,
    scheduled : Path
):
    """
    Asserts that the command exits 1 over a clone that fetched no pass,
    saying so and writing nothing, so a rebuild never empties the schedule
    the package ships.
    """
    before = (scheduled / "looks.parquet").read_bytes()

    assert invoke("schedule").code == 1
    assert "kept no pass" in capsys.readouterr().out
    assert (scheduled / "looks.parquet").read_bytes() == before


def test_the_schedule_command_writes_only_when_it_is_not_checking(
    rebuilding : Callable[[Schedule], None],
    scheduled  : Path
):
    """
    Asserts that a rebuild writes the schedule it computed and names the
    looks it wrote, and that the check mode leaves every file as it found
    it.
    """
    shipped = Schedule.shipped()
    looks   = shipped.looks.slice(1)
    before  = (scheduled / "looks.parquet").read_bytes()

    rebuilding(shipped.model_copy(update={"looks": looks}))
    invoke("schedule", "--check")

    assert (scheduled / "looks.parquet").read_bytes() == before
    assert invoke("schedule").unwrapped == (
        f"Wrote {len(looks)} looks due, {looks['seen'].sum()} of them held"
    )
    assert Schedule.shipped().looks.equals(looks)
