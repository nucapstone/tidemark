"""
Pins how each gauge the comparison sets beside a neighbor reads, covering
the hourly levels of the two over the hours both hold, the readings a QARTOD
test failed left out of an hour, the offset that levels a stepped gauge's
record, the side of a stepped level each row falls on, and the entries the
package ships.
"""

from common.matchup import BATH, FAIL, GOOD, flagged
from common.series  import utc
from datetime       import datetime, timedelta
from polars         import DataFrame
from pydantic       import ValidationError
from pytest         import Subtests, approx, mark, param, raises

from tidemark.analysis.matchup.neighbors import Neighbor, Neighbors
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.storage.store      import Store

NEIGHBOR = "Hohonu_tide_Jordans_Pier_ME"


@mark.parametrize(
    ("settled", "shifted"),
    [
        param(None, utc(2025, 10, 20, 15, 27), id="unsettled"),
        param(utc(2025, 10, 20, 16, 28), None, id="unshifted"),
        param(utc(2025, 10, 20, 15, 27), utc(2025, 10, 20, 16, 28), id="reversed")
    ]
)
def test_a_step_names_its_shift_before_it_settles(
    settled : datetime | None,
    shifted : datetime | None
):
    """
    Asserts that an entry naming one instant of its step without the other,
    or a step settling no later than it shifts, fails validation.
    """
    with raises(ValidationError, match="one is missing or out of order"):
        Neighbor(
            neighbor = NEIGHBOR,
            reason   = "A case",
            settled  = settled,
            shifted  = shifted,
            station  = BATH
        )


def test_leveled_sets_each_hours_mean_beside_the_neighbors(data: Store):
    """
    Asserts that the gauge's level each hour is the mean of the readings
    the screens keep in it, beside the neighbor's, over only the hours both
    series hold.
    """
    passes = DataFrame(
        {
            "cycle_number"       : [1],
            "height_navd88_2010" : [1.0],
            "pass_number"        : [0],
            "time"               : [utc(2025, 6, 1) + timedelta(minutes=10)]
        }
    )
    series = {
        BATH     : flagged(
            flags   = [GOOD, FAIL, GOOD, GOOD, GOOD, GOOD],
            levels  = [0.2, 9.0, 0.4, 0.9, 0.6, 0.8],
            minutes = [0, 20, 30, 45, 60, 120],
            station = BATH
        ),
        NEIGHBOR : flagged(
            flags   = [GOOD, GOOD],
            levels  = [0.1, 0.5],
            minutes = [0, 60],
            station = NEIGHBOR
        )
    }

    hours = Neighbor(neighbor=NEIGHBOR, reason="A case", station=BATH).leveled(
        passes         = passes,
        series         = series,
        window_minutes = PipelineConfig().window_minutes
    )

    assert (
        hours.sort("time")
             .select(KEY, "neighbor", "level_navd88", "neighbor_navd88")
             .rows()
    ) == [
        (BATH, NEIGHBOR, approx(0.5), approx(0.1)),
        (BATH, NEIGHBOR, approx(0.6), approx(0.5))
    ]


def test_offsets_level_each_stepped_gauge_before_its_step_onto_after(data: Store):
    """
    Asserts that the offset is the mean of the gauge's hourly level less
    the neighbor's after the step less the mean before it, measured for each
    gauge whose level stepped and whose passes and series are held, and left
    out for a gauge whose level never stepped or whose passes are missing.
    """
    heights = DataFrame(
        {
            "cycle_number"       : [1, 1, 1],
            "height_navd88_2010" : [1.0, 1.0, 1.0],
            "pass_number"        : [0, 0, 0],
            KEY    : [BATH, NEIGHBOR, "unfetched"],
            "time" : [utc(2025, 6, 1) + timedelta(minutes=10)] * 3
        }
    )
    minutes = [0, 60, 120, 180]
    series  = {
        BATH     : flagged(
            flags   = [GOOD] * 4,
            levels  = [1.0, 0.8, 0.6, 0.6],
            minutes = minutes,
            station = BATH
        ),
        NEIGHBOR : flagged(
            flags   = [GOOD] * 4,
            levels  = [0.0] * 4,
            minutes = minutes,
            station = NEIGHBOR
        )
    }
    entries = Neighbors(
        neighbors = [
            Neighbor(
                neighbor = NEIGHBOR,
                reason   = "A case",
                settled  = utc(2025, 6, 1, 1, 30),
                shifted  = utc(2025, 6, 1, 0, 30),
                station  = BATH
            ),
            Neighbor(
                neighbor = NEIGHBOR,
                reason   = "A case",
                settled  = utc(2025, 6, 1, 1, 30),
                shifted  = utc(2025, 6, 1, 0, 30),
                station  = "unfetched"
            ),
            Neighbor(
                neighbor = NEIGHBOR,
                reason   = "A case",
                settled  = utc(2025, 6, 1, 1, 45),
                shifted  = utc(2025, 6, 1, 1, 30),
                station  = "unpassed"
            ),
            Neighbor(neighbor=BATH, reason="A case", station=NEIGHBOR)
        ]
    )

    assert entries.offsets(heights, series, PipelineConfig().window_minutes) == {
        BATH: (utc(2025, 6, 1, 0, 30), approx(-0.4))
    }


def test_sided_sets_each_row_on_its_side_of_the_step():
    """
    Asserts that a row at a gauge whose level stepped falls before or after
    the step, a row at a gauge whose level never did falls on the whole
    record, and a row at a gauge no entry names is dropped.
    """
    stepped = utc(2025, 10, 20, 15, 27)
    entries = Neighbors(
        neighbors = [
            Neighbor(
                neighbor = NEIGHBOR,
                reason   = "A case",
                settled  = stepped + timedelta(hours=1),
                shifted  = stepped,
                station  = BATH
            ),
            Neighbor(neighbor=BATH, reason="A case", station=NEIGHBOR)
        ]
    )
    frame = DataFrame(
        {
            KEY    : [BATH, BATH, NEIGHBOR, "unnamed"],
            "time" : [
                stepped - timedelta(hours=1),
                stepped, stepped, stepped
            ]
        }
    )

    assert (
        entries.sided(frame)
               .select(KEY, "side")
               .rows()
    ) == [
        (BATH, "before"),
        (BATH, "after"),
        (NEIGHBOR, "whole")
    ]


def test_the_shipped_neighbors_name_catalogued_gauges(
    catalog   : Catalog,
    neighbors : Neighbors,
    subtests  : Subtests
):
    """
    Asserts that every gauge the package sets beside a neighbor, and every
    neighbor, is a key the station catalog files.
    """
    keys = set(catalog.written[KEY])

    for entry in neighbors.neighbors:
        with subtests.test(neighbor=entry.neighbor, station=entry.station):
            assert {entry.neighbor, entry.station} - keys == set()
