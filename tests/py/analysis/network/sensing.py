"""
Pins the readings a gauge's network fit reads beside its passes, covering
the sensor elevation each era applies, the span of levels a gauge's
published readings reach, and the periods the lab records it damaged.
"""

from common.repo import ROOT
from datetime    import UTC, date, datetime
from polars      import DataFrame, col
from pytest      import approx, mark, param

from tidemark.analysis.matchup.changes import Change, Kind
from tidemark.analysis.network.sensing import Sensing
from tidemark.analysis.pipeline.config import Span
from tidemark.sources.gauges.frames    import SeriesSchema

DAYS = [date(2026, 1, 1), date(2026, 1, 2), date(2026, 1, 3), date(2026, 1, 4)]


def sensing(
    changes : tuple[Change, ...] = (),
    damaged : DataFrame | None   = None
) -> Sensing:
    """
    Builds a gauge's four days of readings, each day holding a water level
    of 1, 2, 3, then 2 m and the level 9 m its sensor reports where it
    measures no distance on the first and the last.
    """
    readings = DataFrame(
        {
            "qartod_qc_rollup" : [None] * 6,
            "station"          : ["A"] * 6,
            "navd88_meters"    : [1.0, 9.0, 2.0, 9.0, 3.0, 2.0],
            "time"             : [
                datetime(day.year, day.month, day.day, hour, tzinfo=UTC)
                for day, hour in zip(
                    [DAYS[0], DAYS[0], DAYS[1], DAYS[2], DAYS[2], DAYS[3]],
                    [0, 1, 0, 0, 1, 0],
                    strict = True
                )
            ]
        },
        schema_overrides = {"qartod_qc_rollup": int}
    ).with_columns(col("time").dt.cast_time_unit("ms"))

    return Sensing(
        changes = changes,
        damaged = damaged if damaged is not None else DataFrame(
            schema = {"end": date, "start": date}
        ),
        readings = SeriesSchema.validate(readings)
    )


def test_a_median_inside_the_published_levels_reaches_the_water():
    """
    Asserts heights whose median sits within the lowest and the highest
    level the readings publish reach the water, the sensor's own level left
    out, and heights above them do not.
    """
    reading = sensing()

    assert reading.reaches(DataFrame({"h": [1.5, 2.5]})["h"])
    assert not reading.reaches(DataFrame({"h": [5.0, 6.0]})["h"])


def test_a_one_day_outlier_above_the_plateau_leaves_the_sensor_elevation_intact():
    """
    Asserts a gauge whose sensor plateau sits at 3.658 m across several days
    keeps that sensor elevation when one day reports higher outlier readings
    at 3.856 m.
    """
    gauge = Sensing(
        damaged  = DataFrame(schema={"end": date, "start": date}),
        readings = DataFrame(
            {
                "navd88_meters" : [
                    1.0, 2.0, 3.658, 3.658, 1.1, 2.1,
                    3.658, 3.658, 1.2, 3.658, 3.856, 3.856
                ],
                "time"          : [
                    datetime(2026, 10, day, hour, tzinfo=UTC)
                    for day in (26, 27, 28)
                    for hour in range(4)
                ]
            }
        )
    )
    rows = gauge.rows(
        DataFrame(
            {
                "gauge_navd88" : [1.5],
                "time"         : [datetime(2026, 10, 27, 12, tzinfo=UTC)]
            }
        )
    )

    assert gauge.zeros["sensor_navd88"].to_list() == approx([3.658])
    assert rows["sensor_navd88"].to_list() == approx([3.658])
    assert rows["distance_to_water"].to_list() == approx([2.158])


def test_a_pass_in_a_damaged_period_is_marked():
    """
    Asserts a pass on the first or the last day of a period the lab records
    the gauge damaged is marked and one outside the period is not.
    """
    damaged = DataFrame(
        {"end": [DAYS[2]], "start": [DAYS[1]]}
    )
    rows = sensing(damaged=damaged).rows(
        DataFrame(
            {
                "gauge_navd88" : [2.0] * 4,
                "time"         : [datetime(2026, 1, day, 5) for day in (1, 2, 3, 4)]
            }
        )
    )

    assert rows["damaged"].to_list() == [False, True, True, False]


@mark.parametrize(
    "during",
    [
        param((3,),   id="first day"),
        param((4,),   id="middle day"),
        param((5,),   id="last day"),
        param((3, 5), id="first and last days"),
        param((4, 5), id="middle and last days")
    ]
)
def test_a_change_cannot_hide_or_replace_the_earlier_elevation(during: tuple[int, ...]):
    """
    Asserts the higher sensor level on one or two days of a change leaves
    the earlier elevation intact, even for a second change lasting one day.
    Passes through each change's last day keep the earlier elevation.
    """
    change = Change(
        days = Span(date(2026, 1, 3), date(2026, 1, 5)),
        kind = Kind.SENSOR,
        name = "Sensor raised"
    )
    replacement = Change(
        days = Span(date(2026, 1, 8), date(2026, 1, 8)),
        kind = Kind.SENSOR,
        name = "Sensor replaced"
    )
    gauge = Sensing(
        changes  = (change, replacement),
        damaged  = DataFrame(schema={"end": date, "start": date}),
        readings = DataFrame(
            {
                "navd88_meters" : [4.0, 4.0] + [5.0] * (len(during) + 2) + [6.0] * 3,
                "time"          : [
                    datetime(2026, 1, day, 23, 59, tzinfo=UTC)
                    for day in (1, 2, *during, 6, 7, 8, 9, 10)
                ]
            }
        )
    )
    rows = gauge.rows(
        DataFrame(
            {
                "gauge_navd88": [2.0] * 8,
                "time": [datetime(2026, 1, day, tzinfo=UTC) for day in range(2, 10)]
            }
        )
    )

    assert rows.sort("time")["sensor_navd88"].to_list() == [4.0] * 4 + [5.0] * 3 + [6.0]


def test_a_sensor_change_starts_a_new_era():
    """
    Asserts a change ending on the second day leaves a pass after it in the
    next era, whose readings report the sensor level on one day only, so no
    reading there reads as the level of a sensor measuring no distance and
    the elevation is zero.
    """
    change = Change(
        days = Span(DAYS[1], DAYS[1]),
        kind = Kind.SENSOR,
        name = "Sensor raised"
    )
    rows = sensing((change,)).rows(
        DataFrame(
            {
                "gauge_navd88" : [2.0],
                "time"         : [datetime(2026, 1, 4, 12)]
            }
        )
    )

    assert rows["sensor_navd88"].to_list() == approx([0.0])


def test_each_era_takes_the_sensor_level_its_readings_report():
    """
    Asserts the distance to water of a pass is the sensor level less the
    gauge's level, 9 m under the one era the readings hold.
    """
    rows = sensing().rows(
        DataFrame(
            {
                "gauge_navd88" : [2.0],
                "time"         : [datetime(2026, 1, 3, 12)]
            }
        )
    )

    assert rows["sensor_navd88"].to_list() == approx([9.0])
    assert rows["distance_to_water"].to_list() == approx([7.0])
    assert rows["damaged"].to_list() == [False]


def test_the_method_page_sets_the_elevation_by_era_and_the_distance_by_pass():
    """
    Asserts two passes in the one era the readings hold share its 9 m sensor
    elevation but take distances of 7 and 6 m, and that the page on fitting
    the network opens on a sensor elevation for each era and a distance to
    water for each pass.
    """
    rows = sensing().rows(
        DataFrame(
            {
                "gauge_navd88" : [2.0, 3.0],
                "time"         : [datetime(2026, 1, 3, 12), datetime(2026, 1, 3, 13)]
            }
        )
    )

    assert rows["sensor_navd88"].to_list() == approx([9.0, 9.0])
    assert rows["distance_to_water"].to_list() == approx([7.0, 6.0])
    assert (
        "into a sensor elevation for each sensor era and a distance to water for "
        "each pass"
    ) in (ROOT / "docs/pages/methods/network.md").read_text(encoding="utf-8")
