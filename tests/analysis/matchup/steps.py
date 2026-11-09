"""
Pins the matchup steps, covering the gauges the pairs leave out, the
readings each screen counts, the one read of each series both take, and each
gauge's summary of its residuals, an anchor's uncertain mark among it, and
the row each condition of the spreads across the gauges ships.
"""

from common.matchup import BATH, FAIL, GOOD, Paired, TERMS
from common.series  import utc
from datetime       import timedelta
from polars         import DataFrame, concat, lit
from pytest         import mark
from unittest.mock  import patch

from tidemark.analysis.matchup          import steps
from tidemark.analysis.matchup.frames   import Condition
from tidemark.analysis.matchup.measures import Measure, surfaced
from tidemark.analysis.matchup.pairing  import Pairing
from tidemark.analysis.pipeline.config  import Height, Level, PipelineConfig
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.gauges.ratings    import Rating, Ratings, Tier
from tidemark.sources.gauges.series     import ErddapSeries, GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import PassHeightSchema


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


def rated(tier: Tier) -> Ratings:
    """
    Rates the Hohonu gauge at Bath in `tier`.
    """
    return Ratings(ratings=[Rating(reason="A case", station=BATH, tier=tier)])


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
    Asserts that a gauge's summary holds the median and the median absolute
    deviation of its residuals, each rounded to a tenth of a millimeter,
    beside its pass count, and that an anchor is marked uncertain only where
    its offset's uncertainty exceeds that deviation, whereas a target never
    is.
    """
    pairs    = DataFrame({KEY: [BATH] * 3, "residual": [0.10006, 0.20012, 0.60018]})
    stations = DataFrame(
        {
            "anchor": [anchor],
            "navd88_offset_uncertainty_m": [uncertainty],
            KEY: [BATH]
        },
        schema_overrides = {"navd88_offset_uncertainty_m": float}
    )

    assert steps.residuals(pairs, rated(Tier.HIGH), stations).row(0, named=True) == {
        "anchor"    : anchor,
        "mad"       : 0.1001,
        "median"    : 0.2001,
        "passes"    : 3,
        "station"   : BATH,
        "tier"      : "high",
        "uncertain" : uncertain
    }


def test_measurements_bin_each_sample_and_pool_every_one_in_all(rising: GaugeSeries):
    """
    Asserts that the spreads hold a row for every condition, and that the
    `all` row of each correction counts every sample across the passes.
    """
    rows = DataFrame(
        [
            TERMS | {
                "pass_number" : number,
                "time"        : utc(2025, 6, 1) + timedelta(minutes=at)
            }
            for number in (7, 8)
            for at in (1, 2)
        ]
    )
    config  = PipelineConfig(min_passes=2, min_samples=2)
    measure = Measure(
        config = config,
        near   = concat(
            [rows.select(
                surfaced(Level.L2, corrected=corrected, height=Height.SSH_KARIN_2)
            ) for corrected in (
                False, True
            )]
        ).lazy(),
        series = rising
    )

    with patch.object(steps.Measure, "over", return_value=[measure]):
        spreads = steps.measurements(
            config    = config,
            ratings   = rated(Tier.HIGH),
            residuals = DataFrame({"mad": [0.05], KEY: [BATH]}),
            samples   = None,
            series    = [],
            stations  = DataFrame({"anchor": [False], KEY: [BATH]})
        )["spreads"]

    found = {(row["condition"], row["corrected"]): row for row in spreads.to_dicts()}

    assert {condition for condition, _ in found} == set(Condition)
    assert [found["all", corrected]["samples"] for corrected in (False, True)] == [4, 4]


def test_traces_set_each_pair_beside_its_height_and_heading():
    """
    Asserts that each pair keeps its own instant beside every column the
    heights table gives its pass, and that a pass flying within a quarter
    turn of north counts northbound, whereas one flying toward the south
    does not, even where its heading wraps past north.
    """
    keys  = {KEY: [BATH] * 2, "cycle_number": [1, 1], "pass_number": [7, 270]}
    pairs = DataFrame(
        keys
        | {
            "gap_minutes"        : [6.0] * 2,
            "time"               : ["pair"] * 2,
            "height_navd88_2010" : [0.5, 0.6],
            "level_navd88"       : [0.4, 0.4],
            "residual"           : [0.1, 0.2]
        }
    )
    heights = DataFrame(keys).with_columns(
        *(
            lit(None).alias(name)
            for name in PassHeightSchema.to_schema().columns
            if name not in {*keys, "height_ellipsoid", "time"}
        ),
        height_ellipsoid = lit(-28.0),
        time             = lit("height")
    )
    tracks = DataFrame(
        {
            "pass_number"      : [7, 7, 270, 270],
            "velocity_heading" : [350.0, 10.0, 170.0, 200.0]
        }
    )

    traced = steps.traces(tracks, heights, pairs)

    assert traced["northbound"].to_list() == [True, False]
    assert traced["time"].to_list() == ["pair", "pair"]
    assert traced["height_ellipsoid"].to_list() == [-28.0, -28.0]
    assert traced["residual"].to_list() == [0.1, 0.2]
