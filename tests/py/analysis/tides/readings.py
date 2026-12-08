"""
Pins the tide's reading of a gauge, covering the reading across a gap the
straight line misses, the floor a dry bed sets and the readings it leaves
out of the fit, a record too short to fit, and the stretches hidden to
measure how far such a reading misses.
"""

from common.series import utc
from common.tides  import tidal
from datetime      import datetime, timedelta
from numpy.random  import default_rng
from polars        import DataFrame, col
from pytest        import approx, fixture

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.analysis.tides.readings  import TidePair
from tidemark.sources.gauges.series    import ErddapSeries

# Two days of readings hidden from the morning of 2025-06-15.
HIDDEN = range(14 * 1440, 16 * 1440)


def asked(reading: TidePair, *times: datetime) -> DataFrame:
    """
    Reads the gauge from its tide at the passes at `times` alone, in the
    order of their instants.
    """
    return reading.read.filter(col("time").is_in(times)).sort("time")


def paired(
    series : ErddapSeries,
    *times : datetime,
    days   : int  = 30,
    dry    : bool = False
) -> TidePair:
    """
    Pairs passes at `times` with `series`, under the default window, beside
    a pass at each end of the `days` its readings span, so the pairing reads
    the whole record.
    """
    ends = [utc(2025, 6, 1, 1), utc(2025, 6, 1) + timedelta(days=days, hours=-1)]

    return TidePair(
        dry      = dry,
        latitude = 43.9,
        pairing  = Pairing(
            passes = DataFrame(
                {
                    "cycle_number"       : 1,
                    "height_navd88_2010" : 0.0,
                    "pass_number"        : range(len(times) + 2),
                    "time"               : [*times, *ends]
                }
            ),
            series         = series,
            window_minutes = 30
        )
    )


@fixture
def gapped(data: object) -> tuple[ErddapSeries, DataFrame]:
    """
    Saves a month of synthetic readings at Bath with two days hidden.
    """
    return tidal(hidden=[HIDDEN])


def test_a_dry_bed_sets_a_floor_the_tide_reading_stops_at(data: object):
    """
    Asserts that a gauge reading a dry bed below a meter under its datum
    sets its floor there, leaves each reading on the floor out of the fit,
    and takes no tide reading where the tide falls below the floor.
    """
    series, truth = tidal(floor=-1.0)
    low           = truth.sort("navd88_meters")["time"][0]
    high          = truth.sort("navd88_meters")["time"][-1]
    reading       = paired(series, low, high, dry=True)

    assert reading.floor == approx(-1.0)
    assert reading.readings["navd88_meters"].min() > -1.0
    assert asked(reading, low, high)["tide_level_navd88"].is_null().to_list() == [
        low < high,
        low > high
    ]


def test_a_record_shorter_than_a_spring_neap_cycle_takes_no_tide(data: object):
    """
    Asserts that a gauge whose readings span ten days fits no tide and reads
    each pass with every tide column empty.
    """
    series, _ = tidal(days=10)
    reading   = paired(series, utc(2025, 6, 5), days=10)

    assert reading.tide is None
    assert asked(reading, utc(2025, 6, 5)).select(
        "high_water_minutes",
        "tide_level_navd88",
        "tide_navd88"
    ).null_count().row(0) == (1, 1, 1)
    assert reading.trials(10, [6], default_rng(0)).is_empty()


def test_a_stretch_longer_than_the_record_is_never_hidden(
    gapped: tuple[ErddapSeries, DataFrame]
):
    """
    Asserts that a stretch longer than the readings span hides nothing.
    """
    trials = paired(gapped[0], utc(2025, 6, 5)).trials(
        10,
        [timedelta(days=40).total_seconds() / 3600],
        default_rng(0)
    )

    assert trials.is_empty()


def test_hidden_stretches_miss_less_from_the_tide_than_along_the_line(
    gapped: tuple[ErddapSeries, DataFrame]
):
    """
    Asserts that stretches of six hours hidden across the readings each
    hold a hidden reading, the readings left on either side further apart
    than the stretch, and that the tide's reading misses it by less than the
    straight line does.
    """
    trials = paired(gapped[0], utc(2025, 6, 5)).trials(200, [6], default_rng(0))

    assert set(trials["gap_hours"]) == {6}
    assert trials["gap_minutes"].min() >= 6 * 60
    assert trials["miss"].pow(2).mean() < trials["line_miss"].pow(2).mean()


def test_the_tide_reads_the_gauge_across_a_gap_the_line_misses(
    gapped: tuple[ErddapSeries, DataFrame]
):
    """
    Asserts that the tide's reading of an instant inside two hidden days
    sits within a few centimeters of the reading hidden there, whereas the
    straight line between the readings on either side misses it by more than
    half a meter.
    """
    instant = utc(2025, 6, 15, 7, 12)
    hidden  = gapped[1].filter(col("time") == instant)["navd88_meters"].item()
    read    = asked(paired(gapped[0], instant), instant)

    assert read["tide_level_navd88"].item() == approx(hidden, abs=0.05)
    assert read["gap_minutes"].item() > 2 * 1440
    assert abs(
        read.select(
            col("level_before")
            + (col("level_after") - col("level_before"))
            * (col("time") - col("before")).dt.total_seconds()
            / (col("after") - col("before")).dt.total_seconds()
        ).item()
        - hidden
    ) > 0.5
