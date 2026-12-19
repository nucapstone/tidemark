"""
Pins how each known change reads and the jump it makes, covering the
processing switches the samples hold, the sensor changes the package ships,
the step a jump measures and its interval, the windows on either side, the
gauges each change touches, and the median of a resample.
"""

from collections.abc import Callable
from common.matchup  import STEPPED, SWITCHED
from datetime        import UTC, date, datetime, timedelta
from numpy           import array, array_equal, searchsorted
from numpy.random    import default_rng
from polars          import DataFrame, Expr, col
from pytest          import approx, mark, param

from tidemark.analysis.matchup.changes import Change, Changes, Kind, PASS, resampled
from tidemark.analysis.pipeline.config import Level, PipelineConfig, Span
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.frames      import Orbit

type Stepped = Callable[..., DataFrame]

SWITCH = Change(
    days  = Span(date(2025, 4, 29), date(2025, 5, 1)),
    kind  = Kind.TEMPORALITY,
    level = Level.L2,
    name  = "reproc to forward"
)
"""
The switch `stepped` lays its samples out across.
"""


class Drawn:
    """
    Draws each pass the times `counts` gives it in every resample.
    """

    def __init__(self, counts: list[int]):
        """
        Holds the times each pass is drawn.
        """
        self.counts = counts

    def multinomial(self, n: int, pvals: list[float], size: int) -> array:
        """
        Draws each pass the times `counts` gives it in each of `size`
        resamples, whatever `n` and `pvals` give.
        """
        return array([self.counts] * size)


@mark.parametrize(
    ("kind", "columns"),
    [
        param(Kind.SENSOR, {}, id="sensor"),
        param(
            Kind.TEMPORALITY,
            {Level.L2: "temporality", Level.L3: "temporality"},
            id = "temporality"
        ),
        param(Kind.VERSION, {Level.L3: "baseline"}, id="version")
    ]
)
def test_each_kind_reads_its_column_at_each_level(
    kind    : Kind,
    columns : dict[Level, str]
):
    """
    Asserts that a temporality switch is read at both levels, a version
    change at Level 3 alone, and a sensor change from no column.
    """
    assert kind.columns == columns


@mark.parametrize("jump", [0.0, 0.05, -0.2])
def test_a_jump_measures_the_step_across_the_switch(jump: float, stepped: Stepped):
    """
    Asserts that the jump across the switch is the step the samples take,
    within an interval holding it, at each gauge and across both together,
    each side holding the same whole repeats of the orbit.
    """
    rows = DataFrame(SWITCH.jumps(PipelineConfig(), stepped(jump)))

    assert rows[KEY].to_list() == [None, *STEPPED]
    assert rows["jump"].to_list() == approx([jump] * 3, abs=0.01)
    assert [low < jump < high for low, high in zip(
        rows["low"],
        rows["high"],
        strict = True
    )] == [
        True, True, True
    ]
    assert set(rows["days"]) == {PipelineConfig().jump_cycles * Orbit.REPEAT.days}
    assert set(zip(rows["before"], rows["after"], strict=True)) == {(42, 42)}


def test_a_processing_change_touches_only_its_level(stepped: Stepped):
    """
    Asserts that a Level 2 switch leaves the Level 3 samples out.
    """
    samples = stepped().vstack(stepped(level=Level.L3))

    assert set(
        DataFrame(SWITCH.jumps(PipelineConfig(), samples))["level"]
    ) == {Level.L2}


@mark.parametrize(
    ("kept", "config"),
    [
        param(col("time") >= SWITCHED, PipelineConfig(), id="no side before"),
        param(
            col("time") < SWITCHED + timedelta(days=15),
            PipelineConfig(),
            id = "no whole repeat"
        ),
        param(
            col("time") < SWITCHED + timedelta(days=28),
            PipelineConfig(min_passes=12),
            id = "too few passes"
        )
    ]
)
def test_a_side_too_thin_measures_no_jump(
    config  : PipelineConfig,
    kept    : Expr,
    stepped : Stepped
):
    """
    Asserts that no jump is measured where either side holds no samples, no
    whole repeat of the orbit, or fewer passes than `min_passes`, the single
    repeat after the switch holding ten.
    """
    assert SWITCH.jumps(config, stepped().filter(kept)) == []


def test_a_sensor_change_touches_only_its_gauges(stepped: Stepped):
    """
    Asserts that a sensor change at one gauge measures that gauge alone, at
    every level, with no row across the gauges.
    """
    change = Change(
        days     = SWITCH.days,
        kind     = Kind.SENSOR,
        name     = "Radar replaced",
        stations = (STEPPED[0],)
    )
    samples = stepped().vstack(stepped(level=Level.L3))

    assert (
        DataFrame(change.jumps(PipelineConfig(), samples))
        .select(KEY, "level")
        .sort("level")
        .rows()
    ) == [
        (STEPPED[0], Level.L2),
        (STEPPED[0], Level.L3)
    ]


def test_a_window_shortens_to_the_repeats_the_shorter_side_spans(stepped: Stepped):
    """
    Asserts that a switch whose samples run on for only 50 days after it
    takes two whole repeats on either side rather than the setting's four.
    """
    samples = stepped().filter(col("time") < SWITCHED + timedelta(days=50))

    assert set(DataFrame(SWITCH.jumps(PipelineConfig(), samples))["days"]) == {42}


def test_resampled_matches_direct_cumulative_median():
    """
    Asserts that vectorized `resampled` matches pixel-level cumulative
    weighting across tied differences, uneven pass sizes, even and odd
    weighted totals, and passes drawn zero times.
    """
    rng  = default_rng(19)
    side = DataFrame(
        {
            "cycle_number" : rng.integers(1, 5, size=120),
            "difference"   : rng.choice(
                [-0.2, -0.1, 0.0, 0.05, 0.1, 0.25, 0.4],
                size = 120
            ),
            "pass_number"  : rng.integers(1, 4, size=120)
        }
    )
    ordered = side.sort("difference")
    values  = ordered["difference"].to_numpy()
    codes   = (
        ordered.select(PASS.rank("dense") - 1)
               .to_series()
               .to_numpy()
    )
    passes   = int(codes.max()) + 1
    expected = array(
        [
            (
                values[searchsorted(cumulative, half)]
                + values[searchsorted(cumulative, half, side="right")]
            ) / 2
            for counts in default_rng(23).multinomial(
                passes,
                [1 / passes] * passes,
                size = 80
            )
            for cumulative in [counts[codes].cumsum()]
            for half in [cumulative[-1] / 2]
        ]
    )

    assert array_equal(resampled(80, default_rng(23), side), expected)


def test_shipped_sensor_changes_assign_eras_after_each_end_day():
    """
    Asserts that `Changes.era` increments each touched gauge's era only on
    days strictly after each sensor change's end day and leaves untouched
    gauges in era zero.
    """
    frame = DataFrame(
        {
            KEY    : [
                "Hohonu_tide_Machias_radar", "Hohonu_tide_Machias_radar",
                "Hohonu_tide_Machias_radar", "Hohonu_tide_Machias_radar",
                "Hohonu_tide_Machias_ultrasonic", "Hohonu_tide_Machias_ultrasonic",
                "Hohonu_tide_ME_JON", "Hohonu_tide_ME_JON",
                "NWLON_8411060"
            ],
            "time" : [
                datetime(2024, 10, 2, 23, 59, tzinfo=UTC),
                datetime(2024, 10, 3, 0, 0, tzinfo=UTC),
                datetime(2025, 10, 20, 23, 59, tzinfo=UTC),
                datetime(2025, 10, 21, 0, 0, tzinfo=UTC),
                datetime(2024, 10, 2, 12, 0, tzinfo=UTC),
                datetime(2025, 10, 25, 12, 0, tzinfo=UTC),
                datetime(2025, 10, 20, 12, 0, tzinfo=UTC),
                datetime(2025, 10, 21, 12, 0, tzinfo=UTC),
                datetime(2026, 1, 1, 12, 0, tzinfo=UTC)
            ]
        }
    )

    assert frame.select(era=Changes.shipped().era)["era"].to_list() == [
        0, 1, 1, 2, 0,
        1, 0, 1, 0
    ]


@mark.parametrize(
    ("differences", "median"),
    [
        param([0.3, 0.1, 0.2], 0.2, id="odd"),
        param([0.4, 0.1, 0.3, 0.2], 0.25, id="even")
    ]
)
def test_a_resample_drawing_every_pass_once_takes_the_plain_median(
    differences : list[float],
    median      : float
):
    """
    Asserts that a resample drawing each of one-sample passes once takes the
    plain median, averaging the middle two of an even count.
    """
    side = DataFrame(
        {
            "cycle_number" : [1] * len(differences),
            "difference"   : differences,
            "pass_number"  : list(range(len(differences)))
        }
    )

    assert resampled(2, Drawn([1] * len(differences)), side).tolist() == approx(
        [median] * 2
    )


@mark.parametrize(
    ("counts", "median"),
    [param([2, 0], 0.15, id="first pass twice")]
)
def test_a_resample_draws_each_pass_whole(counts: list[int], median: float):
    """
    Asserts that a resample weighs every sample of a pass by the times the
    pass is drawn, so drawing the first of two passes twice takes the median
    of its own samples alone.
    """
    side = DataFrame(
        {
            "cycle_number" : [1] * 4,
            "difference"   : [0.4, 0.1, 0.3, 0.2],
            "pass_number"  : [2, 1, 2, 1]
        }
    )

    assert resampled(2, Drawn(counts), side).tolist() == approx([median] * 2)


def test_switched_reads_each_processing_change_the_samples_hold(stepped: Stepped):
    """
    Asserts that the samples' one switch from reprocessed to forward passes
    reads as a change spanning the days from the last reprocessed pass to
    the first forward one, and that the shipped sensor changes sit beside
    it.
    """
    changes = Changes.read(stepped())

    assert changes.changes[0] == SWITCH
    assert {change.kind for change in changes.changes[1:]} == {Kind.SENSOR}


def test_the_shipped_sensor_changes_touching_a_gauge_are_those_naming_it():
    """
    Asserts that the sensor changes the package ships touching the Machias
    ultrasonic gauge are the raising of both sensors alone, and that those
    touching either Machias gauge add the radar's replacement.
    """
    shipped = Changes.shipped()

    assert [
        change.name for change in shipped.touching("Hohonu_tide_Machias_ultrasonic")
    ] == ["Both sensors raised"]
    assert [
        change.name
        for change in shipped.touching(
            "Hohonu_tide_Machias_radar",
            "Hohonu_tide_Machias_ultrasonic"
        )
    ] == ["Both sensors raised", "Radar replaced"]
