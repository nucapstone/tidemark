"""
Pins how `Pairing` pairs each pass with the gauge's level at its instant,
covering the linear interpolation, the window between the readings on either
side, the readings a QARTOD test failed, a reading taken at the instant of
a pass, a reading at the no-distance level, the offset the readings before
a step take, the head a pass's level takes, a gauge whose series the fetch
has not kept, a gauge the lab drops, and the memory pairing the passes over
every gauge holds.
"""

from common.matchup import BATH, FAIL, GOOD, Paired, flagged
from common.peaks   import gauged, growth, kept, matched
from common.series  import utc
from polars         import DataFrame, Float64, Int64, String
from pytest         import approx, mark, param

from tidemark.analysis.matchup.pairing import Pairing, headed
from tidemark.analysis.pipeline.config import Head, HeadSource, Level, PipelineConfig
from tidemark.sources.gauges.frames    import KEY, QartodFlag
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.gauges.series    import ErddapSeries
from tidemark.sources.storage.store    import Snapshot, Store
from tidemark.sources.swot.frames      import Temporality

pytestmark = mark.reads("src/tidemark")


def test_a_dropped_gauge_levels_no_pass(paired: Paired):
    """
    Asserts that a gauge the lab drops sets no level beside any of its
    passes.
    """
    pairing = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0)])

    assert pairing.model_copy(update={"dropped": True}).leveled.is_empty()


def test_a_gauge_with_no_series_fetched_pairs_no_pass(data: Store):
    """
    Asserts that `over` sets no pairing beside a gauge whose series the
    fetch has not kept.
    """
    heights = DataFrame(
        {
            "cycle_number"       : [1],
            "height_navd88_2010" : [1.0],
            "pass_number"        : [0],
            "product"            : [Level.L3],
            "stream"             : [Temporality.REPROC],
            KEY    : [BATH],
            "time" : [utc(2025, 6, 1, 0, 0)]
        }
    )

    assert not list(
        Pairing.over(
            PipelineConfig(),
            DataFrame(
                schema = {
                    "cycle_number" : Int64,
                    "head"         : Float64,
                    "pass_number"  : Int64,
                    KEY            : String
                }
            ),
            heights,
            Ratings(ratings=[]),
            [Snapshot.of(ErddapSeries(station=BATH))]
        )
    )


@mark.parametrize(
    ("flags", "levels", "minutes", "passes", "window", "taken"),
    [
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [0, 60],
            [(30, 1.0)],
            30,
            [],
            id = "gap-past-window"
        ),
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [0, 60],
            [(30, 1.0)],
            60,
            [(60.0, 0.3)],
            id = "gap-inside-window"
        ),
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [10, 16],
            [(2, 1.0)],
            30,
            [],
            id = "before-first-reading"
        ),
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [0, 6],
            [(9, 1.0)],
            30,
            [],
            id = "after-last-reading"
        ),
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [0, 6],
            [(1, 1.0), (4, 1.0)],
            30,
            [(6.0, 0.1), (6.0, 0.4)],
            id = "two-passes-in-one-gap"
        ),
        param(
            [GOOD] * 2,
            [0.0, 0.6],
            [0, 6],
            [(2, 1.0)],
            30,
            [(6.0, 0.2)],
            id = "interpolated"
        ),
        param(
            [GOOD, FAIL, GOOD],
            [0.0, 9.9, 1.2],
            [0, 6, 12],
            [(3, 0.0)],
            30,
            [(12.0, 0.3)],
            id = "qartod-failed"
        ),
        param(
            [GOOD] * 3,
            [0.0, 0.6, 1.2],
            [0, 6, 12],
            [(6, 1.0)],
            30,
            [(6.0, 0.6)],
            id = "at-a-reading"
        ),
        param(
            [GOOD] * 5,
            [0.0, 9.0, 1.2, 9.0, 0.0],
            [0, 6, 12, 1440, 1446],
            [(6, 1.0), (1449, 1.0)],
            30,
            [(12.0, 0.6)],
            id = "no-distance"
        )
    ]
)
def test_a_pass_takes_the_level_between_the_readings_either_side(
    paired  : Paired,
    flags   : list[QartodFlag],
    levels  : list[float],
    minutes : list[int],
    passes  : list[tuple[int, float]],
    window  : int,
    taken   : list[tuple[float, float]]
):
    """
    Asserts that each pass takes the level interpolated between the readings
    either side of it that the screens keep, beside the gap between them,
    and that a pass before the first reading, after the last, or inside a
    gap longer than the window pairs with no level.
    """
    pairs = paired(flags, levels, minutes, passes, window).pairs

    assert pairs.select("gap_minutes", "level_navd88").rows() == [
        (gap, approx(level)) for gap, level in taken
    ]


def test_a_head_moves_the_level_a_pass_pairs_with(paired: Paired):
    """
    Asserts that a gauge with heads pairs each pass with its own level plus
    the pass's head, keeping the gauge's own level beside it, and that a
    pass the heads hold none for pairs with no level.
    """
    headed = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0), (4, 1.0)]).model_copy(
        update = {
            "heads": DataFrame(
                {"cycle_number": [1], "head": [0.05], "pass_number": [0]}
            )
        }
    )

    assert headed.pairs.select("gauge_navd88", "level_navd88", "residual").rows() == [
        (approx(0.2), approx(0.25), approx(0.75))
    ]


def test_a_pair_holds_the_pass_the_level_and_the_residual(paired: Paired):
    """
    Asserts that a pass two minutes into a six-minute gap holds its keys and
    height beside the level a third of the way from one reading to the next,
    the gap, and the height less that level.
    """
    pairs = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0)]).pairs

    assert pairs.row(0, named=True) | {"time": None} == {
        "cycle_number"       : 1,
        "gap_minutes"        : 6.0,
        "gauge_navd88"       : approx(0.2),
        "height_navd88_2010" : 1.0,
        "level_navd88"       : approx(0.2),
        "pass_number"        : 0,
        "product"            : Level.L3,
        "residual"           : approx(0.8),
        "station"            : BATH,
        "stream"             : Temporality.REPROC,
        "time"               : None
    }


def test_heads_narrow_to_the_gauge_the_setting_names():
    """
    Asserts that `headed` keeps only the named gauge's heads, without the
    gauge's key, and sets none for a gauge the setting does not name.
    """
    heads = DataFrame(
        {
            "cycle_number" : [1, 1],
            "head"         : [0.05, 0.9],
            "pass_number"  : [0, 0],
            KEY            : [BATH, "other"]
        }
    )
    config = PipelineConfig(heads={BATH: Head(source=HeadSource.NOAA, station="1")})

    assert headed(config, heads, BATH).rows() == [(1, 0.05, 0)]
    assert headed(config, heads, "other") is None


def test_over_levels_a_gauge_across_the_step_it_is_given(data: Store):
    """
    Asserts that `over` sets the instant and the offset a step names on the
    pairing of its gauge alone.
    """
    heights = DataFrame(
        {
            "product"            : [Level.L3] * 2,
            "stream"             : [Temporality.REPROC] * 2,
            "cycle_number"       : [1, 1],
            "height_navd88_2010" : [1.0, 1.0],
            "pass_number"        : [0, 0],
            KEY    : [BATH, "other"],
            "time" : [utc(2025, 6, 1, 0, 2)] * 2
        }
    )
    shifted    = utc(2025, 6, 1, 1)
    (pairing,) = Pairing.over(
        PipelineConfig(),
        DataFrame(
            schema = {
                "cycle_number" : Int64,
                "head"         : Float64,
                "pass_number"  : Int64,
                KEY            : String
            }
        ),
        heights,
        Ratings(ratings=[]),
        [Snapshot.of(flagged([GOOD, GOOD], [0.0, 0.6], [0, 6], BATH))],
        {BATH: (shifted, -0.4)}
    )

    assert (pairing.offset, pairing.shifted) == (-0.4, shifted)


def test_over_pairs_a_gauge_with_the_heads_of_its_own_passes(data: Store):
    """
    Asserts that `over` hands a gauge the setting names the heads of its own
    passes alone, which move the level its passes pair with.
    """
    heights = DataFrame(
        {
            "cycle_number"       : [1],
            "height_navd88_2010" : [1.0],
            "pass_number"        : [0],
            "product"            : [Level.L3],
            "stream"             : [Temporality.REPROC],
            KEY    : [BATH],
            "time" : [utc(2025, 6, 1, 0, 2)]
        }
    )
    heads = DataFrame(
        {
            "cycle_number" : [1, 1],
            "head"         : [0.05, 9.0],
            "pass_number"  : [0, 0],
            KEY            : [BATH, "other"]
        }
    )
    (pairing,) = Pairing.over(
        PipelineConfig(heads={BATH: Head(source=HeadSource.NOAA, station="1")}),
        heads,
        heights,
        Ratings(ratings=[]),
        [Snapshot.of(flagged([GOOD, GOOD], [0.0, 0.6], [0, 6], BATH))]
    )

    assert pairing.heads.rows() == [(1, 0.05, 0)]
    assert pairing.pairs.select("gauge_navd88", "level_navd88").rows() == [
        (approx(0.2), approx(0.25))
    ]


def test_the_readings_before_a_step_take_its_offset(paired: Paired):
    """
    Asserts that `screened` adds the offset to each reading before the
    instant the gauge's level shifted and leaves every later one as it is.
    """
    stepped = paired([GOOD] * 3, [1.0, 1.0, 0.6], [0, 60, 120], [(30, 1.0)]).model_copy(
        update = {"offset": -0.4, "shifted": utc(2025, 6, 1, 1, 30)}
    )

    assert stepped.screened["navd88_meters"].to_list() == approx([0.6, 0.6, 0.6])


@mark.parametrize(
    ("levels", "minutes", "removed"),
    [
        ([0.0, 9.0, 0.6, 9.0], [0, 6, 1446, 1452], {"no_distance": 1, "qartod": 2}),
        ([0.0, 9.0, 0.6, 9.0], [0, 6, 12, 18], {"no_distance": 0, "qartod": 2})
    ]
)
def test_removed_counts_what_each_screen_removes(
    paired  : Paired,
    levels  : list[float],
    minutes : list[int],
    removed : dict[str, int]
):
    """
    Asserts that `qartod` counts the readings whose aggregate flag is a
    failure and no other, and that `no_distance` counts each other reading
    at the highest level only where readings on more than one day share it.
    """
    flags = [GOOD, FAIL, FAIL, QartodFlag.SUSPECT]

    assert paired(flags, levels, minutes, [(3, 0.0), (1449, 0.0)]).removed == removed


@mark.slow
def test_pairing_the_passes_over_more_gauges_grows_by_less_than_their_series(
    data: Store
):
    """
    Asserts that pairing the passes over 160 gauges instead of 40 of them
    raises the memory the pairings step holds by less than `kept`, the
    same step holding every gauge's readings, raises it by, less half what
    the series of the 120 added gauges take, so `Pairing.over` releases a
    gauge's readings once its pairs are read rather than holding them until
    the last gauge's are, at any core count, and that `kept` itself raises
    it by more than that half.
    """
    added = 120 * gauged(160) / 2
    root  = str(Store.repository())
    held  = growth(kept, 160, root) - growth(kept, 40, root)

    assert held > added
    assert growth(matched, 160, root) - growth(matched, 40, root) < held - added
