"""
Pins the pass schedule's steps, covering where a gauge sits across the swath
of a pass and which half swath holds it, the passes each gauge counts and
the gauges one pass number alone covers, when each cycle began, the ground
track of each pass near a gauge, every look due at a gauge, and the nadir
tracks the schedule reads out of the passes a fetch kept.
"""

from common.granules import STARTED, whole
from common.graphs   import built
from datetime        import UTC, datetime, timedelta
from math            import asin, cos, radians, sin
from polars          import DataFrame, Datetime, Int64, concat, duration, int_range, lit, select
from pytest          import approx, mark, raises

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY
from tidemark.geodesy.sphere  import Position
from tidemark.pipeline.config import PipelineConfig
from tidemark.storage.store   import Store
from tidemark.swot            import steps
from tidemark.swot.frames     import CrossingSchema, CycleSchema, GroundTrackSchema, Half, LookSchema
from tidemark.swot.schedule   import Schedule
from tidemark.swot.schemas    import Reach, Subset

LATITUDE = 44.0
MERIDIAN = -68.0
PERIOD   = timedelta(seconds=584 * 3_000)
OPENING  = STARTED.replace(tzinfo=UTC)


def began(cycle_number: int, pass_number: int, late: float = 0.0) -> dict[str, object]:
    """
    Poses one line of the pass numbered `pass_number` in `cycle_number`,
    whose granule begins `late` seconds after the pass did, in an orbit that
    starts its first cycle at `OPENING`, repeats every `PERIOD`, and flies
    each pass for 3,000 seconds.
    """
    return {
        "cycle_number"        : cycle_number,
        "pass_number"         : pass_number,
        "time_coverage_start" : OPENING
                               + (cycle_number - 1) * PERIOD
                               + timedelta(seconds=(pass_number - 1) * 3_000 + late)
    }


def counted(*posed: dict[str, object], stations: tuple[str, ...]) -> DataFrame:
    """
    Counts the passes each of `stations` sees among the `posed` crossings.
    """
    return steps.counts(gathered(*posed), DataFrame({KEY: list(stations)}))


def crossed(
    *offsets : float,
    heading  : float = 0.0,
    latitude : float = LATITUDE
) -> DataFrame:
    """
    Crosses a pass flown along the meridian with one gauge at `latitude` for
    each of `offsets`, placed that many degrees east of it.
    """
    return steps.crossings(gauges(*offsets, latitude=latitude), track(heading))


def crossing(
    cycle_number : int,
    pass_number  : int,
    station      : str
) -> dict[str, object]:
    """
    Poses one crossing of the pass numbered `pass_number` in `cycle_number`
    over `station`, on the right half swath.
    """
    return {
        "cross_track_distance" : 30_000.0,
        "cycle_number"         : cycle_number,
        "half_swath"           : Half.RIGHT,
        "pass_number"          : pass_number,
        KEY    : station,
        "time" : OPENING + timedelta(days=21 * cycle_number)
    }


def destination(heading: float, meters: float) -> Position:
    """
    Finds the latitude and longitude `meters` from the point at `LATITUDE`
    on the meridian, along the great circle leaving it at `heading` degrees
    from true north, where a negative `meters` runs back along the same
    circle.
    """
    return Position(LATITUDE, MERIDIAN).toward(meters / Reach.RADIUS, radians(heading))


def distance(offset: float, latitude: float = LATITUDE) -> float:
    """
    Measures how far a point `offset` degrees east of a meridian sits from
    it at `latitude`, which is the spherical law of sines applied to the
    right angle the shortest path meets the meridian at.
    """
    return Reach.RADIUS * asin(sin(radians(offset)) * cos(radians(latitude)))


def due(cycle_number: int) -> datetime:
    """
    Names the instant `crossing` gives the crossing of `cycle_number`, which
    falls an hour into the cycle `opened` starts.
    """
    return OPENING + timedelta(days=21 * cycle_number)


def gathered(*posed: dict[str, object]) -> DataFrame:
    """
    Gathers the `posed` crossings into the table `CrossingSchema` declares.
    """
    return DataFrame(list(posed), schema=CrossingSchema.empty().schema)


def gauges(*offsets: float, latitude: float = LATITUDE) -> DataFrame:
    """
    Places one gauge at `latitude` for each of `offsets`, in degrees east of
    the meridian every posed pass flies along, named for its offset.
    """
    return DataFrame(
        {
            "latitude"  : [latitude] * len(offsets),
            "longitude" : [MERIDIAN + offset for offset in offsets],
            KEY         : [f"{offset:+}" for offset in offsets]
        }
    )


def opened(*cycles: int) -> DataFrame:
    """
    Starts each of `cycles` an hour before the instant `due` names for it.
    """
    return DataFrame(
        {
            "cycle_number" : list(cycles),
            "start"        : [due(cycle) - timedelta(hours=1) for cycle in cycles]
        }
    )


def test_a_crossing_in_the_gap_counts_toward_no_gauge():
    """
    Asserts that a pass whose swath leaves a gauge in the gap beneath the
    satellite counts neither as a pass nor as a cycle for that gauge.
    """
    counts = counted(
        crossing(1, 7, "gap") | {"cross_track_distance": 4_000.0, "half_swath": None},
        crossing(1, 242, "swath"),
        stations = ("gap", "swath")
    )

    assert counts.select("passes", "passes_per_cycle").rows() == [(0, 0.0), (1, 1.0)]


def test_a_crossing_over_no_fetched_line_is_an_empty_table():
    """
    Asserts that crossing the gauges with no fetched line yields no row in
    the columns `CrossingSchema` declares, rather than failing on an empty
    join, since a clone that fetched no pass still computes every step.
    """
    crossed = steps.crossings(gauges(0.4), track(0.0).clear())

    assert crossed.is_empty()
    assert crossed.columns == CrossingSchema.columns()


def test_a_fetch_holding_no_pass_number_twice_names_why_no_cycle_is_dated():
    """
    Asserts that a fetch keeping passes of a single cycle raises an error
    naming the unmeasured repeat period.
    """
    with raises(ValueError, match="no pass number in two cycles"):
        steps.cycles(DataFrame([began(1, 7), began(1, 242)]))


@mark.parametrize(
    ("heading", "offset", "half"),
    [
        (0.0, 0.4, Half.RIGHT),
        (0.0, -0.4, Half.LEFT),
        (180.0, 0.4, Half.LEFT),
        (180.0, -0.4, Half.RIGHT)
    ]
)
def test_a_gauge_falls_in_the_half_swath_on_its_side_of_the_way_the_pass_flies(
    heading : float,
    offset  : float,
    half    : Half
):
    """
    Asserts that a gauge east of a pass flying north falls in its right
    half swath and one west of it in its left, the two trading places for a
    pass flying south, with its distance negative on the left as JPL D-56407
    counts it.
    """
    (row,) = crossed(offset, heading=heading).to_dicts()

    assert row["half_swath"] == half
    assert row["cross_track_distance"] == approx(
        abs(distance(offset)) * (-1 if half == Half.LEFT else 1)
    )


@mark.parametrize("heading", [14.5, 165.5])
@mark.parametrize(("side", "half"), [(90.0, Half.RIGHT), (-90.0, Half.LEFT)])
def test_a_gauge_beside_a_pass_flying_at_an_angle_sits_across_its_heading(
    half    : Half,
    heading : float,
    side    : float
):
    """
    Asserts that a gauge 30 km square to the heading of a pass flying at the
    angle SWOT flies over Maine sits 30 km across the swath on that side, on
    the line through the point it was measured from.
    """
    latitude, longitude = destination(heading + side, 30_000.0)
    tracks              = DataFrame(
        [destination(heading, 2_000.0 * step) for step in range(-25, 26)],
        orient = "row",
        schema = ["latitude_nadir", "longitude_nadir"]
    ).with_columns(
        cycle_number     = lit(1),
        pass_number      = lit(7),
        time             = lit(OPENING) + duration(milliseconds=310 * int_range(51)),
        velocity_heading = lit(heading)
    )
    (row,) = steps.crossings(
        DataFrame(
            {"latitude": [latitude], "longitude": [longitude], KEY: ["beside"]}
        ),
        tracks
    ).to_dicts()

    assert row["half_swath"] == half
    assert row["cross_track_distance"] == approx(
        30_000.0 if half == Half.RIGHT else -30_000.0
    )
    assert row["time"] == OPENING + timedelta(milliseconds=310 * 25)


@mark.parametrize("offset", [0.05, -0.05])
def test_a_gauge_in_the_gap_beside_the_track_is_crossed_in_no_half_swath(offset: float):
    """
    Asserts that a gauge within 10 km of the nadir track keeps its crossing
    with no half swath, since it sits in the gap the two swaths leave
    beneath the satellite.
    """
    (row,) = crossed(offset).to_dicts()

    assert abs(row["cross_track_distance"]) < Half.INNER
    assert row["half_swath"] is None


@mark.parametrize("offset", [1.0, -1.0])
def test_a_gauge_past_the_swath_is_not_crossed(offset: float):
    """
    Asserts that a pass whose nadir track runs more than 60 km from a gauge
    keeps no crossing of it.
    """
    assert abs(distance(offset)) > Half.OUTER
    assert crossed(offset).is_empty()


def test_a_gauge_counts_every_pass_of_the_21_day_orbit_that_covers_it():
    """
    Asserts that a gauge counts each pass whose swath held it, the pass
    numbers among them in order, and the passes in an average cycle, and
    that a gauge no pass covers counts none.
    """
    counts = counted(
        crossing(1, 242, "both"),
        crossing(1, 7, "both"),
        crossing(2, 7, "both"),
        crossing(2, 520, "once"),
        stations = ("both", "never", "once")
    )

    assert counts.drop("single_pass_number").rows() == [
        ("both", [7, 242], 3, 1.5),
        ("never", [], 0, 0.0),
        ("once", [520], 1, 0.5)
    ]


def test_a_gauge_counts_no_pass_where_nothing_was_fetched():
    """
    Asserts that every gauge counts no pass and leaves its passes per cycle
    empty where nothing has been fetched, rather than dividing by no cycle.
    """
    counts = counted(stations=("one", "two"))

    assert counts["passes"].to_list() == [0, 0]
    assert counts["passes_per_cycle"].to_list() == [None, None]


def test_a_gauge_one_pass_number_alone_covers_is_flagged():
    """
    Asserts that the flag marks the gauge a single pass number covers in
    every cycle, and neither the gauge two pass numbers cover nor the one
    none covers.
    """
    counts = counted(
        crossing(1, 520, "single"),
        crossing(2, 520, "single"),
        crossing(1, 7, "two"),
        crossing(2, 285, "two"),
        stations = ("none", "single", "two")
    )

    assert counts["single_pass_number"].to_list() == [False, True, False]


def test_a_gauge_sits_at_the_median_distance_its_crossings_of_a_pass_put_it():
    """
    Asserts that each gauge sits across each pass of the 21-day orbit at
    the median of the distances its crossings of that pass put it at, in the
    half swath that median falls in or in none where it falls in the gap,
    and that a crossing of the 1-day orbit places it nowhere.
    """
    distances = steps.distances(
        gathered(
            crossing(1, 7, "one") | {"cross_track_distance": 30_000.0},
            crossing(2, 7, "one") | {"cross_track_distance": 30_400.0},
            crossing(3, 7, "one") | {"cross_track_distance": 31_000.0},
            crossing(1, 313, "one") | {
                "cross_track_distance" : -4_000.0,
                "half_swath"           : None
            },
            crossing(480, 9, "one")
        )
    )

    assert distances.rows() == [
        ("one", 30_400.0, Half.RIGHT, 7),
        ("one", -4_000.0, None, 313)
    ]


def test_a_ground_track_reads_the_fullest_cycle_of_each_pass_near_a_gauge():
    """
    Asserts that each pass a gauge sits near is traced from the cycle the
    fetch kept the most lines of, the earlier of two that kept as many,
    in the order the satellite flew them, and that a pass near no gauge is
    not traced.
    """
    tracks = concat(
        [
            track(0.0).head(40),
            track(0.0).with_columns(cycle_number=lit(2)).reverse(),
            track(0.0).with_columns(
                cycle_number    = lit(3),
                longitude_nadir = lit(MERIDIAN + 0.1)
            ),
            track(180.0).with_columns(pass_number=lit(242))
        ]
    )
    traced = steps.ground_tracks(
        DataFrame(
            {
                "cross_track_distance" : [30_000.0],
                "half_swath"           : [Half.RIGHT],
                "pass_number"          : [7],
                KEY: ["one"]
            }
        ),
        tracks
    )

    assert traced.columns == GroundTrackSchema.columns()
    assert traced.height == 56
    assert traced["pass_number"].unique().to_list() == [7]
    assert traced["longitude"].unique().to_list() == [MERIDIAN]
    assert traced["latitude"].is_sorted()


def test_a_look_due_outside_the_fetched_passes_is_listed_nowhere():
    """
    Asserts that a look due before the first crossing the fetch kept or
    after the last is left out, since the fetched passes do not reach it,
    and that a crossing of the 1-day orbit neither makes a look due nor
    stretches the span the fetched passes cover.
    """
    looks = steps.looks(
        gathered(
            crossing(2, 7, "early") | {"time": due(2) - timedelta(minutes=30)},
            crossing(3, 7, "early") | {"time": due(3) - timedelta(minutes=30)},
            crossing(2, 242, "late"),
            crossing(3, 242, "late"),
            crossing(480, 9, "late")
        ),
        opened(1, 2, 3, 4)
    )

    assert looks.select(KEY, "cycle_number", "seen").rows() == [
        ("early", 2, True),
        ("early", 3, True),
        ("late", 2, True),
        ("late", 3, True)
    ]


@mark.parametrize("latitude", [43.0, 45.0])
def test_a_gauge_the_lines_stop_short_of_is_not_covered(latitude: float):
    """
    Asserts that a gauge beyond the first or the last line a pass kept
    counts as no crossing, since no line of the part runs across it.
    """
    assert crossed(0.4, latitude=latitude).is_empty()


def test_a_look_the_fetched_passes_lack_is_due_the_same_time_into_its_cycle():
    """
    Asserts that each cycle of a pass covering a gauge makes a look due,
    held wherever a crossing covers the gauge, and that a look the fetched
    passes lack is due the same time into its cycle as the looks they hold,
    whether the fetch kept no part of the pass or kept one that left the
    gauge in the gap, and that a pass the gauge only ever sits in the gap of
    makes no look due.
    """
    looks = steps.looks(
        gathered(
            crossing(1, 7, "one"),
            crossing(2, 7, "one") | {
                "cross_track_distance" : 9_000.0,
                "half_swath"           : None
            },
            crossing(4, 7, "one"),
            crossing(3, 313, "one") | {
                "cross_track_distance" : 4_000.0,
                "half_swath"           : None
            }
        ),
        opened(1, 2, 3, 4)
    )

    assert looks.columns == LookSchema.columns()
    assert looks.select("cycle_number", "pass_number", "seen", "time").rows() == [
        (1, 7, True, due(1)),
        (2, 7, False, due(2)),
        (3, 7, False, due(3)),
        (4, 7, True, due(4))
    ]


def test_a_pass_of_the_1_day_orbit_counts_toward_no_gauge():
    """
    Asserts that a crossing from a cycle numbered 400 or above, which the
    1-day orbit SWOT flew first carries, counts neither as a pass nor as a
    cycle, since its pass numbers name other ground tracks.
    """
    counts = counted(
        crossing(480, 9, "early"),
        crossing(1, 7, "late"),
        crossing(2, 7, "late"),
        stations = ("early", "late")
    )

    assert counts.select("passes", "passes_per_cycle").rows() == [(0, 0.0), (2, 1.0)]


def test_a_record_of_no_pass_dates_no_cycle_and_lists_no_look():
    """
    Asserts that a clone that fetched no pass dates no cycle and lists no
    look, in the columns each table declares, rather than failing on an
    empty range.
    """
    cycles = steps.cycles(
        DataFrame(
            schema = {
                "cycle_number"        : Int64,
                "pass_number"         : Int64,
                "time_coverage_start" : Datetime("us", "UTC")
            }
        )
    )
    looks = steps.looks(gathered(), cycles)

    assert cycles.is_empty()
    assert cycles.columns == CycleSchema.columns()
    assert looks.is_empty()
    assert looks.columns == LookSchema.columns()


def test_every_cycle_from_the_first_to_the_last_starts_one_period_after_another():
    """
    Asserts that each cycle of the 21-day orbit from the first the fetch
    kept a pass from to the last starts one repeat period after the one
    before, a cycle the fetch kept no pass from included, and that a granule
    beginning after its pass did moves no start.
    """
    cycles = steps.cycles(
        DataFrame(
            [
                began(1, 7),
                began(1, 242),
                began(2, 7, late=900.0),
                began(2, 242),
                began(4, 7),
                began(4, 242),
                began(480, 9)
            ]
        )
    )

    assert cycles.rows() == [
        (cycle, OPENING + (cycle - 1) * PERIOD) for cycle in (1, 2, 3, 4)
    ]


@mark.parametrize("step", built(steps.__name__).tables)
def test_every_pass_step_is_checked_against_its_schema(step: str):
    """
    Asserts that each step returning a table carries the validator node the
    shared check adds, so a frame breaking its schema fails at the step that
    produced it.
    """
    assert f"{step}_pandera_schema_validator" in built(steps.__name__).nodes


@mark.parametrize("step", built(steps.__name__).declared)
def test_every_pass_step_is_read_again_on_every_run(step: str):
    """
    Asserts that no step the module declares opts in to reading a kept
    result back, since the tracks come from files the graph did not write
    and every step calls code outside its own source.
    """
    assert step not in built(steps.__name__).reused


def test_the_crossing_carries_the_time_of_the_line_across_the_gauge():
    """
    Asserts that the crossing takes the instant of the line nearest the
    gauge along the track, which is the line every sample at the gauge was
    measured on.
    """
    (row,) = crossed(0.4).to_dicts()

    assert row["time"] == OPENING + timedelta(seconds=0.31 * 28)
    assert row["cycle_number"] == 1
    assert row["pass_number"] == 7


def test_the_module_declares_the_tracks_the_crossings_and_each_schedule_table():
    """
    Asserts that the module declares the nadir tracks, the crossings read
    from them, and a step for each table the pass schedule holds.
    """
    assert set(built(steps.__name__).declared) == {
        "crossings",
        "tracks",
        *Schedule.model_fields
    }


def test_the_tracks_step_reads_every_part_the_fetch_kept(data: Store):
    """
    Asserts that the step reads the nadir track of each part in the fetch's
    directory, one row per line, into one table.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)

    for number in (214, 242):
        whole(subset.directory / f"pass-{number}.nc", pass_number=number)

    tracked = steps.tracks(Catalog.shipped(), PipelineConfig())

    assert tracked.height == 8
    assert sorted(tracked["pass_number"].unique().to_list()) == [214, 242]
    assert tracked["longitude_nadir"].unique().to_list() == approx([-68.5])


def track(heading: float) -> DataFrame:
    """
    Flies one pass along the meridian from 43.5 to 44.5 degrees north, or
    back where `heading` points south, one line every 0.018 degrees and 0.31
    seconds, as the product spaces its lines about 2 km apart.
    """
    line = int_range(56)

    return select(
        cycle_number     = lit(1),
        latitude_nadir   = 43.5 + 0.018 * (line if heading == 0.0 else 55 - line),
        longitude_nadir  = lit(MERIDIAN),
        pass_number      = lit(7),
        time             = lit(OPENING) + duration(milliseconds=310 * line),
        velocity_heading = lit(heading)
    )
