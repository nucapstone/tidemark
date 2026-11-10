"""
Pins the matchup steps, covering the gauges the pairs leave out, the
readings each screen counts, the one read of each series both take, and each
gauge's summary of its residuals, an anchor's uncertain mark among it.
"""

from common.matchup import BATH, FAIL, GOOD, Paired
from polars         import DataFrame, col, lit
from pytest         import mark, param
from unittest.mock  import patch

from tidemark.analysis.matchup         import steps
from tidemark.analysis.matchup.pairing import Pairing
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.ratings   import Rating, Ratings, Tier
from tidemark.sources.gauges.series    import ErddapSeries
from tidemark.sources.storage.store    import Snapshot


def given(pairing: Pairing, tier: Tier) -> dict[str, object]:
    """
    Lays out what a step pairing the passes `pairing` holds reads, with the
    Hohonu gauge at Bath rated in `tier`.
    """
    return {
        "config"  : PipelineConfig(window_minutes=pairing.window_minutes),
        "heights" : pairing.passes.with_columns(lit(pairing.station).alias(KEY)),
        "ratings" : rated(tier),
        "series"  : [Snapshot.of(pairing.series)]
    }


def paired_at(levels: list[float], residuals: list[float]) -> DataFrame:
    """
    Pairs passes at the Hohonu gauge at Bath with `levels`, each pass's
    height standing its residual above its level.
    """
    return DataFrame(
        {KEY: [BATH] * len(levels), "level_navd88": levels, "residual": residuals}
    ).with_columns(height_navd88_2010=col("level_navd88") + col("residual"))


def rated(tier: Tier) -> Ratings:
    """
    Rates the Hohonu gauge at Bath in `tier`.
    """
    return Ratings(ratings=[Rating(reason="A case", station=BATH, tier=tier)])


def stationed(anchor: bool = True, uncertainty: float | None = None) -> DataFrame:
    """
    Catalogs the Hohonu gauge at Bath as an anchor or a target, its NAVD 88
    offset as uncertain as `uncertainty`, in meters.
    """
    return DataFrame(
        {"anchor": [anchor], "navd88_offset_uncertainty_m": [uncertainty], KEY: [BATH]},
        schema_overrides = {"navd88_offset_uncertainty_m": float}
    )


@mark.parametrize(
    ("tier", "kept"),
    [(Tier.DROPPED, 0), (Tier.LOWER, 1), (Tier.PENDING, 1)]
)
def test_pairs_leave_out_a_gauge_the_lab_does_not_trust(
    paired : Paired,
    tier   : Tier,
    kept   : int
):
    """
    Asserts that a gauge the lab drops gives no pair, whereas a gauge in any
    other tier keeps its pass.
    """
    pairing = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0)])

    assert steps.pairs(steps.pairings(**given(pairing, tier))).height == kept


@mark.parametrize(
    ("tier", "screen", "removed"),
    [
        (Tier.DROPPED, "dropped", 3),
        (Tier.HIGH, "no_distance", 0),
        (Tier.HIGH, "qartod", 1)
    ]
)
def test_screens_count_what_each_screen_removes(
    paired  : Paired,
    removed : int,
    screen  : str,
    tier    : Tier
):
    """
    Asserts that a dropped gauge counts every reading under `dropped`,
    whereas a kept gauge counts the readings a QARTOD test failed under
    `qartod` and the others at its no-distance level under `no_distance`.
    """
    pairing = paired([GOOD, FAIL, GOOD], [0.0, 0.6, 1.2], [0, 6, 12], [(3, 1.0)])

    assert (BATH, removed, screen) in steps.screens(
        steps.pairings(**given(pairing, tier))
    ).rows()


@mark.parametrize("tier", [Tier.DROPPED, Tier.HIGH])
def test_pairings_read_each_series_once(paired: Paired, tier: Tier):
    """
    Asserts that the pairs and the screens of a gauge come from one read of
    its series, whether the lab keeps the gauge or drops it.
    """
    pairing = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0)])

    with patch.object(
        ErddapSeries,
        "frame",
        autospec    = True,
        side_effect = ErddapSeries.frame
    ) as read:
        steps.pairings(**given(pairing, tier))

    assert read.call_count == 1


@mark.parametrize(
    ("anchor", "uncertainty", "uncertain"),
    [
        (True, None, False),
        (True, 0.001, False),
        (True, 1.31, True),
        (False, 1.31, False)
    ]
)
def test_residuals_summarize_each_gauge_and_mark_an_uncertain_anchor(
    anchor      : bool,
    uncertain   : bool,
    uncertainty : float | None
):
    """
    Asserts that a gauge's summary holds the bias, the standard deviation,
    the root-mean-square and mean absolute differences, the median, and the
    median absolute deviation of its residuals, each rounded to a tenth of
    a millimeter, beside the correlation of its heights with its levels and
    its pass count, and that an anchor is marked uncertain only where its
    offset's uncertainty exceeds the median absolute deviation, whereas a
    target never is.
    """
    pairs = paired_at([1.0, 2.0, 3.0], [-0.10006, 0.20012, 0.60018])

    assert steps.residuals(pairs, rated(Tier.HIGH), stationed(anchor, uncertainty)).row(
        0,
        named = True
    ) == {
        "anchor"        : anchor,
        "bias"          : 0.2334,
        "correlation"   : 0.9998,
        "deviation"     : 0.3513,
        "mad"           : 0.3002,
        "mean_absolute" : 0.3001,
        "median"        : 0.2001,
        "passes"        : 3,
        "rmsd"          : 0.3698,
        "station"       : BATH,
        "tier"          : "high",
        "uncertain"     : uncertain
    }


@mark.parametrize(
    ("levels", "residuals", "empty"),
    [
        param([1.0], [0.1], {"correlation", "deviation"}, id="one pass"),
        param([1.0, 1.0], [0.1, 0.3], {"correlation"}, id="one level")
    ]
)
def test_residuals_leave_a_statistic_empty_where_it_is_undefined(
    empty     : set[str],
    levels    : list[float],
    residuals : list[float]
):
    """
    Asserts that a gauge with a single pass carries no standard deviation
    and no correlation, and that a gauge whose levels never move carries no
    correlation, rather than a value NaN stands for.
    """
    summary = steps.residuals(
        paired_at(levels, residuals),
        rated(Tier.HIGH),
        stationed()
    )

    assert {name for name, value in summary.row(
        0,
        named = True
    ).items() if value is None} == empty

