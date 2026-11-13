"""
Pins how `Measure` measures the departure of each SWOT sample near a gauge
from the gauge's level, covering the height `surfaced` reads at each level
with and without its last correction, the gauge's median taken out of each
product, the samples the coast setting admits, a gauge holding no sample,
the good band the spreads pool, the summary `summarized` gives and the
passes and rows it leaves out, the Expert medians each Level 3 sample takes
from its pass, and the passes the screen sets aside at a gauge.
"""

from common.matchup import BATH, Measuring, TERMS
from common.series  import utc
from datetime       import timedelta
from functools      import partial
from numpy.random   import default_rng
from polars         import DataFrame, Float32, col
from pytest         import approx, mark, param
from types          import SimpleNamespace

from tidemark.analysis.matchup.measures import Measure, summarized, surfaced
from tidemark.analysis.pipeline.config  import Height, Level, PipelineConfig
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.gauges.ratings    import Rating, Ratings, Tier
from tidemark.sources.gauges.series     import GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.samples      import Samples

WELLS = "Hohonu_tide_Wells_ME"
"""
A second gauge a pass crosses beside Bath.
"""


def nearby(
    near     : DataFrame,
    rising   : GaugeSeries,
    screened : DataFrame | None = None
) -> Measure:
    """
    Sets the samples `near` beside the readings of `rising` at the Hohonu
    gauge at Bath, rated high, through `Measure.over`, leaving out each pass
    `screened` names, or none where it names nothing.
    """
    table = SimpleNamespace(
        expert     = SimpleNamespace(rows=col("file") == "Expert"),
        level3     = SimpleNamespace(rows=col("level") == "l3"),
        near       = lambda *_: near.lazy(),
        unsmoothed = SimpleNamespace(
            rows = (col("level") == "l2") & (col("file") == "Unsmoothed")
        )
    )
    table.carrying = partial(Samples.carrying, table)
    (measure,)     = Measure.over(
        config  = PipelineConfig(),
        ratings = Ratings(
            ratings = [Rating(reason="A case", station=BATH, tier=Tier.HIGH)]
        ),
        samples  = SimpleNamespace(paths=[], record=table),
        screened = DataFrame(
            schema = {"cycle_number": int, "pass_number": int, KEY: str}
        ) if screened is None else screened,
        series   = [Snapshot.of(rising)],
        stations = DataFrame({KEY: [BATH]})
    )

    return measure


@mark.parametrize(
    ("level", "corrected", "above"),
    [
        param(Level.L2, False, -27.0 + 28.0 - 0.2 - 0.04 - 0.002, id="l2"),
        param(Level.L2, True, -27.0 + 28.0 - 0.2 - 0.04 - 0.002 + 0.03, id="l2-xover"),
        param(
            Level.L3,
            False,
            0.3 + 0.1 + 0.5 + 0.01 - 0.04 - 0.02,
            id = "l3-uncalibrated"
        ),
        param(Level.L3, True, 0.3 + 0.1 + 0.5 + 0.01 - 0.04, id="l3")
    ]
)
def test_surfaced_reads_the_height_above_the_mean_sea_surface(
    level     : Level,
    corrected : bool,
    above     : float
):
    """
    Asserts that a Level 2 sample's height is `ssh_karin` less the mean sea
    surface and the solid Earth, load, and pole tides, adding the crossover
    correction where corrected, and that a Level 3 sample's adds back the
    atmosphere's response, the ocean tide, and the internal tide, takes out
    the load tide, and takes out the calibration where not corrected.
    """
    row = DataFrame([TERMS]).select(
        surfaced(level, corrected=corrected, height=Height.SSH_KARIN_2)
    ).row(
        0,
        named = True
    )

    assert row["above"] == approx(above)
    assert row["corrected"] is corrected
    assert row["cross_track"] == approx(25.0)
    assert row["baseline"] == {Level.L2: "PID0", Level.L3: "v3.0"}[level]


def test_a_gauge_holding_no_sample_measures_nothing(measured: Measuring):
    """
    Asserts that a gauge with no sample near it gives no differences and
    no summaries.
    """
    measure = measured([])

    assert measure.differences is None
    assert measure.summaries is None


@mark.parametrize(
    ("setting", "coasts", "kept"),
    [
        param(0, (1500.0, -200.0), 2, id="off"),
        param(1, (1500.0, -200.0), 1, id="default"),
        param(1000, (1500.0, -200.0), 1, id="seaward"),
        param(2000, (1500.0,), None, id="every-sample-too-near")
    ]
)
def test_differences_keep_the_samples_the_coast_setting_admits(
    coasts   : tuple[float, ...],
    kept     : int | None,
    measured : Measuring,
    setting  : int
):
    """
    Asserts that every sample counts where `min_coast_distance_m` is zero,
    that a sample nearer the coast than the setting is left out where it is
    set, and that a gauge none of whose samples sits as far out to sea as
    the setting gives no differences.
    """
    differences = measured(
        [
            {
                "coastline_distance" : coast,
                "time"               : utc(2025, 6, 1) + timedelta(minutes=at)
            }
            for at, coast in enumerate(coasts, start=1)
        ],
        config = PipelineConfig(min_coast_distance_m=setting)
    ).differences

    assert (None if differences is None else differences.height) == kept


def test_a_level_3_sample_takes_the_expert_medians_of_its_pass(rising: GaugeSeries):
    """
    Asserts that each Level 3 sample reads the median `load_tide_fes` and
    `swh_karin` of the Expert samples of its cycle and pass, the load tide
    coming out of its height and the wave height standing as its condition.
    """
    near = DataFrame(
        [
            TERMS | {"load_tide_fes": 0.02, "swh_karin": 1.0},
            TERMS | {"load_tide_fes": 0.06, "swh_karin": 2.0},
            TERMS | {
                "file"          : "Unsmoothed",
                "level"         : "l3",
                "load_tide_fes" : None,
                "swh_karin"     : None
            }
        ]
    )
    level3 = nearby(near, rising).near.collect().filter(corrected=False, level="l3")

    assert level3["waves"].to_list() == [1.5]
    assert level3["above"].to_list() == approx([0.3 + 0.1 + 0.5 + 0.01 - 0.04 - 0.02])


@mark.parametrize(
    ("station", "passes"),
    [
        param(BATH, [8], id="screened at the gauge"),
        param(WELLS, [7, 8], id="screened elsewhere")
    ]
)
def test_a_pass_the_screen_sets_aside_leaves_its_samples_out(
    passes  : list[int],
    rising  : GaugeSeries,
    station : str
):
    """
    Asserts that a gauge's samples leave out each pass the screen sets aside
    at that gauge, whereas a pass the screen sets aside at another gauge
    keeps its samples at this one.
    """
    measure = nearby(
        near     = DataFrame([TERMS | {"pass_number": number} for number in (7, 8)]),
        rising   = rising,
        screened = DataFrame({"cycle_number": [1], "pass_number": [7], KEY: [station]})
    )

    assert sorted(set(measure.near.collect()["pass_number"])) == passes


def test_differences_take_out_each_products_median(measured: Measuring):
    """
    Asserts that each sample pairs with the level between the readings
    either side of it, beside the minutes to the nearer one, and that
    the gauge's median of each product and correction comes out of every
    difference.
    """
    differences = measured(
        [{"time": utc(2025, 6, 1) + timedelta(minutes=at)} for at in (1, 2, 4)]
    ).differences

    assert differences["nearest_minutes"].to_list() == [1.0, 2.0, 2.0]
    assert differences["level_navd88"].to_list() == approx([0.1, 0.2, 0.4])
    assert differences["difference"].dtype == Float32
    assert differences["difference"].to_list() == approx([0.1, 0.0, -0.2], abs=1e-6)
    assert set(differences["station"]) == {BATH}


def test_summaries_hold_the_same_bits_in_any_sample_order(measured: Measuring):
    """
    Asserts that the summary of samples read in one order holds exactly the
    floats of the same samples read in another, many of them measured at one
    instant as the pixels of one line are.
    """
    rng      = default_rng(0)
    instants = rng.uniform(0, 360, 20)
    rows     = [
        {
            "pass_number" : 1 + index % 4,
            "ssh_karin_2" : height,
            "time"        : utc(2025, 6, 1) + timedelta(seconds=instants[index % 20])
        }
        for index, height in enumerate(rng.normal(-27.0, 0.1, 4000))
    ]
    summary = partial(measured, config=PipelineConfig(min_passes=4))

    assert summary(rows).summaries[0].equals(summary(rows[::-1]).summaries[0])


@mark.parametrize(
    ("level", "flag", "kept"),
    [
        param(Level.L2, "ssh_karin_2_quality", ("good", "good"), id="l2"),
        param(Level.L3, "quality_flag", ("good", "eclipse"), id="l3")
    ]
)
def test_summaries_pool_the_good_band_about_its_own_median(
    flag     : str,
    kept     : tuple[str, str],
    level    : Level,
    measured : Measuring
):
    """
    Asserts that the samples a gauge keeps for the spreads across gauges
    leave out each sample outside the good band, the band of the height
    `PipelineConfig.height` names on Level 2 and a `quality_flag` of good
    or eclipse on Level 3, and that each kept difference is taken from the
    median of the good samples alone.
    """
    _, pooled = measured(
        [
            {"time": utc(2025, 6, 1) + timedelta(minutes=at), flag: band}
            for at, band in zip((1, 2, 4), (*kept, "bad"), strict=True)
        ],
        level = level
    ).summaries

    assert pooled["difference"].to_list() == approx([0.05, -0.05], abs=1e-6)


def test_summarized_leaves_out_thin_passes_and_rows():
    """
    Asserts that a pass holding fewer than `min_samples` samples of a value
    at one gauge counts toward nothing, however many it holds across the
    gauges, that a value resting on fewer than `min_passes` passes stays
    out, and that the rest report their samples, passes, median absolute
    deviation, and share beyond three of them.
    """
    rows = [
        {
            "band"         : "good",
            "cycle_number" : 1,
            "difference"   : difference,
            "pass_number"  : number,
            KEY            : station
        }
        for number, station, differences in (
            (1, BATH, [0.0, 0.1, -0.1, 0.0]),
            (2, BATH, [0.0, 0.1, -0.1, 0.9]),
            (3, BATH, [0.5]),
            (3, "NWLON_8418150", [0.5])
        )
        for difference in differences
    ] + [
        {
            "band"         : "bad",
            "cycle_number" : 1,
            "difference"   : 0.0,
            "pass_number"  : 1,
            KEY            : BATH
        }
        for _ in range(4)
    ]

    summary = summarized(
        config = PipelineConfig(min_passes=2, min_samples=2),
        frame  = DataFrame(rows),
        keys   = ["band"]
    )

    assert summary.to_dicts() == [
        {
            "band"    : "good",
            "beyond"  : approx(1 / 8),
            "mad"     : approx(0.1),
            "passes"  : 2,
            "samples" : 8
        }
    ]
