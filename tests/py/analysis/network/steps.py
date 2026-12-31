"""
Pins the rows and fitting steps of the network fit and the fitted elevation
description of its fits step, covering the passes the rows step screens
by the levels a gauge published, the cross-track distance it takes in
kilometers with its sign, the passes the schedule gives no crossing, and the
level both steps take for a pass.
"""

from datetime import UTC, datetime
from polars   import DataFrame, col
from pytest   import approx, mark
from types    import SimpleNamespace

from tidemark.analysis.network.steps   import fits, fitting, network_rows
from tidemark.analysis.pipeline.config import Level, PipelineConfig
from tidemark.sources.gauges.frames    import KEY, SeriesSchema
from tidemark.sources.gauges.ratings   import Ratings

DAYS = [datetime(2026, 1, day, 12, tzinfo=UTC) for day in (1, 2, 3)]


def rows() -> DataFrame:
    """
    Reads the rows of two gauges over three passes each, `S` reading levels
    around the passes' heights and `T` far below them, the pass at `S` on
    the third day having no crossing and the one on the second sitting to
    the left of the track.
    """
    keys = {
        "product"      : [Level.L3] * 3,
        "cycle_number" : [1, 2, 3],
        "pass_number"  : [1, 1, 1]
    }
    pairs = DataFrame(
        [
            {
                **{key: value[index] for key, value in keys.items()},
                "gauge_navd88"       : 2.0,
                "height_navd88_2010" : 2.0,
                KEY    : station,
                "time" : DAYS[index].replace(tzinfo=None)
            }
            for station in ("S", "T")
            for index in range(3)
        ]
    )
    heights = DataFrame(
        [
            {
                **{key: value[index] for key, value in keys.items()},
                KEY: station,
                "cross_track_distance": (
                    None if (station, index) == ("S", 2)
                    else -30000.0 if (station, index) == ("S", 1) else 20000.0
                ),
                "half_swath": "left"
            }
            for station in ("S", "T")
            for index in range(3)
        ],
        schema_overrides = {"cross_track_distance": float}
    )

    return network_rows(
        PipelineConfig(),
        heights,
        pairs,
        Ratings(ratings=[]),
        [stored([1.0, 2.0, 3.0], "S"), stored([-5.0, -4.0, -3.0], "T")]
    )


def stored(levels: list[float], station: str) -> SimpleNamespace:
    """
    Stands in for the snapshot of `station`'s series, one reading a day at
    each of `levels`.
    """
    readings = DataFrame(
        {
            "qartod_qc_rollup" : [None] * len(levels),
            "station"          : [station] * len(levels),
            "navd88_meters"    : levels,
            "time"             : DAYS[:len(levels)]
        },
        schema_overrides = {"qartod_qc_rollup": int}
    ).with_columns(col("time").dt.cast_time_unit("ms"))

    return SimpleNamespace(
        paths  = ["series"],
        record = SimpleNamespace(
            frame   = lambda span: SeriesSchema.validate(readings),
            station = station
        )
    )


def test_a_gauge_whose_levels_miss_the_passes_heights_is_screened():
    """
    Asserts every pass at the gauge whose published levels sit below the
    heights is screened and none at the gauge whose levels reach them.
    """
    reads = (
        rows().group_by(KEY)
              .agg(col("screened").all().alias("all"), col("screened").any())
    )

    assert dict(zip(reads[KEY], zip(reads["all"], reads["screened"]), strict=True)) == {
        "S" : (False, False),
        "T" : (True, True)
    }


@mark.parametrize("levels", [[Level.L2, Level.L3], [Level.L3, Level.L2]])
@mark.parametrize("reverse", [False, True])
def test_the_screen_and_fit_take_the_same_product(levels: list[Level], reverse: bool):
    """
    Asserts the screen and fit take the first available level in either
    input order, keeping its height, spread and distance together. Both
    products cover the first pass at each gauge, but only the Level 3 height
    reaches the levels T published.
    """
    config = PipelineConfig(levels=levels)
    pairs  = DataFrame(
        {
            "gauge_navd88"       : [1.0] * 6,
            "tide_error"         : [0.0] * 6,
            "cycle_number"       : [1, 1, 1, 2, 1, 1],
            "height_navd88_2010" : [1.2, 1.3, 1.4, 1.5, 1.6, 6.0],
            "pass_number"        : [1, 1, 2, 1, 1, 1],
            "product"            : ["l2", "l3", "l2", "l3", "l3", "l2"],
            KEY    : ["S", "S", "S", "S", "T", "T"],
            "time" : [DAYS[index].replace(tzinfo=None) for index in (0, 0, 1, 2, 0, 0)]
        }
    )
    heights = pairs.select(KEY, "cycle_number", "pass_number", "product").hstack(
        DataFrame(
            {
                "cross_track_distance" : [
                    -20000.0, 30000.0, 40000.0, 50000.0, 60000.0, -40000.0
                ],
                "half_swath"           : [
                    "left", "right", "right", "right", "right", "left"
                ],
                "uncertainty"          : [0.02, 0.03, 0.04, 0.05, 0.06, 0.07]
            }
        )
    )

    if reverse:
        pairs = pairs.reverse()
    else:
        heights = heights.reverse()

    screened = network_rows(
        config,
        heights,
        pairs,
        Ratings(ratings=[]),
        [stored([1.0, 2.0, 3.0], station) for station in ("S", "T")]
    )
    passes = fitting(
        config,
        heights,
        screened,
        pairs,
        DataFrame({"level_sigma": [0.01, 0.01], KEY: ["S", "T"]}),
        DataFrame({"anchor": [True, False], "name": ["S", "T"], KEY: ["S", "T"]})
    ).passes
    expected = [
        (
            Level.L2, -20.0, 1.2, 0.02
        ) if levels[0] == Level.L2 else (Level.L3, 30.0, 1.3, 0.03),
        (Level.L2, 40.0, 1.4, 0.04),
        (Level.L3, 50.0, 1.5, 0.05),
        (
            Level.L2, -40.0, 6.0, 0.07
        ) if levels[0] == Level.L2 else (Level.L3, 60.0, 1.6, 0.06)
    ]

    assert screened["screened"].to_list() == [
        False, False, False,
        levels[0] == Level.L2
    ]
    assert screened.select(
        "product",
        "cross_track"
    ).rows() == [row[:2] for row in expected]
    assert (
        passes.select("product", "cross_track", "height_navd88_2010", "spread")
              .rows()
    ) == (expected[:-1] if levels[0] == Level.L2 else expected)


def test_the_cross_track_distance_is_in_kilometers_with_its_side():
    """
    Asserts a pass takes its distance in kilometers, negative on the left,
    and a pass the schedule gives no crossing leaves the table.
    """
    reads = rows().filter(col(KEY) == "S").sort("cycle_number")

    assert reads["cycle_number"].to_list() == [1, 2]
    assert reads["cross_track"].to_list() == approx([20.0, -30.0])


def test_the_graph_distinguishes_a_fitted_elevation_from_a_sensor_elevation():
    """
    Asserts the `fits` summary states when the fitted elevation estimates
    the sensor elevation and when it offsets the published level. The rows
    still use the sensor elevation to recover the distance to water.
    """
    assert (
        "If the series reports a water level at which the sensor measures zero "
        "distance, the fitted elevation estimates the sensor elevation. Otherwise "
        "it gives the offset to add to the gauge's published level."
    ) in fits.process.summary
    assert any("fitted elevation" in step.does for step in fits.process.operations)
    assert any(
        "sensor elevation" in step.does for step in network_rows.process.operations
    )
