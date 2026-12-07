"""
Pins that each table the sweep of the height's settings feeds passes the
schema its step checks it against, covering the scores, the spreads, the
choices, the groups, the pick, the radii, and the learning curves.
"""

from common.scores import SITES
from datetime      import UTC, datetime
from polars        import DataFrame, col, duration, lit
from pytest        import MonkeyPatch, fixture, mark

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.scores          import steps
from tidemark.analysis.scores.frames   import Axis
from tidemark.analysis.scores.grids    import Choice, Grid
from tidemark.analysis.scores.heldout  import HeldOut
from tidemark.sources.gauges.frames    import KEY

pytestmark = mark.usefixtures("data")

GRID = Grid(
    choices = [
        Choice(
            name   = "radius",
            reason = "Two radii",
            values = [{"radius_m": 3_000}, {"radius_m": 5_000}]
        )
    ],
    plain_radius_m = 20_000,
    transferred    = []
)

# Each gauge's noise in units of a setting's amplitude, two passes on each
# of four tracks, whose median is zero.
NOISE = [1.0, -1.0, 2.0, -2.0, 0.5, -0.5, 1.5, -1.5]


@fixture
def sweep(monkeypatch: MonkeyPatch) -> HeldOut:
    """
    Scores the radius of 3 km, taking 4 cm of scatter, beside the default
    of 5 km, taking 5 cm, at every anchor and every gauge scored apart, with
    the shipped grid swapped for one of those two radii.
    """
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)
    config = PipelineConfig()

    return HeldOut(
        config    = config,
        default   = 1,
        residuals = DataFrame(
            [
                {
                    "cycle_number" : cycle,
                    "pass_number"  : 10 + cycle // 2,
                    "residual"     : 0.2 + noise * amplitude,
                    "setting"      : setting,
                    KEY            : station
                }
                for setting, amplitude in enumerate((0.04, 0.05))
                for station in config.scored_gauges
                for cycle, noise in enumerate(NOISE)
            ]
        ),
        sites = SITES
    )


@mark.parametrize(
    "step",
    ["chosen", "grouped", "pick", "radii", "scores", "spread_scores", "transfers"]
)
def test_each_table_reading_the_sweep_passes_its_schema(step: str, sweep: HeldOut):
    """
    Asserts that each step reading the sweep alone returns a table holding
    rows, which the step checks against its schema as it returns it.
    """
    assert not getattr(steps, step)(sweep).is_empty()


def test_the_learning_curves_pass_their_schema(sweep: HeldOut):
    """
    Asserts that the `learning` step draws both curves of the picked setting
    from each pass's instant, one pass every two days, in a table its schema
    accepts.
    """
    instants = sweep.residuals.select(KEY, "cycle_number", "pass_number").with_columns(
        time = lit(datetime(2024, 1, 1, tzinfo=UTC)) + duration(
            days = 2 * col("cycle_number")
        )
    )

    assert set(
        steps.learning(instants, steps.pick(sweep), sweep)["axis"]
    ) == set(Axis)
