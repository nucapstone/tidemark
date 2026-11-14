"""
Pins `Origins`, the record of the SWOT parts each shipped table was built
from, covering what a command records reading, the release it records those
parts were rebuilt for, the parts it names back, the part the store lacks
or holds in other bytes, the GNSS station rates a check reads in place of
NGL's table and the gauge they leave out, the failure line naming each, the
published release a rebuild declines to record or a check finds lacking the
parts, the record a tag holds, and the file the record is written to and
read back from.
"""

from common.clones      import tagging
from common.midas       import line
from common.releases    import Releasing
from common.series      import saved, utc
from common.services    import erddap_readings, taped
from importlib.metadata import version
from packaging.version  import Version
from pathlib            import Path
from polars             import DataFrame, lit
from pytest             import MonkeyPatch, mark, param
from typing             import get_args

from tidemark.analysis.geodesy.motion  import MidasTable, Velocity
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.site.identity.terminal   import Failure, Notice, documented, relative
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.ranges    import Range
from tidemark.sources.gauges.responses import Responses
from tidemark.sources.gauges.series    import ErddapRequest, ErddapSeries
from tidemark.sources.services.tapes   import Tape
from tidemark.sources.storage.store    import Fingerprint, Pinned, Store
from tidemark.sources.swot.origins     import Command, Origins
from tidemark.sources.swot.schemas     import Subset

SWOT = tuple(command for command in get_args(Command.__value__) if command != "catalog")
"""
Each command reading SWOT parts, which `parts` writes the parts of.
"""

CURRENT = version("tidemark")
"""
The version the package carries, which a rebuild records as its release.
"""

GNSS = ("compare", "measure")
"""
Each command taking the land's motion from NGL's table, which records the
GNSS station rates it read.
"""


def gauges() -> DataFrame:
    """
    Reads the key and the position of every gauge the catalog names, beside
    a pass at each in 2020 at a height of 1 m, as `MidasTable.to_reference`
    reads a pass.
    """
    return Catalog.shipped().stations.select(KEY, "latitude", "longitude").with_columns(
        height_navd88 = lit(1.0),
        time          = lit(utc(2020, 1, 1))
    )


def midas(up: float) -> MidasTable:
    """
    Writes NGL's table under `data/gnss/` as one station, `ONLY`, at 44
    degrees north and 69 degrees west, moving up at `up` meters a year,
    which every gauge then reads.

    Returns:
        The request naming that table.
    """
    table = MidasTable()

    table.path.unlink(missing_ok=True)
    table.directory.mkdir(exist_ok=True, parents=True)
    table.path.write_text(
        line(
            latitude  = 44.0,
            longitude = -69.0,
            sigma     = 0.0004,
            span      = 15.0,
            station   = "ONLY",
            up        = up
        ) + "\n",
        encoding = "utf-8"
    )

    return table


def parts(names: tuple[str, ...]) -> tuple[Subset, list[Path]]:
    """
    Writes the manifest of the Expert fetch and a part under each name in
    `names` into its directory, each holding its own name as its bytes.

    Returns:
        The fetch and the path of each part.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)
    (
        Store.manifest(subset.directory)
             .write_text('{"fetch": "expert"}\n', encoding="utf-8")
    )
    paths = [subset.directory / name for name in names]

    for path in paths:
        path.write_bytes(path.name.encode())

    return subset, paths


@mark.usefixtures("data", "recorded")
def test_a_record_names_the_parts_a_command_read_under_their_directory():
    """
    Asserts that a record of what `tidemark schedule` read names each
    part under the directory below `data/swot/` holding it, beside that
    directory's manifest, names nothing for another command, and that a
    record written and read back holds the same parts.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept("schedule", {subset: paths})
    kept.write()

    assert (Origins.folder("schedule", subset), kept.named("schedule", subset)) == (
        "l2/expert",
        frozenset({"a.nc", "b.nc"})
    )
    assert kept.schedule["l2/expert"].manifest == '{"fetch": "expert"}\n'
    assert (kept.named("measure", subset), Origins.shipped()) == (None, kept)


@mark.usefixtures("data", "recorded")
def test_a_record_names_every_part_a_command_read_across_its_fetches():
    """
    Asserts that `names` joins the parts a command recorded reading in the
    directory of each fetch it is handed, and names none for a command that
    recorded nothing there.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept("measure", {subset: paths})

    assert (
        kept.names("measure", [subset, subset]),
        kept.names("compare", [subset])
    ) == (
        {"a.nc", "b.nc"},
        set()
    )


@mark.usefixtures("data", "recorded")
def test_a_record_lists_the_parts_a_command_read_among_those_the_store_holds():
    """
    Asserts that a record of `tidemark schedule` reading one part lists that
    part's path alone among the parts the store holds, and lists nothing for
    a command that recorded nothing there.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept("schedule", {subset: paths[:1]})

    assert (kept.among("schedule", subset), kept.among("measure", subset)) == (
        paths[:1],
        None
    )


@mark.parametrize(
    "command, before",
    [
        param("schedule", {}, id="first"),
        param("schedule", {"measure": "0.0.1"}, id="keeps-measure"),
        param("measure", {"schedule": "0.0.1"}, id="keeps-schedule"),
        param("schedule", {"schedule": "0.0.1"}, id="replaces-its-own")
    ]
)
@mark.usefixtures("data", "recorded")
def test_a_rebuild_records_the_version_under_its_own_command_alone(
    command : str,
    before  : dict[str, str]
):
    """
    Asserts that a rebuild records the version the package carries as the
    release its parts were rebuilt for, under its own command, leaving the
    other command's release as it stood, and that a record written and read
    back holds the same releases.
    """
    subset, paths = parts(("a.nc",))
    Origins(releases=frozendict(before)).kept(command, {subset: paths}).write()

    assert Origins.shipped().releases == before | {command: version("tidemark")}


@mark.usefixtures("data", "recorded")
def test_a_record_compares_its_parts_alone_at_a_later_version_than_it_records():
    """
    Asserts that a record naming a release older than the version the
    package carries reports nothing against a store holding every part as
    recorded, for its own command and for every command at once.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins(
        releases = frozendict({"schedule": "0.0.1"}),
        schedule = Origins().kept("schedule", {subset: paths}).schedule
    )

    assert (kept.lacking("schedule"), kept.failures()) == ({}, [])


@mark.usefixtures("recorded")
def test_a_package_shipping_no_record_reads_as_one_naming_no_part():
    """
    Asserts that a package shipping no `parts.json` reads as a record naming
    no part for either command.
    """
    assert Origins.shipped() == Origins()


@mark.parametrize(
    "changed, problem",
    [
        param(None, None, id="intact"),
        param(lambda path: path.unlink(), "is missing", id="missing"),
        param(
            lambda path: path.write_bytes(b"other"),
            "differs from the part recorded",
            id = "changed"
        )
    ]
)
@mark.parametrize("command", SWOT)
@mark.usefixtures("data", "recorded")
def test_a_record_names_each_part_the_store_lacks_or_holds_in_other_bytes(
    changed : object,
    command : Command,
    problem : str | None
):
    """
    Asserts that a record compared with the store names nothing where the
    store holds every part as recorded, and otherwise names the part gone
    from the store or holding other bytes, in a failure line naming the
    fetch that seeds it again, then the command rerun, which records a part
    its source revised.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept(command, {subset: paths})

    if changed is not None:
        changed(paths[1])

    failures = kept.failures(command)

    assert kept.lacking(command) == ({} if problem is None else {paths[1]: problem})
    assert [(failure.problem, failure.remedy) for failure in failures] == (
        []
        if problem is None else
        [(problem, f"mise run data:fetch:swot, then mise run data:{command}")]
    )


@mark.parametrize(
    "revised",
    [
        param(lambda table: None, id="unrevised"),
        param(lambda table: midas(0.009), id="revised"),
        param(lambda table: table.path.unlink(), id="removed")
    ]
)
@mark.parametrize("command", GNSS)
@mark.usefixtures("data", "recorded")
def test_a_check_reads_the_rate_a_command_recorded_whatever_ngl_revises(
    command : Command,
    revised : object
):
    """
    Asserts that once a rebuild recorded the rate of the GNSS station each
    gauge reads, a check names nothing the store lacks and moves every pass
    once by that recorded rate, gauges sharing a position included, whether
    NGL's table holds it still, holds a revised rate, or is gone.
    """
    table = midas(0.001)
    kept  = Origins().kept(command, {}, table.measured(PipelineConfig(), gauges()))

    revised(table)
    moved = kept.gnss(command).to_reference(PipelineConfig(), gauges())

    assert kept.lacking(command) == {}
    assert moved.height == gauges().height
    assert moved["gnss_station"].unique().to_list() == ["ONLY"]
    assert moved["rate_up"].unique().to_list() == [0.001]


@mark.parametrize("up", [0.001, 0.0012, -0.0004])
@mark.parametrize("command", GNSS)
@mark.usefixtures("data", "recorded")
def test_a_rebuild_records_the_rate_ngl_revised_in_place_of_the_one_recorded(
    command : Command,
    up      : float
):
    """
    Asserts that a rebuild over a revised table records the station's
    revised rate beside every gauge reading it, in place of the rate a
    rebuild recorded before, leaving the other command's as it stands.
    """
    other  = next(each for each in GNSS if each != command)
    before = frozendict(ONLY=Velocity(gauges=("gone",), rate_up=0.005))
    kept   = Origins(velocities=frozendict({command: before, other: before})).kept(
        command,
        {},
        midas(up).measured(PipelineConfig(), gauges())
    )

    assert kept.velocities == {
        command : {
            "ONLY": Velocity(
                gauges  = tuple(sorted(Catalog.shipped().stations[KEY])),
                rate_up = up
            )
        },
        other   : before
    }


@mark.parametrize("command", GNSS)
@mark.usefixtures("data", "recorded")
def test_a_record_leaving_a_gauge_without_a_gnss_station_fails_naming_it(
    command: Command
):
    """
    Asserts that a record whose GNSS station rates name every gauge the
    catalog names but one fails on the record itself, naming that gauge and
    the rebuild that records its station.
    """
    keys = sorted(Catalog.shipped().stations[KEY])
    kept = Origins(
        velocities = frozendict(
            {command: frozendict(ONLY=Velocity(gauges=tuple(keys[1:]), rate_up=0.001))}
        )
    )

    assert kept.failures(command) == [
        Failure(
            item    = relative(Origins.destination()),
            link    = documented(f"reproduce/commands#tidemark-{command}"),
            problem = f"records no GNSS station for {keys[0]}",
            remedy  = f"mise run data:{command}"
        )
    ]


@mark.usefixtures("data", "recorded")
def test_a_record_names_what_every_command_lacks_where_none_is_named():
    """
    Asserts that a record asked for the failures of no command in particular
    names the parts every command recorded that the store lacks.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = (
        Origins().kept("schedule", {subset: paths[:1]})
                 .kept("measure", {subset: paths[1:]})
    )
    paths[0].unlink()
    paths[1].unlink()

    assert sorted(failure.problem for failure in kept.failures()) == [
        "is missing", "is missing"
    ]
    assert len(kept.failures("measure")) == 1


@mark.usefixtures("data", "recorded")
def test_a_record_of_the_catalog_files_its_answers_below_the_gauges():
    """
    Asserts that the answers the catalog recorded file under their directory
    below `data/gauges/`, read back as no SWOT part but as many responses
    as the record names beside its index, and that one gone from the store
    names the rebuild alone, whereas a fetch's restored check names no such
    thing.
    """
    responses = Responses()
    Store.prepare(responses.directory, responses)
    taped(
        responses.directory,
        ("https://data.neracoos.org/a", b"a"),
        ("https://data.neracoos.org/b", b"b")
    )
    kept = Origins().kept("catalog", {responses: responses.files})

    assert list(kept.catalog) == ["catalog"]
    assert (
        kept.parts("catalog"),
        kept.responses("catalog"),
        kept.responses("schedule")
    ) == (
        {},
        2, 0
    )

    (responses.directory / Tape.index).unlink()
    (failure,) = kept.failures("catalog")

    assert (failure.remedy, kept.failures("measure", "schedule")) == (
        "mise run data:catalog",
        []
    )


@mark.usefixtures("data", "recorded")
def test_a_record_of_the_comparison_files_its_parts_and_series_below_the_data():
    """
    Asserts that what the comparison recorded files the SWOT parts and
    the gauge's series under their directories below `data/` itself, reads
    back the parts alone under their directories below `data/swot/` and no
    service answer, and that readings gone from the store name the fetch of
    the gauges before the rebuild, whereas a part gone names the SWOT fetch.
    """
    subset, paths = parts(("a.nc",))
    series        = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    (ranged,) = series.ranges.files
    kept      = Origins().kept("compare", {subset: paths, series: [ranged]})

    assert list(kept.compare) == ["swot/l2/expert", "gauges/Hohonu_tide_Bath_ME"]
    assert (list(kept.parts("compare")), kept.responses("compare")) == (
        ["l2/expert"],
        0
    )

    ranged.unlink()
    paths[0].unlink()

    assert sorted(failure.remedy for failure in kept.failures("compare")) == [
        "mise run data:fetch:gauges, then mise run data:compare",
        "mise run data:fetch:swot, then mise run data:compare"
    ]


EARLY = Range(end=utc(2025, 6, 1, 1), start=utc(2025, 6, 1))
"""
The range a fetch answered with before the comparison recorded the
readings of Bath, its newest at 00:06 on 2025-06-01.
"""

LATER = Range(end=utc(2025, 6, 1, 2), start=utc(2025, 6, 1))
"""
The range a later fetch answers with in place of `EARLY`, as a fetch of
a NOAA station's month still running replaces the one before it.
"""


@mark.parametrize(
    "covered, readings, problem, joined",
    [
        param(
            Range(end=utc(2025, 6, 1, 2), start=EARLY.end),
            erddap_readings([0.4], [66]),
            None,
            False,
            id = "added-as-a-range-of-its-own"
        ),
        param(
            Range(end=utc(2025, 6, 1, 2), start=EARLY.end),
            erddap_readings([0.4], [66]),
            None,
            True,
            id = "joined"
        ),
        param(
            LATER,
            erddap_readings([0.2, 0.3, 0.4], [0, 6, 66]),
            None,
            False,
            id = "added-in-a-range-replacing-the-recorded"
        ),
        param(
            LATER,
            erddap_readings([0.2, 0.35, 0.4], [0, 6, 66]),
            "holds 2 readings up to 2025-06-01 00:06:00 UTC differing in navd88_meters",
            False,
            id = "revised"
        ),
        param(
            LATER,
            erddap_readings([0.2, 0.4], [0, 66]),
            "holds 1 readings up to 2025-06-01 00:06:00 UTC where 2 were recorded",
            False,
            id = "removed"
        ),
        param(
            LATER,
            erddap_readings([0.2, 0.25, 0.3, 0.4], [0, 3, 6, 66]),
            "holds 3 readings up to 2025-06-01 00:06:00 UTC where 2 were recorded",
            False,
            id = "added-before-the-newest-recorded"
        )
    ]
)
@mark.usefixtures("data", "recorded")
def test_a_record_holds_a_series_whose_later_fetch_only_adds_readings_after_it(
    covered  : Range,
    joined   : bool,
    problem  : str | None,
    readings : DataFrame
):
    """
    Asserts that the readings a comparison recorded of a gauge's series
    still read as recorded once a later fetch adds readings after the newest
    of them, whether it writes them as a range of its own or replaces the
    recorded range with one holding them too, and that a reading revised,
    removed, or added among those recorded names the gauge's directory
    beside the fetch of the gauges and the rebuild, with how many readings
    each holds where the counts differ and each column that differs where
    they match, and that joining the ranges into one file leaves the
    readings as recorded.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    kept = Origins().kept("compare", {series: series.ranges.files})

    saved(series, covered=covered, readings=readings)

    if joined:
        series.ranges.join(LATER, ErddapRequest.recorded(series.directory))
    else:
        series.ranges.discard()

    assert [
        (failure.item, failure.problem, failure.remedy)
        for failure in kept.failures("compare")
    ] == ([] if problem is None else [
        (
            relative(series.directory),
            problem, "mise run data:fetch:gauges, then mise run data:compare"
        )
    ])


@mark.parametrize(
    "rollup, held",
    [param(1, True, id="spike-graded-good"), param(4, False, id="graded-fail")]
)
@mark.usefixtures("data", "recorded")
def test_a_record_holds_a_series_the_erddap_grades_again_unless_a_reading_fails(
    held   : bool,
    rollup : int
):
    """
    Asserts that a gauge's recorded readings, the newest not yet evaluated
    by the spike test, read as recorded once the ERDDAP grades it good, and
    that grading it a failure names the gauge's directory.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    flags  = {"navd88_meters_qartod_spike_test": [1, 2], "qartod_qc_rollup": [1, 2]}
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6], **flags))
    kept = Origins().kept("compare", {series: series.ranges.files})

    saved(
        series,
        covered  = EARLY,
        readings = erddap_readings(
            [0.2, 0.3],
            [0, 6],
            navd88_meters_qartod_spike_test = [1, 1],
            qartod_qc_rollup                = [1, rollup]
        )
    )

    assert list(kept.lacking("compare")) == ([] if held else [series.directory])


@mark.parametrize(
    "readings",
    [
        param(None, id="recorded-by-its-files"),
        param(Pinned(digest="0" * 64, through=utc(2025, 6, 1)), id="pinned")
    ]
)
@mark.usefixtures("data")
def test_a_record_builds_each_gauge_series_it_recorded_up_to_its_pin(
    readings: Pinned | None
):
    """
    Asserts that a comparison's record builds the series of each gauge it
    recorded, bounded at the newest reading it pinned, or read whole where
    it recorded the digests of the series' files in place of its readings.
    """
    recorded = Origins(
        compare = frozendict(
            {
                "gauges/Hohonu_tide_Bath_ME": Fingerprint(
                    digests  = frozendict({EARLY.name: "0" * 64}),
                    manifest = None,
                    readings = readings
                )
            }
        )
    )

    assert [
        (each.station, each.through) for each in recorded.series("compare")
    ] == [("Hohonu_tide_Bath_ME", readings and readings.through)]


LINE = Version(CURRENT)
"""
The version the package carries, read into its parts.
"""

SUCCESSOR = f"{LINE.major}.{LINE.minor + 1}"
"""
The title of the milestone of the next minor version after `CURRENT`.
"""

FOLLOWING = f"{SUCCESSOR}.0"
"""
The release the milestone `SUCCESSOR` titles ships, which `mise run bump`
moves the package to from `CURRENT`.
"""


UNNAMED = (
    "mise run bump, then mise run data:schedule, so the release the next open "
    "milestone names carries them"
)
"""
The remedy a rebuild names where no open milestone it can read ships a
release after `CURRENT`.
"""


@mark.parametrize(
    "check, published, named, carried, said",
    [
        param(False, (), None, False, None, id="rebuild-unpublished"),
        param(
            False,
            (CURRENT,),
            None,
            False,
            (
                f"would record release {CURRENT}, published",
                f"mise run bump, then mise run data:{{}}, so release {FOLLOWING} "
                "carries them"
            ),
            id = "rebuild-published"
        ),
        param(True, ("0.0.1",), CURRENT, False, None, id="check-unpublished"),
        param(True, ("0.0.1",), "0.0.1", True, None, id="check-carried"),
        param(
            True,
            ("0.0.1",),
            "0.0.1",
            False,
            (
                "records release 0.0.1, published",
                f"mise run data:{{}}, so release {CURRENT} carries them"
            ),
            id = "check-uncarried"
        ),
        param(True, (), None, False, None, id="check-unrecorded")
    ]
)
@mark.parametrize("command", SWOT)
@mark.usefixtures("data", "recorded")
def test_a_record_fails_on_a_published_release_its_parts_cannot_reach(
    carried     : bool,
    check       : bool,
    command     : Command,
    monkeypatch : MonkeyPatch,
    named       : str | None,
    published   : tuple[str, ...],
    released    : Releasing,
    said        : tuple[str, str] | None
):
    """
    Asserts that a rebuild fails where the release of the version the
    package carries has published, naming the release `mise run bump` moves
    it to, and that a check fails where the release `command` recorded has
    published and its tag records other parts, naming the version to record
    in its place, and that neither fails otherwise.
    """
    subset, paths = parts(("a.nc",))
    kept          = Origins().kept(command, {subset: paths}).model_copy(
        update = {"releases": frozendict({command: named} if named else {})}
    )
    monkeypatch.setattr(
        Origins,
        "tagged",
        classmethod(lambda cls, tag: kept if carried else cls())
    )
    released(opened=(SUCCESSOR,), skipped=published)
    line = kept.released(command, check=check)

    assert (
        None
        if line is None else
        (type(line), line.problem.startswith(said[0]), line.remedy)
    ) == (None if said is None else (Failure, True, said[1].format(command)))


@mark.parametrize(
    "opened, remedy",
    [
        param(
            (SUCCESSOR,),
            f"mise run bump, then mise run data:schedule, so release {FOLLOWING} "
            "carries them",
            id = "minor"
        ),
        param(
            (f"{LINE.major}.{LINE.minor}.{LINE.micro + 1}",),
            "mise run bump -- --patch, then mise run data:schedule, so release "
            f"{LINE.major}.{LINE.minor}.{LINE.micro + 1} carries them",
            id = "patch"
        ),
        param(
            (f"{LINE.major + 1}.0", CURRENT),
            f"mise run bump -- --major, then mise run data:schedule, so release "
            f"{LINE.major + 1}.0.0 carries them",
            id = "major-past-the-released"
        ),
        param(
            (f"{LINE.major + 1}.0", SUCCESSOR),
            f"mise run bump, then mise run data:schedule, so release {FOLLOWING} "
            "carries them",
            id = "lowest-later"
        ),
        param(
            (CURRENT,),
            UNNAMED,
            id = "none-later"
        ),
        param(
            None,
            UNNAMED,
            id = "unlisted"
        )
    ]
)
@mark.usefixtures("recorded")
def test_a_rebuild_names_the_release_the_next_open_milestone_ships(
    opened   : tuple[str, ...] | None,
    released : Releasing,
    remedy   : str
):
    """
    Asserts that a rebuild declining a published release names the release
    the open milestone of the lowest version after the package's ships,
    beside the `mise run bump` moving the package to it, and names that
    milestone alone where none open ships a later release or `gh` cannot
    list them.
    """
    released(opened=opened, skipped=(CURRENT,))
    line = Origins().released("schedule", check=False)

    assert (type(line), line and line.remedy) == (Failure, remedy)


@mark.parametrize("check", [False, True], ids=["rebuild", "check"])
@mark.usefixtures("recorded")
def test_a_record_notes_a_release_listing_gh_cannot_read(
    check    : bool,
    released : Releasing
):
    """
    Asserts that a rebuild and a check alike go on past a release listing
    `gh` refuses, with a notice naming the release and what `gh` answered,
    and that a check of a record naming no release reads no listing.
    """
    released(refused="HTTP 401: Bad credentials")
    kept = Origins(releases=frozendict({"schedule": CURRENT}))

    assert kept.released("schedule", check=check) == Notice(
        item   = f"release {CURRENT}",
        reason = "is taken as unpublished, since gh answered HTTP 401: Bad credentials"
    )
    assert Origins().released("schedule", check=True) is None


HELD = Origins(releases=frozendict({"schedule": "0.0.1"}))
"""
The record a tag holds where git reads one there.
"""


@mark.parametrize(
    "folder",
    [
        param("src/tidemark/swot", id="before the subpackages moved"),
        param("src/tidemark/sources/swot/manifests", id="after they moved")
    ]
)
@mark.parametrize(
    "written, held",
    [
        param(HELD.model_dump_json().encode(), HELD, id="held"),
        param(b'{"gone": {}}', Origins(), id="reshaped")
    ]
)
@mark.usefixtures("data")
def test_a_tag_reads_as_the_record_its_commit_holds(
    folder  : str,
    held    : Origins,
    written : bytes
):
    """
    Asserts that the record a tag names is read from the commit wherever
    that commit keeps it, and reads as an empty one where it holds another
    shape.
    """
    tagging(Store.repository(), {f"{folder}/parts.json": written}, "0.0.1")
    tagging(Store.repository(), {"src/tidemark/later.txt": b"later"}, "0.0.2")

    assert Origins.tagged("0.0.1") == held


@mark.parametrize(
    "tag",
    [param("0.0.1", id="older than the record"), param("9.9.9", id="unfetched")]
)
@mark.usefixtures("data")
def test_a_tag_holding_no_record_reads_as_an_empty_one(tag: str):
    """
    Asserts that a tag older than the record, and a tag the clone has not
    fetched, each read as an empty record.
    """
    tagging(Store.repository(), {"src/tidemark/swot/looks.parquet": b"table"}, "0.0.1")

    assert Origins.tagged(tag) == Origins()
