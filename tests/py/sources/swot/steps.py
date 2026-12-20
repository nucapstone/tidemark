"""
Pins the pass schedule's steps, covering where a gauge sits across the swath
of a pass and which half swath holds it, the passes each gauge counts and
the gauges one pass number alone covers, when each cycle began, the ground
track of each pass near a gauge, every look due at a gauge, the nadir tracks
the schedule reads out of the passes a fetch kept, the snapshot of each
directory the steps read, the samples near each gauge, the level and the
height each pass gives there, and the report of what the selection keeps.
"""

from common.geodesy  import converting, ground
from common.granules import BAR_HARBOR, STARTED, listed, whole
from common.graphs   import built
from common.samples  import kept, sample, surrounding
from datetime        import UTC, datetime, timedelta
from math            import asin, cos, radians, sin
from polars          import DataFrame, Datetime, Int64, LazyFrame, col, concat, duration, int_range, lit, select
from polars.testing  import assert_frame_equal
from pytest          import MonkeyPatch, approx, fixture, mark, param, raises
from unittest.mock   import MagicMock

from tidemark.analysis.geodesy.motion       import MidasTable
from tidemark.analysis.geodesy.realizations import FrameChange, decimal_year
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import Level, PipelineConfig, Reduction, Reference
from tidemark.analysis.pipeline.graph       import Graph
from tidemark.site.identity.logs            import pool
from tidemark.sources.gauges.catalog        import Catalog
from tidemark.sources.gauges.frames         import KEY
from tidemark.sources.storage.store         import Snapshot, Store
from tidemark.sources.swot          import steps
from tidemark.sources.swot.frames   import CrossingSchema, CycleSchema, GroundTrackSchema, Half, LookSchema
from tidemark.sources.swot.frames   import PassHeightSchema
from tidemark.sources.swot.samples  import Samples
from tidemark.sources.swot.schedule import Schedule
from tidemark.sources.swot.schemas  import Reach, Subset

pytestmark = [mark.reads("src/tidemark"), mark.usefixtures("shelved")]

GAUGE    = "NWLON_8413320"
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


@fixture
def converted(data: Store, monkeypatch: MonkeyPatch):
    """
    Writes the geoid grid and the GNSS table `converting` describes under
    the test's own data root, so each pass converts to NAVD 88 offline.
    """
    converting(monkeypatch)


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


def near(config: PipelineConfig) -> LazyFrame:
    """
    Gathers the samples the test kept within the search radius of a gauge
    under `config`, from each file the snapshot `taken` takes lists.
    """
    snapshot = taken(config)

    return snapshot.record.nearby(config, Catalog.shipped().stations, snapshot.paths)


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


def reduced(**settings: object) -> DataFrame:
    """
    Reduces the samples the test kept around Bar Harbor to the heights the
    default settings with `settings` set give, beside crossings that place
    the gauge 30 km right of every pass's track.
    """
    config = PipelineConfig(**settings)

    return steps.heights(
        config,
        gathered(crossing(29, 214, GAUGE)),
        steps.geoid(),
        steps.gnss(),
        taken(config),
        Catalog.shipped().stations
    )


def taken(config: PipelineConfig) -> Snapshot[Samples]:
    """
    Takes a snapshot of the samples files the test kept, under `config`,
    without bringing the folder up to date with any fetch.
    """
    return Snapshot.of(Samples.over(config=config))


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


@mark.parametrize("latitude", [43.0, 45.0])
def test_a_gauge_the_lines_stop_short_of_is_not_covered(latitude: float):
    """
    Asserts that a gauge beyond the first or the last line a pass kept
    counts as no crossing, since no line of the part runs across it.
    """
    assert crossed(0.4, latitude=latitude).is_empty()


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


@mark.usefixtures("converted")
def test_each_conversion_snapshot_lists_the_file_its_fetch_keeps():
    """
    Asserts that the snapshot of the geoid grid and that of NGL's table each
    list the one file the fetch keeps in its directory.
    """
    assert steps.geoid().paths == [steps.GeoidGrid().path]
    assert steps.gnss().paths == [MidasTable().path]


@mark.usefixtures("data")
def test_a_snapshot_of_a_directory_no_fetch_filled_lists_no_file():
    """
    Asserts that the snapshot of each fetched directory a clone that fetched
    nothing lacks lists no file and records no manifest, rather than failing
    on the missing directory.
    """
    snapshots = [
        steps.geoid(),
        steps.gnss(),
        steps.parts(Catalog.shipped(), PipelineConfig())
    ]

    assert [snapshot.paths for snapshot in snapshots] == [[], [], []]
    assert [snapshot.fingerprint.manifest for snapshot in snapshots] == [None] * 3


@mark.usefixtures("data")
def test_a_setting_the_fetch_s_request_leaves_out_keeps_the_tracks_read_back():
    """
    Asserts that the tracks are read back once a setting the fetch's request
    leaves out moves, and computed again once a setting it records moves,
    since `tracks` reads the snapshot of the parts in place of the settings.
    """
    def tracked(**settings: object) -> bool:
        """
        Computes the tracks under `settings` through a graph of its own.

        Returns:
            Whether the run computed the tracks rather than reading them back.
        """
        graph = Graph.over(PipelineConfig(**settings))
        graph.compute("tracks")

        return "tracks" in graph.executed

    assert tracked()
    assert not tracked(min_samples=7)
    assert tracked(reach_m=40_000)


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


def test_only_the_snapshots_of_what_the_steps_read_are_computed_on_every_run():
    """
    Asserts that every step the module declares is read back on a later run
    but the four taking a snapshot of a directory under `data/`, so each
    reading step is keyed on what its files held.
    """
    graph = built(steps.__name__)

    assert set(graph.declared) - graph.reused == {"geoid", "gnss", "parts", "samples"}


@mark.usefixtures("data")
def test_the_tracks_step_reads_every_part_the_fetch_kept(monkeypatch: MonkeyPatch):
    """
    Asserts that the step reads the nadir track of each part in the fetch's
    directory, one row per line, into one table, on the one pool of worker
    processes `pool` opens.
    """
    opened = MagicMock(wraps=pool)
    subset = Subset.over()
    subset.directory.mkdir(parents=True)
    monkeypatch.setattr(steps, "pool", opened)

    for number in (214, 242):
        whole(subset.directory / f"pass-{number}.nc", pass_number=number)

    tracked = steps.tracks(steps.parts(Catalog.shipped(), PipelineConfig()))

    opened.assert_called_once_with()
    assert tracked.height == 8
    assert sorted(tracked["pass_number"].unique().to_list()) == [214, 242]
    assert tracked["longitude_nadir"].unique().to_list() == approx([-68.5])


@mark.usefixtures("data")
def test_the_tracks_read_only_the_parts_their_snapshot_lists():
    """
    Asserts that the tracks read only the parts in a narrowed snapshot, even
    when the fetch keeps another part later.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)
    whole(subset.directory / "pass-214.nc", pass_number=214)
    parts    = steps.parts(Catalog.shipped(), PipelineConfig())
    snapshot = parts.model_copy(update={"narrowed": True})
    whole(subset.directory / "pass-242.nc", pass_number=242)

    assert steps.tracks(snapshot)["pass_number"].unique().to_list() == [214]


@mark.usefixtures("shore")
def test_the_samples_step_stages_every_fetched_part_on_one_pool(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the step brings the samples table up to date on the one
    pool of worker processes `pool` opens, staging every part the Expert
    fetch kept, and leaves uncreated the directory of each file no fetch
    has kept.
    """
    opened   = MagicMock(wraps=pool)
    subset   = Subset.over()
    granules = listed(214, 242)
    subset.directory.mkdir(parents=True)
    monkeypatch.setattr(steps, "pool", opened)

    for granule in granules:
        whole(subset.directory / granule.name, pass_number=granule.pass_number)

    snapshot = steps.samples(Catalog.shipped(), PipelineConfig())

    opened.assert_called_once_with()
    assert [path.name for path in snapshot.paths] == [
        granule.name.replace(".nc", ".parquet") for granule in granules
    ]
    assert snapshot.fingerprint.manifest == snapshot.record.sampling.manifest
    assert not snapshot.record.level3.directory.exists()
    assert not snapshot.record.unsmoothed.directory.exists()


@mark.usefixtures("data")
def test_the_coasts_compare_each_level_2_samples_two_distances_within_the_radius():
    """
    Asserts that the coasts table compares, at each gauge, the distance to
    the OpenStreetMap coastline with the Level 2 file's own over the Level
    2 Unsmoothed samples within the search radius alone, giving the median
    of their difference, the 90th percentile of its absolute value, which
    reads a difference of either sign alike, and the share of samples the
    two place on different sides of the coast, a distance of `-0.0` counting
    on the land side, and leaves out a Level 3 sample, a sample beyond the
    radius, and one the file gives no distance.
    """
    paired = [
        (1_500.0, 1_000.0),
        (800.0, 1_000.0),
        (-100.0, 0.0),
        (-1_000.0, 300.0),
        (-0.0, 50.0)
    ]
    kept(
        Level.L2,
        [
            *(
                sample(-27.0, Level.L2, coast=ours, meters=500.0 * (k + 1))
                | {"distance_to_coast": theirs}
                for k, (ours, theirs) in enumerate(paired)
            ),
            sample(-27.0, Level.L2, coast=9_000.0, meters=6_000.0)
            | {"distance_to_coast": 0.0},
            sample(-27.0, Level.L2, coast=9_000.0) | {"distance_to_coast": None}
        ]
    )
    surrounding(3, Level.L3, coast=9_000.0)
    config = PipelineConfig()

    (row,) = steps.coasts(config, taken(config), Catalog.shipped().stations).to_dicts()

    assert row == {
        "difference_median" : approx(-100.0),
        "difference_p90"    : approx(1_300.0),
        "samples"           : 5,
        "sides_differ"      : approx(0.6),
        KEY                 : GAUGE
    }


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


def test_the_module_declares_the_schedule_and_the_heights_at_each_gauge():
    """
    Asserts that the module declares the snapshot of the parts, the nadir
    tracks read from them, the crossings read from those, a step for each
    table the pass schedule holds, the samples table brought up to date, the
    comparison of its two distances to the coast, and the snapshots of the
    geoid grid and the GNSS table beside the heights and the selection read
    from them.
    """
    assert set(built(steps.__name__).declared) == {
        "coasts",
        "crossings",
        "geoid",
        "gnss",
        "heights",
        "parts",
        "samples",
        "selection",
        "tracks",
        *Schedule.model_fields
    }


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


@mark.usefixtures("converted")
def test_a_pass_s_level_3_height_reads_its_level_3_samples_alone():
    """
    Asserts that the Level 3 height of a pass whose Level 2 samples suffice
    as well reads its Level 3 samples alone, beside where the gauge sits
    across the pass, and leaves every column read from the product's random
    error empty, since Level 3 states none.
    """
    surrounding(6, Level.L3)
    surrounding(9, Level.L2)

    (row,) = reduced().filter(product=Level.L3).to_dicts()

    assert row["product"] == Level.L3
    assert row["samples"] == 6
    assert row["cross_track_distance"] == 30_000.0
    assert row["half_swath"] == Half.RIGHT
    assert row["sample_uncertainty"] is None
    assert row["uncertainty_swot"] is None
    assert row["spread_excess"] is None


@mark.usefixtures("converted")
def test_a_pass_draws_the_same_bootstrap_whatever_other_passes_a_run_reduces():
    """
    Asserts that a pass's bootstrap uncertainty is the same whether the
    run reduces it alone or beside a pass of another cycle, since each pass
    draws from a generator of its own.
    """
    alone = [
        sample(-27.0 + k / 100, Level.L3, meters=500.0 * (k + 1)) for k in range(8)
    ]
    beside = [
        sample(-26.0 + k / 50, Level.L3, cycle_number=30, meters=500.0 * (k + 1))
        for k in range(8)
    ]

    kept(Level.L3, alone)
    (first,) = reduced().to_dicts()

    kept(Level.L3, alone + beside)
    (second,) = reduced().filter(cycle_number=29).to_dicts()

    assert second["uncertainty_bootstrap"] == first["uncertainty_bootstrap"]


@mark.usefixtures("converted")
def test_a_pass_draws_the_same_bootstrap_whatever_order_its_samples_arrive_in(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a pass's bootstrap uncertainty is the same whichever order
    `Samples.nearby` gathers the samples of one line in, since they share
    the line's instant and reduce in the order of their positions.
    """
    kept(
        Level.L3,
        [
            sample(-27.0 + k / 100, Level.L3, azimuth=40.0 * k, meters=500.0 * (k + 1))
            for k in range(8)
        ]
    )
    gathered_near = near(PipelineConfig()).collect()

    def arriving(arrived: DataFrame) -> float:
        """
        Reduces the pass from the samples `arrived` gathers, in its order.
        """
        monkeypatch.setattr(Samples, "nearby", lambda *_, **__: arrived.lazy())

        return reduced()["uncertainty_bootstrap"].item()

    assert arriving(gathered_near.reverse()) == arriving(gathered_near)


@mark.usefixtures("data")
def test_nearby_reaches_as_far_east_and_west_as_north():
    """
    Asserts that a sample due east or due west of a gauge is gathered within
    the search radius and left out past it, as one due north is.
    """
    radius = PipelineConfig().radius_m
    kept(
        Level.L3,
        [
            sample(-27.0, Level.L3, azimuth=azimuth, meters=meters)
            for azimuth in (90.0, 270.0)
            for meters in (radius - 100.0, radius + 100.0)
        ]
    )

    assert near(PipelineConfig()).collect()["distance"].to_list() == approx(
        [radius - 100.0] * 2
    )


@mark.usefixtures("converted")
def test_a_pass_whose_level_3_samples_fall_short_falls_back_to_level_2():
    """
    Asserts that a pass keeping fewer usable Level 3 samples than the
    settings ask takes its height from its Level 2 samples.
    """
    surrounding(4, Level.L3)
    surrounding(9, Level.L2)

    (row,) = reduced().to_dicts()

    assert row["product"] == Level.L2
    assert row["samples"] == 9


@mark.usefixtures("converted")
def test_a_pass_whose_levels_both_fall_short_gives_no_height():
    """
    Asserts that a pass whose two levels each keep fewer usable samples than
    the settings ask gives no height, and that the table keeps its columns.
    """
    surrounding(4, Level.L3)
    surrounding(9, Level.L2, quality="degraded")

    heights = reduced()

    assert heights.is_empty()
    assert heights.columns == PassHeightSchema.columns()
    assert reduced(min_samples=4)["product"].to_list() == [Level.L3]


@mark.usefixtures("converted")
def test_a_pass_its_reduction_gives_no_height_leaves_no_row():
    """
    Asserts that a pass whose samples the reduction reduces to no height,
    such as samples along one line under linear interpolation, gives no row,
    and that the table keeps its columns.
    """
    surrounding(9, Level.L2)

    heights = reduced(reduction=Reduction.LINEAR)

    assert heights.is_empty()
    assert heights.columns == PassHeightSchema.columns()


@mark.usefixtures("converted")
def test_the_cross_track_window_leaves_out_a_pass_whose_samples_lie_outside_it():
    """
    Asserts that samples 5 km from the nadir track give a height with no
    window set and none once the window opens 10 km from the track.
    """
    surrounding(9, Level.L2, cross_track=5_000.0)

    assert reduced().height == 1
    assert reduced(min_cross_track_m=10_000).is_empty()


@mark.usefixtures("converted")
def test_the_reduction_the_settings_name_reduces_each_pass():
    """
    Asserts that the heights step reduces a pass the way the settings name,
    the nearest sample reading the innermost sample's height where the
    median reads the middle one's.
    """
    surrounding(9, Level.L2)

    nearest = reduced(reduction=Reduction.NEAREST, reference=Reference.ELLIPSOID)
    median  = reduced(reference=Reference.ELLIPSOID)

    assert nearest["height_ellipsoid"].item() == approx(-27.0)
    assert median["height_ellipsoid"].item() == approx(-26.96)


@mark.usefixtures("converted")
def test_the_levels_the_settings_name_decide_which_samples_a_pass_reads():
    """
    Asserts that a pass whose two levels each keep enough samples reads
    each level the settings name, both by default and Level 2 alone where
    the settings name it, and gives no height where they name only a level
    keeping too few.
    """
    surrounding(9, Level.L3)
    surrounding(9, Level.L2)

    assert reduced()["product"].to_list() == [Level.L2, Level.L3]
    assert reduced(levels=[Level.L2])["product"].to_list() == [Level.L2]
    assert reduced(
        levels = [Level.L2, Level.L3]
    )["product"].to_list() == [Level.L2, Level.L3]
    assert reduced(levels=[Level.L3], min_samples=10).is_empty()


@mark.usefixtures("data")
def test_no_samples_file_gives_no_height_and_no_selection():
    """
    Asserts that a run before any fetch kept a samples file reduces no pass
    and reports nothing selected, rather than failing on the missing files.
    """
    config  = PipelineConfig()
    heights = reduced()

    assert heights.is_empty()
    assert steps.selection(
        config,
        heights,
        taken(config),
        Catalog.shipped().stations
    ).is_empty()


@mark.usefixtures("converted")
def test_the_heights_and_the_selection_read_only_the_samples_their_snapshot_lists():
    """
    Asserts that the heights and the selection read each samples file a
    narrowed snapshot lists and leave out the Level 3 samples written into
    the folder after the snapshot was taken, which would give the pass its
    height where a step read them.
    """
    surrounding(9, Level.L2)
    config   = PipelineConfig()
    snapshot = taken(config).model_copy(update={"narrowed": True})
    stations = Catalog.shipped().stations
    surrounding(6, Level.L3)
    heights = steps.heights(
        config,
        gathered(crossing(29, 214, GAUGE)),
        steps.geoid(),
        steps.gnss(),
        snapshot,
        stations
    )

    assert heights["product"].to_list() == [Level.L2]
    assert steps.selection(
        config,
        heights,
        snapshot,
        stations
    )["product"].to_list() == [Level.L2]


@mark.usefixtures("data")
def test_nearby_keeps_the_samples_within_the_radius_beside_their_distance():
    """
    Asserts that only the samples within the search radius of a gauge are
    gathered, each beside its distance from the gauge in meters.
    """
    surrounding(12, Level.L3)

    nearby = near(PipelineConfig()).collect()

    assert nearby[KEY].unique().to_list() == [GAUGE]
    assert nearby.sort("distance")["distance"].to_list() == approx(
        [500.0 * (k + 1) for k in range(10)]
    )


@mark.usefixtures("data")
@mark.parametrize("level", list(Level))
def test_gathering_samples_read_further_out_gives_what_nearby_reads(level: Level):
    """
    Asserts that `Samples.gathered` reads the samples `Samples.near` reads
    at a wider radius, narrowed to the search radius, as `nearby` reads them
    at that radius, beside each column it is handed to keep.
    """
    surrounding(12, level)
    config   = PipelineConfig()
    snapshot = taken(config)
    wider    = snapshot.record.near(8_000, Catalog.shipped().stations, snapshot.paths)

    assert_frame_equal(
        snapshot.record.gathered(
            config,
            wider.filter(col("distance") <= config.radius_m),
            "coastline_distance"
        ).collect().drop("coastline_distance"),
        near(config).collect(),
        check_row_order = False
    )


@mark.usefixtures("data")
def test_a_sample_failing_a_condition_is_gathered_but_not_usable():
    """
    Asserts that a sample failing the quality condition is still gathered,
    so the report can count it, but is not marked usable, whereas a Level 3
    sample carrying nothing for the coast and the surface stays usable.
    """
    kept(
        Level.L3,
        [
            sample(-27.0, Level.L3),
            sample(-27.0, Level.L3, meters=2_000.0, quality="rain")
        ]
    )

    nearby = near(PipelineConfig()).collect()

    assert nearby.sort("distance")["usable"].to_list() == [True, False]


@mark.usefixtures("data")
@mark.parametrize(
    ("level", "failing"),
    [
        (Level.L3, {"quality": "rain"}),
        (Level.L2, {"quality": "degraded"}),
        (Level.L2, {"surface": "land"}),
        (Level.L2, {"coast": -500.0})
    ]
)
def test_nearby_reading_usable_samples_holds_what_the_full_gathering_marks_usable(
    level   : Level,
    failing : dict[str, object]
):
    """
    Asserts that leaving out each sample failing a condition at the scan
    gathers the samples the full gathering marks usable, and leaves out the
    one failing `failing`, whichever condition it fails at either level.
    """
    kept(
        level,
        [sample(-27.0, level), sample(-27.0, level, meters=2_000.0, **failing)]
    )
    config   = PipelineConfig(min_coast_distance_m=100)
    snapshot = taken(config)
    stations = Catalog.shipped().stations
    whole    = snapshot.record.nearby(config, stations, snapshot.paths).collect()

    assert whole["usable"].sort().to_list() == [False, True]
    assert_frame_equal(
        snapshot.record.nearby(config, stations, snapshot.paths, usable=True).collect(),
        whole.filter("usable")
    )


@mark.usefixtures("converted")
def test_the_selection_reports_the_share_each_condition_removes_at_each_level():
    """
    Asserts that the report counts the passes and samples of each level near
    a gauge, the share each condition removes, the passes left with enough
    usable samples, and the passes whose height that level gave, leaving the
    surface empty for Level 3, which the coast reads as it reads Level 2.
    """
    surrounding(4, Level.L3)
    kept(
        Level.L2,
        [
            sample(-27.0, Level.L2, meters=500.0 * (k + 1), surface=surface)
            for k, surface in enumerate(["open_ocean"] * 6 + ["land"] * 2)
        ]
    )
    config = PipelineConfig()

    level2, level3 = steps.selection(
        config,
        reduced(),
        taken(config),
        Catalog.shipped().stations
    ).to_dicts()

    assert level2 | {"surface_removed": approx(0.25)} == {
        "chosen_passes"   : 1,
        "coast_removed"   : 0.0,
        "passes"          : 1,
        "product"         : Level.L2,
        "quality_removed" : 0.0,
        "samples"         : 8,
        "track_removed"   : 0.0,
        "surface_removed" : approx(0.25),
        "usable"          : 6,
        "usable_passes"   : 1,
        KEY               : GAUGE
    }
    assert level3["chosen_passes"] == 0
    assert level3["usable_passes"] == 0
    assert level3["coast_removed"] == 0.0
    assert level3["surface_removed"] is None
    assert level3["track_removed"] == 0.0


@mark.usefixtures("converted")
def test_the_selection_reports_the_share_the_cross_track_window_removes():
    """
    Asserts that a cross-track window ending short of the samples, each 30
    km from the nadir track, removes every sample at each level and leaves
    no pass usable.
    """
    surrounding(4, Level.L3)
    surrounding(4, Level.L2)
    config = PipelineConfig(max_cross_track_m=20_000)

    report = steps.selection(
        config,
        reduced(),
        taken(config),
        Catalog.shipped().stations
    )

    assert report["track_removed"].to_list() == [1.0, 1.0]
    assert report["usable_passes"].to_list() == [0, 0]


@mark.parametrize("level", list(Level))
@mark.usefixtures("converted")
def test_a_pass_on_navd88_takes_out_the_geoid_and_the_land_motion_since_2010(
    level: Level
):
    """
    Asserts that each sample's height moves through NAD83(2011) onto NAVD
    88 before the pass reduces, the row recording the frame change and the
    geoid height at the gauge's reach, and that the pass's height then moves
    to epoch 2010.0 by the rate of the one GNSS station beside the gauge.
    """
    surrounding(6, level)

    (row,)   = reduced().to_dicts()
    (shift,) = FrameChange().to_nad83(
        ground(float(BAR_HARBOR.latitude), float(BAR_HARBOR.longitude), OPENING)
    )["frame_shift"]
    (year,) = select(decimal_year(lit(row["time"]))).to_series()

    assert row["product"] == level
    assert row["frame_shift"] == approx(shift, abs=1e-3)
    assert row["geoid_height"] == approx(-28.0)
    assert row["height_navd88"] == approx(
        row["height_ellipsoid"] + row["frame_shift"] + 28.0,
        abs = 1e-4
    )
    assert row["gnss_station"] == "BARH"
    assert row["rate_up_nad83"] == approx(0.002, abs=1e-3)
    assert row["land_shift"] == approx(-row["rate_up_nad83"] * (year - 2010.0))
    assert row["land_shift_sigma"] == approx(0.0005 * (year - 2010.0))
    assert row["height_navd88_2010"] == approx(row["height_navd88"] + row["land_shift"])


@mark.usefixtures("data")
def test_a_pass_on_the_ellipsoid_reads_no_geoid_and_no_gnss_station():
    """
    Asserts that a pass reduced on the ellipsoid takes the median of its
    samples' heights above it, and leaves every column the conversion to
    NAVD 88 fills empty, reading neither the geoid grid nor the GNSS table
    its data root lacks.
    """
    surrounding(6, Level.L3)

    converted = (
        "frame_shift", "geoid_height", "gnss_station", "height_navd88",
        "height_navd88_2010", "land_shift", "land_shift_sigma", "rate_up_nad83"
    )

    (row,) = reduced(reference=Reference.ELLIPSOID).to_dicts()

    assert row["height_ellipsoid"] == approx(-26.975)
    assert [row[name] for name in converted] == [None] * len(converted)


@mark.parametrize("level", list(Level))
@mark.usefixtures("data")
def test_a_pass_takes_the_load_tide_out_of_each_sample_on_either_level(level: Level):
    """
    Asserts that samples carrying a load tide of 3 cm on top of their
    heights reduce to the height they would give without it, the Level
    2 samples through their own `load_tide_fes` and the Level 3 samples
    through that of the Level 2 Expert samples of their pass.
    """
    surrounding(6, level, load=0.03)

    (row,) = reduced(reference=Reference.ELLIPSOID).to_dicts()

    assert row["product"] == level
    assert row["height_ellipsoid"] == approx(-26.975)


@mark.usefixtures("data")
def test_a_level_3_sample_whose_pass_holds_no_expert_sample_has_no_height():
    """
    Asserts that a Level 3 sample of a pass the Level 2 Expert fetch never
    kept reads no load tide, so it has no height and is never usable.
    """
    expert, _ = kept(Level.L3, [sample(-27.0, Level.L3)])
    expert.unlink()
    nearby = near(PipelineConfig()).collect()

    assert nearby["height_ellipsoid"].to_list() == [None]
    assert nearby["usable"].to_list() == [False]


@mark.usefixtures("data")
def test_a_level_3_sample_takes_the_load_tide_of_the_expert_samples_alone():
    """
    Asserts that a Level 3 sample takes the load tide of the Level 2 Expert
    samples of its pass, never that of the Unsmoothed samples the table
    holds of the same pass.
    """
    surrounding(6, Level.L3, load=0.03)
    surrounding(7, Level.L2, load=0.5)

    (row,) = reduced(reference=Reference.ELLIPSOID).filter(product=Level.L3).to_dicts()

    assert row["height_ellipsoid"] == approx(-26.975)


@mark.parametrize(
    ("level", "ocean", "shift"),
    [
        param(Level.L2, True, -0.0047465, id="level 2 over the ocean"),
        param(Level.L2, False, -0.010, id="level 2 over land"),
        param(Level.L3, True, 0.0052535, id="level 3")
    ]
)
@mark.usefixtures("data")
def test_a_pass_keeps_the_ocean_part_of_the_pole_tide(
    level : Level,
    ocean : bool,
    shift : float
):
    """
    Asserts that a pole tide of 1 cm moves a Level 2 pass over the ocean by
    the ground's own part of it and one over land by all of it, whereas it
    raises a Level 3 pass by the ocean's part.
    """
    surrounding(6, level, ocean=ocean, pole=0.010)

    (row,) = reduced(reference=Reference.ELLIPSOID).to_dicts()

    assert row["product"] == level
    assert row["height_ellipsoid"] == approx(-26.975 + shift, abs=1e-6)


@mark.usefixtures("data")
def test_a_pass_gives_a_height_from_each_level_holding_enough_samples_beside_its_stream(
):
    """
    Asserts that a pass keeping enough usable samples of both levels gives a
    height from each rather than from Level 3 alone, each beside the stream
    its product was processed in, read from the Level 3 file's `temporality`
    and from the `crid` of a Level 2 pass.
    """
    surrounding(6, Level.L3, temporality="reproc")
    surrounding(6, Level.L2, crid="PIC2")

    rows = reduced(reference=Reference.ELLIPSOID).sort("product")

    assert "stream" in PassHeightSchema.columns()
    assert rows.select("product", "stream").rows() == [
        (Level.L2, "forward"),
        (Level.L3, "reproc")
    ]


@mark.usefixtures("data")
def test_a_level_3_sample_takes_its_pole_tide_from_the_expert_samples_over_the_ocean():
    """
    Asserts that a Level 3 sample takes the median pole tide of the Expert
    samples of its pass over the ocean alone, none of theirs over land, and
    has no height where every one lies over land.
    """
    kept(
        Level.L3,
        [
            sample(-27.0, Level.L3, meters=500.0, pole=0.010),
            sample(-27.0, Level.L3, meters=1_000.0, ocean=False, pole=0.030),
            sample(-27.0, Level.L3, cycle_number=30, ocean=False, pole=0.030)
        ]
    )
    nearby  = near(PipelineConfig()).collect().sort("cycle_number", "distance")
    heights = nearby["height_ellipsoid"].to_list()

    assert heights[:2] == approx([-27.0 + 0.0052535] * 2, abs=1e-6)
    assert heights[2] is None


@mark.parametrize("withheld", ["geoid", "gnss"])
@mark.usefixtures("converted")
def test_a_pass_on_navd88_missing_a_conversion_file_names_the_task_that_fetches_it(
    data     : Store,
    withheld : str
):
    """
    Asserts that reducing a pass on NAVD 88 while `data/` lacks the geoid
    grid or the GNSS table stops on the task that fetches the one missing.
    """
    surrounding(6, Level.L3)
    (data.root / withheld).rename(data.root / f"{withheld}.withheld")

    with raises(FileNotFoundError, match=f"data:fetch:{withheld}"):
        reduced()


@mark.usefixtures("data")
def test_a_pass_on_navd88_spreads_as_its_heights_on_navd88_spread(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that samples at one height above the ellipsoid, spread north
    across a geoid rising 0.1 m every half degree, spread on NAVD 88 and not
    on the ellipsoid, so the pass's spread and its uncertainties are those
    of the heights on the reference the settings name.
    """
    converting(monkeypatch, rise=0.1)
    kept(Level.L3, [sample(-27.0, Level.L3, meters=500.0 * (k + 1)) for k in range(8)])

    (navd88,)    = reduced().to_dicts()
    (ellipsoid,) = reduced(reference=Reference.ELLIPSOID).to_dicts()

    assert ellipsoid["mad"] == approx(0.0, abs=1e-9)
    assert navd88["mad"] > 1e-3
    assert navd88["uncertainty_analytic"] > ellipsoid["uncertainty_analytic"]


@mark.usefixtures("data")
def test_a_pass_on_the_ellipsoid_carries_the_fes_tide_of_its_samples():
    """
    Asserts that a pass reduced on the ellipsoid carries the median FES tide
    of its kept samples, the ocean tide less the load tide, as a pass on
    NAVD 88 does.
    """
    kept(
        Level.L3,
        [
            sample(-27.0, Level.L3, load=0.01, meters=500.0 * (k + 1), tide=0.2)
            for k in range(8)
        ]
    )

    (row,) = reduced(reference=Reference.ELLIPSOID).to_dicts()

    assert row["tide_fes"] == approx(0.2)


@mark.usefixtures("data")
def test_heights_keeps_single_row_passes_null_columns_and_null_streams(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `heights` reduces a single-row pass, a pass with nulls in
    read columns, and a pass with an empty `stream` key, while dropping a
    pass whose heights are all empty.
    """
    taken_frame = DataFrame(
        {
            KEY                : [GAUGE] * 5,
            "cycle_number"     : [29, 29, 29, 30, 31],
            "distance"         : [500.0, 1_000.0, 1_500.0, 500.0, 500.0],
            "east"             : [500.0, 1_000.0, 1_500.0, 500.0, 500.0],
            "height_ellipsoid" : [-27.0, -27.2, None, -26.5, None],
            "north"            : [0.0, 0.0, 0.0, 0.0, 0.0],
            "pass_number"      : [214, 214, 214, 214, 214],
            "product"          : [Level.L2, Level.L2, Level.L2, Level.L3, Level.L3],
            "sample_uncertainty" : [0.02, None, 0.04, None, None],
            "stream"             : [None, None, None, "reproc", None],
            "tide_fes"           : [0.3, None, 0.5, None, None],
            "time"               : [OPENING + timedelta(seconds=k) for k in range(5)]
        }
    )
    monkeypatch.setattr(Samples, "referenced", lambda *_, **__: taken_frame)

    rows = reduced(reference=Reference.ELLIPSOID).sort(
        "cycle_number",
        "product"
    )

    assert rows.select(
        "cycle_number",
        "product",
        "samples",
        "stream",
        "height_ellipsoid",
        "sample_uncertainty",
        "tide_fes"
    ).rows() == [
        (29, Level.L2, 2, None, approx(-27.1), approx(0.02), approx(0.3)),
        (30, Level.L3, 1, "reproc", approx(-26.5), None, None)
    ]
