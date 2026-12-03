"""
Pins the tide's reading of every gauge, covering the constituents each fit
keeps, the stretches hidden at an anchor by their length, the passes the
window leaves unpaired beside the tide's reading and its error, and a gauge
the settings name as reading a dry bed.
"""

from common.series import utc
from common.tides  import TIDED, tidal
from datetime      import datetime
from polars        import DataFrame, col
from pytest        import approx

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.tides.pairs     import TidePairs
from tidemark.sources.gauges.frames    import Placement
from tidemark.sources.gauges.series    import ErddapSeries

# A pass inside the two days of readings hidden from the morning of 2025-06-15.
HIDDEN = utc(2025, 6, 15, 7, 12)


def read(config: PipelineConfig, series: ErddapSeries, *times: datetime) -> TidePairs:
    """
    Reads Bath, an anchor, from its tide under `config` at passes at
    `times`, beside a pass at each end of the month its readings span, so
    the pairing reads the whole record.
    """
    instants = [*times, utc(2025, 6, 1, 1), utc(2025, 6, 30, 23)]

    return TidePairs.joined(
        [
            TidePairs.fitted(
                config  = config,
                pairing = Pairing(
                    passes = DataFrame(
                        {
                            "cycle_number"       : 1,
                            "height_navd88_2010" : 0.5,
                            "pass_number"        : range(len(instants)),
                            "time"               : instants
                        }
                    ),
                    series         = series,
                    window_minutes = 30
                ),
                placed = {TIDED: Placement(anchor=True, latitude=43.9)}
            )
        ]
    )


def test_a_dry_bed_takes_no_reading_where_a_reading_beside_the_pass_sits_on_it(
    data: object
):
    """
    Asserts that a gauge the settings name as reading a dry bed takes no
    reading from its tide at a pass where the tide clears the floor but the
    reading before the pass sits on the bed, the bed lying dry through 15:12
    on 2025-06-10 and the readings from then until 17:54 hidden.
    """
    series, _ = tidal(floor=-1.0, hidden=[range(13878, 14034)])
    rising    = utc(2025, 6, 10, 16, 54)
    tides     = read(
        PipelineConfig(dry_beds=[TIDED], gap_hours=[1], gap_trials=5),
        series,
        rising
    )
    passed = tides.read.filter(col("time") == rising)

    assert passed["tide_navd88"].item() > -1.0
    assert passed["tide_level_navd88"].to_list() == [None]


def test_a_dry_bed_the_settings_name_takes_no_reading_below_its_floor(data: object):
    """
    Asserts that a gauge the settings name as reading a dry bed takes no
    reading from its tide at a pass where the tide falls below the floor.
    """
    series, truth = tidal(floor=-1.0)
    low           = truth.sort("navd88_meters")["time"][0]
    tides         = read(
        PipelineConfig(dry_beds=[TIDED], gap_hours=[1], gap_trials=5),
        series,
        low
    )

    assert tides.read.filter(
        col("time") == low
    )["tide_level_navd88"].to_list() == [None]


def test_each_gauge_is_read_from_its_tide_beside_the_miss_the_anchor_measures(
    data: object
):
    """
    Asserts that the fit keeps M2, the anchor measures each length of
    stretch shorter than its record, and a pass inside two hidden days is
    an outage carrying the error of the tide's reading and its height less
    that reading.
    """
    series, _ = tidal(hidden=[range(14 * 1440, 16 * 1440)])
    tides     = read(
        PipelineConfig(gap_hours=[1, 6, 72, 1000], gap_trials=20),
        series,
        HIDDEN,
        utc(2025, 6, 5)
    )
    outage = tides.outages(30).row(0, named=True)

    assert "M2" in tides.constituents["constituent"].to_list()
    assert tides.gaps.frame["gap_hours"].to_list() == [1.0, 6.0, 72.0]
    assert tides.outages(30)["time"].to_list() == [HIDDEN]
    assert outage["tide_error"] > 0
    assert outage["residual"] == approx(0.5 - outage["tide_level_navd88"])
