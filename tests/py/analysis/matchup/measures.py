"""
Pins how `Measure` measures the departure of each SWOT sample near a gauge
from the gauge's level, covering the height `surfaced` reads at each level
with and without its last correction, the gauge's median taken out of each
product, the samples the coast setting admits, a gauge holding no sample,
the good band the spreads pool, the summary `summarized` gives and the
passes and rows it leaves out, the Expert medians each Level 3 sample takes
from its pass, the passes the screen sets aside at a gauge, and the memory
reading every gauge's samples one gauge at a time holds, and the heads of
its own passes a gauge the heads setting names takes.
"""

from collections.abc import Iterator
from common.matchup  import BATH, HEADLESS, Measuring, TERMS, UNSCREENED, sampled
from common.peaks    import crowded, growth, held, read
from common.series   import utc
from contextlib      import AbstractContextManager
from datetime        import timedelta
from functools       import partial
from numpy.random    import default_rng
from pathlib         import Path
from polars          import DataFrame, Float32, lit, read_parquet_schema
from pytest          import MonkeyPatch, TempPathFactory, approx, fixture, mark, param
from tempfile        import TemporaryDirectory
from types           import SimpleNamespace

from tidemark.analysis.matchup.measures import Measure, corrections, summarized, surfaced
from tidemark.analysis.pipeline.config  import Head, HeadSource, Height, Level, PipelineConfig
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.gauges.ratings    import Rating, Ratings, Tier
from tidemark.sources.gauges.series     import ErddapSeries, GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import SampleSchema

pytestmark = mark.reads("src/tidemark")

BOUND = 0.85
SOLID = 0.002 * 0.4746501
WELLS = "Hohonu_tide_Wells_ME"
"""
`BOUND` is the largest share of what a read holding the samples near 160
gauges at once grows by that `Measure.over` may grow by reading them one
gauge at a time on the same Polars pool. It sits near the midpoint between
0.713, the most that read reached over 14 runs, and 1.10, what it reached
in one run with `Measure.over` collecting the terms of every gauge at once,
on a 32-core host, where the pool alone takes about 1.3 GB.
`SOLID` is the part of the pole tide of `TERMS` the ground's own motion
holds, in meters. `WELLS` is a second gauge a pass crosses beside Bath.
"""


def aside(
    monkeypatch : MonkeyPatch,
    sample      : dict[str, object],
    tmp_path    : Path
) -> AbstractContextManager[Iterator[Measure]]:
    """
    Sets `sample` near Bath through `Measure.over`, which writes the samples
    near the gauges aside under `tmp_path`.

    Returns:
        The block `Measure.over` opens.
    """
    monkeypatch.setattr(
        "tidemark.analysis.matchup.measures.TemporaryDirectory",
        partial(TemporaryDirectory, dir=tmp_path)
    )

    return Measure.over(
        config  = PipelineConfig(),
        heads   = HEADLESS,
        ratings = Ratings(ratings=[]),
        samples = SimpleNamespace(
            paths  = [],
            record = sampled(DataFrame([sample | {KEY: BATH}]).lazy())
        ),
        screened = UNSCREENED,
        series   = [
            SimpleNamespace(paths=[Path(BATH)], record=ErddapSeries(station=BATH))
        ],
        stations = DataFrame({KEY: [BATH]})
    )


@mark.parametrize("corrected", [False, True])
@mark.parametrize(
    ("height", "given", "band", "pass_height"),
    [
        (Height.SSH_KARIN, -26.0, "suspect", -26.0 + 0.03),
        (Height.SSH_KARIN_2, -27.0, "degraded", -27.0 + 0.03),
        param(
            None,
            -27.0,
            "degraded",
            -27.0 + 0.03 - 0.2 - 0.04 - SOLID + 0.03014375,
            id = "default"
        )
    ]
)
def test_surfaced_removes_the_crust_tides_for_every_level_2_height(
    band        : str,
    corrected   : bool,
    given       : float,
    height      : Height | None,
    pass_height : float
):
    """
    Asserts that the departure reads the chosen height and its own band,
    defaulting to `ssh_karin_2`. It removes the solid Earth, load and body
    pole tides even when the pass height keeps them. Only the default pass
    height also removes the permanent tide, adding 30.14375 mm at 45° north.
    """
    config = PipelineConfig() if height is None else PipelineConfig(height=height)
    sample = TERMS | {
        "latitude"            : 45.0,
        "ssh_karin_2_quality" : "degraded",
        "ssh_karin_quality"   : "suspect"
    }
    row = DataFrame([sample]).select(
        *surfaced(Level.L2, corrected=corrected, height=config.height),
        SampleSchema.rebuilt(config, Level.L2).alias("pass_height")
    ).row(0, named=True)

    assert row["above"] == approx(
        given + 28.0 - 0.2 - 0.04 - SOLID + (0.03 if corrected else 0.0),
        abs = 1e-7
    )
    assert row["band"] == band
    assert row["pass_height"] == approx(pass_height, abs=1e-7)
    assert row["corrected"] is corrected
    assert row["cross_track"] == approx(25.0)
    assert row["baseline"] == "PID0"


@mark.parametrize("corrected", [False, True])
def test_surfaced_restores_the_terms_the_level_3_anomaly_leaves_out(corrected: bool):
    """
    Asserts that a Level 3 sample adds back the atmosphere's response, the
    ocean tide, the internal tide and the ocean part of the pole tide, takes
    out the load tide and takes out the calibration unless corrected.
    """
    row = DataFrame([TERMS | {"level": "l3", "quality_flag": "eclipse"}]).select(
        surfaced(Level.L3, corrected=corrected, height=Height.SSH_KARIN_2)
    ).row(0, named=True)

    assert row["above"] == approx(
        0.3 + 0.1 + 0.5 + 0.01 - 0.04 + 0.002 - SOLID - (0.0 if corrected else 0.02),
        abs = 1e-7
    )
    assert row["band"] == "eclipse"
    assert row["corrected"] is corrected
    assert row["cross_track"] == approx(25.0)
    assert row["baseline"] == "v3.0"


@mark.parametrize("level", list(Level))
@mark.parametrize(
    "missing",
    [
        param({}, id="every-term"),
        param({"calibration": None, "height_cor_xover": None}, id="no-correction")
    ]
)
def test_corrections_read_each_sample_once_with_both_heights(
    level   : Level,
    missing : dict[str, object]
):
    """
    Asserts that `corrections` reads a sample as one row holding the height
    `surfaced` reads without the last correction and then with it, a null in
    place of either height whose terms hold none, beside every other term as
    `surfaced` reads it.
    """
    sample = DataFrame([TERMS | missing], schema=DataFrame([TERMS]).schema)
    row    = sample.select(corrections(Height.SSH_KARIN_2, level)).row(0, named=True)
    either = [
        sample.select(surfaced(level, corrected=each, height=Height.SSH_KARIN_2)).row(
            0,
            named = True
        )
        for each in (False, True)
    ]

    assert row == either[0] | {
        name: [read[name] for read in either] for name in ("above", "corrected")
    }


def nearby(
    near     : DataFrame,
    rising   : GaugeSeries,
    screened : DataFrame | None = None
) -> DataFrame:
    """
    Sets the samples `near` beside the readings of `rising` at the Hohonu
    gauge at Bath, rated high, through `Measure.over`, leaving out each pass
    `screened` names, or none where it names nothing.

    Returns:
        The samples the gauge's `Measure` reads, collected before the folder
        `Measure.over` writes them to is removed.
    """
    with Measure.over(
        config  = PipelineConfig(),
        heads   = HEADLESS,
        ratings = Ratings(
            ratings = [Rating(reason="A case", station=BATH, tier=Tier.HIGH)]
        ),
        samples = SimpleNamespace(
            paths  = [],
            record = sampled(near.lazy().with_columns(lit(BATH).alias(KEY)))
        ),
        screened = UNSCREENED if screened is None else screened,
        series   = [Snapshot.of(rising)],
        stations = DataFrame({KEY: [BATH]})
    ) as measures:
        (measure,) = measures

        return measure.near.collect()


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


def test_a_gauge_holding_no_sample_measures_nothing(measured: Measuring):
    """
    Asserts that a gauge with no sample near it gives no differences and
    no summaries.
    """
    measure = measured([])

    assert measure.differences is None
    assert measure.summaries is None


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
    near = nearby(
        near     = DataFrame([TERMS | {"pass_number": number} for number in (7, 8)]),
        rising   = rising,
        screened = DataFrame(
            {
                "cycle_number" : [1],
                "level"        : ["l2"],
                "pass_number"  : [7],
                KEY            : [station]
            }
        )
    )

    assert sorted(set(near["pass_number"])) == passes


def test_a_gauge_the_setting_heads_takes_its_own_heads(rising: GaugeSeries):
    """
    Asserts that `over` hands a gauge the heads setting names the heads of
    its own passes alone, and a gauge the setting leaves out none.
    """
    heads = DataFrame(
        {
            "cycle_number" : [1, 1],
            "head"         : [0.05, 9.0],
            "pass_number"  : [7, 7],
            KEY            : [BATH, WELLS]
        }
    )

    for config, expected in (
        (
            PipelineConfig(heads={BATH: Head(source=HeadSource.NOAA, station="1")}),
            [(1, 0.05, 7)]
        ),
        (PipelineConfig(heads={}), None)
    ):
        with Measure.over(
            config  = config,
            heads   = heads,
            ratings = Ratings(
                ratings = [Rating(reason="A case", station=BATH, tier=Tier.HIGH)]
            ),
            samples = SimpleNamespace(
                paths  = [],
                record = sampled(
                    (
                        DataFrame([TERMS | {"pass_number": 7}])
                        .lazy()
                        .with_columns(lit(BATH).alias(KEY))
                    )
                )
            ),
            screened = UNSCREENED,
            series   = [Snapshot.of(rising)],
            stations = DataFrame({KEY: [BATH]})
        ) as measures:
            (measure,) = measures

            assert (None if measure.heads is None else measure.heads.rows()) == expected


def test_a_level_3_sample_takes_the_expert_medians_of_its_pass(rising: GaugeSeries):
    """
    Asserts that each Level 3 sample reads the median `load_tide_fes`,
    `pole_tide`, and `swh_karin` of the Expert samples of its cycle and
    pass, the load tide coming out of its height, the ocean part of the pole
    tide going into it, and the wave height standing as its condition.
    """
    near = DataFrame(
        [
            TERMS | {"load_tide_fes": 0.02, "swh_karin": 1.0},
            TERMS | {"load_tide_fes": 0.06, "pole_tide": 0.004, "swh_karin": 2.0},
            TERMS | {
                "file"          : "Unsmoothed",
                "level"         : "l3",
                "load_tide_fes" : None,
                "pole_tide"     : None,
                "swh_karin"     : None
            }
        ]
    )
    level3 = (
        nearby(near, rising)
        .explode("corrected", "above")
        .filter(corrected=False, level="l3")
    )

    assert level3["waves"].to_list() == [1.5]
    assert level3["above"].to_list() == approx(
        [0.3 + 0.1 + 0.5 + 0.01 - 0.04 - 0.02 + 0.003 * (1 - 0.4746501)],
        abs = 1e-7
    )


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


def test_each_gauge_reads_its_own_samples_and_a_dropped_gauge_none():
    """
    Asserts that `Measure.over` sets beside each gauge the lab keeps only
    the samples near it, one row for each sample at each level, and sets no
    gauge the lab drops beside any.
    """
    dropped = "NWLON_8418150"
    gauges  = (BATH, WELLS, dropped)

    with Measure.over(
        config  = PipelineConfig(),
        heads   = HEADLESS,
        ratings = Ratings(
            ratings = [Rating(reason="A case", station=dropped, tier=Tier.DROPPED)]
        ),
        samples = SimpleNamespace(
            paths  = [],
            record = sampled(
                DataFrame(
                    [TERMS | {
                        KEY: station
                    } for station in (BATH, WELLS, WELLS, dropped)]
                ).lazy()
            )
        ),
        screened = UNSCREENED,
        series   = [
            SimpleNamespace(paths=[Path(station)], record=ErddapSeries(station=station))
            for station in gauges
        ],
        stations = DataFrame({KEY: list(gauges)})
    ) as measures:
        heights = {
            measure.series.station: measure.near.collect().height
            for measure in measures
        }

    assert heights == {BATH: 1, WELLS: 2}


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


def test_each_sample_pairs_with_its_pass_s_head(measured: Measuring):
    """
    Asserts that each sample pairs with the gauge's level plus the head of
    its pass, and that a pass the heads leave out pairs no sample.
    """
    times   = [utc(2025, 6, 1) + timedelta(minutes=at) for at in (1, 2)]
    samples = measured(
        [{"pass_number": 7, "time": times[0]}, {"pass_number": 8, "time": times[1]}]
    ).model_copy(
        update = {
            "heads": DataFrame(
                {"cycle_number": [1], "head": [0.05], "pass_number": [7]}
            )
        }
    )

    assert samples.differences["level_navd88"].to_list() == approx([0.15])
    assert "gauge_navd88" not in samples.differences.columns


@mark.parametrize("lazy", [param(False, id="eager"), param(True, id="lazy")])
def test_summarized_leaves_out_thin_passes_and_rows(lazy: bool):
    """
    Asserts that a pass holding fewer than `min_samples` samples of a value
    at one gauge counts toward nothing, however many it holds across the
    gauges, that a value resting on fewer than `min_passes` passes stays
    out, and that the rest report their samples, passes, median absolute
    deviation, and share beyond three of them, from a frame or a lazy one.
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
        frame  = DataFrame(rows).lazy() if lazy else DataFrame(rows),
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


def test_the_block_removes_the_samples_it_writes_aside(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the folder `Measure.over` writes the samples near the
    gauges to holds them while the block runs and is gone once it ends.
    """
    with aside(monkeypatch, TERMS, tmp_path):
        assert [path.name for path in tmp_path.glob("*/*")] == ["near.parquet"]

    assert not any(tmp_path.iterdir())


def test_the_block_writes_aside_only_the_terms_a_gauge_reads(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the samples `Measure.over` writes aside hold each gauge's
    key and every term `corrections` reads at either level from the height
    `PipelineConfig.height` names, leaving out each other column a samples
    file holds, such as the other height and `mss`.
    """
    with aside(monkeypatch, TERMS | {"mss": -28.0}, tmp_path):
        (spilled,) = tmp_path.glob("*/near.parquet")

        assert set(read_parquet_schema(spilled)) == {KEY, *TERMS} - {
            "ssh_karin", "ssh_karin_quality"
        }


@fixture(scope="module")
def many(tmp_path_factory: TempPathFactory) -> tuple[Path, int]:
    """
    Writes the samples near 160 gauges through `crowded` once for the
    module, which each memory test reads without changing it.

    Returns:
        The file's path beside the bytes Polars estimates its samples to
        take once read.
    """
    return crowded(tmp_path_factory.mktemp("many"), 160)


@mark.slow
def test_reading_the_samples_holds_less_than_holding_them_at_once(
    many: tuple[Path, int]
):
    """
    Asserts that `Measure.over` reads the samples near 160 gauges holding
    less than `BOUND` of the memory reading them all at once holds, each
    read in a fresh interpreter on the same Polars pool, after reading them
    all at once grows by at least the bytes Polars estimates them to take,
    so the memory follows the largest gauge rather than the whole store at
    any pool. It reads the gauges one after another as `read` does, so it
    does not cover the measurements step itself reading them in that order
    rather than on a thread pool.
    """
    samples, size = many
    whole         = growth(held, str(samples))

    assert whole > size
    assert growth(read, str(samples)) < BOUND * whole


@mark.slow
def test_reading_the_samples_of_more_gauges_grows_by_less_than_their_samples(
    many             : tuple[Path, int],
    tmp_path_factory : TempPathFactory
):
    """
    Asserts that the memory `Measure.over` holds reading the samples near
    160 gauges exceeds what it holds near 40 of the same size by less than
    the samples of the 120 added gauges take, so the memory follows the
    largest gauge rather than the whole store.
    """
    few, small = crowded(tmp_path_factory.mktemp("few"), 40)

    assert growth(read, str(many[0])) - growth(read, str(few)) < many[1] - small
