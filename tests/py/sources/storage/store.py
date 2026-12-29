"""
Pins the `data/` layout and the manifest contract, covering where each
source's directory resolves from any working directory, when `prepare`
empties a fetched directory, which request values it refuses, what a
snapshot of a directory lists, which readings pin alike, and what `clean`
leaves in place.
"""

from collections.abc    import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime           import UTC, date, datetime
from functools          import cache
from hashlib            import sha256
from io                 import BytesIO
from math               import nan
from os                 import utime
from pathlib            import Path
from polars             import Categorical, DataFrame, Datetime, Float64, Int32, Int64, LazyFrame, List
from polars             import Series as Column, String, col, concat, read_parquet
from pydantic           import BaseModel, ValidationError
from pydantic_core      import from_json
from pytest             import Config, MonkeyPatch, TempPathFactory, mark, param, raises
from struct             import pack, unpack
from threading          import Barrier, Event
from types              import SimpleNamespace
from unittest.mock      import Mock

from tidemark.analysis.pipeline.config import Box, Span
from tidemark.sources.storage          import store
from tidemark.sources.storage.store    import Evidence, Fingerprint, Pinned, PinnedFiles, Replacement, Replacements
from tidemark.sources.storage.store    import Request, Snapshot, Source, Stamps, Store

# `MEAN_MAY` and `TALLY_JUNE` hold two replacements fetched a month apart, the later
# one revising an earlier range of the series.
MEAN_MAY = Replacement(
    evidence = Evidence.MEAN,
    fetched  = datetime(2025, 5, 2, tzinfo=UTC),
    revised  = "20250401T000000Z--20250501T000000Z"
)
TALLY_JUNE = Replacement(
    evidence = Evidence.TALLY,
    fetched  = datetime(2025, 6, 2, tzinfo=UTC),
    revised  = "20250301T000000Z--20250302T000000Z"
)


class Gauge(Request):
    """
    A request naming one station, the shape a gauge fetch sends.
    """

    station: str


class Listed(BaseModel, frozen=True):
    """
    A record naming every file its directory holds, the shape a fetch's
    record takes where a snapshot reads it.
    """

    directory: Path

    @property
    def files(self) -> list[Path]:
        """
        Lists every file the directory holds, in the order of their names.
        """
        return sorted(self.directory.iterdir())

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`.
        """
        return Fingerprint.read(self.directory, self.files)


class Loose(Request):
    """
    A request whose one field takes any value, so a value JSON has no type
    for reaches `prepare`.
    """

    variables: object


class Named(Request):
    """
    A request carrying a list of variable names.
    """

    variables: list[str]


class Series(Request):
    """
    A request naming a station and the days its series covers.
    """

    span    : Span
    station : str


class Swath(Request):
    """
    A request carrying a box and the dates it spans, the shape a SWOT fetch
    sends.
    """

    box   : Box
    start : date
    stop  : datetime


class Window(Request):
    """
    A request naming a station and the span it covers as a mapping.
    """

    station  : str
    temporal : dict[str, str]


@mark.parametrize("source", list(Source))
def test_directories_resolve_under_the_repository_data_root(
    pytestconfig : Config,
    source       : Source
):
    """
    Asserts that each source's directory sits under the repository's
    `data/`, named for the source, when a store takes the root it resolves
    for itself.
    """
    assert Store().directory(source) == pytestconfig.rootpath / "data" / source


@mark.parametrize("written", [True, False], ids=["manifest written", "no manifest"])
def test_a_fingerprint_hashes_every_file_but_the_manifest_it_reads_as_text(
    tmp_path : Path,
    written  : bool
):
    """
    Asserts that a fingerprint holds the SHA-256 of every file it is given
    but the directory's `manifest.json`, under the file's name, beside the
    text of that manifest, or none where no fetch has written one.
    """
    files = [tmp_path / name for name in ("a.nc", "b.nc")]

    if written:
        Store.prepare(tmp_path, Gauge(station="8418150"))
    for path in files:
        path.write_bytes(path.name.encode())

    assert Fingerprint.read(
        tmp_path,
        [*Store.records(tmp_path), *files]
    ) == Fingerprint(
        digests = {path.name: sha256(path.name.encode()).hexdigest() for path in files},
        manifest = Gauge(station="8418150").manifest if written else None
    )


def kept(path: Path):
    """
    Leaves the file at `path` as it stands.
    """


def replaced(path: Path):
    """
    Replaces the file at `path` through a rename with another holding other
    bytes of the same length, modified at the same instant.
    """
    beside = path.with_suffix(".partial")
    beside.write_bytes(path.read_bytes().upper())
    utime(beside, ns=(0, path.stat().st_mtime_ns))
    beside.replace(path)


def restored(path: Path):
    """
    Writes other bytes of the same length into the file at `path` in place
    and moves its modification time back to the one it held.
    """
    held = path.stat()
    path.write_bytes(path.read_bytes().upper())
    utime(path, ns=(held.st_atime_ns, held.st_mtime_ns))


def retimed(path: Path):
    """
    Moves the modification time of the file at `path` a second later.
    """
    utime(path, ns=(0, path.stat().st_mtime_ns + 10**9))


def rewritten(path: Path):
    """
    Writes other bytes of the same length into the file at `path`.
    """
    path.write_bytes(path.read_bytes().upper())


@mark.parametrize(
    "touched, hashed",
    [
        param(kept, [], id="unchanged"),
        param(rewritten, ["b.nc"], id="rewritten"),
        param(replaced, ["b.nc"], id="replaced"),
        param(restored, ["b.nc"], id="restored"),
        param(retimed, ["b.nc"], id="retimed")
    ]
)
@mark.usefixtures("data", "settled_files")
def test_a_fingerprint_hashes_only_the_files_changed_since_their_stamp(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    touched     : Callable[[Path], None],
    hashed      : list[str]
):
    """
    Asserts that a second read of a folder hashes only the files whose size,
    inode, modification time, or inode change time changed since the first
    read stamped them, reading the rest from their stamps.
    """
    files = [tmp_path / name for name in ("a.nc", "b.nc")]

    for path in files:
        path.write_bytes(path.name.encode())
        utime(path, ns=(0, 10**18))

    Fingerprint.read(tmp_path, files)
    if touched is restored:
        # Model a previous clock tick even on filesystems with coarse timestamps.
        stamps = Stamps.read(tmp_path)
        stamp  = stamps.root["b.nc"]
        older  = stamp.model_copy(update={"changed": stamp.changed - Stamps.settling})
        Stamps.path(tmp_path).write_text(
            Stamps(stamps.root | {"b.nc": older}).model_dump_json(),
            encoding = "utf-8"
        )
    touched(files[1])
    read   = []
    digest = Fingerprint.digest
    monkeypatch.setattr(
        Fingerprint,
        "digest",
        staticmethod(lambda path: read.append(path.name) or digest(path))
    )

    assert (Fingerprint.read(tmp_path, files).digests, read) == (
        {path.name: sha256(path.read_bytes()).hexdigest() for path in files},
        hashed
    )


@mark.usefixtures("data")
def test_a_fingerprint_detects_a_rewrite_with_a_restored_modification_time(
    tmp_path: Path
):
    """
    An old modification time alone cannot establish that a file has settled.
    A same-size rewrite can still share its inode change time.
    """
    path = tmp_path / "b.nc"
    path.write_bytes(b"b")
    utime(path, ns=(0, 10**18))
    Fingerprint.read(tmp_path, [path])
    assert Stamps.read(tmp_path) == Stamps(frozendict())

    restored(path)
    assert Fingerprint.read(tmp_path, [path]).digests == {
        path.name: sha256(b"B").hexdigest()
    }


@mark.usefixtures("data")
def test_a_fingerprint_leaves_a_file_modified_within_the_settling_time_unstamped(
    tmp_path: Path
):
    """
    Asserts that a file modified within `Stamps.settling` of a read carries
    no stamp, since a second change within the same tick of the clock would
    stat the same.
    """
    path = tmp_path / "a.nc"
    path.write_bytes(b"a")

    Fingerprint.read(tmp_path, [path])

    assert Stamps.read(tmp_path) == Stamps(frozendict())


@mark.usefixtures("data", "settled_files")
def test_a_fingerprint_drops_the_stamp_of_a_file_gone_from_its_directory(
    tmp_path: Path
):
    """
    Asserts that stamping a folder again keeps no stamp for a file that has
    left it, such as a gauge range renamed for a later end.
    """
    earlier, later = tmp_path / "a.parquet", tmp_path / "b.parquet"

    for path in (earlier, later):
        path.write_bytes(path.name.encode())

    Fingerprint.read(tmp_path, [earlier])
    earlier.replace(tmp_path / "a.junk")
    Fingerprint.read(tmp_path, [later])

    assert list(Stamps.read(tmp_path).root) == ["b.parquet"]


def stored(readings: DataFrame) -> DataFrame:
    """
    Writes `readings` to Parquet and reads them back.
    """
    buffer = BytesIO()
    readings.write_parquet(buffer)

    return read_parquet(buffer.getvalue())


@mark.parametrize("columns", [True, False], ids=["with-columns", "without-columns"])
def test_a_pin_hashes_the_bytes_every_polars_release_lays_out_alike(columns: bool):
    """
    Asserts that a pin's digests match SHA-256 over the bytes the pin
    lays out, built here through `struct` alone, so a digest depends on no
    release of Polars, with the column of lists sorting `["a", "z"]` ahead
    of `["a", None]`, which releases of Polars order apart, and that a pin
    taken without the digest of each column holds the same digest.
    """
    instants = [datetime(2025, 6, 1, hour, tzinfo=UTC) for hour in range(2)]
    readings = DataFrame(
        {
            "time"       : instants,
            "level"      : [0.2, None],
            "qualifiers" : [["a", None], ["a", "z"]],
            "station"    : ["ab", None]
        }
    )
    named = {
        "time"       : pack(
            "<B2q",
            0,
            *(int(at.timestamp()) * 10**9 for at in instants)
        ),
        "level"      : pack("<B2d", 0b01000000, 0.2, 0.0),
        "qualifiers" : pack("<B2QB4Q", 0, 2, 2, 0b01000000, 1, 0, 1, 1) + b"aaz",
        "station"    : pack("<B2Q", 0b01000000, 2, 0) + b"ab"
    }

    ranked = named | {
        "qualifiers": pack("<B2QB4Q", 0, 2, 2, 0b00010000, 1, 1, 1, 0) + b"aza"
    }

    def hashed(laid: dict[str, bytes], *names: str) -> str:
        """
        Hashes the columns `names` as a pin lays each out after its name,
        each as `laid` holds its bytes.
        """
        return sha256(
            b"".join(
                pack("<Q", len(name)) + name.encode() + laid[name] for name in names
            )
        ).hexdigest()

    assert Pinned.read(readings.lazy(), columns=columns) == Pinned(
        columns = frozendict(
            {name: hashed(ranked, name) for name in named if columns}
        ),
        digest  = hashed(named, *named),
        rows    = 2,
        through = instants[1]
    )


SHARED = DataFrame(
    {
        "failed"     : [False, False, None, False, False, False],
        "level"      : [0.3, 0.1, None, 0.3, 0.3, 0.2],
        "qualifiers" : [["a", None], [], ["a"], ["a", "z"], ["a", None, "b"], None],
        "time"       : [
            None if hour is None else datetime(2025, 6, 1, hour, tzinfo=UTC)
            for hour in (1, 0, 1, 1, 1, None)
        ]
    },
    schema_overrides = {"qualifiers": List(String), "time": Datetime("us", "UTC")}
)
"""
Six readings, four of them at one instant, three of those holding the same
flag and level and told apart by their lists alone, and one holding no
instant, which `test_readings_sharing_an_instant_pin_ordered_by_every_column`
pins.
"""


@mark.parametrize(
    "readings",
    [param(SHARED, id="as-read"), param(SHARED.reverse(), id="reordered")]
)
def test_readings_sharing_an_instant_pin_ordered_by_every_column(readings: DataFrame):
    """
    Asserts that readings sharing an instant pin in the order a sort on
    every column lays them out, each column ranked as `Pinned.ranked` ranks
    it and a null last, in whichever order they come.
    """
    canonical = SHARED.select(
        Pinned.canonical(dtype, col(name)).alias(name)
        for name, dtype in SHARED.schema.items()
    )
    named = sorted(canonical.columns, key=lambda name: (name != "time", name))

    assert Pinned.read(readings.lazy()).digest == Pinned.hashed(
        canonical.sort(
            [Pinned.ranked(canonical.schema[name], col(name)) for name in named],
            nulls_last = True
        ).select(named)
    )


def test_a_pin_lays_out_only_the_items_a_column_of_lists_holds():
    """
    Asserts that a column of lists lays out the items of each list, a null
    item among them, and no item for a null list or an empty one.
    """
    qualifiers = Column([["a", None], None, []], dtype=List(String))

    assert b"".join(bytes(part) for part in Pinned.encoded(qualifiers)) == (
        pack("<B3QB2Q", 0b01000000, 2, 0, 0, 0b01000000, 1, 0) + b"a"
    )


def test_a_pin_taken_without_its_columns_reads_the_same_as_the_one_recorded():
    """
    Asserts that a pin a record keeps, read back from the JSON it is written
    as, reads as the same readings as a pin taken without the digest of each
    column, which differs from it in those digests alone.
    """
    recorded = Pinned.model_validate_json(
        Pinned.read(READINGS.lazy()).model_dump_json()
    )
    checked = Pinned.read(READINGS.lazy(), columns=False)

    assert (recorded.same(checked), checked) == (
        True,
        recorded.model_copy(update={"columns": frozendict()})
    )


def test_a_rebuild_for_the_same_request_leaves_the_live_folder_alone(tmp_path: Path):
    """
    Asserts that a rebuild for the request the link's folder already records
    updates a separate copy until the rebuild succeeds.
    """
    link  = tmp_path / "samples"
    gauge = Gauge(station="8418150")

    with Store.rebuilding(link, gauge) as built:
        (built / "kept.parquet").write_bytes(b"kept")

    with Store.rebuilding(link, gauge) as again:
        assert again != built
        (again / "kept.parquet").write_bytes(b"changed")
        assert (link / "kept.parquet").read_bytes() == b"kept"


@mark.parametrize(
    "station",
    [param("8413320", id="the same request"), param("8418150", id="another request")]
)
def test_a_rebuild_never_links_the_folder_a_stopped_first_rebuild_left(
    tmp_path : Path,
    station  : str
):
    """
    Asserts that a rebuild finding no link beside the one folder a first
    rebuild stopped partway left writes no link to that folder, so a read
    through the link finds no table rather than a partial one.
    """
    link  = tmp_path / "samples"
    first = Gauge(station="8413320")

    with raises(KeyboardInterrupt), Store.rebuilding(link, first) as built:
        (built / "staged.parquet").write_bytes(b"staged")
        raise KeyboardInterrupt

    with Store.rebuilding(link, Gauge(station=station)):
        assert not link.exists(follow_symlinks=False)


@mark.parametrize(
    "step",
    [
        param("symlink_to", id="before its link"),
        param("publish", id="before its exchange")
    ]
)
def test_a_move_stopped_before_its_rename_leaves_the_folder_for_the_next_rebuild(
    monkeypatch : MonkeyPatch,
    step        : str,
    tmp_path    : Path
):
    """
    Asserts that a rebuild stopped while moving a folder out from under its
    link, before the folder is renamed, leaves the folder's files readable
    under its own name, and that the next rebuild moves it behind a link, so
    a read finds the old files until that rebuild ends.
    """
    link  = tmp_path / "samples"
    gauge = Gauge(station="8418150")
    Store.prepare(link, Gauge(station="8413320"))
    (link / "held.parquet").write_bytes(b"held")

    def stopped(*_: object):
        """
        Stops the move at `step`, as a kill does.
        """
        raise KeyboardInterrupt

    monkeypatch.setattr(store if step == "publish" else Path, step, stopped)

    with raises(KeyboardInterrupt), Store.rebuilding(link, gauge):
        pass

    monkeypatch.undo()

    assert (link / "held.parquet").read_bytes() == b"held"

    with Store.rebuilding(link, gauge):
        assert (link / "held.parquet").read_bytes() == b"held"

    assert not (link / "held.parquet").exists()


def test_a_rebuild_refusing_its_request_moves_nothing(tmp_path: Path):
    """
    Asserts that a rebuild whose request holds a value JSON has no type for
    raises before it moves the folder standing where its link belongs.
    """
    link = tmp_path / "samples"
    Store.prepare(link, Gauge(station="8418150"))

    with raises(TypeError), Store.rebuilding(link, Loose(variables={"time"})):
        pass

    assert link.is_dir(follow_symlinks=False)
    assert sorted(path.name for path in tmp_path.iterdir()) == ["samples"]


def test_a_rebuild_replaces_a_link_a_swap_stopped_before_its_rename_left(
    tmp_path: Path
):
    """
    Asserts that a rebuild finding the link a stopped swap wrote under its
    `.part` name writes its own there and renames it over the link.
    """
    link = tmp_path / "samples"
    link.with_suffix(Store.incomplete).symlink_to("elsewhere")

    with Store.rebuilding(link, Gauge(station="8418150")) as built:
        (built / "kept.parquet").write_bytes(b"kept")

    assert (link / "kept.parquet").read_bytes() == b"kept"
    assert sorted(path.name for path in tmp_path.iterdir()) == sorted(
        ["samples", built.name]
    )


@mark.parametrize(
    "written",
    [
        param('{\n  "station": "8418150"\n}\n', id="trailing newline"),
        param('{"station":"8418150"}', id="compact"),
        param('{\n    "station"   :   "8418150"\n}', id="spaced")
    ]
)
def test_prepare_keeps_files_under_a_manifest_recording_the_request_in_other_text(
    tmp_path : Path,
    written  : str
):
    """
    Asserts that `prepare` reads a manifest recording the same request in
    other text as matching it, keeping every file an earlier fetch wrote,
    and rewrites the manifest as the text it writes itself.
    """
    gauge = Gauge(station="8418150")
    Store.prepare(tmp_path, gauge)
    canonical = (tmp_path / "manifest.json").read_text(encoding="utf-8")
    (tmp_path / "manifest.json").write_text(written, encoding="utf-8")
    (tmp_path / "month.parquet").touch()

    assert Store.matches(tmp_path, gauge)

    Store.prepare(tmp_path, gauge)

    assert (tmp_path / "month.parquet").exists()
    assert (tmp_path / "manifest.json").read_text(encoding="utf-8") == canonical


def test_a_rebuild_restores_the_link_a_move_stopped_before_its_rename_left(
    tmp_path: Path
):
    """
    Asserts that a rebuild finding no link, beside the `.part` link a move
    stopped before its rename left, renames that link into place before it
    fills its own folder, so a read through the link finds the old files
    until the rebuild ends.
    """
    link = tmp_path / "samples"
    Store.prepare(link, Gauge(station="8413320"))
    (link / "held.parquet").write_bytes(b"held")
    moved = Store.generation(link, Store.manifest(link).read_text(encoding="utf-8"))
    link.with_suffix(Store.incomplete).symlink_to(moved.name)
    link.rename(moved)

    with Store.rebuilding(link, Gauge(station="8418150")):
        assert (link / "held.parquet").read_bytes() == b"held"

    assert not (link / "held.parquet").exists()


@mark.parametrize(
    "value",
    [
        param({"ssh_karin", "ssha_karin"}, id="set"),
        param(frozenset({"ssh_karin", "ssha_karin"}), id="frozenset"),
        param(object(), id="object")
    ]
)
def test_prepare_refuses_a_value_json_has_no_type_for(
    tmp_path : Path,
    value    : object
):
    """
    Asserts that `prepare` raises an error naming the field that holds a
    value JSON has no type for, leaving the files an earlier request wrote
    in place.
    """
    Store.prepare(tmp_path, Gauge(station="8418150"))
    (tmp_path / "pass.nc").touch()

    with raises(TypeError, match="dict item 'variables'"):
        Store.prepare(tmp_path, Loose(variables=value))

    assert (tmp_path / "pass.nc").exists()


def test_a_rebuild_stopped_partway_leaves_the_folder_it_replaces_whole(tmp_path: Path):
    """
    Asserts that a rebuild for another request stopped partway leaves the
    link pointing at the earlier folder, its files and its `manifest.json`
    as they were, while the next rebuild for that request finds the file the
    stopped one wrote and, once it ends, points the link at its own folder
    and removes the earlier one.
    """
    link   = tmp_path / "samples"
    second = Gauge(station="8413320")

    with Store.rebuilding(link, Gauge(station="8418150")) as built:
        (built / "kept.parquet").write_bytes(b"kept")

    held = {path.name: path.read_bytes() for path in link.iterdir()}

    with raises(KeyboardInterrupt), Store.rebuilding(link, second) as built:
        (built / "staged.parquet").write_bytes(b"staged")
        raise KeyboardInterrupt

    assert {path.name: path.read_bytes() for path in link.iterdir()} == held
    assert held.keys() == {"kept.parquet", "manifest.json"}

    with Store.rebuilding(link, second) as built:
        assert (built / "staged.parquet").read_bytes() == b"staged"

    assert link.readlink() == Path(Store.generation(link, second.manifest).name)
    assert Store.matches(link, second)
    assert sorted(path.name for path in tmp_path.iterdir()) == sorted(
        ["samples", built.name]
    )


def test_a_request_reads_back_the_manifest_prepare_wrote(tmp_path: Path):
    """
    Asserts that the request `prepare` recorded reads back equal to itself.
    """
    named = Named(variables=["navd88_meters", "time"])
    Store.prepare(tmp_path, named)

    assert Named.recorded(tmp_path) == named


def test_a_request_refuses_a_set_for_a_list_of_names():
    """
    Asserts that a request refuses a `set` for a field typed as a list,
    naming the field, rather than converting it into a list in the set's
    own order.
    """
    with raises(ValidationError, match="variables"):
        Named(variables={"ssh_karin", "ssha_karin"})


@mark.parametrize(
    "first, second",
    [
        param({"start": "2024-01-01"}, {"start": "2024-01-01"}, id="repeated"),
        param({"start": "2024-01-01"}, {"start": "2024-02-01"}, id="another value"),
        param({"start": "2024-01-01"}, {"stop": "2024-01-01"}, id="another key"),
        param(
            asked := {"start": "2024-01-01", "stop": "2024-02-01"},
            dict(reversed(asked.items())),
            id = "reordered"
        ),
        param({}, {}, id="both empty"),
        param({}, {"start": "2024-01-01"}, id="one empty"),
        param({"": "2024-01-01"}, {"": "2024-02-01"}, id="blank key"),
        param({"station": "Bar Harbor ⚓"}, {"station": "Bar Harbor ⚓"}, id="unicode"),
        param({"quoted": 'a"b\\c\n'}, {"quoted": 'a"b\\c'}, id="escaped")
    ]
)
def test_a_fetched_file_survives_only_a_repeated_request(
    first    : dict[str, str],
    second   : dict[str, str],
    tmp_path : Path
):
    """
    Asserts that a file written after one request survives `prepare` for a
    second request exactly when the two requests are equal, whatever order
    their keys were given in and whatever characters JSON escapes in them.
    """
    Store.prepare(tmp_path, Window(station="8418150", temporal=first))
    (tmp_path / "pass.nc").touch()
    Store.prepare(tmp_path, Window(station="8418150", temporal=second))

    assert (tmp_path / "pass.nc").exists() == (first == second)


@mark.parametrize(
    "written",
    [
        param(None, id="missing"),
        param("not json", id="unparsed"),
        param('{"variables": "navd88_meters"}', id="another request")
    ]
)
def test_a_request_reads_no_manifest_it_cannot_read(
    tmp_path : Path,
    written  : str | None
):
    """
    Asserts that a directory holding no `manifest.json`, or one that is not
    JSON or records a request of another shape, reads as holding no request,
    which `prepare` then treats as a different one.
    """
    if written is not None:
        (tmp_path / "manifest.json").write_text(written, encoding="utf-8")

    assert Named.recorded(tmp_path) is None
    assert not Store.matches(tmp_path, Named(variables=["navd88_meters"]))


@mark.parametrize(
    "held, added, recorded",
    [
        param([], [], [], id="nothing"),
        param([], [MEAN_MAY], [MEAN_MAY], id="first"),
        param(
            [TALLY_JUNE],
            [MEAN_MAY, TALLY_JUNE],
            [MEAN_MAY, TALLY_JUNE],
            id = "merged"
        ),
        param([MEAN_MAY], [], [MEAN_MAY], id="kept")
    ]
)
def test_replacements_add_each_one_once_in_the_order_fetched(
    added    : list[Replacement],
    held     : list[Replacement],
    recorded : list[Replacement],
    tmp_path : Path
):
    """
    Asserts that recording replacements adds each one the directory does not
    record yet, ordered by the instant each was fetched whatever order they
    arrive in, writes no file where nothing is added to a directory holding
    none, and that a directory holding no file reads as holding none.
    """
    Replacements.record(tmp_path, held)
    Replacements.record(tmp_path, added)

    assert (
        Replacements.read(tmp_path).root,
        Store.revisions(tmp_path).is_file()
    ) == (recorded, bool(recorded))


def test_a_request_refuses_a_span_of_instants():
    """
    Asserts that a request refuses a span whose ends are instants rather
    than days, whose name would otherwise carry the time of day into the
    directory it names.
    """
    with raises(ValidationError, match="Input should be a valid date"):
        Series(
            span = Span(
                datetime(2026, 1, 1, tzinfo=UTC),
                datetime(2026, 6, 30, tzinfo=UTC)
            ),
            station = "Hohonu_tide_Bath_ME"
        )


def test_a_snapshot_lists_the_files_it_fingerprinted_and_no_file_written_since(
    tmp_path: Path
):
    """
    Asserts that a snapshot holds the fingerprint its record read and
    lists each file that fingerprint holds a digest of, leaving out the
    `manifest.json` and the digested `revisions.json` that `Store.records`
    names. Only a narrowed snapshot accepts a file added later, and it still
    rejects a change to a file it lists.
    """
    Store.prepare(tmp_path, Gauge(station="8418150"))
    Replacements.record(tmp_path, [MEAN_MAY])
    (tmp_path / "a.nc").write_bytes(b"a")
    record   = Listed(directory=tmp_path)
    snapshot = Snapshot.of(record)
    (tmp_path / "b.nc").write_bytes(b"b")

    with raises(RuntimeError, match="changed"):
        snapshot.verify()
    narrowed = snapshot.model_copy(update={"narrowed": True})
    assert narrowed.paths == [tmp_path / "a.nc"]
    assert snapshot.fingerprint == Fingerprint.read(
        tmp_path,
        [*Store.records(tmp_path), tmp_path / "a.nc"]
    )
    assert snapshot.record is record

    (tmp_path / "a.nc").write_bytes(b"x")
    with raises(RuntimeError, match="changed"):
        narrowed.verify()


@mark.parametrize(
    "written, records",
    [
        param((), [], id="none"),
        param(("manifest.json",), ["manifest.json"], id="manifest"),
        param(
            ("revisions.json", "manifest.json", "part.nc"),
            ["manifest.json", "revisions.json"],
            id = "both"
        )
    ]
)
def test_the_records_of_a_directory_are_its_manifest_and_its_revisions(
    records  : list[str],
    tmp_path : Path,
    written  : tuple[str, ...]
):
    """
    Asserts that a directory's records are its `manifest.json` and then its
    `revisions.json`, each only where a fetch has written it, and never the
    files the fetch kept beside them.
    """
    for name in written:
        (tmp_path / name).touch()

    assert Store.records(tmp_path) == [tmp_path / name for name in records]


def test_a_write_stopped_partway_leaves_the_file_it_replaces_as_it_was(tmp_path: Path):
    """
    Asserts that a block writing a file under its temporary name that stops
    on an error renames nothing over the file, which keeps its bytes, and
    leaves no temporary file beside it.
    """
    held = tmp_path / "revisions.json"
    held.write_text("held", encoding="utf-8")

    with raises(OSError), Store.replacing(held) as partial:
        partial.write_text("half", encoding="utf-8")
        raise OSError("stopped")

    assert (held.read_text(encoding="utf-8"), list(tmp_path.iterdir())) == (
        "held",
        [held]
    )


def test_checks_pinning_series_at_once_read_the_code_taking_them_once(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that checks pinning several series at once from their own
    threads compute the fingerprint of the code taking the pins once between
    them, the second thread reaching it only after the first has cached it.
    """
    # Both threads pass `arrived` before either takes the lock, within 10 s
    # however late the pool starts the second, and a break fails the test.
    # The first thread computes only once the second has asked for the lock,
    # within 10 s, and a lock the second never asks for fails the test.
    arrived  = Barrier(2, timeout=10)
    asked    = Event()
    asks     = []
    computed = []
    located  = PinnedFiles.path
    lock     = PinnedFiles.lock

    class Watched:
        """
        Stands in for the lock, setting `asked` once a second thread asks
        for it and otherwise holding it as the lock does.
        """

        def __enter__(self) -> bool:
            """
            Counts the ask, then takes the lock.
            """
            asks.append(None)

            if len(asks) == 2:
                asked.set()

            return lock.__enter__()

        def __exit__(self, *error: object):
            """
            Releases the lock.
            """
            lock.__exit__(*error)

    def path(name: str) -> Path:
        arrived.wait()

        return located(name)

    def code() -> str:
        computed.append(asked.wait(10))

        return "0" * 16

    monkeypatch.setattr(PinnedFiles, "lock", Watched())
    monkeypatch.setattr(PinnedFiles, "code", staticmethod(cache(code)))
    monkeypatch.setattr(PinnedFiles, "path", staticmethod(path))
    files = Fingerprint(digests=frozendict(), manifest=None)

    with ThreadPoolExecutor() as pool:
        list(
            pool.map(
                lambda name: PinnedFiles.checked(files, name, READINGS.lazy()),
                ["bath", "portland"]
            )
        )

    assert computed == [True]


@mark.parametrize(
    ("marked", "system", "found"),
    [
        ({"synced": "com.apple.file-provider-domain-id"}, "darwin", "synced"),
        (
            {
                "synced"      : "com.apple.file-provider-domain-id",
                "synced/kept" : "com.apple.fileprovider.ignore#P"
            },
            "darwin", None
        ),
        ({}, "darwin", None),
        ({"synced": "com.apple.file-provider-domain-id"}, "linux", None)
    ],
    ids = ["synced", "left out of the sync", "no provider", "not macOS"]
)
def test_the_store_finds_the_folder_a_file_provider_syncs(
    found       : str | None,
    marked      : dict[str, str],
    monkeypatch : MonkeyPatch,
    system      : str,
    tmp_path    : Path
):
    """
    Asserts that the store names the nearest folder above its root carrying
    the attribute a file provider such as iCloud Drive sets, unless a nearer
    folder carries the attribute leaving it out of the sync, and that it
    reads no attribute on a system other than macOS.
    """
    root = tmp_path / "synced" / "kept" / "data"
    root.parent.mkdir(parents=True)

    def listed(argv: list[str], **given: object) -> SimpleNamespace:
        """
        Answers `xattr` with the attribute `marked` sets on the folder it
        names, and none on any other.
        """
        folder = Path(argv[-1]).relative_to(tmp_path, walk_up=True).as_posix()

        return SimpleNamespace(stdout=marked.get(folder, ""))

    monkeypatch.setattr(store, "platform", system)
    monkeypatch.setattr(store, "run", listed)

    assert Store(root=root).synced == (found and tmp_path / found)


READINGS = DataFrame(
    {
        "level" : [0.2, 0.3, None],
        "time"  : [datetime(2025, 6, 1, hour, tzinfo=UTC) for hour in range(3)]
    }
)
"""
Three readings an hour apart, the last holding no level, which every case
of `test_readings_pin_alike_wherever_they_hold_the_same_values` pins.
"""


@mark.parametrize(
    "readings, same",
    [
        param(READINGS.lazy(), True, id="as-read"),
        param(READINGS.reverse().lazy(), True, id="reordered"),
        param(
            concat([READINGS.tail(1), READINGS.head(2)], rechunk=False).lazy(),
            True,
            id = "split-across-files"
        ),
        param(
            READINGS.with_columns(level=READINGS["level"] + 0.001).lazy(),
            False,
            id = "revised"
        ),
        param(READINGS.head(2).lazy(), False, id="removed"),
        param(
            concat([READINGS, READINGS.head(1)]).lazy(),
            False,
            id = "repeated"
        )
    ]
)
def test_readings_pin_alike_wherever_they_hold_the_same_values(
    readings : LazyFrame,
    same     : bool
):
    """
    Asserts that two reads of the same readings pin alike whatever order and
    however many files they come in, and that a reading revised, removed, or
    repeated pins otherwise.
    """
    assert (Pinned.read(readings) == Pinned.read(READINGS.lazy())) is same


def test_clean_leaves_a_missing_data_folder_missing(data: Store):
    """
    Asserts that `clean` creates nothing where `data/` does not exist yet.
    """
    data.root.rmdir()
    data.clean(yes=True)

    assert not data.root.exists()


def test_clean_leaves_only_the_provided_files_and_the_runs(data: Store):
    """
    Asserts that `clean` removes fetched files and keeps stray files under
    `data/`, leaving `data/provided/` and `data/runs/` in place.
    """
    for name in [
        "gauges/NWLON_8418150/air/series.parquet",
        "gauges/NWLON_8418150/series.parquet",
        "provided/survey.csv",
        "runs/json_cache",
        "stray.txt",
        "swot/l2/expert/SWOT_L2_LR_SSH_Expert_pass.nc"
    ]:
        (data.root / name).parent.mkdir(exist_ok=True, parents=True)
        (data.root / name).touch()
    data.clean(yes=True)

    left = {path.relative_to(data.root).as_posix() for path in data.root.rglob("*")}

    assert left == {
        "provided", "provided/survey.csv", "runs", "runs/json_cache", "stray.txt"
    }


@mark.parametrize(
    "folder",
    [
        "gauges/NWLON_8418150", "gauges/NWLON_8418150/air",
        "gauges/USGS_tide_Gardiner_ME"
    ]
)
@mark.parametrize(
    "fraction, removed",
    [
        param("", True, id="no fraction"),
        param(".5", False, id="one digit"),
        param(".500", False, id="three digits"),
        param(".50000", False, id="five digits"),
        param(".500000", True, id="six digits")
    ]
)
def test_clean_removes_a_range_file_only_under_a_name_a_fetch_writes(
    data     : Store,
    folder   : str,
    fraction : str,
    removed  : bool
):
    """
    Asserts that `clean` removes a gauge's range file only where its first
    instant carries no fraction of a second or six digits of one, as a fetch
    writes it, and keeps a file whose instant carries one to five digits,
    which no fetch writes.
    """
    path = data.root / folder / f"20250101T000000{fraction}Z--20250201T000000Z.parquet"
    path.parent.mkdir(parents=True)
    path.touch()
    data.clean(yes=True)

    assert path.exists() is not removed


VARIED = DataFrame(
    {
        "failed"     : [False, None, True],
        "flag"       : [1, None, 4],
        "level"      : [0.2, -0.0, None],
        "qualifiers" : [["A", "e"], None, []],
        "spread"     : [[nan, -0.0], None, []],
        "station"    : ["a", None, ""],
        "time"       : [datetime(2025, 6, 1, hour, tzinfo=UTC) for hour in range(3)]
    },
    schema_overrides = {
        "flag"       : Int32,
        "qualifiers" : List(String),
        "spread"     : List(Float64)
    }
)
"""
Three readings of every kind of column a series holds, beside a list of
numbers holding a NaN and `-0.0`, each holding one null and the third an
empty string and empty lists, which every case of
`test_readings_of_any_column_pin_alike_wherever_they_hold_the_same_values`
pins against.
"""


@mark.parametrize(
    "readings, same",
    [
        param(VARIED.reverse(), True, id="reordered"),
        param(stored(VARIED), True, id="stored"),
        param(
            VARIED.with_columns(level=Column([0.2, 0.0, None])).reverse(),
            True,
            id = "unsigned-zero-reordered"
        ),
        param(
            VARIED.with_columns(
                spread = Column(
                    [[unpack("<d", pack("<Q", 0x7FF8000000000001))[0], -0.0], None, []],
                    dtype = List(Float64)
                )
            ),
            True,
            id = "nan-payload"
        ),
        param(
            VARIED.with_columns(
                spread = Column([[nan, 0.0], None, []], dtype=List(Float64))
            ),
            True,
            id = "unsigned-zero-listed"
        ),
        param(
            VARIED.with_columns(
                flag = col("flag").cast(Int64),
                time = col("time").dt.cast_time_unit("ms")
            ),
            True,
            id = "widened"
        ),
        param(
            VARIED.with_columns(station=col("station").cast(Categorical)),
            True,
            id = "categorical"
        ),
        param(
            VARIED.with_columns(station=Column(["a", "", ""])),
            False,
            id = "null-string-emptied"
        ),
        param(
            VARIED.with_columns(
                qualifiers = Column([["Ae"], None, []], dtype=List(String))
            ),
            False,
            id = "strings-joined"
        ),
        param(
            VARIED.with_columns(
                qualifiers = Column([["A", "e"], [], []], dtype=List(String))
            ),
            False,
            id = "null-list-emptied"
        ),
        param(
            VARIED.with_columns(failed=Column([False, False, True])),
            False,
            id = "null-flag-filled"
        )
    ]
)
def test_readings_of_any_column_pin_alike_wherever_they_hold_the_same_values(
    readings : DataFrame,
    same     : bool
):
    """
    Asserts that readings pin alike in any row order, through a Parquet
    round trip, with `-0.0` written as `0.0` and any NaN as the one NaN, in
    a column or a list, at any integer width or time unit, and with strings
    held as categories, and that a null turned empty or strings joined
    across a list pin otherwise.
    """
    assert (Pinned.read(readings.lazy()) == Pinned.read(VARIED.lazy())) is same


def test_clean_unlinks_a_linked_directory(
    data             : Store,
    tmp_path_factory : TempPathFactory
):
    """
    Asserts that `clean` removes a symlinked source directory as a link,
    leaving the files it points to in place.
    """
    external = tmp_path_factory.mktemp("external")
    (external / "pass.nc").touch()
    data.directory(Source.SWOT).symlink_to(external)
    data.clean(yes=True)

    assert list(data.root.iterdir()) == []
    assert (external / "pass.nc").exists()


@mark.parametrize(
    "now, words",
    [
        param(
            None,
            "holds no readings up to {}, where readings were recorded",
            id = "none"
        ),
        param(
            READINGS.head(2),
            "holds 2 readings up to {} where 3 were recorded",
            id = "removed"
        ),
        param(
            READINGS.with_columns(level=READINGS["level"] + 0.001),
            "holds 3 readings up to {} differing in level",
            id = "revised"
        ),
        param(
            READINGS.with_columns(level=READINGS["level"].reverse()),
            "holds 3 readings up to {} other than the ones recorded",
            id = "reordered-within-a-column"
        )
    ]
)
def test_a_pin_names_how_the_readings_now_differ(now: DataFrame | None, words: str):
    """
    Asserts that a pin read against the readings a series holds now names
    how many each holds where the counts differ, each column whose values
    differ otherwise, and the readings alone where every column holds the
    same values in other rows, while the two never read as the same.
    """
    recorded = Pinned.read(READINGS.lazy())
    pinned   = now if now is None else Pinned.read(now.lazy())

    assert recorded is not None
    assert (recorded.against(pinned), recorded.same(pinned)) == (
        words.format("2025-06-01 02:00:00 UTC"),
        False
    )


def test_prepare_empties_a_directory_without_a_manifest(tmp_path: Path):
    """
    Asserts that `prepare` removes the files in a directory no manifest
    describes before writing its own.
    """
    (tmp_path / "stray.nc").touch()
    Store.prepare(tmp_path, Gauge(station="8418150"))

    assert list(tmp_path.iterdir()) == [tmp_path / "manifest.json"]


def test_prepare_keeps_files_for_a_reordered_request(tmp_path: Path):
    """
    Asserts that `prepare` treats a request whose mapping holds its keys in
    another order as the same request, keeping the files an earlier fetch
    wrote.
    """
    temporal = {"start": "2024-01-01", "stop": "2024-02-01"}
    Store.prepare(tmp_path, Window(station="8418150", temporal=temporal))
    (tmp_path / "pass.nc").touch()
    Store.prepare(
        tmp_path,
        Window(station="8418150", temporal=dict(reversed(temporal.items())))
    )

    assert (tmp_path / "pass.nc").exists()


def test_prepare_writes_a_span_as_its_two_days(tmp_path: Path):
    """
    Asserts that `prepare` writes a span as its first and last day, into the
    directory it prepares.
    """
    directory = tmp_path / "series"

    Store.prepare(
        directory,
        Series(
            span    = Span(date(2026, 1, 1), date(2026, 6, 30)),
            station = "Hohonu_tide_Bath_ME"
        )
    )

    assert from_json((directory / "manifest.json").read_text(encoding="utf-8")) == {
        "station" : "Hohonu_tide_Bath_ME",
        "span"    : ["2026-01-01", "2026-06-30"]
    }


@mark.parametrize(
    ("recorded", "kept"),
    [
        param(Gauge(station="8418150"), True, id="same request"),
        param(Gauge(station="8413320"), False, id="other request"),
        param(None, False, id="no manifest")
    ]
)
def test_a_rebuild_moves_a_folder_in_place_of_the_link_behind_one(
    kept     : bool,
    recorded : Gauge | None,
    tmp_path : Path
):
    """
    Asserts that a rebuild finding a folder where its link belongs moves
    that folder aside behind a link, so a read through the link finds its
    files until the rebuild ends, and keeps its files where its manifest
    records the same request.
    """
    link  = tmp_path / "samples"
    gauge = Gauge(station="8418150")

    if recorded is None:
        link.mkdir()
    else:
        Store.prepare(link, recorded)
    (link / "held.parquet").write_bytes(b"held")

    with Store.rebuilding(link, gauge):
        assert link.is_symlink()
        assert (link / "held.parquet").read_bytes() == b"held"

    assert (link / "held.parquet").exists() is kept
    assert Store.matches(link, gauge)


def test_prepare_writes_the_request_as_the_manifest(tmp_path: Path):
    """
    Asserts that `prepare` creates the directory with its parents and writes
    the request's fields as JSON, a tuple as a list and a date or a datetime
    as its `str`.
    """
    directory = tmp_path / "swot" / "l2" / "expert"
    Store.prepare(
        directory,
        Swath(
            box   = Box(-71.2, 43.0, -66.8, 45.2),
            start = date(2024, 1, 1),
            stop  = datetime(2024, 2, 1, tzinfo=UTC)
        )
    )

    assert from_json((directory / "manifest.json").read_text(encoding="utf-8")) == {
        "start" : "2024-01-01",
        "stop"  : "2024-02-01 00:00:00+00:00",
        "box"   : [-71.2, 43.0, -66.8, 45.2]
    }


def test_readings_pin_through_the_newest_and_none_pins_nothing():
    """
    Asserts that a pin runs through the instant of the newest reading, and
    that a series holding none pins nothing.
    """
    pinned = Pinned.read(READINGS.lazy())

    assert (pinned and pinned.through, Pinned.read(READINGS.clear().lazy())) == (
        datetime(2025, 6, 1, 2, tzinfo=UTC),
        None
    )


def test_replacements_leave_a_file_recording_each_one_as_it_stands(tmp_path: Path):
    """
    Asserts that recording replacements the file already holds rewrites
    nothing, so the file keeps the bytes it was written with.
    """
    Replacements.record(tmp_path, [MEAN_MAY, TALLY_JUNE])
    written = Store.revisions(tmp_path).read_bytes()
    Store.revisions(tmp_path).write_bytes(written + b"\n")
    Replacements.record(tmp_path, [TALLY_JUNE])

    assert Store.revisions(tmp_path).read_bytes() == written + b"\n"


def test_the_code_a_pin_rests_on_reads_every_module_of_the_package(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the fingerprint of the code taking a pin digests every
    `.py` file of the package, so a change to how a series is pinned pins
    every series again.
    """
    digests = Mock(wraps=Fingerprint.digest)
    monkeypatch.setattr(Fingerprint, "digest", digests)
    PinnedFiles.code.__wrapped__()

    assert {call.args[0] for call in digests.call_args_list} == set(
        Fingerprint.located("tidemark").values()
    )


@mark.usefixtures("data")
def test_a_check_pins_readings_again_only_once_their_files_change(pinnings: Mock):
    """
    Asserts that the pin a check keeps for a series is read back while the
    fingerprint of its files reads the same, and taken again, without the
    digest of each column, once it reads otherwise.
    """
    files = Fingerprint(digests=frozendict({"a.parquet": "0" * 64}), manifest=None)
    pins  = [
        PinnedFiles.checked(each, "bath", READINGS.lazy())
        for each in (files, files, files.model_copy(update={"manifest": "{}"}))
    ]

    assert (pins, [call.kwargs for call in pinnings.call_args_list]) == (
        [pins[0]] * 3,
        [{"columns": False}] * 2
    )


@mark.usefixtures("data")
def test_a_check_pins_readings_again_where_the_kept_pin_no_longer_reads(pinnings: Mock):
    """
    Asserts that a check whose kept pin no longer reads as `PinnedFiles`
    pins the readings again, without the digest of each column, and keeps
    that pin in its place.
    """
    path = PinnedFiles.path("bath")
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text("{}", encoding="utf-8")
    files = Fingerprint(digests=frozendict(), manifest=None)

    pinned = PinnedFiles.checked(files, "bath", READINGS.lazy())

    assert (
        PinnedFiles.model_validate_json(path.read_bytes()),
        [call.kwargs for call in pinnings.call_args_list]
    ) == (
        PinnedFiles(basis=PinnedFiles.code(), files=files, pinned=pinned),
        [{"columns": False}]
    )


@mark.usefixtures("data")
def test_a_check_pins_readings_again_once_the_code_taking_the_pin_changes(
    monkeypatch : MonkeyPatch,
    pinnings    : Mock
):
    """
    Asserts that the pin a check keeps for a series is taken again, without
    the digest of each column, once the fingerprint of the code taking it
    reads otherwise, though the files read the same, and is read back while
    that fingerprint holds.
    """
    files = Fingerprint(digests=frozendict(), manifest=None)
    PinnedFiles.checked(files, "bath", READINGS.lazy())
    monkeypatch.setattr(PinnedFiles, "code", staticmethod(lambda: "0" * 16))
    pins = [PinnedFiles.checked(files, "bath", READINGS.lazy()) for _ in range(2)]

    assert (pins, [call.kwargs for call in pinnings.call_args_list]) == (
        [pins[0]] * 2,
        [{"columns": False}] * 2
    )


def test_two_writes_of_one_file_at_once_each_write_their_own_temporary_file(
    tmp_path: Path
):
    """
    Asserts that two blocks writing one file at once each write a temporary
    file of their own beside it, ending in `.part`, so the block ending last
    leaves its bytes under the name and no temporary file behind.
    """
    held = tmp_path / "pins.json"

    with Store.replacing(held) as first, Store.replacing(held) as second:
        first.write_text("first", encoding="utf-8")
        second.write_text("second", encoding="utf-8")
        partials = {first, second}

    assert (
        len(partials),
        {
            (partial.parent, partial.name.startswith(f"{held.name}."), partial.suffix)
            for partial in partials
        },
        held.read_text(encoding="utf-8"),
        list(tmp_path.iterdir())
    ) == (2, {(tmp_path, True, Store.incomplete)}, "first", [held])
