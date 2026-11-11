"""
Pins how each gauge the comparison sets beside a neighbor reads, covering
the hourly levels of the two over the hours both hold, the readings a QARTOD
test failed left out of an hour, the side of a stepped level each row falls
on, and the entries the package ships.
"""

from common.matchup import BATH, FAIL, GOOD, flagged
from common.series  import utc
from datetime       import timedelta
from polars         import DataFrame
from pytest         import approx

from tidemark.analysis.matchup.neighbors import Neighbor, Neighbors
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.storage.store      import Store

NEIGHBOR = "Hohonu_tide_Jordans_Pier_ME"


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


def test_the_frame_holds_one_row_per_gauge_and_its_step():
    """
    Asserts that the table of the entries holds one row per gauge, its
    neighbor, and the instant its level stepped, empty where it never did.
    """
    stepped = utc(2025, 10, 20, 15, 27)
    frame   = Neighbors(
        neighbors = [
            Neighbor(
                neighbor = NEIGHBOR,
                reason   = "A case",
                shifted  = stepped,
                station  = BATH
            ),
            Neighbor(neighbor=BATH, reason="A case", station=NEIGHBOR)
        ]
    ).frame

    assert frame.select(KEY, "neighbor", "shifted").rows() == [
        (BATH, NEIGHBOR, stepped),
        (NEIGHBOR, BATH, None)
    ]


def test_the_shipped_neighbors_draw_every_hour_of_the_brook_alone():
    """
    Asserts that the site draws every hour of Lindsey Brook's level, and of
    no other gauge's.
    """
    assert Neighbors.shipped().drawn == ["brown_tide_ME_RLB"]


def test_the_shipped_neighbors_name_catalogued_gauges(catalog: Catalog):
    """
    Asserts that every gauge the package sets beside a neighbor, and every
    neighbor, is a key the station catalog files.
    """
    keys = set(catalog.written[KEY])

    assert all(
        {entry.neighbor, entry.station} <= keys
        for entry in Neighbors.shipped().neighbors
    )
