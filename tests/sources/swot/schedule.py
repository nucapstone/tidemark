"""
Pins the pass schedule the package ships, covering what a write puts back,
how two schedules report the tables they read differently, the document
the site's schedule page reads, the tables, the lists, and the sentence its
regions carry, and the half swaths of the passes that cover a gauge.
"""

from collections.abc import Mapping
from common.clones   import RecordedRun
from math            import pi, radians
from numpy           import array
from polars          import col, concat, lit, read_parquet, when
from pydantic        import ValidationError
from pytest          import MonkeyPatch, approx, fixture, mark, param, raises

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import PipelineConfig, Variant
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.site.docs.outputs        import Bullets
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.storage.store    import Fingerprint
from tidemark.sources.swot.frames      import Half
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.schedule    import Schedule
from tidemark.sources.swot.schemas     import Reach, Subset


def answering() -> tuple[Graph, list[tuple[tuple[str, ...], dict[str, object]]]]:
    """
    Builds a graph answering each table from the shipped schedule, recording
    the tables each computation asks for and the results it is handed in
    place of a step.

    Returns:
        The graph beside what each computation asked and was handed, in the
        order they ran.
    """
    shipped = Schedule.shipped()
    asked   = []

    class Answering(Graph):
        """
        Records each table asked for and answers it from the shipped
        schedule.
        """

        def compute(
            self,
            *wanted   : str,
            overrides : Mapping[str, object] | None = None
        ) -> dict[str, object]:
            """
            Answers each wanted table from the shipped schedule.
            """
            asked.append((wanted, dict(overrides or {})))
            return {table: getattr(shipped, table) for table in wanted}

    return Answering.over(), asked


@fixture(scope="module")
def listed(catalog: Catalog) -> dict[str, str]:
    """
    Names each gauge the catalog ships the way a list on the schedule page
    names it, an anchor marked as one, keyed by its station.
    """
    return {
        row[KEY]: f"{row['name']}, an anchor" if row["anchor"] else row["name"]
        for row in catalog.stations.iter_rows(named=True)
    }


@fixture(scope="module")
def revisited(recorded_run: RecordedRun) -> Schedule:
    """
    Builds the schedule once for the module from the tables `recorded_run`
    computed, over a fetch that kept one pass over the Bar Harbor gauge in
    two cycles a repeat period apart.
    """
    return Schedule(
        **{table: recorded_run.results[table] for table in Schedule.model_fields}
    )


@fixture(scope="module")
def schedule() -> Schedule:
    """
    Reads the schedule the package ships once for every case that only reads
    it.
    """
    return Schedule.shipped()


def cells(name: str, table: str) -> list[str]:
    """
    Reads the cells of the row whose first cell is `name` in `table`.
    """
    (row,) = [
        line.strip("| ").split(" | ")
        for line in table.splitlines()
        if line.startswith(f"| {name} |")
    ]

    return row


def test_a_half_swath_of_a_pass_lies_abeam_its_track_on_either_side():
    """
    Asserts that the first two outlines open 10 km across the first line of
    their pass's nadir track, one to its left and one to its right, and none
    of the way along it.
    """
    schedule = Schedule.shipped()
    track    = schedule.ground_tracks.filter(
        col("pass_number").is_in(schedule.covering.implode())
    ).row(0, named=True)
    nadir = Position(track["latitude"], track["longitude"])

    assert [
        tuple(
            offset * Reach.RADIUS
            for offset in nadir.track_offsets(
                radians(track["velocity_heading"]),
                Position(latitude, longitude)
            )
        )
        for longitude, latitude in (outline[0] for outline in schedule.swaths[:2])
    ] == [approx((0, -Half.INNER), abs=1e-3), approx((0, Half.INNER), abs=1e-3)]


def test_a_half_swath_runs_from_ten_to_sixty_km_off_its_track():
    """
    Asserts that the outline of the first half swath opens 10 km off the
    first line of its pass's nadir track and closes 60 km off it, the bounds
    `Half` gives each half swath, on the sphere the schedule measures on.
    """
    schedule = Schedule.shipped()
    nadir    = Position(
        *(
            schedule.ground_tracks.filter(
                col("pass_number").is_in(schedule.covering.implode())
            )
                    .select("latitude", "longitude")
                    .row(0)
        )
    )
    outline = schedule.swaths[0]

    assert [
        nadir.separation(Position(latitude, longitude)) * Reach.RADIUS
        for longitude, latitude in (outline[0], outline[-1])
    ] == approx([Half.INNER, Half.OUTER])


@mark.usefixtures("data")
def test_a_schedule_computed_over_no_fetched_pass_holds_no_look():
    """
    Asserts that computing the schedule over a clone that fetched no pass
    dates no cycle and lists no look, while the counts still list every
    gauge the catalog holds.
    """
    computed = Schedule.computed()

    assert computed.cycles.is_empty()
    assert computed.looks.is_empty()
    assert not computed.counts.is_empty()


def test_a_pass_whose_swath_covers_no_gauge_takes_no_half_swath():
    """
    Asserts that a pass the ground tracks hold but no gauge's counts name
    adds no half swath, so the outlines stay those of the passes that cover
    a gauge.
    """
    shipped   = Schedule.shipped()
    uncovered = shipped.model_copy(
        update = {
            "ground_tracks": concat(
                [
                    shipped.ground_tracks,
                    shipped.ground_tracks.filter(col("pass_number") == 7).with_columns(
                        pass_number = 999
                    )
                ],
                how = "vertical_relaxed"
            )
        }
    )

    assert len(uncovered.swaths) == len(shipped.swaths)


def test_a_schedule_computes_through_the_graph_it_is_handed():
    """
    Asserts that a schedule computed through a graph asks that graph for
    each table, so the command's bar counts the nodes of the graph it hands
    over and its ledger counts the steps that graph computed.
    """
    graph, asked = answering()

    assert Schedule.computed(graph).looks.equals(Schedule.shipped().looks)
    assert asked == [(tuple(Schedule.model_fields), {})]


@mark.parametrize(
    ("named", "overridden"),
    [({"a.nc", "b.nc"}, {"tracks": frozenset({"a.nc", "b.nc"})}), (None, {})],
    ids = ["recorded", "unrecorded"]
)
@mark.usefixtures("data")
def test_a_schedule_rebuilt_from_a_record_reads_the_tracks_of_its_parts_alone(
    monkeypatch : MonkeyPatch,
    named       : set[str] | None,
    overridden  : dict[str, object]
):
    """
    Asserts that a rebuild handed a record of the parts the schedule was
    built from reads the nadir tracks of those parts alone and hands them
    to every step reading `tracks`, and that a record naming no part of the
    file the settings name hands nothing.
    """
    parts = Schedule.parts()
    parts.directory.mkdir(parents=True)

    for name in ("a.nc", "b.nc", "later.nc"):
        (parts.directory / name).touch()

    monkeypatch.setattr(
        Subset,
        "tracks",
        lambda subset, cores, paths: frozenset(path.name for path in paths)
    )
    graph, asked = answering()
    record       = Origins(
        schedule = frozendict(
            {} if named is None else {
                Origins.folder("schedule", parts): Fingerprint(
                    digests  = frozendict(dict.fromkeys(named, "0" * 64)),
                    manifest = None
                )
            }
        )
    )
    Schedule.computed(graph, record)

    assert asked == [(tuple(Schedule.model_fields), overridden)]


@mark.parametrize("table", Schedule.model_fields)
def test_a_schedule_of_one_pass_over_two_cycles_passes_every_check(
    revisited : Schedule,
    table     : str
):
    """
    Asserts that a fetch keeping one pass over the Bar Harbor gauge in two
    cycles a repeat period apart computes each table through its step's
    check, holding a row.
    """
    assert not getattr(revisited, table).is_empty()


def test_a_schedule_drifts_nowhere_from_itself():
    """
    Asserts that the schedule the package ships reports no table as reading
    differently from the same schedule.
    """
    shipped = Schedule.shipped()

    assert shipped.drift(shipped) == []


def test_a_schedule_of_one_pass_over_two_cycles_sees_each_look_due(revisited: Schedule):
    """
    Asserts that each look due at a gauge the one pass covers in either
    cycle is one the fetch kept.
    """
    assert revisited.looks["seen"].all()


def test_a_table_missing_a_column_is_refused_as_invalid():
    """
    Asserts that building a schedule from a table missing a column its
    schema declares is refused as invalid, naming the column.
    """
    shipped = Schedule.shipped()

    with raises(ValidationError, match="start"):
        Schedule(**dict(shipped) | {"cycles": shipped.cycles.drop("start")})


def test_covering_names_each_pass_once_where_the_counts_first_name_it():
    """
    Asserts that `covering` lists each pass number the counts name once, in
    the order the counts first name it.
    """
    schedule = Schedule.shipped()
    named    = schedule.counts["pass_numbers"].explode(empty_as_null=False)

    assert schedule.covering.to_list() == list(dict.fromkeys(named))


def test_drift_names_the_rows_each_side_holds_and_how_many_they_share():
    """
    Asserts that a table missing rows reports how many each side holds
    and how many the two share, and that a table holding the same rows in
    another row or column order says so, while the tables that agree report
    nothing.
    """
    shipped = Schedule.shipped()
    looks   = shipped.looks
    tracks  = shipped.ground_tracks
    rebuilt = shipped.model_copy(
        update = {"ground_tracks": tracks.reverse(), "looks": looks.slice(2)}
    )

    assert shipped.drift(rebuilt) == [
        "ground_tracks holds the same rows in the package and in a rebuild, in "
        "another row or column order",
        f"looks holds {len(looks)} rows in the package and {len(looks) - 2} in a "
        f"rebuild, the two sharing {len(looks) - 2}"
    ]


def test_each_table_the_schedule_holds_is_typed_as_its_step_returns():
    """
    Asserts that each field of `Schedule` carries the type the step of the
    same name returns, since `Schedule.computed` fills each field from that
    step.
    """
    nodes = Graph.over().nodes

    assert {
        table: field.annotation for table, field in Schedule.model_fields.items()
    } == {table: nodes[table].type for table in Schedule.model_fields}


def test_each_track_pairs_a_covering_pass_with_its_headings():
    """
    Asserts that the schedule reads one nadir track for each pass number
    that covers a gauge, with a heading in radians beside every position.
    """
    schedule = Schedule.shipped()

    assert len(schedule.tracks) == schedule.covering.len()
    assert all(
        len(nadir.latitude) == len(heading) for nadir, heading in schedule.tracks
    )
    assert all(abs(heading).max() <= 2 * pi for _, heading in schedule.tracks)


def test_every_pass_that_covers_a_gauge_takes_both_half_swaths():
    """
    Asserts that the schedule outlines two half swaths for each pass number
    the counts name as covering a gauge, and none for a pass that covers
    none.
    """
    schedule = Schedule.shipped()

    assert len(schedule.swaths) == 2 * schedule.covering.len()


@mark.parametrize("table", Schedule.model_fields)
def test_schemas_names_the_schema_each_shipped_table_is_checked_against(table: str):
    """
    Asserts the schema `schemas` names for each table accepts the file the
    package ships it in, so the schedule's page lists the columns that check
    holds the shipped file to.
    """
    shipped = read_parquet(Schedule.destination(table))

    assert Schedule.schemas()[table].validate(shipped).equals(shipped)


def test_the_document_draws_every_gauge_the_counts_hold():
    """
    Asserts that the site's schedule holds one entry for each gauge the
    counts hold, with where it sits across each pass near it and every look
    due there, each instant in milliseconds since the Unix epoch, beside the
    distances a window search reads.
    """
    shipped  = Schedule.shipped()
    document = shipped.document
    (first,) = shipped.looks.head(1).to_dicts()
    gauge    = next(one for one in document["gauges"] if one[KEY] == first[KEY])

    assert [one[KEY] for one in document["gauges"]] == shipped.counts[KEY].to_list()
    assert gauge["looks"][0] == {
        "pass_number" : first["pass_number"],
        "seen"        : first["seen"],
        "time"        : int(first["time"].timestamp() * 1000)
    }
    assert document["radius"] == Reach.RADIUS
    assert document["cycles"][0]["start"] == int(
        shipped.cycles["start"][0].timestamp() * 1000
    )
    assert document["swath"] == {"inner": Half.INNER, "outer": Half.OUTER}
    assert document["search"] == {
        "reach"   : PipelineConfig().reach_m,
        "spacing" : Variant.SPACING,
        "widest"  : Reach.WIDEST
    }


def test_the_document_gives_a_gauge_no_pass_is_near_empty_lists():
    """
    Asserts that a gauge no pass runs near takes an empty list of distances
    and of looks rather than none, so the site reads every gauge alike.
    """
    shipped = Schedule.shipped()
    distant = shipped.model_copy(
        update = {
            "distances" : shipped.distances.clear(),
            "looks"     : shipped.looks.clear()
        }
    )

    assert {
        (len(gauge["distances"]), len(gauge["looks"]))
        for gauge in distant.document["gauges"]
    } == {(0, 0)}


def test_the_gapped_list_names_each_place_no_pass_covers_from_south_to_north(
    catalog  : Catalog,
    listed   : dict[str, str],
    schedule : Schedule
):
    """
    Asserts the list of the gauges no pass covers names each place once,
    from the southernmost to the northernmost, with every anchor among them
    marked.
    """
    uncovered = [
        row[KEY] for row in schedule.counts.to_dicts() if not row["pass_numbers"]
    ]
    northward = catalog.stations.filter(col(KEY).is_in(uncovered)).sort("latitude")[KEY]

    assert schedule.gapped(catalog) == str(
        Bullets(items=[listed[station] for station in northward])
    )


def test_the_held_sentence_counts_the_looks_due_and_those_held(schedule: Schedule):
    """
    Asserts the sentence counting every look states how many fell due and
    how many of them the fetched passes hold, setting off each thousand with
    a comma.
    """
    looks = concat(
        [
            schedule.looks.filter("seen").head(1000),
            schedule.looks.filter(~col("seen")).head(5)
        ]
    )

    assert schedule.model_copy(update={"looks": looks}).held == (
        "Of the 1,005 looks due at the gauges, which count two sensors at one "
        "place apart, the fetched passes hold 1,000."
    )


def test_the_ledger_names_each_table_beside_its_rows_and_a_note_read_from_it(
    revisited: Schedule
):
    """
    Asserts that the ledger `tidemark schedule` closes on names each table's
    file, how many rows it holds, what one row is, and a note read from the
    table, a pass counted in the singular where the ground tracks run along
    one, each name opening the file the package ships the table in.
    """
    assert [(item.label, item.count, item.rest) for item in revisited.ledger.items] == [
        ("counts.parquet", len(revisited.counts), ("gauge", "2 with a pass")),
        ("cycles.parquet", 2, ("cycle", "2025-02 to 2025-03")),
        ("distances.parquet", 2, ("pair", "within 60 km")),
        ("ground_tracks.parquet", 4, ("point", "along 1 pass")),
        ("looks.parquet", 4, ("look due", "4 held"))
    ]
    assert [item.link for item in revisited.ledger.items] == [
        Schedule.destination(table) for table in Schedule.model_fields
    ]


def test_the_passes_outline_each_half_swath_to_a_hundred_thousandth_of_a_degree():
    """
    Asserts that the site's passes carry the outline of each half swath
    the schedule outlines, point for point, each coordinate within half a
    hundred-thousandth of a degree of the outline and written to no finer
    step.
    """
    shipped = Schedule.shipped()
    written = shipped.passes["swaths"]

    assert all(
        array(one) == approx(outline, abs=5e-6)
        for one, outline in zip(written, shipped.swaths, strict=True)
    )
    assert all((array(one).round(5) == array(one)).all() for one in written)


@mark.usefixtures("scheduled")
def test_the_shipped_schedule_reads_back_what_a_write_wrote():
    """
    Asserts that each table a write puts in the package reads back as it was
    written, through the copies the test owns.
    """
    shipped = Schedule.shipped()
    written = shipped.model_copy(update={"looks": shipped.looks.slice(3)})
    written.write()

    assert Schedule.shipped().looks.equals(written.looks)
    assert Schedule.shipped().drift(written) == []


def test_the_passes_run_as_longitude_and_latitude_pairs_in_the_order_flown():
    """
    Asserts that each pass the site's passes hold runs its ground track as
    longitude and latitude pairs in the order the table holds its lines,
    beside the direction it flew at the middle line of that track.
    """
    shipped  = Schedule.shipped()
    number   = shipped.looks["pass_number"][0]
    tracks   = shipped.ground_tracks.filter(col("pass_number") == number)
    (drawn,) = [one for one in shipped.passes["passes"] if one["pass_number"] == number]

    assert drawn["track"][0] == [tracks["longitude"][0], tracks["latitude"][0]]
    assert len(drawn["track"]) == tracks.height
    assert drawn["heading"] == tracks["velocity_heading"][tracks.height // 2]


def test_the_shipped_schedule_counts_every_gauge_the_catalog_ships():
    """
    Asserts that the schedule the package ships holds a row for every gauge
    the station catalog ships, so the site finds each gauge it maps in the
    schedule it draws from, which holds only where the schedule is rebuilt
    after every rebuild of the catalog.
    """
    assert sorted(Schedule.shipped().counts[KEY]) == sorted(
        Catalog.shipped().stations[KEY]
    )


def test_the_sides_table_lists_each_place_once_with_its_passes_nearest_first():
    """
    Asserts that the table the ring map stands over holds one row for each
    name the catalog gives a gauge, so two sensors on one pier share a row,
    lists each pass under the column its half swath puts it in, nearest the
    track first, and writes "None" where no pass falls in a column.
    """
    shipped = Schedule.shipped()
    catalog = Catalog.shipped()
    table   = shipped.sides(catalog)
    named   = shipped.named(catalog)
    (near,) = (
        shipped.distances.sort(col("cross_track_distance").abs())
               .head(1)
               .to_dicts()
    )
    (name,) = named.filter(col(KEY) == near[KEY])["name"].to_list()
    (gap,)  = named.filter(col("passes") == 0).head(1)["name"].to_list()
    side    = "left" if near["cross_track_distance"] < 0 else "right"
    km      = abs(near["cross_track_distance"]) / 1000

    assert len(table.splitlines()) == 2 + named["name"].n_unique()
    assert cells(name, table)[1 if near["half_swath"] else 2].startswith(
        f"{near['pass_number']} at {km:.1f} km {side}"
    )
    assert cells(gap, table)[1] == "None"


def test_the_single_list_names_each_place_one_pass_number_alone_covers(
    catalog  : Catalog,
    listed   : dict[str, str],
    schedule : Schedule
):
    """
    Asserts the list of the gauges one pass number alone covers names each
    place once beside that pass, in the order of the pass numbers, with
    every anchor among them marked, so two sensors on one pier share a line.
    """
    alone = sorted(
        (row["pass_numbers"][0], listed[row[KEY]])
        for row in schedule.counts.to_dicts()
        if row["single_pass_number"]
    )

    assert schedule.single(catalog) == str(
        Bullets(items=[f"{name}, on pass {number}" for number, name in alone])
    )


@mark.parametrize(
    "widened",
    [
        param([], id="as shipped"),
        param(["NWLON_8413320"], id="Bar Harbor under every pass number")
    ]
)
def test_the_most_list_names_the_places_the_most_pass_numbers_cover(
    catalog  : Catalog,
    listed   : dict[str, str],
    schedule : Schedule,
    widened  : list[str]
):
    """
    Asserts the sentence over the list counts the pass numbers covering the
    places the most cover and the list names each of those places once, so
    a place covered by every pass number covering any gauge, more than any
    place the shipped schedule holds, stands alone under a sentence counting
    them all.
    """
    counts = schedule.counts.with_columns(
        pass_numbers = when(col(KEY).is_in(widened)).then(
            lit(schedule.covering.to_list())
        ).otherwise("pass_numbers")
    )
    counted = {row[KEY]: len(row["pass_numbers"]) for row in counts.to_dicts()}
    most    = max(counted.values())
    names   = sorted(
        listed[station] for station, many in counted.items() if many == most
    )

    assert schedule.model_copy(update={"counts": counts}).most(catalog) == (
        "Every other gauge a pass covers is seen by two or more pass numbers, and each "
        f"gauge below by {most}, the most of any:\n\n{Bullets(items=names)}"
    )


def test_the_tally_counts_the_looks_due_and_held_at_each_covered_place():
    """
    Asserts that the table the calendar stands over holds one row for each
    place a pass covers, naming its pass numbers and counting the looks due
    there, the looks the fetched passes hold, and those held in an average
    cycle.
    """
    shipped = Schedule.shipped()
    catalog = Catalog.shipped()
    table   = shipped.tally(catalog)
    (row,)  = (
        shipped.named(catalog)
               .head(1)
               .to_dicts()
    )
    looks   = shipped.looks.filter(col(KEY) == row[KEY])
    covered = shipped.named(catalog).join(shipped.looks.select(KEY).unique(), on=KEY)

    assert len(table.splitlines()) == 2 + covered["name"].n_unique()
    assert cells(row["name"], table) == [
        row["name"],
        ", ".join(map(str, row["pass_numbers"])),
        str(looks.height),
        str(looks["seen"].sum()),
        f"{row['passes_per_cycle']:.2f}"
    ]
