"""
Pins how `Gathered` reduces the usable samples of one pass at one gauge,
covering the height and spread it reads, the instants and distances it
summarizes, each uncertainty it states and the count of independent samples
each reads, the reduction and the uncertainty the settings name, the columns
it leaves empty for a level stating no random error, and the padded stack of
every pass a sweep reduces at once.
"""

from dataclasses   import fields, replace
from itertools     import product
from math          import pi, sqrt
from numpy         import arange, array, exp, full, hypot, isnan, nan, nanmedian, nanstd, stack
from numpy.random  import default_rng
from polars        import DataFrame, Datetime, Float64, Int64, String, col, lit
from pytest        import approx, mark
from scipy.special import ndtri
from scipy.stats   import bootstrap
from warnings      import catch_warnings

from tidemark.analysis.pipeline.config import Level, PipelineConfig, Reduction, Reference, Uncertainty
from tidemark.sources.swot.heights     import Gathered

pytestmark = mark.usefixtures("data")

HEIGHTS = [-27.00, -27.02, -26.98, -27.01, -26.99, -27.03, -26.97, -27.00]


def gathered(error: float = 0.03, heights: list[float] = HEIGHTS) -> Gathered:
    """
    Gathers one sample for each of `heights` on NAVD 88, each `error` in
    random error, 100 meters further east of the gauge than the one before,
    and measured a tenth of a second after it, beside a frame change of 1.1
    m and a geoid height of -28 m at every sample, which places each 29.1 m
    lower on the ellipsoid, and an FES tide of 0.4 m.
    """
    count = len(heights)

    return Gathered(
        distances = 100.0 * arange(1, count + 1),
        east      = 100.0 * arange(1, count + 1),
        errors    = full(count, error),
        heights   = array(heights),
        instants  = 1_000_000 + 100_000 * arange(count),
        north     = full(count, 0.0),
        terms     = {
            "frame_shift"      : full(count, 1.1),
            "geoid_height"     : full(count, -28.0),
            "height_ellipsoid" : array(heights) - 29.1,
            "tide_fes"         : full(count, 0.4)
        }
    )


def grid(heights: list[float], errors: list[float] | None = None) -> Gathered:
    """
    Gathers one sample for each of `heights` on a square grid of 250 meters
    whose center is the gauge, read in rows from the southwest, each with
    the random error `errors` names, or 3 cm where it names none.
    """
    east, north = (
        array([-250.0, 0.0, 250.0] * 3),
        array([-250.0] * 3 + [0.0] * 3 + [250.0] * 3)
    )

    return Gathered(
        distances = hypot(east, north),
        east      = east,
        errors    = array(errors or [0.03] * 9),
        heights   = array(heights),
        instants  = 1_000_000 + 100_000 * arange(9),
        north     = north,
        terms     = {}
    )


def test_a_carried_column_reduces_over_the_samples_the_clip_keeps():
    """
    Asserts that `beside` reads a column the stack carries in place of the
    heights over the samples the clip keeps, leaving out the water beside
    the one height the clip empties, and that `nearest` narrows the column
    to the samples it keeps of the heights.
    """
    config = PipelineConfig(clip_deviations=3.0, reduction=Reduction.MEAN)
    frame  = DataFrame(
        {
            "cycle_number"       : [1] * 5,
            "north"              : [0.0] * 5,
            "pass_number"        : [7] * 5,
            "sample_uncertainty" : [0.01] * 5,
            "station"            : ["NWLON_8418150"] * 5,
            "time"               : [0] * 5,
            "distance"           : [400.0, 300.0, 200.0, 100.0, 50.0],
            "east"               : [400.0, 300.0, 200.0, 100.0, 50.0],
            "height_navd88"      : [0.1, 0.1, 0.1, 0.1, 9.0],
            "water"              : [1.0, 2.0, 3.0, 4.0, 100.0]
        }
    ).with_columns(col("time").cast(Datetime("us", "UTC")))

    _, stack = Gathered.stacked(
        frame,
        ["station", "cycle_number", "pass_number"],
        Reference.NAVD88,
        "water"
    )
    clipped = stack.clipped(config)

    assert (
        clipped.beside("water")
               .center(config)
               .tolist()
    ) == approx([2.5])
    assert (
        clipped.nearest(2)
               .beside("water")
               .center(config)
               .tolist()
    ) == approx([3.5])


def test_a_level_stating_no_random_error_leaves_its_columns_empty():
    """
    Asserts that samples carrying no random error leave the product's own
    uncertainty, the median random error, and the spread excess empty.
    """
    row = gathered(error=nan).reduced(PipelineConfig(), default_rng(0))

    assert row["sample_uncertainty"] is None
    assert row["uncertainty_swot"] is None
    assert row["spread_excess"] is None


def test_a_pass_at_the_exact_limit_draws_nothing():
    """
    Asserts that the default median's bootstrap reads a pass of 1,000
    samples, the most the exact form reads, leaving the generator untouched,
    within a tenth of the resamples a clip keeping every height draws.
    """
    heights = list(arange(1_000) / 1_000)
    rng     = default_rng(0)
    exact   = gathered(heights=heights).reduced(PipelineConfig(), rng)
    drawn   = gathered(heights=heights).reduced(
        PipelineConfig(clip_deviations=100.0),
        default_rng(0)
    )

    assert rng.bit_generator.state == default_rng(0).bit_generator.state
    assert exact["uncertainty_bootstrap"] == approx(
        drawn["uncertainty_bootstrap"],
        rel = 0.1
    )


def test_a_pass_past_the_exact_limit_keeps_the_draws():
    """
    Asserts that a pass of more samples than the exact form reads draws its
    resamples from the generator, so two seeds give different uncertainties.
    """
    heights = list(arange(1_001) / 1_000)
    first   = gathered(heights=heights).reduced(PipelineConfig(), default_rng(0))
    second  = gathered(heights=heights).reduced(PipelineConfig(), default_rng(1))

    assert first["uncertainty_bootstrap"] != second["uncertainty_bootstrap"]


@mark.parametrize(
    "reduction",
    [reduction for reduction in Reduction if reduction is not Reduction.MEDIAN]
)
def test_every_other_reduction_draws_its_bootstrap(reduction: Reduction):
    """
    Asserts that the bootstrap of every reduction but the median draws its
    resamples from the generator.
    """
    rng = default_rng(0)
    row = grid([1.00, 1.02, 0.98, 1.01, 1.03, 0.99, 1.00, 0.97, 1.02]).reduced(
        PipelineConfig(levels=[Level.L2], reduction=reduction),
        rng
    )

    assert row is not None
    assert rng.bit_generator.state != default_rng(0).bit_generator.state


def test_every_uncertainty_reads_a_quarter_of_the_samples_as_independent():
    """
    Asserts that the analytic uncertainty and the product's own each divide
    their spread by the square root of a quarter of the samples, scaled
    as a median's standard error is, since the product oversamples each
    resolution cell four times.
    """
    row       = gathered().reduced(PipelineConfig(), default_rng(0))
    deviation = 0.015 / ndtri(0.75)

    assert row["uncertainty_analytic"] == approx(sqrt(pi / 2) * deviation / sqrt(2))
    assert row["uncertainty_swot"] == approx(sqrt(pi / 2) * 0.03 / sqrt(2))
    assert row["sample_uncertainty"] == approx(0.03)


@mark.parametrize("reference", list(Reference))
def test_grouped_reads_each_pass_as_partition_by_and_read_do(reference: Reference):
    """
    Asserts that `grouped` yields the same passes in the same order as
    `partition_by` and `read`, with equal dtype, shape, and bytes for
    every array, across interleaved rows, a single-row pass, nulls in read
    columns, and null `product` or `stream` keys.
    """
    keys  = ["station", "cycle_number", "pass_number", "product", "stream"]
    frame = DataFrame(
        {
            "cycle_number"       : [1, 1, 1, 2, 1, 3],
            "distance"           : [100.0, 200.0, 300.0, 400.0, 500.0, 600.0],
            "east"               : [10.0, 20.0, 30.0, 40.0, 50.0, 60.0],
            "frame_shift"        : [1.1, 1.1, 1.1, 1.2, 1.1, 1.3],
            "geoid_height"       : [-28.0, -28.0, -28.0, -28.1, -28.0, -28.2],
            "height_ellipsoid"   : [-56.0, -56.1, None, -55.9, -56.2, -55.8],
            "height_navd88"      : [-27.0, -27.1, None, -26.9, -27.2, -26.8],
            "north"              : [1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
            "pass_number"        : [7, 7, 7, 9, 7, 11],
            "product"            : [Level.L2, None, Level.L2, Level.L3, None, Level.L2],
            "sample_uncertainty" : [0.02, None, 0.04, None, 0.05, None],
            "station"            : ["A", "A", "A", "B", "A", "C"],
            "stream"             : [
                "forward", "forward", "forward", None, "forward", None
            ],
            "tide_fes"           : [0.4, None, 0.5, None, 0.6, 0.7],
            "time"               : [1_000_000 + 100_000 * k for k in range(6)]
        }
    ).with_columns(col("time").cast(Datetime("us", "UTC")))

    expected = [
        (key, Gathered.read(part, reference))
        for key, part in frame.partition_by(
            *keys,
            as_dict        = True,
            maintain_order = True
        ).items()
    ]
    actual = list(Gathered.grouped(frame, keys, reference))

    assert [key for key, _ in actual] == [key for key, _ in expected]

    for (_, got), (_, want) in zip(actual, expected, strict=True):
        for field in fields(Gathered):
            if field.name == "terms":
                assert got.terms.keys() == want.terms.keys()
                for name in want.terms:
                    assert got.terms[name].dtype == want.terms[name].dtype
                    assert got.terms[name].shape == want.terms[name].shape
                    assert got.terms[name].tobytes() == want.terms[name].tobytes()
            else:
                got_array  = getattr(got, field.name)
                want_array = getattr(want, field.name)
                assert got_array.dtype == want_array.dtype
                assert got_array.shape == want_array.shape
                assert got_array.tobytes() == want_array.tobytes()


def test_grouped_yields_nothing_from_an_empty_frame():
    """
    Asserts that `grouped` yields no pass from an empty table.
    """
    frame = DataFrame(
        schema = {
            "cycle_number"       : Int64,
            "distance"           : Float64,
            "east"               : Float64,
            "frame_shift"        : Float64,
            "geoid_height"       : Float64,
            "height_ellipsoid"   : Float64,
            "height_navd88"      : Float64,
            "north"              : Float64,
            "pass_number"        : Int64,
            "product"            : String,
            "sample_uncertainty" : Float64,
            "station"            : String,
            "stream"             : String,
            "tide_fes"           : Float64,
            "time"               : Datetime("us", "UTC")
        }
    )

    assert list(
        Gathered.grouped(
            frame,
            ["station", "cycle_number", "pass_number", "product", "stream"],
            Reference.NAVD88
        )
    ) == []


def test_inverse_distance_gives_a_sample_at_the_gauge_every_weight():
    """
    Asserts that inverse-distance weighting reads a sample at the gauge
    itself as the height there, and otherwise weighs the samples by their
    inverse squared distance.
    """
    heights = [2.0] * 4 + [1.0] + [2.0] * 4
    apart   = replace(grid(heights), distances=grid(heights).distances + 100)
    weights = 1 / apart.distances**2

    assert grid(heights).center(
        PipelineConfig(reduction=Reduction.INVERSE_DISTANCE)
    ) == approx(1.0)
    assert apart.center(PipelineConfig(reduction=Reduction.INVERSE_DISTANCE)) == approx(
        (weights * array(heights)).sum() / weights.sum()
    )


@mark.parametrize("held", [0, 2])
def test_linear_interpolation_gives_no_height_from_fewer_than_three_samples(held: int):
    """
    Asserts that linear interpolation gives no height where fewer than three
    samples hold a value, as where no kept pixel holds a transfer's water,
    since they span no triangle.
    """
    samples        = grid(PLANE)
    heights        = samples.heights.copy()
    heights[held:] = nan

    assert isnan(
        replace(samples, heights=heights).center(
            PipelineConfig(reduction=Reduction.LINEAR)
        )
    )


def test_linear_interpolation_gives_no_height_across_samples_on_one_line():
    """
    Asserts that linear interpolation gives no height where the samples lie
    along one line through the gauge, since they span no triangle.
    """
    line = replace(grid(PLANE), north=grid(PLANE).north * 0.0)

    assert isnan(line.center(PipelineConfig(reduction=Reduction.LINEAR)))


@mark.parametrize("uncertainty", list(Uncertainty))
def test_the_row_names_the_uncertainty_the_settings_name_as_its_own(
    uncertainty: Uncertainty
):
    """
    Asserts that the uncertainty the row names as the height's own is the
    one the settings name.
    """
    row = gathered().reduced(PipelineConfig(uncertainty=uncertainty), default_rng(0))

    assert row["uncertainty"] == row[uncertainty.column]


def test_linear_interpolation_gives_no_height_off_the_samples():
    """
    Asserts that linear interpolation gives no height where the gauge lies
    outside every triangle the samples span, and that the pass then gives
    no row.
    """
    outside = replace(grid(PLANE), east=grid(PLANE).east + 1000)

    assert isnan(outside.center(PipelineConfig(reduction=Reduction.LINEAR)))
    assert outside.reduced(
        PipelineConfig(reduction=Reduction.LINEAR),
        default_rng(0)
    ) is None


@mark.parametrize(
    "heights",
    [
        [1.00, 1.02, 0.98, 1.01, 1.30],
        [1.00, 1.02, nan, 1.01, 1.30],
        [1.00, nan, nan, 1.01, 0.96, nan],
        [-25.00, nan, nan, -24.99, -25.04, nan],
        [0.50, 1.00, 1.00, 2.00],
        [1.00, nan, nan],
        [1.25]
    ]
)
def test_the_default_bootstrap_is_the_deviation_of_every_resample(heights: list[float]):
    """
    Asserts that the default median's bootstrap uncertainty matches the
    standard deviation over every resample of a small pass that gives a
    height, within 1e-12 m, scaled by the square root of the four samples
    each resolution cell holds, whether or not some heights are empty or
    tie, and draws nothing from the generator.
    """
    count = len(heights)
    drawn = array(heights)[array(list(product(range(count), repeat=count)))]

    with catch_warnings(action="ignore", category=RuntimeWarning):
        medians = nanmedian(drawn, axis=-1)

    rng = default_rng(0)
    row = gathered(heights=heights).reduced(PipelineConfig(), rng)

    assert row["uncertainty_bootstrap"] == approx(2 * nanstd(medians), abs=1e-12)
    assert rng.bit_generator.state == default_rng(0).bit_generator.state


def test_the_bootstrap_doubles_the_standard_error_of_resampling_single_samples():
    """
    Asserts that the bootstrap's uncertainty under a clip that keeps every
    height is twice the standard error resampling single samples gives on
    the same draws, the square root of the four samples each resolution
    cell holds.
    """
    config = PipelineConfig(clip_deviations=100.0)
    row    = gathered().reduced(config, default_rng(7))
    plain  = bootstrap(
        (array(HEIGHTS),),
        lambda heights, axis: nanmedian(heights, axis=axis),
        method      = "percentile",
        n_resamples = config.resamples,
        rng         = default_rng(7),
        vectorized  = True
    )

    assert row["uncertainty_bootstrap"] == approx(2 * plain.standard_error)


@mark.parametrize("reduction", Reduction)
@mark.parametrize("clip", [None, 2.0])
@mark.parametrize("empty", [False, True])
def test_a_resample_gathers_only_the_columns_its_reduction_reads(
    reduction : Reduction,
    clip      : float | None,
    empty     : bool
):
    """
    Asserts that each resample reduces to the height gathering every paired
    column gives under each reduction and clip, with and without a height
    that holds no value.
    """
    config = PipelineConfig(
        clip_deviations = clip,
        levels          = [Level.L2],
        reduction       = reduction
    )
    samples = grid(
        errors  = [0.03, 0.01, 0.05, 0.02, 0.04, 0.03, 0.06, 0.02, 0.01],
        heights = [
            1.00, 1.02,
            nan if empty else 0.98,
            1.01, 1.30, 0.99, 1.00, 0.97, 1.02
        ]
    )
    draws = default_rng(5).integers(0, 9, (50, 9))
    every = replace(
        samples,
        **{
            name: getattr(samples, name)[draws]
            for name in ("distances", "east", "errors", "heights", "north")
        }
    ).clipped(config).center(config)

    assert samples.resampled(config, draws).tolist() == approx(
        every.tolist(),
        nan_ok = True
    )


def test_the_bootstrap_leaves_out_each_resample_giving_no_height():
    """
    Asserts that the bootstrap of linear interpolation across the grid
    around the gauge reads its standard error from the resamples that
    keep the gauge inside their samples, where some leave it outside, over
    heights a few centimeters apart, so the resamples that keep it differ.
    """
    config = PipelineConfig(reduction=Reduction.LINEAR)
    uneven = grid([1.00, 1.02, 0.98, 1.01, 1.03, 0.99, 1.00, 0.97, 1.02])

    assert uneven.reduced(config, default_rng(0))["uncertainty_bootstrap"] > 0.001


def test_the_clip_empties_a_height_past_its_deviations():
    """
    Asserts that the clip empties each height further than the set number of
    deviations from the median, and keeps every height without one.
    """
    heights = [0.0, 0.01, -0.01, 0.02, -0.02, 0.0, 0.01, -0.01, 5.0]

    assert isnan(
        grid(heights).clipped(PipelineConfig(clip_deviations=2)).heights
    ).tolist() == [False] * 8 + [True]
    assert grid(heights).clipped(PipelineConfig()).heights.tolist() == heights


# Each height is 1 m plus 1 mm for each meter east and 2 mm for each meter
# north of the gauge, a plane every reduction reading position recovers.
PLANE = [1.0 + 0.001 * east + 0.002 * north for north in (
    -250, 0, 250
) for east in (-250, 0, 250)]


@mark.parametrize("reduction", list(Reduction))
def test_each_reduction_reads_a_symmetric_plane_at_its_center(reduction: Reduction):
    """
    Asserts that each reduction reads a plane sampled evenly around the
    gauge at the plane's height above the gauge.
    """
    assert grid(PLANE).center(
        PipelineConfig(levels=[Level.L2], reduction=reduction)
    ) == approx(1.0)


def test_the_clip_leaves_an_outlier_out_of_every_column():
    """
    Asserts that a sample the clip drops counts toward neither the height,
    the count, the distance, the instants, nor the median of a term the
    conversion to NAVD 88 adds.
    """
    row = gathered(heights=[*HEIGHTS, 5.0]).reduced(
        PipelineConfig(clip_deviations=2),
        default_rng(0)
    )

    assert row["height_navd88"] == approx(-27.0)
    assert row["height_ellipsoid"] == approx(-56.1)
    assert row["samples"] == 8
    assert row["mean_distance"] == approx(450.0)
    assert row["time_end"] == 1_700_000


def test_the_deviation_scales_the_median_absolute_deviation_to_a_standard_one():
    """
    Asserts that the deviation is the median distance of the heights from
    their median scaled by 1/Φ⁻¹(3/4), which one far outlier leaves where
    it was.
    """
    assert Gathered.deviation(array([1.0, 2.0, 3.0, 4.0, 100.0])) == approx(
        1 / ndtri(0.75)
    )


def test_the_gaussian_weighs_a_sample_by_half_the_radius():
    """
    Asserts that the Gaussian reduction weighs each sample by a Gaussian of
    its distance whose standard deviation is half the search radius.
    """
    heights = [2.0] * 4 + [1.0] + [2.0] * 4
    sample  = grid(heights)
    weights = exp(-sample.distances**2 / (2 * 250.0**2))

    assert sample.center(
        PipelineConfig(radius_m=500, reduction=Reduction.GAUSSIAN)
    ) == approx(
        (weights * array(heights)).sum() / weights.sum()
    )


def test_the_height_is_the_median_of_the_samples_beside_their_spread_and_count():
    """
    Asserts that the row carries the median height, the median absolute
    deviation around it, the count of samples, and their mean distance.
    """
    row = gathered().reduced(PipelineConfig(), default_rng(0))

    assert row["height_navd88"] == approx(-27.0)
    assert row["mad"] == approx(0.015)
    assert row["samples"] == 8
    assert row["mean_distance"] == approx(450.0)


def test_the_instants_run_from_the_first_kept_sample_to_the_last():
    """
    Asserts that the row names the first and the last instant a kept sample
    was measured at, beside the median of every such instant.
    """
    row = gathered().reduced(PipelineConfig(), default_rng(0))

    assert row["time_start"] == 1_000_000
    assert row["time_end"] == 1_700_000
    assert row["time"] == 1_350_000


def test_the_nearest_keeps_the_held_samples_nearest_the_gauge():
    """
    Asserts that `nearest` keeps the given count of samples holding a
    height, nearest the gauge first, passing over a nearer one whose height
    is empty, and fills a stack holding fewer with NaN.
    """
    heights    = [*PLANE]
    heights[4] = nan
    kept       = grid(heights).nearest(5)

    assert kept.distances.tolist() == approx([250.0] * 4 + [hypot(250.0, 250.0)])
    assert not isnan(kept.heights).any()
    assert isnan(grid([nan] * 6 + PLANE[6:]).nearest(5).heights[3:]).all()


def test_the_nearest_sample_ignores_an_empty_height():
    """
    Asserts that the nearest reduction takes the nearest sample holding a
    height, passing over a nearer one whose height is empty.
    """
    heights      = [*PLANE]
    heights[4]   = nan
    sample       = grid(heights)
    distances    = sample.distances.copy()
    distances[5] = 200.0

    assert replace(sample, distances=distances).center(
        PipelineConfig(reduction=Reduction.NEAREST)
    ) == approx(PLANE[5])


def test_the_plane_gives_no_height_across_samples_on_one_line():
    """
    Asserts that the plane fit gives no height, and the pass no row, where
    the samples lie on one line beside the gauge, since that leaves the
    plane's tilt toward the gauge unfixed, rather than the height near zero
    the least-norm fit gives.
    """
    north = arange(-2_500.0, 3_000.0, 1_000.0)
    east  = full(6, 2_000.0)
    line  = Gathered(
        distances = hypot(east, north),
        east      = east,
        errors    = full(6, 0.03),
        heights   = full(6, 1.0),
        instants  = 1_000_000 + 100_000 * arange(6),
        north     = north,
        terms     = {}
    )
    config = PipelineConfig(reduction=Reduction.PLANE)

    assert isnan(line.center(config))
    assert line.reduced(config, default_rng(0)) is None


def test_the_plane_gives_no_height_where_the_gauge_sits_far_off_a_narrow_strip():
    """
    Asserts that the plane fit gives no height where the samples lie on two
    lines 10 m apart, 2 km east of the gauge, which fixes the plane's tilt
    across them so loosely that the gauge's leverage exceeds one, though the
    samples span a plane.
    """
    north = arange(-2_500.0, 3_000.0, 1_000.0)
    east  = full(6, 2_000.0) + arange(6) % 2 * 10.0
    strip = Gathered(
        distances = hypot(east, north),
        east      = east,
        errors    = full(6, 0.03),
        heights   = full(6, 1.0),
        instants  = 1_000_000 + 100_000 * arange(6),
        north     = north,
        terms     = {}
    )

    assert isnan(strip.center(PipelineConfig(reduction=Reduction.PLANE)))


def test_the_plane_reads_the_gauge_off_samples_on_one_side():
    """
    Asserts that the plane fit reads the height a plane gives at the gauge
    from samples lying east of it alone, where the mean reads their center.
    """
    sample  = grid(PLANE)
    east    = sample.east + 400
    shifted = replace(
        sample,
        distances = hypot(east, sample.north),
        east      = east,
        heights   = east * 0.001 + sample.north * 0.002 + 1.0
    )

    assert shifted.center(PipelineConfig(reduction=Reduction.PLANE)) == approx(1.0)
    assert shifted.center(PipelineConfig(reduction=Reduction.MEAN)) == approx(1.4)


@mark.parametrize(
    ("tides", "read"),
    [
        ([0.4, 0.5, 0.6, nan, nan, nan, nan, nan], 0.5),
        ([nan] * 8, None)
    ]
)
def test_the_row_records_the_fes_tide_of_the_samples_over_the_ocean_alone(
    read  : float | None,
    tides : list[float]
):
    """
    Asserts that the row carries the median FES tide of the kept samples
    holding one, which a sample over the product's land cells lacks, and
    none where no kept sample holds one.
    """
    given = gathered()
    row   = replace(given, terms=given.terms | {"tide_fes": array(tides)}).reduced(
        PipelineConfig(),
        default_rng(0)
    )

    assert row["tide_fes"] == (read and approx(read))
    assert row["height_navd88"] == approx(-27.0)


def test_the_row_records_the_median_of_each_term_beside_the_height():
    """
    Asserts that the row on NAVD 88 carries the median over the kept samples
    of the frame change, the geoid height, the height above the ellipsoid,
    and the FES tide, and that a row on the ellipsoid carries the height and
    none of the conversion's steps.
    """
    navd88    = gathered().reduced(PipelineConfig(), default_rng(0))
    ellipsoid = replace(gathered(), terms={}).reduced(
        PipelineConfig(reference=Reference.ELLIPSOID),
        default_rng(0)
    )

    assert {name: navd88[name] for name in Reference.NAVD88.terms} == approx(
        {
            "frame_shift"      : 1.1,
            "geoid_height"     : -28.0,
            "height_ellipsoid" : -56.1,
            "tide_fes"         : 0.4
        }
    )
    assert ellipsoid["height_ellipsoid"] == approx(-27.0)
    assert {"frame_shift", "geoid_height", "height_navd88"}.isdisjoint(ellipsoid)


@mark.parametrize("reduction", list(Reduction))
def test_a_reduction_reads_each_stack_of_samples_on_its_own(reduction: Reduction):
    """
    Asserts that a reduction handed stacks of samples, as the bootstrap
    hands it every resample at once, reduces each stack as it reduces that
    stack alone.
    """
    config  = PipelineConfig(levels=[Level.L2], reduction=reduction)
    samples = grid(PLANE), grid([height + 5 for height in reversed(PLANE)])
    stacked = Gathered(
        terms = {},
        **{
            field.name: stack([getattr(sample, field.name) for sample in samples])
            for field in fields(Gathered)
            if field.name != "terms"
        }
    )

    assert stacked.center(config).tolist() == approx(
        [float(sample.center(config)) for sample in samples]
    )


@mark.parametrize("reduction", list(Reduction))
def test_a_padded_stack_reduces_each_pass_as_that_pass_alone(reduction: Reduction):
    """
    Asserts that `stacked` reads two passes of nine and five samples into
    one stack padded with NaN, and that each reduction reads each row of it
    as it reads that pass's samples alone, the padding included as samples
    whose height, distance, and position are all empty.
    """
    config = PipelineConfig(levels=[Level.L2], reduction=reduction)
    passes = grid(PLANE), grid([height + 5 for height in reversed(PLANE)]).nearest(5)
    frame  = DataFrame(
        [
            {
                "cycle_number"       : 1,
                "distance"           : sample.distances[index],
                "east"               : sample.east[index],
                "height_navd88"      : sample.heights[index],
                "north"              : sample.north[index],
                "pass_number"        : number,
                "sample_uncertainty" : sample.errors[index],
                "time"               : int(sample.instants[index])
            }
            for number, sample in enumerate(passes)
            for index in range(len(sample.heights))
        ]
    ).with_columns(
        col("time").cast(Datetime("us", "UTC")),
        station = lit("NWLON_8418150")
    )

    keys, stack = Gathered.stacked(
        frame,
        ["station", "cycle_number", "pass_number"],
        Reference.NAVD88
    )

    assert keys["pass_number"].to_list() == [0, 1]
    assert stack.heights.shape == (2, 9)
    assert isnan(stack.heights[1, 5:]).all()
    assert stack.center(config).tolist() == approx(
        [float(sample.center(config)) for sample in passes]
    )


@mark.parametrize(("start", "stop"), [(0, 0), (2, 3), (1, 5)])
def test_sliced_narrows_every_array_without_copying(start: int, stop: int):
    """
    Asserts that `sliced` narrows every field and term to `start:stop`,
    keeping views into the parent arrays across empty, single-row, and
    multi-row slices.
    """
    parent = gathered()
    child  = parent.sliced(start, stop)

    for field in fields(Gathered):
        if field.name == "terms":
            assert child.terms.keys() == parent.terms.keys()
            for name, values in child.terms.items():
                assert values.tobytes() == parent.terms[name][start:stop].tobytes()
                assert values.base is parent.terms[name]
        else:
            values = getattr(child, field.name)
            whole  = getattr(parent, field.name)
            assert values.tobytes() == whole[start:stop].tobytes()
            assert values.base is whole


def test_the_same_seed_draws_the_same_bootstrap():
    """
    Asserts that two reductions seeded alike state the same bootstrap
    uncertainty, so a run reproduces its own rows.
    """
    config = PipelineConfig(clip_deviations=100.0)

    assert (
        gathered().reduced(config, default_rng(3))["uncertainty_bootstrap"]
        == gathered().reduced(config, default_rng(3))["uncertainty_bootstrap"]
    )


def test_the_spread_excess_is_the_spread_the_random_error_leaves_unexplained():
    """
    Asserts that the spread excess is the samples' standard deviation with
    their random error taken out as a variance, and nothing where the random
    error explains it all.
    """
    config = PipelineConfig()

    assert gathered(error=0.01).reduced(
        config,
        default_rng(0)
    )["spread_excess"] == approx(
        sqrt((0.015 / ndtri(0.75)) ** 2 - 0.01**2)
    )
    assert gathered(error=0.5).reduced(config, default_rng(0))["spread_excess"] == 0


def test_the_weighted_mean_reads_the_product_s_random_error():
    """
    Asserts that the weighted reduction weighs each sample by its inverse
    squared random error, and gives no height or row where the product
    states none.
    """
    heights = [1.0] * 4 + [2.0] + [1.0] * 4
    config  = PipelineConfig(levels=[Level.L2], reduction=Reduction.WEIGHTED)

    assert grid(heights, [0.01] * 4 + [0.02] + [0.01] * 4).center(config) == approx(
        (8 * 1.0 + 2.0 / 4) / (8 + 1 / 4)
    )
    assert isnan(grid(heights, [nan] * 9).center(config))
    assert grid(heights, [nan] * 9).reduced(config, default_rng(0)) is None


@mark.parametrize("heights", [[1.1] * 8, [0.3, 0.3, 0.3, nan], [-27.01] * 5])
def test_tied_heights_give_no_bootstrap_uncertainty(heights: list[float]):
    """
    Asserts that the default bootstrap of a pass whose heights all tie
    states no uncertainty.
    """
    assert gathered(heights=heights).reduced(
        PipelineConfig(),
        default_rng(0)
    )["uncertainty_bootstrap"] == 0