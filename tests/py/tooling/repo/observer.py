"""
Pins `observe`, which runs one table check in a release's interpreter and
records the frames it compared for the parent to verify, with the check
stood in for over the shipped tables.
"""

from collections.abc import Callable
from io              import StringIO
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param, raises
from rich.console    import Console

from tidemark.analysis.matchup.findings import Findings
from tidemark.analysis.matchup.measures import Measure
from tidemark.analysis.pipeline.config  import Reduction
from tidemark.analysis.pipeline.graph   import Graph
from tidemark.site.identity.terminal    import Screen
from tidemark.sources.storage.tables    import Tables
from tidemark.sources.swot.heights      import Gathered
from tidemark.tooling.repo              import observer
from tidemark.tooling.repo.verification import Completion


@fixture
def screen(monkeypatch: MonkeyPatch) -> Screen:
    """
    Puts back every method `observe` wraps for the life of its process,
    stands in for the `Reduction.kept` that the historical release defines,
    and stands in for the terminal the check reports through.

    Returns:
        A screen printing into memory.
    """
    for owner, name in (
        (Gathered, "read"),
        (Graph, "destination"),
        (Screen, "drifted"),
        (Tables, "drift")
    ):
        monkeypatch.setattr(owner, name, owner.__dict__[name])
    monkeypatch.setattr(Measure.differences, "func", Measure.differences.func)
    monkeypatch.setattr(
        Reduction,
        "kept",
        lambda reduction, heights: heights,
        raising = False
    )

    return Screen(console=Console(file=StringIO()), errors=Console(file=StringIO()))


def test_the_observer_records_the_frames_a_check_compares(
    monkeypatch : MonkeyPatch,
    screen      : Screen,
    tmp_path    : Path
):
    """
    Asserts that a check returning through its comparison leaves the shipped
    and live frame of each table, beside its completion and exit.
    """
    monkeypatch.setattr(
        observer,
        "measure",
        lambda *, check: screen.drifted(Findings.shipped().drift(Findings.shipped()))
    )

    assert observer.observe("measure", tmp_path, False) == 0

    completed = Completion.model_validate_json(
        (tmp_path / "completed.json").read_bytes()
    )
    completed.validate_run("measure", 0, "2.0.0")

    assert {path.name for path in tmp_path.glob("*.parquet")} == {
        f"Findings.{table}.{side}.parquet"
        for table in Findings.model_fields
        for side in ("live", "shipped")
    }


@mark.parametrize(
    "command, historical, reported, refusal",
    [
        param(
            "measure",
            False,
            lambda screen: screen.drifted(["spreads moved"]),
            "outside the captured tables",
            id = "other-differences"
        ),
        param(
            "measure",
            False,
            lambda screen: 0,
            "did not return through its comparison",
            id = "no-report"
        ),
        param(
            "compare",
            True,
            lambda screen: screen.drifted([]),
            "Missing sample selections",
            id = "no-selection"
        )
    ]
)
def test_the_observer_refuses_a_check_it_cannot_vouch_for(
    command     : str,
    historical  : bool,
    monkeypatch : MonkeyPatch,
    refusal     : str,
    reported    : Callable[[Screen], int],
    screen      : Screen,
    tmp_path    : Path
):
    """
    Asserts that a check reporting differences its tables do not hold,
    skipping its report, or selecting no samples on a historical release
    leaves no completion behind.
    """
    monkeypatch.setattr(observer, command, lambda *, check: reported(screen))

    with raises(ValueError, match=refusal):
        observer.observe(command, tmp_path, historical)

    assert not (tmp_path / "completed.json").exists()
