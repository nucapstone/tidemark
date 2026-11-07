"""
Pins how `Pairing` pairs each pass with the gauge's level at its instant,
covering the linear interpolation, the window between the readings on either
side, the readings a QARTOD test failed, and a reading taken at the instant
of a pass, and a gauge whose series the fetch has not kept.
"""

from common.matchup import Paired
from common.series  import utc
from polars         import DataFrame
from pytest         import approx, mark

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.sources.gauges.frames    import KEY, QartodFlag
from tidemark.sources.gauges.series    import ErddapSeries
from tidemark.sources.storage.store    import Snapshot, Store

BATH = "Hohonu_tide_Bath_ME"
FAIL = QartodFlag.FAIL
GOOD = QartodFlag.GOOD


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
            KEY    : [BATH],
            "time" : [utc(2025, 6, 1, 0, 0)]
        }
    )

    assert Pairing.over(
        PipelineConfig(),
        heights,
        [Snapshot.of(ErddapSeries(station=BATH))]
    ) == []


@mark.parametrize(("window", "kept"), [(30, 0), (60, 1)])
def test_a_pass_inside_a_gap_longer_than_the_window_is_left_out(
    paired : Paired,
    window : int,
    kept   : int
):
    """
    Asserts that a pass between readings an hour apart is kept only where
    the window reaches an hour.
    """
    assert paired(
        [GOOD, GOOD],
        [0.0, 0.6],
        [0, 60],
        [(30, 1.0)],
        window
    ).pairs.height == kept


def test_a_pass_before_the_first_reading_is_left_out(paired: Paired):
    """
    Asserts that a pass with no reading before it pairs with no level.
    """
    assert paired([GOOD, GOOD], [0.0, 0.6], [10, 16], [(2, 1.0)]).pairs.height == 0


def test_a_pass_takes_the_level_interpolated_between_its_readings(paired: Paired):
    """
    Asserts that a pass two minutes into a six-minute gap takes the level
    a third of the way from one reading to the next, beside the gap and the
    height less that level.
    """
    pairs = paired([GOOD, GOOD], [0.0, 0.6], [0, 6], [(2, 1.0)]).pairs

    assert pairs.row(0, named=True) | {"time": None} == {
        "cycle_number"       : 1,
        "gap_minutes"        : 6.0,
        "height_navd88_2010" : 1.0,
        "level_navd88"       : approx(0.2),
        "pass_number"        : 0,
        "residual"           : approx(0.8),
        "station"            : "Hohonu_tide_Bath_ME",
        "time"               : None
    }


def test_a_reading_a_qartod_test_failed_brackets_no_pass(paired: Paired):
    """
    Asserts that a pass beside a failed reading takes its level from the
    readings either side of the failed one, twelve minutes apart.
    """
    pairs = paired([GOOD, FAIL, GOOD], [0.0, 9.9, 1.2], [0, 6, 12], [(3, 0.0)]).pairs

    assert (
        pairs["gap_minutes"].item(),
        pairs["level_navd88"].item()
    ) == (12.0, approx(0.3))


def test_a_reading_at_the_instant_of_a_pass_gives_its_level(paired: Paired):
    """
    Asserts that a pass at the very minute of a reading takes that reading's
    level.
    """
    pairs = paired([GOOD] * 3, [0.0, 0.6, 1.2], [0, 6, 12], [(6, 1.0)]).pairs

    assert pairs["level_navd88"].item() == approx(0.6)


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


def test_pairs_leave_out_a_passed_reading_at_the_no_distance_level(paired: Paired):
    """
    Asserts that a reading at the level the gauge reports on two days is
    left out of the pair even where every QARTOD test passed it, so the pass
    interpolates across it.
    """
    pairing = paired(
        [GOOD, GOOD, GOOD, GOOD, GOOD],
        [0.0, 9.0, 1.2, 9.0, 0.0],
        [0, 6, 12, 1440, 1446],
        [(6, 1.0), (1449, 1.0)]
    )

    assert pairing.pairs["level_navd88"].to_list() == [approx(0.6)]
