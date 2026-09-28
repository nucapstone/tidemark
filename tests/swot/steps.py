"""
Pins the pass schedule's steps, covering where a gauge sits across the swath
of a pass and which half swath holds it, the passes each gauge counts and
the gauges one pass number alone covers, and the nadir tracks the schedule
reads out of the passes a fetch kept.
"""

from common.granules import whole
from datetime        import UTC, datetime, timedelta
from hamilton.function_modifiers import cache
from math   import asin, atan2, cos, degrees, radians, sin
from polars import DataFrame, duration, int_range, lit, select
from pytest import approx, mark

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.storage.cache   import Store
from tidemark.swot            import steps
from tidemark.swot.frames     import CrossingSchema, Half
from tidemark.swot.schemas    import Reach, Subset

LATITUDE = 44.0
MERIDIAN = -68.0
STARTED  = datetime(2025, 3, 4, 1, 14, tzinfo=UTC)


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
        "time" : STARTED + timedelta(days=21 * cycle_number)
    }


def destination(heading: float, meters: float) -> tuple[float, float]:
    """
    Finds the latitude and longitude `meters` from the point at `LATITUDE`
    on the meridian, along the great circle leaving it at `heading` degrees
    from true north, where a negative `meters` runs back along the same
    circle.
    """
    apart, bearing, start = meters / Reach.RADIUS, radians(heading), radians(LATITUDE)
    reached               = asin(
        sin(start) * cos(apart) + cos(start) * sin(apart) * cos(bearing)
    )

    return degrees(reached), MERIDIAN + degrees(
        atan2(
            sin(bearing) * sin(apart) * cos(start),
            cos(apart) - sin(start) * sin(reached)
        )
    )


def distance(offset: float, latitude: float = LATITUDE) -> float:
    """
    Measures how far a point `offset` degrees east of a meridian sits from
    it at `latitude`, which is the spherical law of sines applied to the
    right angle the shortest path meets the meridian at.
    """
    return Reach.RADIUS * asin(sin(radians(offset)) * cos(radians(latitude)))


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


def scheduled(*crossings: dict[str, object], stations: tuple[str, ...]) -> DataFrame:
    """
    Counts the passes each of `stations` sees among `crossings`.
    """
    return steps.schedule(
        DataFrame(list(crossings), schema=CrossingSchema.empty().schema),
        DataFrame({KEY: list(stations)})
    )


def test_a_crossing_over_no_fetched_line_is_an_empty_table():
    """
    Asserts that crossing the gauges with no fetched line yields no row in
    the columns `CrossingSchema` declares, rather than failing on an empty
    join, since a clone that fetched no pass still computes every step.
    """
    crossed = steps.crossings(gauges(0.4), track(0.0).clear())

    assert crossed.is_empty()
    assert crossed.columns == CrossingSchema.columns()


def test_a_gauge_counts_every_pass_of_the_21_day_orbit_that_covers_it():
    """
    Asserts that a gauge counts each pass whose swath held it, the pass
    numbers among them in order, and the passes in an average cycle, and
    that a gauge no pass covers counts none.
    """
    schedule = scheduled(
        crossing(1, 242, "both"),
        crossing(1, 7, "both"),
        crossing(2, 7, "both"),
        crossing(2, 520, "once"),
        stations = ("both", "never", "once")
    )

    assert schedule.drop("single_pass_number").rows() == [
        ("both", [7, 242], 3, 1.5),
        ("never", [], 0, 0.0),
        ("once", [520], 1, 0.5)
    ]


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
        time             = lit(STARTED) + duration(milliseconds=310 * int_range(51)),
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
    assert row["time"] == STARTED + timedelta(milliseconds=310 * 25)


@mark.parametrize("offset", [0.05, -0.05, 1.0, -1.0])
def test_a_gauge_in_the_gap_beside_the_track_or_past_the_swath_is_not_covered(
    offset: float
):
    """
    Asserts that a gauge within 10 km of the nadir track or past 60 km from
    it falls in no half swath, so the pass counts as covering it nowhere.
    """
    assert not 10_000 <= abs(distance(offset)) <= 60_000
    assert crossed(offset).is_empty()


def test_a_gauge_one_pass_number_alone_covers_is_flagged():
    """
    Asserts that the flag marks the gauge a single pass number covers in
    every cycle, and neither the gauge two pass numbers cover nor the one
    none covers.
    """
    schedule = scheduled(
        crossing(1, 520, "single"),
        crossing(2, 520, "single"),
        crossing(1, 7, "two"),
        crossing(2, 285, "two"),
        stations = ("none", "single", "two")
    )

    assert schedule["single_pass_number"].to_list() == [False, True, False]


@mark.parametrize("latitude", [43.0, 45.0])
def test_a_gauge_the_lines_stop_short_of_is_not_covered(latitude: float):
    """
    Asserts that a gauge beyond the first or the last line a pass kept
    counts as no crossing, since no line of the part runs across it.
    """
    assert crossed(0.4, latitude=latitude).is_empty()


def test_a_pass_of_the_1_day_orbit_counts_toward_no_gauge():
    """
    Asserts that a crossing from a cycle numbered 400 or above, which the
    1-day orbit SWOT flew first carries, counts neither as a pass nor as a
    cycle, since its pass numbers name other ground tracks.
    """
    schedule = scheduled(
        crossing(480, 9, "early"),
        crossing(1, 7, "late"),
        crossing(2, 7, "late"),
        stations = ("early", "late")
    )

    assert schedule.select("passes", "passes_per_cycle").rows() == [(0, 0.0), (2, 1.0)]


def test_a_schedule_over_no_fetched_pass_counts_no_cycle():
    """
    Asserts that every gauge counts no pass and leaves its passes per cycle
    empty where nothing has been fetched, rather than dividing by no cycle.
    """
    schedule = scheduled(stations=("one", "two"))

    assert schedule["passes"].to_list() == [0, 0]
    assert schedule["passes_per_cycle"].to_list() == [None, None]


def test_every_pass_step_is_read_again_on_every_run():
    """
    Asserts that each step the module declares carries `recompute`, since
    the tracks come from files the graph did not write and every step
    calls code outside its own source, and that each is checked against
    its schema.
    """
    graph = Graph.over(None, "tidemark.swot.steps")
    nodes = graph.nodes

    assert set(graph.declared) == {"crossings", "schedule", "tracks"}
    assert all(
        nodes[step].tags.get(cache.BEHAVIOR_KEY) == "recompute"
        for step in graph.declared
    )
    assert all(f"{step}_pandera_schema_validator" in nodes for step in graph.declared)


def test_the_crossing_carries_the_time_of_the_line_across_the_gauge():
    """
    Asserts that the crossing takes the instant of the line nearest the
    gauge along the track, which is the line every sample at the gauge was
    measured on.
    """
    (row,) = crossed(0.4).to_dicts()

    assert row["time"] == STARTED + timedelta(seconds=0.31 * 28)
    assert row["cycle_number"] == 1
    assert row["pass_number"] == 7


def test_the_tracks_step_reads_every_part_the_fetch_kept(data: Store):
    """
    Asserts that the step reads the nadir track of each part in the fetch's
    directory, one row per line, into one table.
    """
    subset = Subset.over(Catalog.shipped(), PipelineConfig())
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
        time             = lit(STARTED) + duration(milliseconds=310 * line),
        velocity_heading = lit(heading)
    )
