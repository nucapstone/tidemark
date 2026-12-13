"""
Pins the matchup steps, covering the gauges the pairs leave out, the
readings each screen counts, the one read of each series both take, each
gauge's summary of its residuals over the passes near their median, an
anchor's uncertain mark among it, the hourly levels of a gauge beside its
neighbor's, and the row each condition of the spreads across the gauges
ships.
"""

from common.matchup import BATH, FAIL, GOOD, HEADLESS, Measuring, Paired, flagged
from common.series  import utc
from common.tides   import TIDED, tidal
from contextlib     import nullcontext
from datetime       import timedelta
from math           import hypot, inf, nextafter, pi, sqrt
from polars         import DataFrame, col, concat, lit
from pytest         import approx, mark, param
from statistics     import NormalDist
from unittest.mock  import patch

from tidemark.analysis.matchup           import steps
from tidemark.analysis.matchup.frames    import Condition
from tidemark.analysis.matchup.neighbors import Neighbor, Neighbors
from tidemark.analysis.matchup.pairing   import Pairing
from tidemark.analysis.pipeline.config   import Level, PipelineConfig
from tidemark.analysis.tides.frames      import READ
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.ratings     import Rating, Ratings, Tier
from tidemark.sources.gauges.series      import ErddapSeries
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.swot.frames        import PassHeightSchema, Temporality

# Six residuals at -1, 0, and 1 m hold the median at 0 and the median absolute
# deviation at 1 m, so the screen's limit is `max_deviations` scaled deviations.
LIMIT = PipelineConfig().max_deviations / NormalDist().inv_cdf(0.75)


def given(pairing: Pairing, tier: Tier) -> dict[str, object]:
    """
    Lays out what a step pairing the passes `pairing` holds reads, with the
    Hohonu gauge at Bath rated in `tier`.
    """
    return {
        "config"    : PipelineConfig(window_minutes=pairing.window_minutes),
        "heads"     : HEADLESS,
        "heights"   : pairing.passes.with_columns(lit(pairing.station).alias(KEY)),
        "neighbors" : Neighbors(neighbors=[]),
        "ratings"   : rated(tier),
        "series"    : [Snapshot.of(pairing.series)],
        "stations"  : stationed().with_columns(latitude=lit(43.9))
    }


def heighted(
    passes  : int          = 10,
    sigma   : float | None = None,
    *,
    product : str = Level.L3,
    stream  : str = Temporality.REPROC
) -> DataFrame:
    """
    Gives each of `passes` at the Hohonu gauge at Bath a land shift as
    uncertain as `sigma`, in meters, read from `product` in `stream`.
    """
    return DataFrame(
        {
            "cycle_number"     : 1,
            "land_shift_sigma" : [sigma] * passes,
            "pass_number"      : range(passes),
            "product"          : product,
            "stream"           : stream,
            KEY                : [BATH] * passes
        },
        schema_overrides = {"land_shift_sigma": float}
    )


def paired_at(
    levels    : list[float],
    residuals : list[float],
    *,
    product   : str = Level.L3,
    stream    : str = Temporality.REPROC
) -> DataFrame:
    """
    Pairs passes at the Hohonu gauge at Bath with `levels`, each pass's
    height standing its residual above its level, read from `product` in
    `stream`.
    """
    return DataFrame(
        {
            KEY            : [BATH] * len(levels),
            "cycle_number" : 1,
            "level_navd88" : levels,
            "pass_number"  : range(len(levels)),
            "product"      : product,
            "residual"     : residuals,
            "stream"       : stream
        }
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


def summarized(residuals: list[float]) -> dict[str, object]:
    """
    Summarizes the residuals of passes at the Hohonu gauge at Bath, a target
    rated high, each pass at a level a meter above the last, under the
    default settings.
    """
    return steps.residuals(
        PipelineConfig(),
        heighted(),
        paired_at([float(level) for level in range(len(residuals))], residuals),
        rated(Tier.HIGH),
        stationed(anchor=False)
    ).row(0, named=True)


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
    its pass count, the screen keeping every pass, and that an anchor is
    marked uncertain only where its offset's uncertainty exceeds the median
    absolute deviation, whereas a target never is.
    """
    assert steps.residuals(
        PipelineConfig(),
        heighted(),
        paired_at([1.0, 2.0, 3.0], [-0.10006, 0.20012, 0.60018]),
        rated(Tier.HIGH),
        stationed(anchor, uncertainty)
    ).row(
        0,
        named = True
    ) == {
        "anchor"        : anchor,
        "bias"          : 0.2334,
        "correlation"   : 0.9998,
        "deviation"     : 0.3513,
        "level_sigma"   : None,
        "mad"           : 0.3002,
        "mean_absolute" : 0.3001,
        "median"        : 0.2001,
        "passes"        : 3,
        "product"       : Level.L3,
        "rmsd"          : 0.3698,
        "screened"      : 0,
        "station"       : BATH,
        "stream"        : Temporality.REPROC,
        "tier"          : "high",
        "uncertain"     : uncertain
    }


@mark.parametrize(
    ("levels", "residuals", "empty"),
    [
        param([1.0], [0.1], {"correlation", "deviation", "level_sigma"}, id="one pass"),
        param([1.0, 1.0], [0.1, 0.3], {"correlation"}, id="one level")
    ]
)
def test_residuals_leave_a_statistic_empty_where_it_is_undefined(
    empty     : set[str],
    levels    : list[float],
    residuals : list[float]
):
    """
    Asserts that a gauge with a single pass carries no standard deviation,
    no level uncertainty, and no correlation, and that a gauge whose levels
    never move carries no correlation, rather than a value NaN stands for.
    """
    summary = steps.residuals(
        PipelineConfig(),
        heighted(sigma=0.01),
        paired_at(levels, residuals),
        rated(Tier.HIGH),
        stationed()
    )

    assert {name for name, value in summary.row(
        0,
        named = True
    ).items() if value is None} == empty


@mark.parametrize(
    ("residuals", "passes", "screened", "bias", "median"),
    [
        param(
            [0.01, 0.02, 0.03, 0.04, 0.05, 240.0, 250.0],
            5,
            2,
            0.03,
            0.03,
            id = "a few gross passes"
        ),
        param(
            [0.01, 0.02, 0.03, 100.0, 110.0, 120.0, 130.0],
            7,
            0,
            65.7229,
            100.0,
            id = "a majority of gross passes"
        )
    ]
)
def test_residuals_screen_out_the_passes_far_from_the_median(
    bias      : float,
    median    : float,
    passes    : int,
    residuals : list[float],
    screened  : int
):
    """
    Asserts that a gauge whose gross passes are few keeps only the others,
    so its bias and median return to them, whereas a gauge whose gross
    passes are most of them keeps every pass, since the median and the
    spread the screen reads sit among the gross passes.
    """
    summary = summarized(residuals)

    assert (
        summary["passes"],
        summary["screened"],
        summary["bias"],
        summary["median"]
    ) == (passes, screened, bias, median)


@mark.parametrize(
    ("residuals", "passes", "screened"),
    [
        param([-1.0, -1.0, 0.0, 0.0, 1.0, 1.0, LIMIT], 7, 0, id="exactly at the limit"),
        param(
            [-1.0, -1.0, 0.0, 0.0, 1.0, 1.0, nextafter(LIMIT, inf)],
            6,
            1,
            id = "just past the limit"
        ),
        param([0.0, 0.0, 0.0, 0.001], 3, 1, id="most at one value")
    ]
)
def test_residuals_keep_a_pass_exactly_at_the_screens_limit(
    passes    : int,
    residuals : list[float],
    screened  : int
):
    """
    Asserts that the screen keeps a pass exactly `max_deviations` scaled
    deviations from the gauge's median and screens out one any further, and
    that where most residuals share one value, only the passes at that value
    stay.
    """
    summary = summarized(residuals)

    assert (summary["passes"], summary["screened"]) == (passes, screened)


def test_hourly_sets_each_gauge_with_passes_beside_its_neighbor(paired: Paired):
    """
    Asserts that the hourly levels hold a gauge with a pass beside its
    neighbor's level over the hours both hold, and leave out a gauge with no
    pass and one whose neighbor's series the fetch has not kept.
    """
    neighbor = "Hohonu_tide_Jordans_Pier_ME"
    pairing  = paired([GOOD] * 4, [0.2, 0.2, 0.6, 0.6], [0, 6, 60, 66], [(3, 1.0)])
    nearby   = flagged(
        flags   = [GOOD, GOOD],
        levels  = [0.1, 0.5],
        minutes = [0, 60],
        station = neighbor
    )
    entries = Neighbors(
        neighbors = [
            Neighbor(neighbor=neighbor, reason="A case", station=BATH),
            Neighbor(neighbor=BATH, reason="A case", station=neighbor),
            Neighbor(neighbor="NWLON_8413320", reason="A case", station=BATH)
        ]
    )

    hours = steps.hourly(
        config    = PipelineConfig(),
        neighbors = entries,
        pairs     = steps.pairs(steps.pairings(**given(pairing, Tier.HIGH))),
        series    = [Snapshot.of(pairing.series), Snapshot.of(nearby)]
    )

    assert hours.select(KEY, "neighbor", "level_navd88", "neighbor_navd88").rows() == [
        (BATH, neighbor, 0.2, 0.1),
        (BATH, neighbor, 0.6, 0.5)
    ]


@mark.parametrize(
    ("anchor", "land", "uncertainty", "expected"),
    [
        param(
            True,
            0.0069,
            0.018,
            hypot(0.0069, 0.0127, 0.018, sqrt(pi / 2) * 0.1 / sqrt(5)),
            id = "every term"
        ),
        param(
            True,
            0.0069,
            None,
            hypot(0.0069, 0.0127, sqrt(pi / 2) * 0.1 / sqrt(5)),
            id = "no datum uncertainty stated"
        ),
        param(True, None, 0.018, None, id="no rate uncertainty recorded"),
        param(False, 0.0069, 0.018, None, id="a target")
    ]
)
def test_an_anchor_s_level_carries_the_uncertainty_of_its_tie_and_of_its_median(
    anchor      : bool,
    expected    : float | None,
    land        : float | None,
    uncertainty : float | None
):
    """
    Asserts that an anchor's level uncertainty adds in quadrature those
    of its land shift, of GEOID18, of its NAVD 88 offset where the catalog
    states one, and of the median of its residuals, exceeding the largest of
    them, and that a target, or an anchor whose land shift carries none, has
    no level uncertainty.
    """
    summary = steps.residuals(
        PipelineConfig(),
        heighted(sigma=land),
        paired_at(
            [float(level) for level in range(5)],
            [-0.1, -0.1, 0.0, 0.1, 0.1]
        ),
        rated(Tier.HIGH),
        stationed(anchor, uncertainty)
    ).row(0, named=True)

    assert summary["level_sigma"] == (expected and approx(expected, abs=5e-5))
    assert expected is None or summary["level_sigma"] > max(0.0127, uncertainty or 0)


def test_measurements_bin_each_sample_and_pool_every_one_in_all(measured: Measuring):
    """
    Asserts that the spreads hold a row for every condition, and that the
    `all` row of each correction counts every sample across the passes.
    """
    config  = PipelineConfig(min_passes=2, min_samples=2)
    measure = measured(
        [
            {"pass_number": number, "time": utc(2025, 6, 1) + timedelta(minutes=at)}
            for number in (7, 8)
            for at in (1, 2)
        ],
        config    = config,
        corrected = (False, True)
    )

    with patch.object(steps.Measure, "over", return_value=nullcontext([measure])):
        spreads = steps.measurements(
            config = config,
            heads  = HEADLESS,
            pairs  = paired_at([0.0], [0.0]).with_columns(
                cycle_number = lit(1),
                pass_number  = lit(7)
            ),
            ratings  = rated(Tier.HIGH),
            samples  = None,
            series   = [],
            stations = DataFrame({"anchor": [False], KEY: [BATH]})
        )["spreads"]

    found = {(row["condition"], row["corrected"]): row for row in spreads.to_dicts()}

    assert {condition for condition, _ in found} == set(Condition)
    assert [found["all", corrected]["samples"] for corrected in (False, True)] == [4, 4]


def test_residuals_summarize_each_product_and_stream_apart():
    """
    Asserts that the residuals summarize each product and stream at a gauge
    apart, so a gauge read on both levels, and in two streams of one, gives
    a row for each, none of them averaging two.
    """
    read = [
        (Level.L2, Temporality.FORWARD, 0.02),
        (Level.L2, Temporality.REPROC, 0.01),
        (Level.L3, Temporality.REPROC, 0.05)
    ]
    summary = steps.residuals(
        PipelineConfig(),
        concat(
            [
                heighted(3, product=product, stream=stream).with_columns(
                    cycle_number = lit(cycle)
                )
                for cycle, (product, stream, _) in enumerate(read)
            ]
        ),
        concat(
            [
                paired_at(
                    levels    = [1.0, 2.0, 3.0],
                    product   = product,
                    residuals = [shift] * 3,
                    stream    = stream
                ).with_columns(cycle_number=lit(cycle))
                for cycle, (product, stream, shift) in enumerate(read)
            ]
        ),
        rated(Tier.HIGH),
        stationed(anchor=False)
    )

    assert summary.select("product", "stream", "median", "passes").sort(
        "product",
        "stream"
    ).rows() == [(product, stream, shift, 3) for product, stream, shift in read]


def test_the_pairings_fit_each_gauge_s_tide_in_the_pass_that_pairs_it(data: object):
    """
    Asserts that `pairings` fits each gauge's tide from the same one pass
    over the gauges that pairs it, so the gauge keeps its constituents and
    each pass the tide's reading.
    """
    series, _ = tidal()
    instants  = [utc(2025, 6, 1, 1), utc(2025, 6, 15, 7, 12), utc(2025, 6, 30, 23)]
    matched   = steps.pairings(
        config  = PipelineConfig(gap_hours=[1], gap_trials=5),
        heads   = HEADLESS,
        heights = DataFrame(
            {
                "cycle_number"       : 1,
                "height_navd88_2010" : 0.5,
                "pass_number"        : range(len(instants)),
                "product"            : Level.L3,
                "stream"             : Temporality.REPROC,
                "time"               : instants,
                KEY: TIDED
            }
        ),
        neighbors = Neighbors(neighbors=[]),
        ratings   = Ratings(ratings=[]),
        series    = [Snapshot.of(series)],
        stations  = DataFrame({"anchor": [True], "latitude": [43.9], KEY: [TIDED]})
    )

    assert "M2" in matched["constituents"]["constituent"].to_list()
    assert matched["pairs"]["tide_navd88"].null_count() == 0


def test_the_pairings_set_each_pass_s_correction_beside_its_residual(data: object):
    """
    Asserts that `pairings` sets the correction `Shared.read` gives a pass
    beside its pair and leaves it at zero at each pass the correction does
    not reach.
    """
    series, _ = tidal()
    instants  = [utc(2025, 6, 1, 1), utc(2025, 6, 15, 7, 12), utc(2025, 6, 30, 23)]
    keys      = ["cycle_number", "pass_number", KEY]

    with patch.object(
        steps.Shared,
        "read",
        return_value = DataFrame(
            {
                "cycle_number" : [1],
                "pass_number"  : [1],
                "shared"       : [0.25],
                KEY            : [TIDED]
            }
        )
    ) as read:
        matched = steps.pairings(
            config  = PipelineConfig(gap_hours=[1], gap_trials=5),
            heads   = HEADLESS,
            heights = DataFrame(
                {
                    "cycle_number"       : 1,
                    "height_navd88_2010" : 0.5,
                    "pass_number"        : range(len(instants)),
                    "product"            : Level.L3,
                    "stream"             : Temporality.REPROC,
                    "time"               : instants,
                    KEY: TIDED
                }
            ),
            neighbors = Neighbors(neighbors=[]),
            ratings   = Ratings(ratings=[]),
            series    = [Snapshot.of(series)],
            stations  = DataFrame({"anchor": [True], "latitude": [43.9], KEY: [TIDED]})
        )

    assert matched["pairs"].sort(keys)["shared"].to_list() == [0.0, 0.25, 0.0]
    assert read.call_args.args[1].height == len(instants)


def test_traces_set_each_pair_beside_its_height_heading_and_screen():
    """
    Asserts that each pair keeps its own instant beside every column the
    heights table gives its pass, that a pass flying within a quarter turn
    of north counts northbound, whereas one flying toward the south does
    not, even where its heading wraps past north, and that each pass the
    screen sets aside at its gauge is marked screened.
    """
    keys = {
        "product"      : [Level.L3] * 3,
        KEY            : [BATH] * 3,
        "cycle_number" : [1, 1, 2],
        "pass_number"  : [7, 270, 7]
    }
    pairs = DataFrame(
        keys
        | {
            "gap_minutes"        : [6.0] * 3,
            "shared"             : [0.0] * 3,
            "stream"             : [Temporality.REPROC] * 3,
            "time"               : ["pair"] * 3,
            "gauge_navd88"       : [0.4, 0.4, 0.4],
            "height_navd88_2010" : [0.5, 0.6, 240.4],
            "level_navd88"       : [0.4, 0.4, 0.4],
            "residual"           : [0.1, 0.2, 240.0]
        }
        | dict.fromkeys(
            [*READ, "tide_error"],
            [None] * 3
        )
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

    traced = steps.traces(PipelineConfig(), tracks, heights, pairs)

    assert traced["northbound"].to_list() == [True, False, True]
    assert traced["time"].to_list() == ["pair"] * 3
    assert traced["height_ellipsoid"].to_list() == [-28.0] * 3
    assert traced["residual"].to_list() == [0.1, 0.2, 240.0]
    assert traced["screened"].to_list() == [False, False, True]


@mark.usefixtures("data")
def test_the_pairings_level_a_stepped_gauge_before_its_step():
    """
    Asserts that the pairings step adds the offset its neighbor measures to
    each reading before a gauge's step, so a pass before the step pairs with
    the level after it.
    """
    minutes  = [0, 20, 60, 120, 180]
    neighbor = "Hohonu_tide_Jordans_Pier_ME"
    matched  = steps.pairings(
        config  = PipelineConfig(),
        heads   = HEADLESS,
        heights = DataFrame(
            {
                "product"            : [Level.L3] * 2,
                "stream"             : [Temporality.REPROC] * 2,
                "cycle_number"       : [1, 1],
                "height_navd88_2010" : [1.0, 1.0],
                "pass_number"        : [0, 0],
                KEY    : [BATH, neighbor],
                "time" : [utc(2025, 6, 1, 0, 10)] * 2
            }
        ),
        neighbors = Neighbors(
            neighbors = [
                Neighbor(
                    neighbor = neighbor,
                    reason   = "A case",
                    settled  = utc(2025, 6, 1, 1, 45),
                    shifted  = utc(2025, 6, 1, 1, 30),
                    station  = BATH
                )
            ]
        ),
        ratings = Ratings(ratings=[]),
        series  = [
            Snapshot.of(flagged([GOOD] * 5, [1.0, 1.0, 1.0, 0.6, 0.6], minutes, BATH)),
            Snapshot.of(flagged([GOOD] * 5, [0.0] * 5, minutes, neighbor))
        ],
        stations = DataFrame(
            {"anchor": [False] * 2, "latitude": [43.9] * 2, KEY: [BATH, neighbor]}
        )
    )

    assert steps.pairs(matched).filter(
        col(KEY) == BATH
    )["level_navd88"].item() == approx(0.6)
