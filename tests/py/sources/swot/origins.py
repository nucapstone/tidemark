"""
Pins `Origins`, the record of the SWOT parts each shipped table was built
from, covering what a command records reading, the parts it names back, the
part the store lacks or holds in other bytes, the GNSS station rates a check
reads in place of NGL's table and the gauge they leave out, the failure
line naming each, the file the record is written to and read back from, the
digests the share of a check hashing the parts keeps, and what stops the
share computing the tables without them.
"""

from collections.abc import Callable
from common.midas    import line
from common.series   import pinned_through, saved, utc
from common.services import erddap_readings, taped
from hashlib         import sha256
from os              import utime
from pathlib         import Path
from polars          import DataFrame, lit
from pydantic_core   import from_json
from pytest          import MonkeyPatch, mark, param
from shutil          import rmtree
from typing          import get_args
from unittest.mock   import Mock

from tidemark.analysis.geodesy.motion  import MidasTable, Velocity
from tidemark.analysis.pipeline.config import PipelineConfig, Variant
from tidemark.site.identity.terminal   import Failure, documented, relative
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.ranges    import Range
from tidemark.sources.gauges.responses import Responses
from tidemark.sources.gauges.series    import ErddapRequest, ErddapSeries
from tidemark.sources.services.tapes   import Tape
from tidemark.sources.storage.releases import Pack
from tidemark.sources.storage.store    import Fingerprint, Pinned, Source, Store
from tidemark.sources.swot.origins     import Command, Digests, Origins
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Subset

pytestmark = [mark.reads("pyproject.toml"), mark.usefixtures("shelved")]

SWOT = tuple(command for command in get_args(Command.__value__) if command != "catalog")
"""
Each command reading SWOT parts, which `parts` writes the parts of.
"""

GNSS = ("compare", "measure")
"""
Each command taking the land's motion from NGL's table, which records the
GNSS station rates it read.
"""


class Mirrored(ErddapSeries):
    """
    A series reading a gauge's files exactly as `ErddapSeries` reads them,
    under a type of its own.
    """


def emptied(series: ErddapSeries):
    """
    Removes the file of every range `series` holds, leaving its directory.
    """
    for path in series.ranges.files:
        path.unlink()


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
    ) == ({"a.nc", "b.nc"}, set())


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


@mark.usefixtures("data")
def test_a_record_names_each_part_packed_other_than_recorded_under_its_command():
    """
    Asserts that `differing` fails closed on missing keys as well as
    mismatched digests, skipping missing keys only for packs explicitly
    named in `held`.
    """
    kept   = Fingerprint(digests={"a.nc": "aa", "b.nc": "bb"}, manifest=None)
    record = Origins(
        compare = {"swot/l2/expert": kept},
        measure = {
            "swot/l2/expert"     : Fingerprint(digests={"c.nc": "cc"}, manifest=None),
            "swot/l3/unsmoothed" : Fingerprint(digests={"d.nc": "dd"}, manifest=None)
        },
        schedule = {"l2/expert": kept}
    )

    assert record.differing(
        {"swot/l2/expert/a.nc": "aa", "swot/l2/expert/b.nc": "b2"}
    ) == {
        "compare"  : ["swot/l2/expert/b.nc"],
        "measure"  : ["swot/l2/expert/c.nc", "swot/l3/unsmoothed/d.nc"],
        "schedule" : ["swot/l2/expert/b.nc"]
    }
    assert record.differing(
        {"swot/l2/expert/a.nc": "aa", "swot/l2/expert/b.nc": "b2"},
        held = (Pack.SWOT_L3_UNSMOOTHED,)
    ) == {
        "compare"  : ["swot/l2/expert/b.nc"],
        "measure"  : ["swot/l2/expert/c.nc"],
        "schedule" : ["swot/l2/expert/b.nc"]
    }
    assert record.differing(
        {"swot/l3/unsmoothed/d.nc": "dd"},
        held = (Pack.SWOT_EXPERT,)
    ) == {}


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


@mark.parametrize("command", SWOT)
@mark.usefixtures("data", "recorded")
def test_a_check_of_a_folder_settled_since_its_record_hashes_no_part(
    command     : Command,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that comparing a record with a store whose parts stat as they
    did when the record was kept reads each part's digest from its stamp,
    hashing no part again.
    """
    subset, paths = parts(("a.nc", "b.nc"))

    for path in paths:
        utime(path, ns=(0, 10**18))

    kept   = Origins().kept(command, {subset: paths})
    hashed = []
    monkeypatch.setattr(
        Fingerprint,
        "digest",
        staticmethod(lambda path: hashed.append(path) or "")
    )

    assert (kept.lacking(command), hashed) == ({}, [])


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
    once by that recorded rate, gauges sharing a position included, beside
    the rate's recorded uncertainty, whether NGL's table holds it still,
    holds a revised rate, or is gone.
    """
    table = midas(0.001)
    kept  = Origins().kept(command, {}, table.measured(PipelineConfig(), gauges()))

    revised(table)
    moved = kept.gnss(command).to_reference(PipelineConfig(), gauges())

    assert kept.lacking(command) == {}
    assert moved.height == gauges().height
    assert moved["gnss_station"].unique().to_list() == ["ONLY"]
    assert moved["rate_up"].unique().to_list() == [0.001]
    assert moved["rate_up_sigma"].unique().to_list() == [0.0004]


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
                gauges        = tuple(sorted(Catalog.shipped().stations[KEY])),
                rate_up       = up,
                rate_up_sigma = 0.0004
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
    ) == ({}, 2, 0)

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


@mark.parametrize(
    "changed, problem",
    [
        param(lambda path: None, None, id="intact"),
        param(lambda path: path.unlink(), "is missing", id="missing"),
        param(
            lambda path: path.write_bytes(b"other"),
            "differs from the part recorded",
            id = "changed"
        )
    ]
)
@mark.parametrize("command", GNSS)
@mark.usefixtures("data", "recorded")
def test_hashing_the_parts_alone_names_what_a_check_does_and_keeps_each_digest(
    changed : Callable[[Path], object],
    command : Command,
    problem : str | None
):
    """
    Asserts that hashing the parts a command recorded writes the failure
    lines a check writes for them, leaving the gauges it recorded unread,
    and keeps the digest of every part the store holds under its directory.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept(command, {subset: paths})
    changed(paths[1])
    expected = kept.failures(command)
    gauged   = kept.model_copy(
        update = {
            command: getattr(kept, command) | {
                "gauges/Hohonu_tide_Bath_ME": Fingerprint(
                    digests  = frozendict(),
                    manifest = None,
                    readings = pinned_through(2025, 6, 1)
                )
            }
        }
    )

    assert gauged.hashed(command) == expected
    assert Digests.path() == Store().directory(Source.SWOT) / "digests.json"
    assert [failure.problem for failure in expected] == ([problem] if problem else [])
    assert Digests.read().root == {
        "swot/l2/expert": {
            path.name: Fingerprint.digest(path) for path in paths if path.is_file()
        }
    }


@mark.usefixtures("data", "recorded")
def test_hashing_the_parts_again_replaces_the_digests_of_the_parts_recorded_alone():
    """
    Asserts that hashing a command's parts again drops the digest of each
    part gone since, keeps the digest of a part it did not record and of
    each part in another directory, and takes the place of a file that does
    not read as digests.
    """
    subset, paths = parts(("a.nc", "b.nc", "c.nc"))
    digests       = {path.name: Fingerprint.digest(path) for path in paths}
    kept          = Origins().kept("measure", {subset: paths[:2]})
    Digests(
        {
            "swot/l2/expert"     : {"b.nc": "0" * 64, "c.nc": digests["c.nc"]},
            "swot/l3/unsmoothed" : {"d.nc": "1" * 64}
        }
    ).write()
    paths[1].unlink()
    kept.hashed("measure")

    assert Digests.read().root == {
        "swot/l2/expert"     : {name: digests[name] for name in ("a.nc", "c.nc")},
        "swot/l3/unsmoothed" : {"d.nc": "1" * 64}
    }

    Digests.path().write_text("[", encoding="utf-8")
    kept.hashed("measure")

    assert Digests.read().root == {"swot/l2/expert": {"a.nc": digests["a.nc"]}}


@mark.usefixtures("recorded")
def test_hashing_the_parts_of_an_empty_store_names_each_and_keeps_no_digest(
    data: Store
):
    """
    Asserts that hashing a command's parts where `data/swot/` is missing
    writes a failure line for each and records that none was hashed.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept("measure", {subset: paths})
    rmtree(data.directory(Source.SWOT))

    assert [failure.item for failure in kept.hashed("measure")] == [
        relative(path) for path in paths
    ]
    assert Digests.read().root == {"swot/l2/expert": {}}


@mark.usefixtures("data")
def test_hashing_the_parts_of_a_record_naming_none_leaves_every_digest_kept():
    """
    Asserts that hashing the parts of a command that recorded none reports
    nothing and keeps the digests hashed before.
    """
    kept = Digests({"swot/l2/expert": {"a.nc": "0" * 64}})
    kept.write()

    assert Origins().hashed("measure") == []
    assert Digests.read() == kept


@mark.usefixtures("data", "recorded")
def test_staging_the_parts_brings_the_samples_up_to_date_and_hashes_each_part_held(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the share staging the parts brings the samples table up to
    date, then takes the digest of every part each fetch's directory holds
    in place of the ones kept there, dropping each part gone, and keeps the
    digests of every other directory.
    """
    staged   = []
    _, paths = parts(("a.nc", "b.nc"))
    Digests(
        {"swot/l2/expert": {"gone.nc": "0" * 64}, "swot/other": {"c.nc": "1" * 64}}
    ).write()
    monkeypatch.setattr(Samples, "update", lambda table, cores: staged.append(table))

    assert Digests.staged().root == {
        Digests.folder(fetch): {} for fetch in Samples.over().fetches
    } | {
        "swot/l2/expert" : {path.name: Fingerprint.digest(path) for path in paths},
        "swot/other"     : {"c.nc": "1" * 64}
    }
    assert staged == [Samples.over()]


@mark.usefixtures("data", "recorded")
def test_a_record_read_from_the_digests_reads_as_one_hashing_the_parts(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a command recording its parts from the digests the
    parts share kept records each by the SHA-256 of its bytes beside the
    directory's `manifest.json`, as hashing it records it, once the store no
    longer holds the parts, each part in the order of its name.
    """
    subset, paths = parts(("b.nc", "a.nc"))
    monkeypatch.setattr(Samples, "update", lambda table, cores: {})
    digests = Digests(
        {
            "swot/l2/expert": dict(
                reversed(Digests.staged().root["swot/l2/expert"].items())
            )
        }
    )

    for path in paths:
        path.unlink()

    assert digests.passes(subset) == sorted(paths)
    assert Origins().kept(
        "measure",
        {subset: digests.passes(subset)},
        digests = digests
    ).measure == {
        "swot/l2/expert": Fingerprint(
            digests = frozendict(
                {name: sha256(name.encode()).hexdigest() for name in ("a.nc", "b.nc")}
            ),
            manifest = '{"fetch": "expert"}\n'
        )
    }


@mark.usefixtures("data", "recorded")
def test_tables_rebuilt_from_the_digests_stop_on_each_part_or_sample_they_lack(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that rebuilding the tables from the digests stops on one line
    for each directory holding a part the digests do not name under its
    SHA-256 and one for the samples table lacking the samples of a part
    the digests name, each naming the parts share, and on neither where the
    digests name every part held and the table holds each one's samples.
    """
    asked         = []
    subset, paths = parts(("a.nc",))
    monkeypatch.setattr(Samples, "update", lambda table, cores: {})
    digests = Digests.staged()
    monkeypatch.setattr(
        Samples,
        "unstaged",
        lambda table, recorded: asked.append(recorded) or []
    )

    assert digests.stale("measure") == []
    assert asked == [
        {fetch: digests.root[Digests.folder(fetch)] for fetch in Samples.over().fetches}
    ]

    paths[0].write_bytes(b"other")
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: ["a.nc"])

    assert digests.stale("measure") == [
        Failure(
            item    = relative(item),
            link    = documented("reproduce/commands#tidemark-measure"),
            problem = problem,
            remedy  = "mise run data:measure -- --only parts"
        )
        for item, problem in (
            (subset.directory, "holds no digest of 1 of its parts"),
            (Samples.folder(), "lacks 1 of the digested parts")
        )
    ]


@mark.usefixtures("data", "recorded")
def test_tables_rebuilt_from_the_digests_stop_where_the_expert_parts_they_name_are_gone(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that rebuilding the tables from the digests stops on one line
    naming the fetch of the Expert passes where the store no longer holds
    a part of theirs the digests name, since the nadir tracks are read from
    those parts.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    monkeypatch.setattr(Samples, "update", lambda table, cores: {})
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    Digests.staged().write()
    paths[0].unlink()

    assert Digests.read().stale("measure") == [
        Failure(
            item    = relative(subset.directory),
            link    = documented("reproduce/commands#tidemark-fetch-swot"),
            problem = "lacks 1 of the digested parts",
            remedy  = "mise run data:fetch:swot"
        )
    ]


@mark.usefixtures("data", "recorded")
def test_tables_rebuilt_from_the_digests_stop_where_a_digested_fetch_lacks_its_manifest(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that rebuilding the tables from the digests stops on one line
    naming the `manifest.json` of each directory whose parts the digests
    name where the store no longer holds it, since `parts.json` records it
    beside the parts.
    """
    subset, _ = parts(("a.nc",))
    monkeypatch.setattr(Samples, "update", lambda table, cores: {})
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    Digests.staged().write()
    Store.manifest(subset.directory).unlink()

    assert Digests.read().stale("measure") == [
        Failure(
            item    = relative(Store.manifest(subset.directory)),
            link    = documented("reproduce/commands#tidemark-measure"),
            problem = "is missing, which parts.json records beside the parts",
            remedy  = "copy it from the store the parts share ran on"
        )
    ]


@mark.usefixtures("data", "recorded")
def test_tables_rebuilt_from_the_digests_stop_where_the_samples_hold_an_undigested_part(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that rebuilding the tables from the digests stops on one line
    naming the samples table and the parts share where the table holds the
    samples of a part the digests do not name, as a fetch after the parts
    share stages them.
    """
    parts(("a.nc",))
    monkeypatch.setattr(Samples, "update", lambda table, cores: {})
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    Digests.staged().write()
    Samples.folder().mkdir(parents=True)
    (Samples.folder() / "b.parquet").write_bytes(b"b")

    assert Digests.read().stale("measure") == [
        Failure(
            item    = relative(Samples.folder()),
            link    = documented("reproduce/commands#tidemark-measure"),
            problem = "holds samples no digest names for 1 of its parts",
            remedy  = "mise run data:measure -- --only parts"
        )
    ]


@mark.parametrize(
    "command, changed, problem, remedy",
    [
        param(
            "measure",
            lambda root: rmtree(root / "l2"),
            None,
            None,
            id = "measure-without-the-parts"
        ),
        param(
            "measure",
            lambda root: Digests(frozendict()).write(),
            "holds no digest of 2 of its recorded parts",
            "mise run data:measure -- --check --only parts",
            id = "measure-unhashed"
        ),
        param(
            "measure",
            lambda root: Digests(
                {
                    "swot/l2/expert": Digests.read().root["swot/l2/expert"] | {
                        "b.nc": "0" * 64
                    }
                }
            ).write(),
            "holds no digest of 1 of its recorded parts",
            "mise run data:measure -- --check --only parts",
            id = "measure-hashed-otherwise"
        ),
        param(
            "compare",
            lambda root: Digests(frozendict()).write(),
            None,
            None,
            id = "compare-hashing-its-own-passes"
        ),
        param(
            "compare",
            lambda root: (root / "l2/expert/b.nc").unlink(),
            "is missing",
            "mise run data:fetch:swot, then mise run data:compare",
            id = "compare-without-a-pass"
        ),
        param(
            "compare",
            lambda root: (root / "l2/expert/b.nc").write_bytes(b"other"),
            "differs from the part recorded",
            "mise run data:fetch:swot, then mise run data:compare",
            id = "compare-with-another-pass"
        )
    ]
)
@mark.usefixtures("recorded")
def test_tables_compute_apart_from_the_parts_only_where_each_was_hashed_as_recorded(
    changed     : Callable[[Path], object],
    command     : Command,
    data        : Store,
    monkeypatch : MonkeyPatch,
    problem     : str | None,
    remedy      : str | None
):
    """
    Asserts that nothing stops a command computing its tables where each
    part it recorded was hashed under the recorded SHA-256, whether or
    not the store holds it, or is an Expert pass `tidemark compare` hashes
    itself, and that a part hashed otherwise, or a pass gone or differing,
    stops it on one failure line.
    """
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept(command, {subset: paths})
    kept.hashed(command)
    changed(data.directory(Source.SWOT))

    assert [(failure.problem, failure.remedy) for failure in kept.unproven(
        command
    )] == ([(problem, remedy)] if problem else [])


@mark.parametrize(
    "command, folders",
    [
        param("compare", ["l2/unsmoothed"], id="compare"),
        param("measure", ["l2/expert", "l2/unsmoothed"], id="measure")
    ]
)
@mark.usefixtures("recorded")
def test_tables_stop_on_one_line_for_each_directory_whose_parts_were_not_hashed(
    command     : Command,
    data        : Store,
    folders     : list[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that each directory holding a recorded part no run hashed takes
    a line of its own, linked to the command's page, beside the directory of
    the Expert passes `tidemark compare` hashes itself, which takes none.
    """
    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    expert, paths = parts(("a.nc",))
    unsmoothed    = Subset.over(variant=Variant.UNSMOOTHED)
    unsmoothed.directory.mkdir(parents=True)
    part = unsmoothed.directory / "b.nc"
    part.write_bytes(b"b")
    kept = Origins().kept(command, {expert: paths, unsmoothed: [part]})

    assert kept.unproven(command) == [
        Failure(
            item    = relative(data.directory(Source.SWOT) / folder),
            link    = documented(f"reproduce/commands#tidemark-{command}"),
            problem = "holds no digest of 1 of its recorded parts",
            remedy  = f"mise run data:{command} -- --check --only parts"
        )
        for folder in folders
    ]


@mark.usefixtures("data", "recorded")
def test_tables_stop_on_the_gauges_the_samples_and_a_record_naming_no_part(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that computing the tables apart from the parts stops on a gauge
    whose readings the store lacks, on the samples table lacking the samples
    of the parts each fetch recorded, and on a record naming no SWOT part.
    """
    asked         = []
    subset, paths = parts(("a.nc", "b.nc"))
    series        = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    kept = Origins().kept("measure", {series: series.ranges.files, subset: paths})
    kept.hashed("measure")
    rmtree(series.directory)
    monkeypatch.setattr(
        Samples,
        "unstaged",
        lambda table, recorded: asked.append(recorded) or ["b.nc"]
    )

    assert [
        (failure.item, failure.problem, failure.remedy)
        for failure in kept.unproven("measure")
    ] == [
        (
            relative(series.directory),
            "is missing", "mise run data:fetch:gauges, then mise run data:measure"
        ),
        (
            relative(Samples.folder()),
            "lacks 1 of the recorded parts", "mise run data:fetch:swot"
        )
    ]
    assert asked == [{Samples.over().expert: kept.measure["swot/l2/expert"].digests}]

    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])

    assert Origins().unproven("measure") == [
        Failure(
            item    = relative(Origins.destination()),
            link    = documented("reproduce/commands#tidemark-measure"),
            problem = "records no SWOT part",
            remedy  = "mise run data:measure"
        )
    ]


@mark.usefixtures("data", "recorded")
def test_tables_read_the_samples_of_every_fetch_recorded(monkeypatch: MonkeyPatch):
    """
    Asserts that computing the tables apart from the parts checks the
    samples table for the recorded parts of every fetch it is read from.
    """
    asked = []
    read  = {fetch: [fetch.directory / "a.nc"] for fetch in Samples.over().fetches}

    for fetch, (path,) in read.items():
        fetch.directory.mkdir(parents=True)
        path.write_bytes(str(fetch.directory).encode())

    kept = Origins().kept("measure", read)
    kept.hashed("measure")
    monkeypatch.setattr(
        Samples,
        "unstaged",
        lambda table, recorded: asked.append(recorded) or []
    )

    assert kept.unproven("measure") == []
    assert asked == [
        {
            fetch: kept.measure[Origins.folder("measure", fetch)].digests
            for fetch in read
        }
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


def revised(series: ErddapSeries):
    """
    Saves the second of the readings `series` recorded as another level.
    """
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.4], [0, 6]))


@mark.parametrize(
    "changed, problems, reads",
    [
        param(lambda series: None, [], [False], id="unchanged"),
        param(
            revised,
            [
                "holds 2 readings up to 2025-06-01 00:06:00 UTC differing in "
                "navd88_meters"
            ],
            [False, True, True],
            id = "revised"
        ),
        param(
            emptied,
            [
                "holds no readings up to 2025-06-01 00:06:00 UTC, where readings "
                "were recorded"
            ],
            [False, True, True],
            id = "emptied"
        ),
        param(
            lambda series: rmtree(series.directory),
            ["is missing"],
            [False, True, True],
            id = "removed"
        )
    ]
)
@mark.usefixtures("data", "recorded")
def test_a_check_of_both_commands_pins_each_series_once(
    changed  : Callable[[ErddapSeries], None],
    pinnings : Mock,
    problems : list[str],
    reads    : list[bool]
):
    """
    Asserts that the checks of the comparison and the measures pin a gauge's
    readings once between them while its files read the same, hashing each
    column apart only for each check whose recorded readings differ, which
    names how they differ, a gauge holding none of them included.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    kept = Origins().kept("compare", {series: series.ranges.files}).kept(
        "measure",
        {series: series.ranges.files}
    )
    changed(series)
    pinnings.reset_mock()

    assert (
        {command: list(kept.lacking(command).values()) for command in GNSS},
        [call.kwargs.get("columns", True) for call in pinnings.call_args_list]
    ) == ({command: problems for command in GNSS}, reads)


@mark.usefixtures("data", "recorded")
def test_a_check_pins_a_series_again_once_its_files_change_after_an_earlier_check(
    pinnings: Mock
):
    """
    Asserts that a check run after the files of a gauge it already checked
    change pins the readings again, without the digest of each column,
    rather than reading the pin the earlier check kept.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    kept = Origins().kept("compare", {series: series.ranges.files})
    kept.lacking("compare")
    revised(series)
    pinnings.reset_mock()

    assert (
        list(kept.lacking("compare").values()),
        [call.kwargs.get("columns", True) for call in pinnings.call_args_list]
    ) == (
        [
            "holds 2 readings up to 2025-06-01 00:06:00 UTC differing in "
            "navd88_meters"
        ],
        [False, True]
    )


@mark.usefixtures("data", "recorded")
def test_a_check_of_both_commands_pins_each_instant_they_recorded_apart(pinnings: Mock):
    """
    Asserts that the checks of the comparison and the measures, recorded
    up to different readings of the same files, each pin the readings up
    to their own instant, without the digest of each column, and find them
    as recorded.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    kept = Origins().kept("compare", {series: series.ranges.files}).kept(
        "measure",
        {series.model_copy(update={"through": utc(2025, 6, 1)}): series.ranges.files}
    )
    pinnings.reset_mock()

    assert (
        {command: list(kept.lacking(command).values()) for command in GNSS},
        [call.kwargs.get("columns", True) for call in pinnings.call_args_list]
    ) == ({command: [] for command in GNSS}, [False, False])


@mark.usefixtures("data")
def test_series_of_two_types_over_the_same_files_each_keep_their_own_pin(
    pinnings: Mock
):
    """
    Asserts that two series of different types naming the same gauge, which
    read the same files, each take a pin of their own once and read it back
    after, rather than reading the pin the other kept.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series, covered=EARLY, readings=erddap_readings([0.2, 0.3], [0, 6]))
    mirrored = Mirrored(station=series.station)
    pinnings.reset_mock()
    pins = [each.checked for each in (series, mirrored, series, mirrored)]

    assert (pins, [call.kwargs for call in pinnings.call_args_list]) == (
        [pins[0]] * 4,
        [{"columns": False}] * 2
    )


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
        param(
            pinned_through(2025, 6, 1),
            id = "pinned"
        )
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

    assert [(each.station, each.through) for each in recorded.series("compare")] == [(
        "Hohonu_tide_Bath_ME",
        readings and readings.through
    )]


@mark.parametrize("command", ["compare", "measure"])
def test_the_shipped_record_files_each_fetch_under_the_manifest_it_writes(
    command: Command
):
    """
    Asserts that the record the package ships files the parts of each fetch
    the samples table reads under the manifest that fetch writes at the
    default settings, so a change to a reach or a variable fails until the
    parts are recorded again.
    """
    shipped = getattr(Origins.shipped(), command)
    fetches = Samples.over().fetches

    assert [
        from_json(shipped[Origins.folder(command, fetch)].manifest)
        for fetch in fetches
    ] == [from_json(fetch.manifest) for fetch in fetches]


def test_origins_owner_classifies_all_packs_including_numeric_coops_stations():
    """
    Asserts that `Origins._owner` classifies each pack prefix, including
    all-digit CO-OPS station directories such as `gauges/8419317/`, and
    returns `None` for unrecognized paths.
    """
    assert Origins._owner("swot/l2/expert/pass.nc") is Pack.SWOT_EXPERT
    assert Origins._owner("swot/l2/unsmoothed/pass.nc") is Pack.SWOT_UNSMOOTHED
    assert Origins._owner("swot/l3/unsmoothed/pass.nc") is Pack.SWOT_L3_UNSMOOTHED
    assert Origins._owner("gauges/catalog/answers.json") is Pack.CATALOG
    assert Origins._owner("gauges/predictions/8423898/2025.parquet") is (
        Pack.COOPS_PREDICTIONS
    )
    assert Origins._owner("coast/coastline.parquet") is Pack.COAST
    assert Origins._owner("geoid/us_noaa_g2018u0.tif") is Pack.GEOID
    assert Origins._owner("gnss/midas.IGS.txt") is Pack.GNSS
    assert Origins._owner("gauges/NWLON_8418150/2025.parquet") is Pack.COOPS
    assert Origins._owner("gauges/8419317/2022.parquet") is Pack.COOPS
    assert Origins._owner("gauges/USGS_tide_Gardiner_ME/2025.parquet") is Pack.USGS
    assert Origins._owner("gauges/Hohonu_tide_Bath_ME/2025.parquet") is Pack.ERDDAP
    assert Origins._owner("other/file.txt") is None
    assert Origins().parts("unknown") == {}


@mark.usefixtures("data", "recorded")
def test_origins_stopped_handles_every_share_mode(monkeypatch: MonkeyPatch):
    """
    Asserts that `Origins.stopped` dispatches `Share.PARTS`, `Share.TABLES`,
    and full checks cleanly and prints any failures on `shown`.
    """
    from io           import StringIO
    from rich.console import Console
    from tidemark.site.identity.terminal import Screen
    from tidemark.sources.swot.origins   import Share

    monkeypatch.setattr(Samples, "unstaged", lambda table, recorded: [])
    shown = Screen(console=Console(file=StringIO()), errors=Console(file=StringIO()))
    empty = Origins()

    assert empty.stopped("measure", shown, check=False, only=Share.PARTS) is False
    assert empty.stopped("measure", shown, check=True, only=Share.PARTS) is False
    assert empty.stopped("measure", shown, check=False, only=Share.TABLES) is False
    assert empty.stopped("measure", shown, check=True, only=Share.TABLES) is True
    assert empty.stopped("measure", shown, check=False, only=None) is False
    assert empty.stopped("measure", shown, check=True, only=None) is False
