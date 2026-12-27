"""
Regression tests for interrupted publications, concurrent writers and
changed inputs.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime           import UTC, datetime, timedelta, timezone
from fcntl              import LOCK_EX, LOCK_NB, flock
from hashlib            import sha256
from os                 import O_DIRECTORY, O_RDONLY, close, open as os_open
from pathlib            import Path
from polars             import DataFrame
from pytest             import MonkeyPatch, mark, param, raises
from subprocess         import PIPE, Popen, run
from sys                import executable
from threading          import Barrier
from typing             import IO
from zoneinfo           import ZoneInfo

from tidemark.sources.credentials.entries    import NetrcFile
from tidemark.sources.credentials.exceptions import Unsaved
from tidemark.sources.gauges.ranges          import Range, Ranges, written
from tidemark.sources.gauges.series          import ErddapSeries
from tidemark.sources.services.exceptions    import Unrecorded
from tidemark.sources.services.schemas       import Fetched
from tidemark.sources.services.tapes         import Tape
from tidemark.sources.storage                import atomic, store
from tidemark.sources.storage.atomic         import publication, published, refreshing
from tidemark.sources.storage.exceptions     import Unseeded
from tidemark.sources.storage.oci            import OciLayout
from tidemark.sources.storage.releases       import Asset, Pack, Release, TarPiece
from tidemark.sources.storage.store          import Evidence, Fingerprint, Replacement, Replacements, Request, Snapshot
from tidemark.sources.storage.store          import Source, Store
from tidemark.sources.swot.origins           import Origins
from tidemark.tooling.cli.clean              import clean
from tidemark.tooling.repo import replays

pytestmark = mark.reads()
JANUARY    = "20250101T000000Z--20250201T000000Z"
"""
The span of January 2025, as the footer of a series file records a range.
"""


@mark.parametrize(
    ("link", "target"),
    [
        ("data", "outside"),
        ("data", "other/.store/data"),
        ("other/data", ".store/data"),
        ("packs", ".store/data")
    ]
)
def test_locks_refuse_unverified_links(data: Store, link: str, target: str):
    """
    Both the link and its destination must belong to this checkout.
    """
    root   = Store.repository() / link
    folder = Store.repository() / target
    folder.parent.mkdir(exist_ok=True, parents=True)
    data.root.rename(folder)
    root.parent.mkdir(exist_ok=True, parents=True)
    root.symlink_to(folder)

    with raises(OSError), atomic.locked(root):
        pass


@mark.parametrize("link", [".store", ".store/data"])
def test_locks_refuse_a_redirected_store(data: Store, link: str):
    """
    Neither component of the expected destination may point elsewhere.
    """
    project = Store.repository()
    outside = project / "other" / ".store" / "data"
    outside.parent.mkdir(parents=True)
    data.root.rename(outside)
    redirect = project / link
    redirect.parent.mkdir(exist_ok=True)
    redirect.symlink_to(project / "other" / link)
    data.root.symlink_to(".store/data")
    assert data.root.samefile(outside)
    with raises(OSError), atomic.locked(data.root):
        pass


@mark.parametrize("entry", ["cli", "store"])
def test_cleanup_refuses_a_linked_root(data: Store, entry: str):
    """
    Both entry points must keep files outside the checkout intact even with
    consent.
    """
    outside = data.root.with_name("outside")
    data.root.rename(outside)
    data.root.symlink_to(outside)
    sentinel = outside / "coast" / "coastline.parquet"
    sentinel.parent.mkdir()
    sentinel.write_bytes(b"external")

    if entry == "cli":
        assert clean(yes=True) == 1
    else:
        with raises(ValueError):
            data.clean(yes=True)
    assert sentinel.read_bytes() == b"external"


def test_blank_line_before_netrc_comment(tmp_path: Path):
    """
    Keep comment tokens even across blank lines inside the entry.
    """
    file = NetrcFile(path=tmp_path / ".netrc")
    file.path.write_text("machine example\n\n#tag\nlogin old password x\n")
    file.save("example", "new", "secret")
    assert "#tag\n" in file.path.read_text()
    assert file.held("example") == ("new", "secret")


def test_changed_candidate_mode_aborts_the_login(tmp_path: Path):
    """
    Permission changes during verification must prevent publication.
    """
    file = NetrcFile(path=tmp_path / ".netrc")
    with raises(Unsaved), file.updating("host", "user", "secret") as staged:
        staged.chmod(0o644)
    assert not file.path.exists()


@mark.parametrize(
    "field",
    ["a b", "a\nlogin injected", "a\\b", '"quoted"', "", "a\x00"]
)
def test_reject_injected_credentials(field: str, tmp_path: Path):
    """
    No field can add tokens or change how the entry reads back.
    """
    file = NetrcFile(path=tmp_path / ".netrc")
    for index in range(3):
        fields        = ["host", "user", "secret"]
        fields[index] = field
        with raises(Unsaved):
            file.save(*fields)
    assert not file.path.exists()


@mark.parametrize("link", ["symlink", "hardlink"])
def test_credentials_refuse_links(link: str, tmp_path: Path):
    """
    A save cannot chmod or rewrite another file.
    """
    target = tmp_path / "other"
    target.write_bytes(b"# private\n")
    file = NetrcFile(path=tmp_path / ".netrc")
    if link == "symlink":
        file.path.symlink_to(target)
    else:
        file.path.hardlink_to(target)
    mode = target.stat().st_mode
    with raises(Unsaved):
        file.save("host", "user", "secret")
    assert (target.read_bytes(), target.stat().st_mode) == (b"# private\n", mode)


def test_changed_inputs_and_concurrent_provenance(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Preserve other sections committed since capture and reject a new pass.
    """
    monkeypatch.setattr(
        Origins,
        "destination",
        classmethod(lambda cls: data.root / "parts.json")
    )
    fingerprint = Fingerprint(digests={}, manifest=None)
    before      = Origins.inputs("schedule")
    first       = Origins(schedule={"l2/expert": fingerprint})
    Origins(compare={"swot/l2/expert": fingerprint}).write()
    with published(), publication():
        first.commit("schedule", before)
    recorded = Origins.shipped()
    assert recorded.schedule == first.schedule
    assert recorded.compare == {"swot/l2/expert": fingerprint}
    expert = data.root / "swot" / "l2" / "expert"
    expert.mkdir(parents=True)
    (expert / "new.nc").touch()
    with raises(RuntimeError, match="changed"), published(), publication():
        first.commit("schedule", before)


def test_changing_file_is_not_stamped(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    A replacement during hashing cannot associate the digest with the wrong
    inode.
    """
    file = tmp_path / "one"
    file.write_bytes(b"old")
    def changing(path: Path) -> str:
        assert path.read_bytes() == b"old"
        path.write_bytes(b"different")
        return sha256(b"old").hexdigest()

    monkeypatch.setattr(Fingerprint, "digest", staticmethod(changing))
    with raises(RuntimeError, match="changed"):
        Fingerprint.read(tmp_path, [file])


def test_cleanup_skips_generations_and_unowned_files(data: Store):
    """
    A name beside the samples link does not confer ownership.
    """
    folder     = data.directory(Source.SWOT)
    generation = Store.generation(folder / "samples", "{}")
    generation.mkdir(parents=True)
    (generation / "table.parquet").touch()
    (folder / "samples").symlink_to(generation.name)
    (folder / "notes.txt").touch()
    (folder / "user.parquet").touch()
    (folder / "private.nc").touch()
    personal = folder / "notes" / "manifest.json"
    personal.parent.mkdir()
    personal.touch()
    (folder / "external").symlink_to(data.root.parent)
    data.clean(yes=True)
    assert (folder / "samples" / "table.parquet").exists()
    assert (folder / "notes.txt").exists()
    assert (folder / "user.parquet").exists()
    assert (folder / "private.nc").exists()
    assert personal.exists()
    assert (folder / "external").is_symlink()


def test_concurrent_refresh_preserves_the_first_commit(tmp_path: Path):
    """
    Do not replace a successful refresh with an older writer's copy.
    """
    root = tmp_path / "records"
    Store.prepare(root, Request())
    with raises(RuntimeError, match="changed"), Store.refresh(root, Request()) as older:
        (older / "value").write_bytes(b"older")
        with Store.refresh(root, Request()) as newer:
            (newer / "value").write_bytes(b"newer")
    assert (root / "value").read_bytes() == b"newer"


def test_concurrent_revision_merges(tmp_path: Path):
    """
    No writer loses the records read by the others.
    """
    revisions = [
        Replacement(evidence=Evidence.MEAN, fetched=datetime.now(UTC), revised=str(i))
        for i in range(8)
    ]
    with ThreadPoolExecutor(4) as threads:
        list(
            threads.map(lambda entry: Replacements.record(tmp_path, [entry]), revisions)
        )
    assert set(Replacements.read(tmp_path)) == set(revisions)


def test_confirmation_cannot_authorize_a_different_root(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Switch the directory while confirmation is pending.
    """
    def switch(prompt: str) -> str:
        data.root.rename(data.root.with_name("before"))
        (data.root / "swot").mkdir(parents=True)
        (data.root / "swot" / "pass.nc").touch()
        return "yes"

    monkeypatch.setattr(store.stdin, "isatty", lambda: True)
    monkeypatch.setattr("builtins.input", switch)
    with raises(ValueError, match="changed"):
        data.clean()
    assert (data.root / "swot" / "pass.nc").exists()


@mark.parametrize(
    "name",
    [
        "notes.nc",
        "SWOT_L3_LR_SSH_Unsmoothed_012_007_20250601T000000_20250601T005112_v3.0.nc",
        "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T005112_PIC2_X.nc",
        "SWOT_L2_LR_SSH_Expert_012_007_20250231T000000_20250601T005112_PIC2_01.nc",
        "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T245112_PIC2_01.nc"
    ]
)
def test_expert_coverage_requires_a_numbered_pass(name: str, tmp_path: Path):
    """
    Check the product, cycle, pass, timestamps, and revision of every part.
    """
    folder = tmp_path / "swot" / "l2" / "expert"
    folder.mkdir(parents=True)
    (folder / name).write_bytes(b"invalid")
    with raises(Unseeded, match="No data"):
        Pack.SWOT_EXPERT.validate_inventory(tmp_path)
    valid = "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T005112_PIC2_01.nc"
    (folder / valid).write_bytes(b"part")
    with raises(Unseeded, match="No data"):
        Pack.SWOT_EXPERT.validate_inventory(tmp_path)


@mark.parametrize(
    "pack, folder, first, second",
    [
        (
            Pack.SWOT_L3_UNSMOOTHED, "swot/l3/unsmoothed",
            "SWOT_L3_LR_SSH_Unsmoothed_012_007_20250601T000000_20250601T005112_v3.0.nc",
            "SWOT_L3_LR_SSH_Unsmoothed_012_008_20250601T005112_20250601T014224_v3.0.nc"
        ),
        (
            Pack.COOPS, "gauges/NWLON_8418150",
            "20250101T000000Z--20250201T000000Z.parquet",
            "20250201T000000Z--20250301T000000Z.parquet"
        ),
        (
            Pack.USGS, "gauges/USGS_tide_Gardiner_ME",
            "20250201T000000Z--20250301T000000Z.parquet", "series.parquet"
        )
    ]
)
def test_one_empty_part_invalidates_the_pack(
    pack     : Pack,
    folder   : str,
    first    : str,
    second   : str,
    tmp_path : Path
):
    """
    Check both orders of an empty part and a valid sibling.
    """
    directory = tmp_path / folder
    directory.mkdir(parents=True)
    (directory / first).write_bytes(b"data")
    pack.validate_inventory(tmp_path)
    (directory / second).touch()
    names = [f"{folder}/{first}", f"{folder}/{second}"]
    assert not Pack.payloads(names, tmp_path)
    assert not Pack.payloads(reversed(names), tmp_path)
    with raises(Unseeded, match="No data"):
        pack.validate_inventory(tmp_path)


@mark.parametrize("name", ["manifest.json", "notes.txt"])
def test_records_do_not_establish_pack_coverage(name: str, tmp_path: Path):
    """
    Every pack needs data, even when its directory and metadata exist.
    """
    folders = [
        "coast", "geoid", "gnss",
        "gauges/catalog", "gauges/NWLON_8418150", "gauges/USGS_123",
        "gauges/Hohonu_tide_Bath_ME", "gauges/predictions/8418150", "swot/l2/expert",
        "swot/l2/unsmoothed", "swot/l3/unsmoothed"
    ]
    for folder in folders:
        (tmp_path / folder).mkdir(parents=True)
        (tmp_path / folder / name).write_bytes(b"{}")
    names = [f"{folder}/{name}" for folder in folders]
    assert set(map(Origins._owner, names)) == set(Pack)
    assert not Pack.payloads(names, tmp_path)


@mark.parametrize("station", ["NWLON_8418150", "Hohonu_tide_Bath_ME", "USGS_123"])
@mark.parametrize(
    "name",
    ["means.parquet", "20250201T000000Z--20250101T000000Z.parquet", Ranges.name]
)
def test_gauge_coverage_requires_a_readable_interval(
    name     : str,
    station  : str,
    tmp_path : Path
):
    """
    Neither a derived mean, a reversed range, nor a series file that is not
    Parquet can supply gauge readings.
    """
    path = Path("gauges", station, name)
    (tmp_path / path.parent).mkdir(parents=True)
    (tmp_path / path).write_bytes(b"data")
    assert not Pack.payloads([path.as_posix()], tmp_path)


@mark.parametrize(
    "recorded, usable",
    [
        param({"ranges": {JANUARY: {}}}, True, id="a range"),
        param(
            {"ranges": {"20250201T000000Z--20250101T000000Z": {}}},
            False,
            id = "a reversed range"
        ),
        param(
            {"ranges": {"20250301T000000Z--20250201T000000Z": {}, JANUARY: {}}},
            False,
            id = "a reversed range beside a range"
        ),
        param({"ranges": {JANUARY: []}}, False, id="a range recording no object"),
        param({"ranges": {}}, False, id="no range"),
        param({"ranges": [JANUARY]}, False, id="a list of ranges"),
        param({"retrieved": "2025-06-10T13:45:00Z"}, False, id="no ranges key")
    ]
)
@mark.parametrize("station", ["NWLON_8418150", "Hohonu_tide_Bath_ME", "USGS_123"])
def test_a_series_file_supplies_readings_only_where_its_footer_records_each_range(
    recorded : dict[str, object],
    station  : str,
    tmp_path : Path,
    usable   : bool
):
    """
    Asserts that a gauge's series file establishes its pack's coverage only
    where its footer records at least one range, each by a span whose end
    falls after its start beside an object, and that a series file whose
    footer records otherwise invalidates the pack whichever side of another
    gauge's range it is listed on.
    """
    series  = Path("gauges", station, Ranges.name)
    sibling = Path("gauges", f"{station}_2", f"{JANUARY}.parquet")
    (tmp_path / series.parent).mkdir(parents=True)
    (tmp_path / sibling.parent).mkdir(parents=True)
    (tmp_path / sibling).write_bytes(b"data")
    written(
        tmp_path / series,
        DataFrame({"time": [datetime(2025, 1, 2, tzinfo=UTC)]}),
        **recorded
    )
    names = [series.as_posix(), sibling.as_posix()]

    assert bool(Pack.payloads(names[:1], tmp_path)) is usable
    assert bool(Pack.payloads(names, tmp_path)) is usable
    assert bool(Pack.payloads(reversed(names), tmp_path)) is usable


@mark.parametrize(
    "filler",
    [
        param(b"\xff", id="a field of no known type"),
        param(b"\x00", id="no field at all")
    ]
)
def test_a_series_file_whose_footer_does_not_deserialize_invalidates_the_pack(
    filler   : bytes,
    tmp_path : Path
):
    """
    Asserts that a gauge's series file establishes its pack's coverage until
    the metadata its footer holds is overwritten with `filler`, the length
    of that metadata and the Parquet magic bytes after it left in place, and
    that the pack is then refused as holding no data rather than stopped on
    the `OSError` `pyarrow` raises reading such a footer.
    """
    series = Path("gauges", "USGS_tide_Gardiner_ME", Ranges.name)
    (tmp_path / series.parent).mkdir(parents=True)
    written(
        tmp_path / series,
        DataFrame({"time": [datetime(2025, 1, 2, tzinfo=UTC)]}),
        ranges = {JANUARY: {}}
    )
    Pack.USGS.validate_inventory(tmp_path)
    whole = (tmp_path / series).read_bytes()
    size  = int.from_bytes(whole[-8:-4], "little")
    (tmp_path / series).write_bytes(whole[:-8 - size] + filler * size + whole[-8:])

    assert not Pack.payloads([series.as_posix()], tmp_path)

    with raises(Unseeded, match="No data"):
        Pack.USGS.validate_inventory(tmp_path)


def test_failed_manifest_write_keeps_the_previous_bytes(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Never truncate a live manifest on a same-request refresh.
    """
    request  = Request()
    manifest = Store.manifest(tmp_path)
    manifest.write_bytes(b"{}\n")
    def interrupted(path: Path, *args: object, **kwargs: object):
        path.write_bytes(b"{")
        raise OSError("disk full")

    monkeypatch.setattr(Path, "write_text", interrupted)
    with raises(OSError, match="disk full"):
        Store.prepare(tmp_path, request)
    assert manifest.read_bytes() == b"{}\n"
    assert list(tmp_path.iterdir()) == [manifest]


def test_gauge_fetch_returns_the_committed_directory(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    A ledger link must still resolve after the temporary directory closes.
    """
    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    monkeypatch.setattr(
        ErddapSeries,
        "refreshed_ranges",
        lambda self, refresh: self.counted(0, new=0, revised=0)
    )
    result = series.fetch()
    assert result.directory == series.directory
    assert result.directory.is_dir()


def test_generated_instants_and_repeated_hours(monkeypatch: MonkeyPatch):
    """
    Two revisions in one second and both folds of one hour stay distinct.
    """
    from tidemark.sources.gauges import ranges

    ticks = iter([1, 2])

    class Clock(datetime):

        @classmethod
        def now(cls, tz: object = None) -> datetime:
            return datetime(2026, 1, 1, microsecond=next(ticks), tzinfo=tz)

    monkeypatch.setattr(ranges, "datetime", Clock)
    first = Range(start=Range.now(), end=Range.now())
    local = datetime(2026, 11, 1, 1, 30, tzinfo=ZoneInfo("America/New_York"))
    fold  = Range(start=local, end=local.replace(fold=1))
    assert first.end - first.start == timedelta(microseconds=1)
    assert fold.end - fold.start == timedelta(hours=1)
    for interval in (first, fold):
        assert Range.from_path(Path(interval.name)) == interval


def test_index_names_every_vanished_file(tmp_path: Path):
    """
    A listed name still counts when its target has disappeared.
    """
    for name in ("a.js", "b.css"):
        (tmp_path / name).symlink_to("gone")
    with raises(OSError, match="a.js.*b.css"):
        replays.SiteIndex.build(tmp_path)


def test_interrupted_refresh_keeps_manifest_and_bytes(tmp_path: Path):
    """
    Changing a request does not destroy a readable previous generation.
    """
    class Record(Request):

        number: int

    root = tmp_path / "data.2026"
    one  = Record(number=1)
    Store.prepare(root, one)
    (root / "values").write_bytes(b"before")
    with raises(KeyboardInterrupt), Store.refresh(root, Record(number=2)) as staged:
        assert staged.name == root.name
        (staged / "values").write_bytes(b"after")
        assert Store.matches(root, one)
        raise KeyboardInterrupt
    assert Store.matches(root, one)
    assert (root / "values").read_bytes() == b"before"


def test_interrupted_table_publication_rolls_back(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A failure installing provenance restores the table it describes.
    """
    table, record = tmp_path / "table.parquet", tmp_path / "parts.json"
    for path in (table, record):
        path.write_bytes(b"before")
    replace = Path.replace
    def interrupt(path: Path, target: Path) -> Path:

        if path.name == record.name:
            raise KeyboardInterrupt
        return replace(path, target)

    monkeypatch.setattr(Path, "replace", interrupt)
    with raises(KeyboardInterrupt), publication() as stage:
        stage(table).write_bytes(b"new")
        stage(record).write_bytes(b"new")
    assert table.read_bytes() == record.read_bytes() == b"before"


def test_intervening_edit_wins(tmp_path: Path):
    """
    A concurrent editor need not take the lock to have its changes
    protected.
    """
    file = NetrcFile(path=tmp_path / ".netrc")
    file.path.write_bytes(b"# original\n")
    with raises(Unsaved), file.updating("host", "user", "secret") as staged:
        assert staged.stat().st_mode & 0o777 == 0o600
        assert staged.parent == file.path.parent
        file.path.write_bytes(b"# another writer\n")
    assert file.path.read_bytes() == b"# another writer\n"
    assert list(tmp_path.iterdir()) == [file.path]


def test_matching_air_and_water_windows_have_distinct_fingerprints(tmp_path: Path):
    """
    Air and water readings for a month share a filename.
    """
    water = tmp_path / "month.parquet"
    air   = tmp_path / "air" / water.name
    air.parent.mkdir()
    water.write_bytes(b"water")
    air.write_bytes(b"air")
    before = Fingerprint.read(tmp_path, [water, air])
    assert set(before.digests) == {"air/month.parquet", "month.parquet"}
    water.write_bytes(b"other")
    assert Fingerprint.read(tmp_path, [water, air]) != before


@mark.parametrize("command", ["compare", "measure"])
def test_validation_cannot_change_the_precomputed_baseline(
    command     : str,
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Replace an Expert pass between digest validation and computation.
    """
    from tidemark.sources.swot.origins import Share
    from tidemark.tooling.cli.compare  import compare
    from tidemark.tooling.cli.measure  import measure

    part = data.root / "swot" / "l2" / "expert" / "pass.nc"
    part.parent.mkdir(parents=True)
    part.write_bytes(b"before")

    def replace(*args: object, **kwargs: object) -> bool:
        part.write_bytes(b"after")
        return False

    monkeypatch.setattr(Origins, "stopped", replace)
    with raises(RuntimeError, match="Inputs changed"):
        (compare if command == "compare" else measure)(only=Share.TABLES)


def test_nested_and_threaded_tapes_are_isolated(tmp_path: Path):
    """
    Each invocation propagates only its own tape to its pool.
    """
    barrier = Barrier(2, timeout=10)
    def run(name: str) -> str:

        with Fetched.taping(Tape(directory=tmp_path / name)):
            with Fetched.taping(Tape(directory=tmp_path)):
                barrier.wait()
            with Fetched.pool(1) as workers:
                return (
                    workers.submit(lambda: Fetched.tape.get().directory.name)
                           .result()
                )

    with ThreadPoolExecutor(2) as threads:
        assert list(threads.map(run, ["one", "two"])) == ["one", "two"]


def test_nested_seed_stops_a_stale_refresh(data: Store):
    """
    Replacing a grandchild must invalidate the outer copy.
    """
    root   = data.directory(Source.SWOT)
    expert = root / "l2" / "expert"
    Store.prepare(expert, Request())
    with raises(RuntimeError, match="changed"), refreshing(root):
        with Store.refresh(expert, Request()) as staged:
            (staged / "new.nc").touch()
    assert (expert / "new.nc").exists()


def test_override_changes_the_key_but_stays_private(data: Store):
    """
    Include every gauge input in the cache while keeping overrides private.
    """
    series   = ErddapSeries(station="Hohonu_tide_Bath_ME")
    file     = series.provided.path
    original = Snapshot.of(series)
    file.parent.mkdir(parents=True)
    file.write_bytes(b"first")
    with raises(RuntimeError, match="changed"):
        original.verify()
    changed = Snapshot.of(series)
    file.write_bytes(b"other")
    with raises(RuntimeError, match="changed"):
        changed.verify()
    assert file not in series.files


def test_personal_gauge_files_survive_cleanup(data: Store):
    """
    Familiar filenames alone cannot establish that a folder holds a gauge.
    """
    notes = data.directory(Source.GAUGES) / "notes"
    (notes / "air").mkdir(parents=True)
    files = [notes / name for name in (
        "manifest.json", "means.parquet", "air/revisions.json"
    )]
    for path in files:
        path.touch()
    data.clean(yes=True)
    assert all(path.is_file() for path in files)


def test_provided_readings_change_the_pin_and_stay_private(data: Store):
    """
    Checks and rebuilds hash the effective values, even at unchanged times.
    """
    from common.series   import saved
    from common.services import erddap_readings

    series = ErddapSeries(station="Hohonu_tide_Bath_ME")
    saved(series=series, readings=erddap_readings([0.1, 0.2], [0, 6]))
    digests = {series.pinned.digest}
    for value in (3.1, 4.1):
        erddap_readings([value], [0]).write_parquet(series.provided.path, mkdir=True)
        digests.add(series.pinned.digest)
        assert series.checked.digest == series.pinned.digest
    assert len(digests) == 3
    assert series.provided.path not in series.files


def test_reader_cleans_up_after_an_interruption_at_the_first_backup(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Interrupt after linking the original, before the first install.
    """
    table = data.root / "table.parquet"
    table.write_bytes(b"old")
    link = Path.hardlink_to

    def stop(backup: Path, original: Path):
        link(backup, original)
        raise KeyboardInterrupt

    with monkeypatch.context() as patch:
        patch.setattr(Path, "hardlink_to", stop)
        patch.setattr(atomic, "recover", lambda journal: None)
        with raises(KeyboardInterrupt), publication() as stage:
            stage(table).write_bytes(b"new")
    assert table.stat().st_nlink == 2
    with published() as journal:
        assert not journal.exists()
        assert table.stat().st_nlink == 1
        assert table.read_bytes() == b"old"
        assert not list(data.root.glob(".table.parquet.*"))


def test_reader_finishes_interrupted_backup_cleanup(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    A second reader finishes cleanup without rolling back committed files.
    """
    paths = [data.root / name for name in ("first", "second")]
    for path in paths:
        path.write_bytes(b"old")
    remove = atomic.rmtree

    def interrupt(folder: Path):

        if Path(folder).name.startswith(".second."):
            raise KeyboardInterrupt
        remove(folder)

    with monkeypatch.context() as patch:
        patch.setattr(atomic, "rmtree", interrupt)
        with raises(KeyboardInterrupt), publication() as stage:
            for path in paths:
                stage(path).write_bytes(b"new")
    assert list(data.root.glob(".second.*"))
    with published() as journal:
        assert not journal.with_name("committed.json").exists()
        assert set(data.root.iterdir()) == set(paths)
        assert all(path.read_bytes() == b"new" for path in paths)


def test_reader_recovers_an_unfinished_publication(
    data        : Store,
    monkeypatch : MonkeyPatch
):
    """
    Leave an installed file and an intact journal with no in-process undo.
    The next reader must restore both destinations before reading either.
    """
    table, record = data.root / "table.parquet", data.root / "parts.json"
    table.write_bytes(b"old")
    record.write_bytes(b"old")
    replace = Path.replace

    def stop(path: Path, target: Path) -> Path:

        if target == record:
            raise KeyboardInterrupt
        return replace(path, target)

    with monkeypatch.context() as patch:
        patch.setattr(Path, "replace", stop)
        patch.setattr(atomic, "recover", lambda journal: None)
        with raises(KeyboardInterrupt), publication() as stage:
            stage(table).write_bytes(b"new")
            stage(record).write_bytes(b"new")
    assert table.read_bytes() == b"new"
    with published() as journal:
        assert not journal.exists()
        assert table.read_bytes() == record.read_bytes() == b"old"
        assert not list(data.root.glob(".table.parquet.*"))
        assert not list(data.root.glob(".parts.json.*"))
        assert table.stat().st_nlink == record.stat().st_nlink == 1


def test_rollback_preserves_an_in_place_edit(monkeypatch: MonkeyPatch, tmp_path: Path):
    """
    Edit both the displaced original and the new file before rollback.
    """
    from tidemark.sources.credentials import entries

    file = NetrcFile(path=tmp_path / ".netrc")
    file.path.write_bytes(b"# original\n")

    def exchange(live: Path, staged: Path):
        atomic.exchange(live, staged)
        if live.read_bytes().startswith(b"# original"):
            staged.write_bytes(b"# earlier edit\n")
            live.write_bytes(b"# later edit\n")

    monkeypatch.setattr(entries, "exchange", exchange)
    with raises(Unsaved), file.updating("host", "user", "secret") as staged:
        pass
    assert file.path.read_bytes() == b"# earlier edit\n"
    assert staged.read_bytes() == b"# later edit\n"


@mark.parametrize("stalled", [True, False])
def test_streaming_a_pack_drains_stderr_and_ends_a_stall(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    stalled     : bool
):
    """
    A pipeful of diagnostics cannot deadlock a download or prevent its
    timeout.
    """
    asset = Asset(
        name   = "one",
        digest = f"sha256:{sha256(b'ok').hexdigest()}",
        state  = "uploaded"
    )
    command = (
        "from threading import Event; Event().wait()" if stalled else
        "import sys; sys.stderr.write('x'*2000000); sys.stdout.buffer.write(b'ok')"
    )
    monkeypatch.setattr(Release, "kept", lambda name: tmp_path / name)
    monkeypatch.setattr(Release, "cache", lambda: tmp_path)
    monkeypatch.setattr(
        Release,
        "streamed",
        lambda *args: Popen(
            [executable, "-c", command], stderr=PIPE, stdout=PIPE
        )
    )
    monkeypatch.setattr(TarPiece, "deadline", 0.1 if stalled else 30)
    with TarPiece(asset, "tag") as piece:
        if stalled:
            with raises(Unseeded, match="Timed out"):
                piece.read()
            assert not piece.kept.exists()
        else:
            assert piece.read() == b"ok"
            assert len(piece.diagnostics) == 65536


@mark.parametrize("failure", ["short write", "sync", "replace"])
def test_failed_netrc_commit_never_touches_the_original(
    failure     : str,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Fail at each step that can leave a truncated credentials file.
    """
    from tempfile import NamedTemporaryFile
    from tidemark.sources.credentials import entries

    file   = NetrcFile(path=tmp_path / ".netrc")
    before = b"# private\nmachine other login a password b\n"
    file.path.write_bytes(before)
    inode = file.path.stat().st_ino
    assert inode > 0

    def failed(*args: object):
        raise OSError("interrupted")

    def short(**kwargs: object) -> object:
        stream       = NamedTemporaryFile(**kwargs)
        write        = stream.write
        stream.write = lambda data: write(data[:-1])
        return stream

    if failure == "sync":
        monkeypatch.setattr(entries, "fsync", failed)
    elif failure == "replace":
        monkeypatch.setattr(entries, "exchange", failed)
    else:
        monkeypatch.setattr(entries, "NamedTemporaryFile", short)

    with raises((Unsaved, OSError)):
        file.save("host", "user", "pass")
    assert file.path.read_bytes() == before
    assert file.path.stat().st_ino == inode
    assert list(tmp_path.iterdir()) == [file.path]


def test_same_size_blob_repair(tmp_path: Path):
    """
    A trusted source digest cannot vouch for a different cache inode.
    """
    source = tmp_path / "layer"
    source.write_bytes(b"good")
    layout    = OciLayout(root=tmp_path / "oci")
    digest, _ = layout.put_file(source)
    blob      = layout.blob(digest)
    blob.chmod(0o600)
    blob.write_bytes(b"fake")
    assert not layout.has_blob(digest)
    assert blob.read_bytes() == b"fake"
    layout.put_file(source, verified_digest=digest)
    assert blob.read_bytes() == b"good"


def test_shared_data_can_be_locked_but_never_cleaned(
    clone       : Store,
    monkeypatch : MonkeyPatch
):
    """
    A worktree holds the shared inode exclusively, even through a relative
    link. Neither the link nor the real directory authorizes cleanup.
    """
    project  = clone.repository()
    checkout = project / "worktrees" / "main"
    run(
        ["git", "worktree", "add", "--quiet", "--detach", checkout],
        check = True,
        cwd   = project
    )
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: checkout))
    shared = project / ".store" / "data"
    shared.mkdir(parents=True)
    linked = Store()
    linked.root.symlink_to("../../.store/data")

    descriptor = os_open(shared, O_RDONLY | O_DIRECTORY)
    try:
        with atomic.locked(linked.root), raises(BlockingIOError):
            flock(descriptor, LOCK_EX | LOCK_NB)
        flock(descriptor, LOCK_EX | LOCK_NB)
    finally:
        close(descriptor)

    with raises(ValueError, match="linked"):
        linked.clean(yes=True)
    with raises(ValueError, match="substituted"):
        Store(root=shared).clean(yes=True)


def test_shared_data_replaced_while_locking(data: Store, monkeypatch: MonkeyPatch):
    """
    A lock on the previous directory cannot protect its replacement.
    """
    shared = Store.repository() / ".store" / "data"
    shared.parent.mkdir()
    data.root.rename(shared)
    data.root.symlink_to(".store/data")

    def replace(descriptor: int, operation: int):
        flock(descriptor, operation)
        shared.rename(shared.with_name("previous"))
        shared.mkdir()

    monkeypatch.setattr(atomic, "flock", replace)
    with raises(PermissionError, match="changed"), atomic.locked(data.root):
        pass


def test_stopped_tape_and_table_commit_restores_both(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    A table which cannot be installed must not invalidate the old recording.
    """
    tape, table = tmp_path / "catalog", tmp_path / "stations.parquet"
    tape.mkdir()
    original = tape / Tape.index
    original.write_bytes(b"{}")
    table.write_bytes(b"previous")
    replace = Path.replace

    def interrupt(path: Path, target: Path) -> Path:

        if path.name == table.name:
            raise OSError("interrupted")
        return replace(path, target)

    monkeypatch.setattr(Path, "replace", interrupt)
    with raises(OSError, match="interrupted"), publication() as stage:
        staged = stage(tape)
        staged.mkdir()
        (staged / Tape.index).write_bytes(b"new")
        stage(table).write_bytes(b"next")
    assert original.read_bytes() == b"{}"
    assert table.read_bytes() == b"previous"


def test_tape_lacking_a_body_cannot_be_replayed(tmp_path: Path):
    """
    The index alone is insufficient to serve a response.
    """
    (tmp_path / Tape.index).write_bytes(b'{"https://example.test/": "text/plain"}')
    with raises(Unrecorded, match="example.test"):
        Tape.played(tmp_path)


def test_tape_rejects_a_swap_after_loading_the_index(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    An unchanged address must not silently serve a different generation.
    """
    directory = tmp_path / "tape"
    address   = "https://example.test/"
    tape      = Tape(
        bodies    = {address: b"one"},
        directory = directory,
        kinds     = {address: "text"}
    )
    tape.write()
    read = Path.read_bytes

    def swap(path: Path) -> bytes:
        result = read(path)
        if path == directory / Tape.index:
            assert address.encode() in result
            with refreshing(directory) as staged:
                (staged / tape.body(address).name).write_bytes(b"two")
        return result

    monkeypatch.setattr(Path, "read_bytes", swap)
    with raises(Unrecorded):
        Tape.played(directory)


@mark.parametrize("side", ["rebuilt", "released"])
def test_unreadable_comparison_reports_each_file(
    monkeypatch : MonkeyPatch,
    side        : str,
    tmp_path    : Path
):
    """
    Even unequal sizes require a successful read of both files.
    """
    for folder in ("rebuilt", "released"):
        (tmp_path / folder).mkdir()
        for name in ("a.js", "b.css"):
            (tmp_path / folder / name).write_bytes(folder.encode())
    original = Path.open

    def denied(path: Path, *args: object, **kwargs: object) -> IO:

        if path.parent.name == side:
            raise PermissionError(path)
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", denied)
    with raises(OSError, match="a.js.*b.css"):
        replays.Compared.read(
            rebuilt  = tmp_path / "rebuilt",
            released = tmp_path / "released"
        )


def test_two_logins_preserve_each_other(tmp_path: Path):
    """
    Both writers read the last committed file while holding a stable lock.
    """
    file    = NetrcFile(path=tmp_path / ".netrc")
    barrier = Barrier(2, timeout=10)
    def write(host: str):
        barrier.wait()
        file.save(host, "user", host)

    with ThreadPoolExecutor(2) as threads:
        list(threads.map(write, ["a", "b"]))

    assert file.held("a") == ("user", "a")
    assert file.held("b") == ("user", "b")


def test_utc_interval_round_trip():
    """
    Fractional window boundaries in a non-UTC offset keep their exact
    instants.
    """
    start = datetime(2026, 1, 1, microsecond=1, tzinfo=timezone(timedelta(hours=-5)))
    first = Range(start=start, end=start + timedelta(microseconds=1))
    later = Range(start=first.end, end=first.end + timedelta(microseconds=1))
    assert first.name != later.name
    assert Range.from_path(Path(first.name)) == first


def test_wrong_pack_cannot_satisfy_an_inventory(tmp_path: Path):
    """
    One extracted file counts only for the source and pack that own it.
    """
    folder = tmp_path / "swot" / "l2" / "expert"
    folder.mkdir(parents=True)
    name = "SWOT_L2_LR_SSH_Expert_012_007_20250601T000000_20250601T005112_PIC2_01.nc"
    (folder / name).write_bytes(b"pass")
    Pack.SWOT_EXPERT.validate_inventory(tmp_path)
    with raises(Unseeded, match=name):
        Pack.SWOT_UNSMOOTHED.validate_inventory(tmp_path)


@mark.parametrize("exists", [True, False])
def test_edit_at_netrc_installation(
    exists      : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Write between the final snapshot and the namespace operation.
    """
    file = NetrcFile(path=tmp_path / ".netrc")
    if exists:
        file.path.write_bytes(b"# initial\n")
    snapshot = NetrcFile.snapshot
    calls    = 0

    def racing(
        self    : NetrcFile,
        *,
        private : bool = False
    ) -> tuple[bytes, tuple[int, ...] | None]:
        nonlocal calls

        result = snapshot(self, private=private)
        if self == file:
            calls += 1
            if calls == 2:
                file.path.write_bytes(b"# intervening\n")
        return result

    monkeypatch.setattr(NetrcFile, "snapshot", racing)
    with raises(Unsaved):
        file.save("example", "new", "secret")
    assert file.path.read_bytes() == b"# intervening\n"
