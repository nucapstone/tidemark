"""
Pins the pass record the package ships, covering what a write puts back,
how two records report the tables they read differently, and the shape the
site's schedule page reads.
"""

from pathlib import Path
from polars  import col

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY
from tidemark.storage.cache  import Store
from tidemark.swot.frames    import Half
from tidemark.swot.schemas   import Reach
from tidemark.swot.timetable import Timetable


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


def test_a_record_computed_over_no_fetched_pass_holds_no_look(data: Store):
    """
    Asserts that computing the record over a clone that fetched no pass
    dates no cycle and promises no look, while the schedule still lists
    every gauge the catalog holds.
    """
    record = Timetable.computed()

    assert record.cycles.is_empty()
    assert record.looks.is_empty()
    assert not record.schedule.is_empty()


def test_a_record_drifts_nowhere_from_itself():
    """
    Asserts that the record the package ships reports no table as reading
    differently from the same record.
    """
    shipped = Timetable.shipped()

    assert shipped.drift(shipped) == []


def test_drift_names_the_rows_each_side_holds_and_how_many_they_share():
    """
    Asserts that a table missing rows reports how many each side holds
    and how many the two share, and that a table holding the same rows in
    another order says so, while the tables that agree report nothing.
    """
    shipped = Timetable.shipped()
    looks   = shipped.looks
    tracks  = shipped.ground_tracks
    rebuilt = shipped.model_copy(
        update = {"ground_tracks": tracks.reverse(), "looks": looks.slice(2)}
    )

    assert shipped.drift(rebuilt) == [
        "ground_tracks holds the same rows in the package and in a rebuild, in "
        "another order",
        f"looks holds {len(looks)} rows in the package and {len(looks) - 2} in a "
        f"rebuild, the two sharing {len(looks) - 2}"
    ]


def test_the_document_draws_every_gauge_the_schedule_holds():
    """
    Asserts that the site's record holds one entry for each gauge the
    schedule holds, with where it sits across each pass near it and every
    look promised it, each instant in milliseconds since the Unix epoch, and
    that each pass's ground track runs as longitude and latitude pairs in
    the order the table holds its lines.
    """
    shipped  = Timetable.shipped()
    document = shipped.document
    (first,) = shipped.looks.head(1).to_dicts()
    number   = first["pass_number"]
    gauge    = next(one for one in document["gauges"] if one[KEY] == first[KEY])
    tracks   = shipped.ground_tracks.filter(col("pass_number") == number)
    (drawn,) = [one for one in document["passes"] if one["pass_number"] == number]

    assert [one[KEY] for one in document["gauges"]] == shipped.schedule[KEY].to_list()
    assert gauge["looks"][0] == {
        "pass_number" : number,
        "seen"        : first["seen"],
        "time"        : int(first["time"].timestamp() * 1000)
    }
    assert drawn["track"][0] == [tracks["longitude"][0], tracks["latitude"][0]]
    assert len(drawn["track"]) == tracks.height
    assert drawn["heading"] == tracks["velocity_heading"][tracks.height // 2]
    assert document["radius"] == Reach.RADIUS
    assert document["cycles"][0]["start"] == int(
        shipped.cycles["start"][0].timestamp() * 1000
    )
    assert document["swath"] == {"inner": Half.INNER, "outer": Half.OUTER}


def test_the_document_gives_a_gauge_no_pass_is_near_empty_lists():
    """
    Asserts that a gauge no pass runs near takes an empty list of distances
    and of looks rather than none, so the site reads every gauge alike.
    """
    shipped = Timetable.shipped()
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


def test_the_shipped_record_reads_back_what_a_write_wrote(timetabled: Path):
    """
    Asserts that each table a write puts in the package reads back as it was
    written, through the copies the test owns.
    """
    shipped = Timetable.shipped()
    written = shipped.model_copy(update={"looks": shipped.looks.slice(3)})
    written.write()

    assert Timetable.shipped().looks.equals(written.looks)
    assert Timetable.shipped().drift(written) == []


def test_the_shipped_record_schedules_every_gauge_the_catalog_ships():
    """
    Asserts that the schedule the package ships holds a row for every gauge
    the station catalog ships, so the site finds each gauge it maps in the
    record it draws the schedule from, which holds only where the record is
    rebuilt after every rebuild of the catalog.
    """
    assert sorted(Timetable.shipped().schedule[KEY]) == sorted(
        Catalog.shipped().stations[KEY]
    )


def test_the_sides_table_lists_each_place_once_with_its_passes_nearest_first():
    """
    Asserts that the table the ring map stands over holds one row for each
    name the catalog gives a gauge, so two sensors on one pier share a row,
    lists each pass under the column its half swath puts it in, nearest the
    track first, and writes "None" where no pass falls in a column.
    """
    shipped = Timetable.shipped()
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


def test_the_tally_counts_the_looks_promised_and_held_at_each_covered_place():
    """
    Asserts that the table the calendar stands over holds one row for each
    place a pass covers, naming its pass numbers and counting the looks the
    schedule promised it, the looks the record holds, and those held in an
    average cycle.
    """
    shipped = Timetable.shipped()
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
