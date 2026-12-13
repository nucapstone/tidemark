"""
Pins how `Shared` reads the error each overpass shares across gauges,
covering the low-rank part the pursuit recovers beside a gross departure,
a correction that reads no residual of the pass it corrects, the earlier
passes and the median a gauge needs to enter the fit, the pass the screen
sets aside, and the setting that turns the correction off.
"""

from numpy        import abs, ones, zeros
from numpy.random import default_rng
from polars       import DataFrame, col, concat
from pytest       import approx, mark

from tidemark.analysis.matchup.shared  import Shared, pursued
from tidemark.analysis.pipeline.config import Level, PipelineConfig
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.frames      import Temporality

pytestmark = mark.reads("src/tidemark")

CYCLES = 14
"""
The cycles every gauge of `panel` crosses, two passes in each.
"""


def panel(**sizes: int) -> DataFrame:
    """
    Lays the residuals of the gauges `sizes` names, each over the first
    `sizes[gauge]` cycles of two passes, as the error its overpass shares
    plus a gauge's own small error, in meters.
    """
    rng    = default_rng(7)
    shared = rng.normal(0, 0.05, (CYCLES, 2))

    return DataFrame(
        [
            {
                "cycle_number" : cycle,
                "pass_number"  : number,
                KEY            : name,
                "residual"     : shared[cycle, number] + rng.normal(0, 0.002)
            }
            for name, cycles in sizes.items()
            for cycle in range(cycles)
            for number in range(2)
        ]
    )


def test_a_correction_ignores_an_overpass_its_gauge_does_not_cross():
    """
    Asserts that moving another gauge's residual at an overpass a gauge does
    not cross in the cycle leaves that gauge's correction unchanged.
    """
    last      = CYCLES - 1
    keys      = [KEY, "cycle_number", "pass_number"]
    kept      = (col("cycle_number") == last) & (col(KEY) == "a")
    second    = (col("cycle_number") == last) & (col("pass_number") == 1)
    residuals = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    ).filter(~(second & (col(KEY) == "a")))
    moved = residuals.with_columns(
        residual = col("residual") + (second & (col(KEY) == "b")).cast(float) * 0.3
    )

    assert Shared(residuals=moved).corrections.filter(kept).sort(keys).equals(
        Shared(residuals=residuals).corrections.filter(kept).sort(keys)
    )


def test_a_correction_ignores_the_residual_it_corrects():
    """
    Asserts that changing a gauge's residual at a pass leaves the correction
    at that pass unchanged, since no fit reads it.
    """
    residuals = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    )
    moved = residuals.with_columns(
        residual = col("residual")
        + (
            (col(KEY) == "a") & (col("cycle_number") == CYCLES - 1)
        ).cast(float) * 1.0
    )
    keys = [KEY, "cycle_number", "pass_number"]
    last = col("cycle_number") == CYCLES - 1

    assert Shared(residuals=moved).corrections.filter(last, col(KEY) == "a").sort(
        keys
    ).equals(
        Shared(residuals=residuals).corrections.filter(last, col(KEY) == "a").sort(
            keys
        )
    )


def test_a_correction_reads_the_error_the_other_gauges_see_at_the_pass():
    """
    Asserts that the correction at a gauge's pass is the negative of the
    error the other gauges show at the same overpass.
    """
    residuals = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    )
    last  = residuals.filter(col("cycle_number") == CYCLES - 1)
    found = Shared(residuals=residuals).corrections.filter(
        col("cycle_number") == CYCLES - 1,
        col(KEY) == "a"
    ).sort("pass_number")

    assert found["shared"].to_numpy() == approx(
        -last.filter(col(KEY) == "a").sort("pass_number")["residual"].to_numpy(),
        abs = 0.05
    )


def test_a_gauge_enters_the_fit_with_ten_earlier_passes():
    """
    Asserts that a gauge with fewer than 10 earlier passes at a cycle takes
    no correction there, and one with 10 does.
    """
    found = Shared(
        residuals = panel(
            a = CYCLES,
            b = CYCLES,
            c = CYCLES,
            d = 3
        )
    ).corrections

    assert found.filter(col(KEY) == "d").is_empty()
    assert found.filter(col(KEY) == "a")["cycle_number"].min() == 5


def test_a_gauge_with_a_median_past_twenty_centimeters_takes_no_correction():
    """
    Asserts that a gauge whose median residual over the earlier passes sits
    more than 20 cm from zero enters no fit and takes no correction.
    """
    residuals = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    )
    shifted = residuals.with_columns(
        residual = col("residual") + (col(KEY) == "d").cast(float) * 0.5
    )
    found = Shared(residuals=shifted).corrections

    assert found.filter(col(KEY) == "d").is_empty()
    assert not found.filter(col(KEY) == "a").is_empty()


def test_read_corrects_no_pass_where_the_setting_is_off():
    """
    Asserts that `read` returns no correction where `shared_pass` is off and
    one for each pass of a gauge in the fit where it is on.
    """
    pairs = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    ).with_columns(
        product = col(KEY).str.replace(".*", Level.L3),
        stream  = col(KEY).str.replace(".*", Temporality.REPROC)
    )

    assert Shared.read(PipelineConfig(shared_pass=False), pairs).is_empty()
    assert Shared.read(PipelineConfig(), pairs).height == 4 * 2 * (CYCLES - 5)


def test_read_fits_one_row_of_each_pass():
    """
    Asserts that a pass read from both levels enters the fit once, so its
    corrections match those its Level 3 rows alone give.
    """
    pairs = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    ).with_columns(
        product = col(KEY).str.replace(".*", Level.L3),
        stream  = col(KEY).str.replace(".*", Temporality.REPROC)
    )
    both = concat(
        [
            pairs,
            pairs.with_columns(
                product  = col(KEY).str.replace(".*", Level.L2),
                residual = col("residual") + 0.3
            )
        ]
    )
    keys = [KEY, "cycle_number", "pass_number"]

    assert Shared.read(PipelineConfig(), both).sort(keys).equals(
        Shared.read(PipelineConfig(), pairs).sort(keys)
    )


def test_read_leaves_a_pass_the_screen_sets_aside_out_of_the_fit():
    """
    Asserts that a pass whose residual sits far from its gauge's median
    takes no correction while every other pass still takes one, since the
    screen sets that pass aside before the fit.
    """
    last  = CYCLES - 1
    gross = (
        (col("cycle_number") == last) & (col("pass_number") == 0) & (col(KEY) == "a")
    )
    pairs = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    ).with_columns(
        product = col(KEY).str.replace(".*", Level.L3),
        stream  = col(KEY).str.replace(".*", Temporality.REPROC)
    )
    moved = pairs.with_columns(residual=col("residual") + gross.cast(float) * 5.0)
    found = Shared.read(PipelineConfig(), moved)

    assert found.filter(gross).is_empty()
    assert found.height == Shared.read(PipelineConfig(), pairs).height - 1


def test_the_pursuit_splits_a_shared_error_from_a_gross_departure():
    """
    Asserts that the low-rank part follows the error every gauge shares at
    each overpass and the sparse part takes a gross departure at one gauge.
    """
    common        = default_rng(3).normal(0, 5, 40)
    values        = ones((4, 1)) * common
    values[1, 7] += 40.0

    low, sparse = pursued(
        zeros((4, 40)),
        ones((4, 40), dtype=bool),
        values,
        zeros((4, 40)),
        penalty = 1.0,
        shrink  = 2.0
    )

    assert abs(low[0] - common).max() < 3.0
    assert sparse[1, 7] > 30.0


def test_read_screens_each_pass_at_the_limit_the_settings_name():
    """
    Asserts that a pass far from its gauge's median takes a correction once
    `max_deviations` keeps it, since the fit screens each pass at the limit
    the statistics screen it at.
    """
    last  = CYCLES - 1
    gross = (
        (col("cycle_number") == last) & (col("pass_number") == 0) & (col(KEY) == "a")
    )
    pairs = panel(
        a = CYCLES,
        b = CYCLES,
        c = CYCLES,
        d = CYCLES
    ).with_columns(
        product  = col(KEY).str.replace(".*", Level.L3),
        residual = col("residual") + gross.cast(float) * 5.0,
        stream   = col(KEY).str.replace(".*", Temporality.REPROC)
    )

    assert Shared.read(PipelineConfig(max_deviations=1000.0), pairs).filter(
        gross
    ).height == 1
