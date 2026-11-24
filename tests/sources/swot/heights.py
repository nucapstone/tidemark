"""
Pins how `Gathered` reduces the usable samples of one pass at one gauge,
covering the height and spread it reads, the instants and distances it
summarizes, each uncertainty it states and the count of independent samples
each reads, the reduction and the uncertainty the settings name, and the
columns it leaves empty for a level stating no random error.
"""

from dataclasses   import replace
from math          import pi, sqrt
from numpy         import arange, array, full, moveaxis, nan
from numpy.random  import default_rng
from pytest        import approx, mark
from scipy.special import ndtri
from scipy.stats   import bootstrap

from tidemark.analysis.pipeline.config import PipelineConfig, Reduction, Reference, Uncertainty
from tidemark.sources.swot.heights     import Gathered

HEIGHTS = [-27.00, -27.02, -26.98, -27.01, -26.99, -27.03, -26.97, -27.00]


def gathered(error: float = 0.03, heights: list[float] = HEIGHTS) -> Gathered:
    """
    Gathers one sample for each of `heights` on NAVD 88, each `error` in
    random error, 100 meters further from the gauge than the one before,
    and measured a tenth of a second after it, beside a frame change of 1.1
    m and a geoid height of -28 m at every sample, which places each 29.1 m
    lower on the ellipsoid, and an FES tide of 0.4 m.
    """
    count = len(heights)

    return Gathered(
        distances = 100.0 * arange(1, count + 1),
        errors    = full(count, error),
        heights   = array(heights),
        instants  = 1_000_000 + 100_000 * arange(count),
        terms     = {
            "frame_shift"      : full(count, 1.1),
            "geoid_height"     : full(count, -28.0),
            "height_ellipsoid" : array(heights) - 29.1,
            "tide_fes"         : full(count, 0.4)
        }
    )


@mark.usefixtures("data")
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


@mark.usefixtures("data")
def test_the_instants_run_from_the_first_kept_sample_to_the_last():
    """
    Asserts that the row names the first and the last instant a kept sample
    was measured at, beside the median of every such instant.
    """
    row = gathered().reduced(PipelineConfig(), default_rng(0))

    assert row["time_start"] == 1_000_000
    assert row["time_end"] == 1_700_000
    assert row["time"] == 1_350_000


@mark.usefixtures("data")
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


@mark.usefixtures("data")
def test_the_bootstrap_doubles_the_standard_error_of_resampling_single_samples():
    """
    Asserts that the bootstrap's uncertainty is twice the standard error
    resampling single samples gives on the same draws, the square root of
    the four samples each resolution cell holds.
    """
    config = PipelineConfig()
    row    = gathered().reduced(config, default_rng(7))
    plain  = bootstrap(
        (array(HEIGHTS),),
        lambda heights, axis: Reduction.MEDIAN.center(moveaxis(heights, axis, -1)),
        method      = "percentile",
        n_resamples = config.resamples,
        rng         = default_rng(7),
        vectorized  = True
    )

    assert row["uncertainty_bootstrap"] == approx(2 * plain.standard_error)


@mark.usefixtures("data")
def test_the_same_seed_draws_the_same_bootstrap():
    """
    Asserts that two reductions seeded alike state the same bootstrap
    uncertainty, so a run reproduces its own rows.
    """
    config = PipelineConfig()

    assert (
        gathered().reduced(config, default_rng(3))["uncertainty_bootstrap"]
        == gathered().reduced(config, default_rng(3))["uncertainty_bootstrap"]
    )


@mark.usefixtures("data")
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


@mark.usefixtures("data")
def test_a_level_stating_no_random_error_leaves_its_columns_empty():
    """
    Asserts that samples carrying no random error leave the product's own
    uncertainty, the median random error, and the spread excess empty.
    """
    row = gathered(error=nan).reduced(PipelineConfig(), default_rng(0))

    assert row["sample_uncertainty"] is None
    assert row["uncertainty_swot"] is None
    assert row["spread_excess"] is None


@mark.parametrize("uncertainty", list(Uncertainty))
@mark.usefixtures("data")
def test_the_row_names_the_uncertainty_the_settings_name_as_its_own(
    uncertainty: Uncertainty
):
    """
    Asserts that the uncertainty the row names as the height's own is the
    one the settings name.
    """
    row = gathered().reduced(PipelineConfig(uncertainty=uncertainty), default_rng(0))

    assert row["uncertainty"] == row[uncertainty.column]


@mark.usefixtures("data")
def test_the_clipped_reduction_leaves_an_outlier_out_of_every_column():
    """
    Asserts that a sample the clipped reduction drops counts toward neither
    the height, the count, the distance, the instants, nor the median of a
    term the conversion to NAVD 88 adds.
    """
    row = gathered(heights=[*HEIGHTS, 5.0]).reduced(
        PipelineConfig(reduction=Reduction.CLIPPED),
        default_rng(0)
    )

    assert row["height_navd88"] == approx(-27.0)
    assert row["height_ellipsoid"] == approx(-56.1)
    assert row["samples"] == 8
    assert row["mean_distance"] == approx(450.0)
    assert row["time_end"] == 1_700_000


@mark.parametrize(
    ("tides", "read"),
    [
        ([0.4, 0.5, 0.6, nan, nan, nan, nan, nan], 0.5),
        ([nan] * 8, None)
    ]
)
@mark.usefixtures("data")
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


@mark.usefixtures("data")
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
