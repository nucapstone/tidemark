"""
Pins the `tidemark excerpt` command, covering what it writes, what it
reports under `--check`, and the status each mode exits with.
"""

from common.cli import invoke
from pathlib    import Path
from pytest     import CaptureFixture, MonkeyPatch, mark

from tidemark.swot.example import Example


def copying(live: Example, monkeypatch: MonkeyPatch):
    """
    Points `Example.computed` at `live`, so a test poses what a copy would
    hold without reading a fetched pass.
    """
    monkeypatch.setattr(
        Example,
        "computed",
        classmethod(lambda cls, catalog=None: live)
    )


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
@mark.usefixtures("excerpted")
def test_the_excerpt_command_exits_on_whether_the_copy_matches(
    capsys      : CaptureFixture,
    dropped     : int,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark excerpt --check` exits zero when a copy matches
    the example the package ships and 1 when a sample has gone from it,
    printing a line naming the counts.
    """
    copying(Example(samples=Example.shipped().samples.slice(dropped)), monkeypatch)

    assert invoke("excerpt", "--check").code == dropped
    assert ("in a copy from the fetch" in capsys.readouterr().out) == bool(dropped)


@mark.usefixtures("data")
def test_the_excerpt_command_refuses_a_fetch_that_kept_no_sample(
    capsys    : CaptureFixture,
    excerpted : Path
):
    """
    Asserts that the command exits 1 over a clone that fetched no pass,
    saying so and writing nothing, so a copy never empties the example the
    package ships.
    """
    before = (excerpted / "example.parquet").read_bytes()

    assert invoke("excerpt").code == 1
    assert "kept no sample" in capsys.readouterr().out
    assert (excerpted / "example.parquet").read_bytes() == before


def test_the_excerpt_command_writes_only_when_it_is_not_checking(
    excerpted   : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a copy writes the samples it holds and names how many, and
    that the check mode leaves the file as it found it.
    """
    samples = Example.shipped().samples.slice(1)
    before  = (excerpted / "example.parquet").read_bytes()

    copying(Example(samples=samples), monkeypatch)
    invoke("excerpt", "--check")

    assert (excerpted / "example.parquet").read_bytes() == before
    assert invoke(
        "excerpt"
    ).unwrapped == f"Wrote {len(samples)} samples of pass {Example.PASS}"
    assert Example.shipped().samples.equals(samples)
