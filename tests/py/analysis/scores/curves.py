"""
Pins how `Curves` draws the learning curves of one setting, covering the
datum error over each anchor's first passes and first days, a count past an
anchor's record reading all of it, and the margin the curve enters.
"""

from common.scores import SITES
from datetime      import datetime, timedelta
from math          import sqrt
from polars        import DataFrame
from pytest        import approx, mark

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.scores.curves   import Curves
from tidemark.analysis.scores.heldout  import HeldOut
from tidemark.sources.gauges.frames    import KEY

pytestmark = mark.usefixtures("data")
# Each anchor's residuals in meters, in the order of their instants, one pass
# every two days on alternating tracks, the first two 4 cm high and the rest
# settling on a level of 20 cm.
# The meters each anchor's first residual sits above the first of
# `RESIDUALS`, in the order `scored_anchors` lists them.
RAISED    = [0.0, 0.01, 0.02, 0.03, 0.04]
RESIDUALS = [0.24, 0.24, 0.20, 0.21, 0.19, 0.20]
START     = datetime(2024, 1, 1)


def curves() -> Curves:
    """
    Draws the curves of setting 1 over every anchor holding `RESIDUALS`, its
    first raised by its share of `RAISED`, the last anchor holding one pass
    fewer than the rest.
    """
    config = PipelineConfig()
    rows   = [
        {
            "cycle_number" : cycle,
            "pass_number"  : 10 + cycle % 2,
            "residual"     : residual + (raised if cycle == 0 else 0.0),
            "setting"      : 1,
            "time"         : START + timedelta(days=2 * cycle),
            KEY            : station
        }
        for station, raised in zip(config.scored_anchors, RAISED, strict=True)
        for cycle, residual in enumerate(
            RESIDUALS[:-1] if station == config.scored_anchors[-1] else RESIDUALS
        )
    ]
    frame = DataFrame(rows)

    return Curves(
        held = HeldOut(
            config    = config,
            default   = 1,
            residuals = frame.drop("time"),
            sites     = SITES
        ),
        instants = frame.select(KEY, "cycle_number", "pass_number", "time"),
        setting  = 1
    )


def test_a_curve_stays_within_its_margin_from_the_count_it_enters():
    """
    Asserts that the margin sits above the datum error on the full record,
    since the two tracks differ, and that the passes curve is within it from
    the first count whose datum and every later one sit under it.
    """
    drawn  = curves()
    passes = drawn.frame.filter(axis="passes")
    inside = passes["datum"] <= drawn.margin

    assert drawn.margin > passes["datum"][-1]
    assert passes["within"].to_list() == [
        inside[place:].all() for place in range(passes.height)
    ]


def test_the_days_curve_counts_the_first_pass_s_day_as_the_first():
    """
    Asserts that the days curve runs to the day of each anchor's last pass,
    two days apart from the first, and reads one pass over the first two
    days and two over the first three.
    """
    frame  = curves().frame
    days   = frame.filter(axis="days")
    passes = frame.filter(axis="passes")

    assert days["count"].max() == 11
    assert days.filter(count=2)["datum"].item() == passes["datum"][0]
    assert days.filter(count=3)["datum"].item() == passes["datum"][1]


def test_the_passes_curve_reads_each_anchor_s_first_passes():
    """
    Asserts that the datum error over the first pass is the root-mean-square
    across the anchors of each one's first residual less the network offset
    of 0.205 m, the median of the other anchors' medians, 3.5 cm plus its
    share of `RAISED`, as is the root-mean-square departure, and over the
    first four passes 2 cm, the median of 0.24, 0.24, 0.20, and 0.21 less
    that offset, at every anchor.
    """
    passes = curves().frame.filter(axis="passes")
    first  = sqrt(sum((0.24 + raised - 0.205) ** 2 for raised in RAISED) / len(RAISED))

    assert passes["count"].to_list() == list(range(1, 7))
    assert passes["datum"][0] == approx(first)
    assert passes["rms"][0] == approx(first)
    assert passes["datum"][3] == approx(0.225 - 0.205)
