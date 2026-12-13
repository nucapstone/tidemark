"""
Pins the samples table, meaning the file the folder holds for each part of
each fetch and the columns it reads them into, which part an update stages
again and which file it removes, what the folder's manifest records, what a
file's footer reads, the parts staged again to compare with the files kept,
the one scan the table is read through, and the samples it reads near each
gauge.
"""

from ast                import parse
from collections.abc    import Callable
from common.granules    import Archive, listed, parted, rewritten
from common.samples     import kept, sample
from concurrent.futures import Executor, Future, ThreadPoolExecutor
from dataclasses        import dataclass
from importlib.metadata import version
from itertools          import product
from json               import dumps
from pathlib            import Path
from polars             import DataFrame, col, lit, read_parquet, scan_parquet
from polars.testing     import assert_frame_equal
from pydantic_core      import from_json
from pytest             import (
    MonkeyPatch, Subtests, TempPathFactory, approx, fixture, mark, param, raises
)
from random        import Random
from shutil        import copytree
from unittest.mock import MagicMock

from tidemark.analysis.geodesy.coast   import Coastline
from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, PipelineConfig, Quality, Variant
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.storage.store    import Fingerprint, Snapshot, Source, Store
from tidemark.sources.swot             import samples
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.corrections import GROUND
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.samples     import Footer, Samples, Sampling
from tidemark.sources.swot.schemas     import Granule, Reach, Subset

pytestmark = mark.usefixtures("shelved")


class Refusing(Executor):
    """
    Stands in for a pool that must start no worker, failing on any call it
    is sent.
    """

    def submit(self, fn: Callable, /, *args: object, **kwargs: object) -> Future:
        """
        Fails, naming the call the pool was sent.
        """
        raise AssertionError(
            f"{fn.__name__} was sent to a pool that must start no worker"
        )


class Stopping(Executor):
    """
    Stands in for a pool stopped partway, running the first call it is sent
    and raising `KeyboardInterrupt` on the next, as a reader stopping a
    fetch does.
    """

    sent: list[Path]
    """
    The file of each part the pool staged before it stopped.
    """

    def __init__(self):
        """
        Opens the pool holding no staged part.
        """
        self.sent = []

    def submit(self, fn: Callable, /, *args: object, **kwargs: object) -> Future:
        """
        Runs the first call, recording the file it was sent to write, and
        raises `KeyboardInterrupt` on every later one.
        """
        if self.sent:
            raise KeyboardInterrupt

        *_, table = args
        self.sent.append(table)
        done = Future()
        done.set_result(fn(*args, **kwargs))

        return done


@fixture
def table(shore: Coastline, smoothed: Subset, subset: Subset) -> Samples:
    """
    Builds the samples table read from the Expert and the Unsmoothed fetches
    kept around the Bar Harbor gauge and a Level 3 fetch within the same
    reach, which holds no part, measured from the shore the data root holds.
    """
    return Samples(
        coastline  = shore,
        expert     = subset,
        level3     = AvisoSubset(reach=subset.reach),
        unsmoothed = smoothed
    )


@dataclass(frozen=True)
class Staging:
    """
    The data root of the first case to stage the two Expert parts the
    granules list and update the table over them, and the name of each part.
    """

    names : list[str]
    root  : Path


@fixture(scope="module")
def staging(tmp_path_factory: TempPathFactory) -> Staging:
    """
    Holds, for the module, the folder the first case needing a staged table
    fills and each later case copies.
    """
    return Staging(names=[], root=tmp_path_factory.mktemp("staged"))


@fixture
def staged(
    archive  : Archive,
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    staging  : Staging,
    subset   : Subset,
    table    : Samples
) -> list[Path]:
    """
    Brings the table up to date over the first two parts the granules list,
    the data root of the first case asking for it kept in `staging` so each
    other case copies the data root in place of staging them again.

    Returns:
        The two parts, in the order of the granules.
    """
    data = Store.repository() / "data"

    if staging.names:
        copytree(staging.root / "data", data, dirs_exist_ok=True, symlinks=True)

        return [subset.directory / name for name in staging.names]

    parts = [parted(granule, subset) for granule in granules[:2]]
    table.update(cores)
    copytree(data, staging.root / "data", dirs_exist_ok=True, symlinks=True)
    staging.names.extend(part.name for part in parts)

    return parts


@mark.usefixtures("archive")
def test_the_folder_holds_a_file_for_every_part_each_fetch_holds(
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    smoothed : Subset,
    subset   : Subset,
    table    : Samples
):
    """
    Asserts that the folder holds one file named for each part of every
    fetch, which read together give each part's samples in the columns
    `SampleSchema` declares, each row naming its level and its file and its
    distance to the coastline the data root holds, beside how many samples
    each part holds, and that the folder records what they were read with.
    """
    experts = [parted(granule, subset) for granule in reversed(granules[:2])]
    part    = parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    counts  = table.update(cores)
    written = read_parquet(table.tables)

    assert [path.stem for path in table.tables] == sorted(
        path.stem for path in [*experts, part]
    )
    assert counts == {path: read_parquet(table.table(path)).height for path in counts}
    assert counts.keys() == {*experts, part}
    assert [counts[path] for path in experts] == [6, 6]
    assert written.columns == SampleSchema.columns()
    assert (
        written.group_by("level", "file")
               .len()
               .sort("file")
               .rows()
    ) == [
        (Level.L2, Variant.EXPERT, 12),
        (Level.L2, Variant.UNSMOOTHED, counts[part])
    ]
    assert written.filter(
        file                = Variant.EXPERT,
        ssh_karin_2_quality = Quality.BAD
    ).height == 2
    assert written["coastline_distance"].to_list() == approx(
        table.coastline.segments.distances(
            written["latitude"].to_numpy(),
            written["longitude"].to_numpy()
        ).tolist()
    )
    assert Store.matches(Samples.folder(), table.sampling)


@mark.parametrize(
    "changed",
    [
        param(rewritten, id="part rewritten under its name"),
        param(
            lambda part, _: (
                Samples.folder()
                       .joinpath(f"{part.stem}.parquet")
                       .unlink()
            ),
            id = "file removed"
        ),
        param(
            lambda part, _: Samples.folder().joinpath(
                f"{part.stem}.parquet"
            ).write_bytes(
                b"PAR1"
            ),
            id = "file cut short"
        )
    ]
)
def test_an_update_stages_again_only_the_part_whose_file_is_out_of_date(
    changed : Callable[[Path, Subset], object],
    cores   : ThreadPoolExecutor,
    staged  : list[Path],
    subset  : Subset,
    table   : Samples
):
    """
    Asserts that an update stages again the part whose file is missing, does
    not read, or records another digest of the part, recording the part's
    digest as it now reads, and leaves every other file as it was.
    """
    first, second = staged
    kept          = table.table(second).stat().st_mtime_ns
    changed(first, subset)

    assert table.update(cores) == {first: 6, second: 6}
    assert Footer.read(table.table(first)).records({"part": Fingerprint.digest(first)})
    assert table.table(second).stat().st_mtime_ns == kept


def expert(k: int, pass_number: int, **columns: object) -> dict[str, object]:
    """
    Poses the Level 2 Expert sample of cycle 29 on `pass_number` that sits
    `500 * (k + 1)` meters from Bar Harbor, each a tenth of a second past
    the one before, with `columns` as `sample` takes them.
    """
    return sample(
        0.0,
        Level.L2,
        cycle_number = 29,
        file         = Variant.EXPERT,
        meters       = 500.0 * (k + 1),
        pass_number  = pass_number,
        seconds      = k / 10,
        **columns
    )


def test_a_footer_reads_the_rows_and_the_digests_a_file_records(tmp_path: Path):
    """
    Asserts that a footer reads how many rows its file holds and records
    exactly the digests its file was written with, each under its key.
    """
    path = tmp_path / "a.parquet"
    DataFrame({"x": [1, 2, 3]}).write_parquet(path, metadata={"part": "1a"})
    footer = Footer.read(path)

    assert footer.rows == 3
    assert footer.records({"part": "1a"})
    assert not footer.records({"part": "1b"})
    assert not footer.records({"expert": "", "part": "1a"})


@mark.parametrize(
    "altered",
    [
        param(
            lambda kept, part: read_parquet(kept).head(1).write_parquet(
                kept,
                metadata = {"part": Fingerprint.digest(part)}
            ),
            id = "fewer samples"
        ),
        param(
            lambda kept, _: read_parquet(kept).write_parquet(
                kept,
                metadata = {"part": "0" * 64}
            ),
            id = "another part's digest"
        ),
        param(lambda kept, _: kept.unlink(), id="gone")
    ]
)
def test_parts_staged_again_read_as_the_files_the_folder_keeps(
    altered : Callable[[Path, Path], object],
    cores   : ThreadPoolExecutor,
    staged  : list[Path],
    table   : Samples
):
    """
    Asserts that staging every part again into a folder of its own finds
    nothing differing where the folder is up to date, leaving the folder's
    files as they were, and differing only in the part whose kept file holds
    fewer samples, records another part's digest, or is gone.
    """
    first, second = staged

    assert set(table.restaged((), cores, 5, Random(0)).values()) == {True}
    assert table.tables == [table.table(first), table.table(second)]

    altered(table.table(first), first)

    assert {
        part.name: alike
        for part, alike in table.restaged((), cores, 5, Random(0)).items()
    } == {first.name: False, second.name: True}


def test_an_update_removes_the_file_of_each_part_gone(
    cores  : ThreadPoolExecutor,
    staged : list[Path],
    table  : Samples
):
    """
    Asserts that an update removes the file of a part no fetch's directory
    holds any longer, so no pass is read from a part that is gone.
    """
    first, second = staged
    first.unlink()

    assert table.update(cores) == {second: 6}
    assert table.tables == [table.table(second)]


@mark.parametrize(
    "count",
    [param(1, id="unchecked alone"), param(2, id="filled to the count")]
)
def test_a_draw_takes_the_parts_not_yet_checked_ahead_of_the_rest(
    cores    : ThreadPoolExecutor,
    count    : int,
    staged   : list[Path],
    subtests : Subtests,
    table    : Samples
):
    """
    Asserts that staging again draws each part `checked` leaves out before
    any it holds, whatever the order drawn, fills the count from the parts
    it holds, and draws from every part where it holds each.
    """
    first, second = table.restaged((), cores, 2, Random(0))

    for held, seed in product((first, second), range(4)):
        with subtests.test(held=held.name, seed=seed):
            drawn = [*table.restaged({held}, cores, count, Random(seed))]
            assert (
                drawn[0] == held,
                drawn.count(held),
                len(drawn)
            ) == (False, count - 1, count)

    assert len(table.restaged({first, second}, cores, count, Random(0))) == count


@mark.parametrize(
    "changed",
    [param("fetch", id="the part"), param("sampling", id="the sampling")]
)
def test_a_part_whose_fetch_or_sampling_changed_is_unchecked_again(
    changed     : str,
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    staged      : list[Path],
    subset      : Subset,
    subtests    : Subtests,
    table       : Samples
):
    """
    Asserts that a part compares equal to itself drawn again, and unequal
    once the part holds other bytes or what every part is read with changes,
    so a draw takes it ahead of a part checked under its present digests.
    """
    first, second = staged
    before        = {*table.restaged((), cores, 2, Random(0))}

    assert {drawn.name for drawn in before} == {first.name, second.name}
    assert {*table.restaged((), cores, 2, Random(0))} == before

    if changed == "fetch":
        rewritten(first, subset)
    else:
        monkeypatch.setattr(Sampling, "libraries", ("polars",))

    now     = {part.name: part for part in table.restaged((), cores, 2, Random(0))}
    checked = before | {now[second.name]}

    assert now[first.name] not in before

    for seed in range(4):
        with subtests.test(seed=seed):
            assert [*table.restaged(checked, cores, 1, Random(seed))] == [
                now[first.name]
            ]


@mark.parametrize(
    ("field", "recorded"),
    [
        param("coastline", "0" * 64, id="coastline"),
        param("gauges", [[44.0, -68.0]], id="gauge positions"),
        param("manifests", [{"variant": "Basic"}], id="fetch manifests"),
        param(
            "sources",
            {"tidemark.sources.swot.schemas": "0" * 64},
            id = "module source"
        ),
        param("versions", {"polars": "0.0.0"}, id="library version")
    ]
)
def test_an_update_stages_every_part_again_once_what_they_are_read_with_changes(
    cores    : ThreadPoolExecutor,
    field    : str,
    recorded : object,
    staged   : list[Path],
    subtests : Subtests,
    table    : Samples
):
    """
    Asserts that a folder whose `manifest.json` records another coastline,
    another fetch's manifest, other gauge positions, another module's
    source, or another library's version is emptied, so every part is staged
    again and the folder records what they are now read with.
    """
    written  = {part: table.table(part).stat().st_mtime_ns for part in staged}
    manifest = Store.manifest(Samples.folder())
    manifest.write_text(
        dumps(from_json(manifest.read_bytes()) | {field: recorded}),
        encoding = "utf-8"
    )

    assert table.update(cores) == dict.fromkeys(staged, 6)

    for part, at in written.items():
        with subtests.test(part=part.name):
            assert table.table(part).stat().st_mtime_ns != at

    assert Store.matches(Samples.folder(), table.sampling)


@mark.parametrize(
    "altered, named",
    [
        param(lambda table, part: None, False, id="unaltered"),
        param(lambda table, part: part.unlink(), False, id="part gone"),
        param(lambda table, part: table.table(part).unlink(), True, id="file removed"),
        param(
            lambda table, part: table.table(part).write_bytes(b"PAR1"),
            True,
            id = "file cut short"
        ),
        param(
            lambda table, part: read_parquet(table.table(part)).write_parquet(
                table.table(part),
                metadata = {"part": "0" * 64}
            ),
            True,
            id = "another part's digest"
        )
    ]
)
def test_a_part_is_unstaged_where_its_file_does_not_record_the_digest_given_for_it(
    altered : Callable[[Samples, Path], object],
    named   : bool,
    staged  : list[Path],
    subset  : Subset,
    table   : Samples
):
    """
    Asserts that `unstaged` names exactly the part whose samples file is
    missing, does not read, or records another digest than the one given,
    whether or not the store still holds the part.
    """
    recorded = {subset: {path.name: Fingerprint.digest(path) for path in staged}}
    altered(table, staged[0])

    assert table.unstaged(recorded) == ([staged[0].name] if named else [])


@mark.usefixtures("archive")
def test_every_part_is_unstaged_where_the_folder_was_read_with_anything_else(
    cores    : ThreadPoolExecutor,
    granules : list[Granule],
    subset   : Subset,
    table    : Samples
):
    """
    Asserts that `unstaged` names every part where the folder's
    `manifest.json` records another coastline than a read takes now, and
    where the folder holds no manifest.
    """
    paths    = [parted(granule, subset) for granule in granules[:2]]
    recorded = {subset: {path.name: Fingerprint.digest(path) for path in paths}}

    assert table.unstaged(recorded) == [path.name for path in paths]

    table.update(cores)
    manifest = Store.manifest(Samples.folder())
    manifest.write_text(
        dumps(from_json(manifest.read_bytes()) | {"coastline": "0" * 64}),
        encoding = "utf-8"
    )

    assert table.unstaged(recorded) == [path.name for path in paths]


@mark.usefixtures("data")
def test_unstaged_parts_are_named_only_where_the_coastline_is_held(table: Samples):
    """
    Asserts that `unstaged` raises the error naming the fetch to run where
    `data/coast/` holds no coastline.
    """
    table.coastline.held().unlink()

    with raises(FileNotFoundError, match="mise run data:fetch:coast"):
        table.unstaged({})


@mark.usefixtures("archive")
def test_an_unsmoothed_part_is_unstaged_where_another_expert_part_is_given(
    cores    : ThreadPoolExecutor,
    smoothed : Subset,
    subset   : Subset,
    table    : Samples
):
    """
    Asserts that `unstaged` reads the digest an Unsmoothed part's samples
    file records of its Expert part against the Expert part given for its
    pass, naming the Unsmoothed part where none or another is given.
    """
    expert = parted(listed(214)[0], subset)
    part   = parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    table.update(cores)
    given   = {smoothed: {part.name: Fingerprint.digest(part)}}
    matched = given | {subset: {expert.name: Fingerprint.digest(expert)}}

    assert table.unstaged(matched) == []
    assert table.unstaged(given) == [part.name]
    assert table.unstaged(given | {subset: {expert.name: "0" * 64}}) == [
        part.name, expert.name
    ]


@mark.usefixtures("archive")
def test_a_level_3_part_is_unstaged_only_where_its_own_digest_differs(
    cores  : ThreadPoolExecutor,
    subset : Subset,
    table  : Samples
):
    """
    Asserts that `unstaged` reads a Level 3 part's samples file against the
    digest of the part alone, whichever Expert part is given for its pass.
    """
    expert = parted(listed(214)[0], subset)
    part   = Path(expert.name.replace("L2_LR_SSH_Expert", "L3_LR_SSH_Unsmoothed"))
    given  = {subset: {expert.name: Fingerprint.digest(expert)}}
    table.update(cores)
    read_parquet(table.table(expert)).write_parquet(
        table.table(part),
        metadata = {"part": "0" * 64}
    )

    assert table.unstaged(given | {table.level3: {part.name: "0" * 64}}) == []
    assert table.unstaged(given | {table.level3: {part.name: "1" * 64}}) == [part.name]


@mark.usefixtures("archive")
def test_an_unsmoothed_part_is_staged_again_once_its_expert_part_changes(
    cores    : ThreadPoolExecutor,
    smoothed : Subset,
    subset   : Subset,
    table    : Samples
):
    """
    Asserts that the file of an Unsmoothed part records the digest of the
    Expert part its corrections come from beside its own, so rewriting that
    Expert part stages the Unsmoothed part again and leaves it unchecked.
    """
    expert = parted(listed(214)[0], subset)
    part   = parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    joined = {"expert": Fingerprint.digest(expert), "part": Fingerprint.digest(part)}
    table.update(cores)

    assert Footer.read(table.table(part)).records(joined)

    checked = {*table.restaged((), cores, 1, Random(0))}
    rewritten(expert, subset)
    table.update(cores)

    assert Fingerprint.digest(expert) != joined["expert"]
    assert Footer.read(table.table(part)).records(
        joined | {"expert": Fingerprint.digest(expert)}
    )
    assert not {*table.restaged((), cores, 1, Random(0))} & checked


@mark.usefixtures("archive")
def test_an_unsmoothed_part_staged_before_its_expert_part_is_staged_again_once_it_lands(
    cores    : ThreadPoolExecutor,
    smoothed : Subset,
    subset   : Subset,
    table    : Samples
):
    """
    Asserts that an Unsmoothed part staged while no Expert part of its pass
    is kept records no Expert digest and holds no correction, and is staged
    again with its corrections once the Expert part lands.
    """
    part = parted(listed(214, variant=Variant.UNSMOOTHED)[0], smoothed)
    table.update(cores)
    alone = read_parquet(table.table(part))

    assert Footer.read(table.table(part)).records({"expert": ""})
    assert alone["dac"].null_count() == alone.height

    expert = parted(listed(214)[0], subset)

    assert table.update(cores).keys() == {expert, part}
    assert Footer.read(table.table(part)).records(
        {"expert": Fingerprint.digest(expert)}
    )
    assert read_parquet(table.table(part))["dac"].null_count() == 0


@mark.usefixtures("shore")
def test_an_update_where_no_fetch_kept_a_part_creates_no_fetch_directory(
    cores    : ThreadPoolExecutor,
    subtests : Subtests
):
    """
    Asserts that an update where no fetch has kept a part reads none and
    leaves every fetch's directory uncreated, so a later fetch still seeds
    each from a release.
    """
    table = Samples.over()

    assert table.update(cores) == {}

    for fetch in table.fetches:
        with subtests.test(fetch=fetch.directory.name):
            assert not fetch.directory.exists()


@mark.usefixtures("data")
def test_the_folder_sits_apart_from_every_directory_a_tar_packs(subtests: Subtests):
    """
    Asserts that the folder sits beside every fetch's directory rather than
    inside one, so no release's tar carries it.
    """
    assert Samples.folder().parent == Store().directory(Source.SWOT)

    for fetch in Samples.over().fetches:
        with subtests.test(fetch=fetch.directory.name):
            assert not Samples.folder().is_relative_to(fetch.directory)


@mark.usefixtures("data")
def test_the_samples_manifest_records_what_every_part_is_read_with(shore: Coastline):
    """
    Asserts that the manifest of the folder records each fetch's own
    manifest, the digest of the coastline each sample is measured from, the
    position of every gauge, the digest of each definition the read runs or
    takes a record from and of each module holding one, and the version of
    each library it reads with.
    """
    table    = Samples.over()
    sampling = table.sampling

    assert sampling.coastline == Fingerprint.digest(shore.path)
    assert list(sampling.gauges) == Catalog.shipped().written.select(
        "latitude",
        "longitude"
    ).rows()
    assert list(sampling.manifests) == [
        from_json(fetch.manifest) for fetch in table.fetches
    ]
    assert sampling.sources.keys() == {
        *Sampling.definitions,
        *(name.partition(":")[0] for name in Sampling.definitions)
    }
    assert sampling.versions == {
        name: version(name) for name in (
            "netCDF4", "numpy", "pandera", "polars", "scipy", "xarray"
        )
    }


@mark.usefixtures("staged")
def test_the_table_is_read_through_one_scan_of_every_file(
    monkeypatch : MonkeyPatch,
    table       : Samples
):
    """
    Asserts that reading the samples near the gauges scans every file it is
    given at once.
    """
    scanned = MagicMock(wraps=scan_parquet)
    monkeypatch.setattr(samples, "scan_parquet", scanned)
    near = table.near(50_000, Catalog.shipped().stations, table.tables).collect()

    scanned.assert_called_once_with(table.tables, schema=SampleSchema.empty().schema)
    assert near["level"].unique().to_list() == [Level.L2]


@mark.parametrize(
    "positions",
    [
        param([Position(43.0, -68.0)], id="one gauge"),
        param([Position(0.0, 0.0)], id="a gauge on a corner of the grid"),
        param(
            [Position(44.0, -68.0), Position(44.03, -68.03)],
            id = "two gauges sharing samples"
        ),
        param(
            [Position(43.0, -68.0), Position(62.0, -150.0)],
            id = "gauges of unequal boxes"
        ),
        param(
            [Position(-43.0, 172.0)],
            id = "a gauge south of the equator and east of Greenwich"
        ),
        param(
            [Position(43.0, -68.0), Position(-62.0, -150.0)],
            id = "a gauge farther south than another is north"
        )
    ]
)
@mark.usefixtures("data")
def test_near_reads_each_sample_beside_each_gauge_within_the_distance_once(
    positions: list[Position]
):
    """
    Asserts that the samples read near the gauges are exactly the pairs of
    a sample and a gauge the distance between them keeps, each pair once,
    wherever each gauge's box falls on the grid the samples are joined
    on, over samples just inside and just outside the distance in every
    direction from each gauge, and that each row holds the table's columns
    beside the gauge's key, its position, and the distance, every value
    alike once both are sorted, as a pairing of every sample with every
    gauge reads them, so the cells the scan keeps lose no sample.
    """
    azimuths = range(-180, 180, 15)
    gauges   = DataFrame(positions).with_row_index(KEY)
    tables   = kept(
        Level.L2,
        (
            sample(0.0, Level.L2, azimuth=azimuth, gauge=gauge, meters=meters)
            for gauge in positions
            for meters in (4_999, 5_001)
            for azimuth in azimuths
        )
    )
    within = read_parquet(tables).join(
        gauges.rename(
            {"latitude": "gauge_latitude", "longitude": "gauge_longitude"}
        ),
        how = "cross"
    ).with_columns(
        distance = Reach.RADIUS * Position(
            col("latitude"),
            col("longitude")
        ).separation(
            Position(col("gauge_latitude"), col("gauge_longitude"))
        )
    ).filter(col("distance") <= 5_000)

    read = Samples.near(5_000, gauges, tables).collect()

    assert within.height >= len(azimuths) * len(positions)
    assert read.columns == [
        *SampleSchema.columns(),
        KEY, "gauge_latitude", "gauge_longitude", "distance", "east", "north"
    ]
    assert_frame_equal(
        read.drop("east", "north").sort(read.columns[:-2]),
        within.select(read.columns[:-2]).sort(read.columns[:-2]),
        check_exact = True
    )


@mark.parametrize(
    ("azimuth", "east", "north"),
    [
        param(0.0, 0.0, 1_000.0, id="north"),
        param(90.0, 1_000.0, 0.0, id="east"),
        param(180.0, 0.0, -1_000.0, id="south"),
        param(-90.0, -1_000.0, 0.0, id="west")
    ]
)
@mark.usefixtures("data")
def test_near_splits_each_distance_east_and_north_of_its_gauge(
    azimuth : float,
    east    : float,
    north   : float
):
    """
    Asserts that a sample 1 km from its gauge toward each compass point lies
    that far east or north of the gauge, and that its two parts recombine
    into its distance.
    """
    tables = kept(Level.L2, [sample(0.0, Level.L2, azimuth=azimuth)])
    read   = Samples.near(5_000, Catalog.shipped().stations, tables).collect()
    near   = read.filter(col("distance") < 1_001)

    assert near["east"].item() == approx(east, abs=0.5)
    assert near["north"].item() == approx(north, abs=0.5)
    assert (near["east"] ** 2 + near["north"] ** 2).sqrt().item() == approx(
        near["distance"].item()
    )


@mark.usefixtures("data")
def test_near_reads_no_sample_where_it_is_given_no_gauge():
    """
    Asserts that reading the samples near no gauge holds no row.
    """
    tables = kept(Level.L2, [sample(0.0, Level.L2)])

    assert (
        Samples.near(5_000, Catalog.shipped().stations.clear(), tables)
               .collect()
               .is_empty()
    )


@mark.usefixtures("data")
def test_near_pairs_a_gauge_only_with_the_samples_beside_it(monkeypatch: MonkeyPatch):
    """
    Asserts that the join `Samples.near` reads through leaves out a sample
    more than twice the distance from a gauge in every direction, since the
    pairs it makes are what the step holds in memory. A separation reading
    every pair as no distance apart, and no offset either way, stands in, so
    the filter on the distance keeps each pair the join makes.
    """
    gauge  = Position(43.0, -68.0)
    tables = kept(
        Level.L2,
        (
            sample(0.0, Level.L2, azimuth=azimuth, gauge=gauge, meters=meters)
            for meters in (1_000, 11_000)
            for azimuth in (0, 90, 180, 270)
        )
    )
    monkeypatch.setattr(
        samples,
        "Position",
        MagicMock(
            **{
                "return_value.separation.return_value"    : lit(0.0),
                "return_value.track_offsets.return_value" : (lit(0.0), lit(0.0))
            }
        )
    )
    paired = (
        Samples.near(5_000, DataFrame([gauge]).with_row_index(KEY), tables)
               .collect()
    )

    assert paired.height == 4


def test_an_update_staging_no_part_sends_none_to_its_pool(
    staged : list[Path],
    table  : Samples
):
    """
    Asserts that an update finding every file up to date reads each count
    off its file's footer and sends nothing to its pool, so a pool of
    processes starts no worker.
    """
    assert table.update(Refusing()) == dict.fromkeys(staged, 6)


def test_an_update_stopped_partway_leaves_the_table_whole_and_keeps_what_it_staged(
    cores       : ThreadPoolExecutor,
    monkeypatch : MonkeyPatch,
    staged      : list[Path],
    table       : Samples
):
    """
    Asserts that an update staging every part again under what they are now
    read with, stopped after its first part, leaves each file of the table
    and its `manifest.json` as they were, and that the next update keeps the
    part the stopped one staged and swaps the whole new table in.
    """
    held = {path.name: path.read_bytes() for path in Samples.folder().iterdir()}
    monkeypatch.setattr(Sampling, "libraries", Sampling.libraries[1:])
    stopping = Stopping()

    with raises(KeyboardInterrupt):
        table.update(stopping)

    assert {path.name: path.read_bytes() for path in Samples.folder().iterdir()} == held

    written = {path: path.stat().st_mtime_ns for path in stopping.sent}

    assert table.update(cores) == dict.fromkeys(staged, 6)
    assert {path: path.stat().st_mtime_ns for path in stopping.sent} == written
    assert {path.parent for path in written} == {Samples.folder().resolve()}
    assert Store.matches(Samples.folder(), table.sampling)


@mark.usefixtures("staged")
def test_a_snapshot_of_the_folder_lists_every_samples_file(table: Samples):
    """
    Asserts that the folder's files are its `manifest.json` and the samples
    file of each part, and that a snapshot of the folder lists each samples
    file beside the manifest `update` recorded.
    """
    snapshot = Snapshot.of(table)

    assert table.files == [Store.manifest(Samples.folder()), *table.tables]
    assert snapshot.paths == table.tables
    assert snapshot.fingerprint.manifest == table.sampling.manifest


def test_staging_again_draws_only_the_count_of_parts_it_is_given(
    cores  : ThreadPoolExecutor,
    staged : list[Path],
    table  : Samples
):
    """
    Asserts that staging again draws the count of parts it is given from
    a fetch through the generator it is given, so with each kept file
    gone only the part that generator draws reads as differing where one
    is drawn.
    """
    first, second = staged
    table.table(first).unlink()
    table.table(second).unlink()

    assert {
        part.name: alike
        for part, alike in table.restaged((), cores, 1, Random(0)).items()
    } == {Random(0).sample(sorted([first, second]), 2)[0].name: False}


@mark.parametrize(
    ("edited", "kept"),
    [
        param(
            (
                '"""\nThe module, described anew.\n"""\n\nLIMIT = 2\n\n\n'
                'def read(value: int) -> int:\n    """\n    Reads anew.\n    """\n'
                "    # A comment.\n    return min(value,\n               LIMIT)\n\n\n"
                "def other() -> int:\n    return 3\n"
            ),
            True,
            id = "docstrings, a comment, the layout, and another function"
        ),
        param(
            (
                "LIMIT = 2\n\n\n"
                "def read(value: int) -> int:\n    return max(value, LIMIT)\n"
            ),
            False,
            id = "the function's code"
        ),
        param(
            (
                "LIMIT = 3\n\n\n"
                "def read(value: int) -> int:\n    return min(value, LIMIT)\n"
            ),
            False,
            id = "a statement outside every definition"
        )
    ]
)
def test_the_sources_a_read_runs_change_only_with_the_code_it_runs(
    edited      : str,
    kept        : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the digests `Sampling.sourced` reads stay the same
    across an edit to a docstring, a comment, the layout, or a function no
    read calls, and change with the code of a function a read calls or a
    statement outside every definition of its module.
    """
    (tmp_path / "before.py").write_text(
        (
            'LIMIT = 2\n\n\ndef read(value: int) -> int:\n    """\n    Reads.\n'
            '    """\n    return min(value, LIMIT)\n\n\n'
            "def other() -> int:\n    return 1\n"
        ),
        encoding = "utf-8"
    )
    (tmp_path / "after.py").write_text(edited, encoding="utf-8")
    monkeypatch.syspath_prepend(tmp_path)
    monkeypatch.setattr(Sampling, "definitions", ("after:read", "before:read"))
    digests = Sampling.sourced()

    assert (
        (digests["before"], digests["before:read"])
        == (digests["after"], digests["after:read"])
    ) is kept


@mark.parametrize(
    ("changed", "kept"),
    [
        param({"value": 2.5}, True, id="a method"),
        param({"member": "level3"}, False, id="a class body outside its methods"),
        param({"imported": "ceil"}, False, id="an import")
    ]
)
def test_a_module_digest_changes_with_its_classes_and_imports(
    changed : dict[str, object],
    kept    : bool
):
    """
    Asserts that the digest of a module stays the same across an edit to a
    method of a class it defines, whose code is its own, and changes with
    what the class defines outside its methods and with what it imports.
    """
    module = (
        "from enum import StrEnum\nfrom math import {imported} as rounding\n\n\n"
        'class Level(StrEnum):\n    L3 = "{member}"\n\n'
        "    def read(self) -> int:\n        return rounding({value})\n"
    ).format
    held = {"imported": "floor", "member": "l3", "value": 1.5}

    assert (
        Sampling.digest(parse(module(**held)))
        == Sampling.digest(parse(module(**held | changed)))
    ) is kept


def test_the_join_near_reads_through_hashes_only_the_gauges():
    """
    Asserts that the join `Samples.near` reads through is an equality join
    whose hash table holds the gauges, so the samples pass through it on the
    streaming engine without being gathered in memory, and that the samples
    are filtered on the key combining band and strip before they reach it.
    """
    plan = Samples.near(5_000, Catalog.shipped().stations, []).explain()

    assert "INNER JOIN" in plan
    assert "BUILD SIDE: ForceRight" in plan
    assert plan.index('(col("band") * 4294967296) + col("strip")') > plan.index(
        "LEFT PLAN ON"
    )
    assert 'RIGHT PLAN ON: [col("band"), col("strip")]' in plan


def test_the_sources_read_once_until_a_module_is_rewritten(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Sampling.sourced` returns the digests it read before while
    no module changes, and reads the new ones once a module's source does.
    """
    module = tmp_path / "rewritten.py"
    module.write_text("def read() -> int:\n    return 1\n", encoding="utf-8")
    monkeypatch.syspath_prepend(tmp_path)
    monkeypatch.setattr(Sampling, "definitions", ("rewritten:read",))
    shared = Sampling.sourced() is Sampling.sourced()
    before = Sampling.sourced()["rewritten:read"]
    module.write_text("def read() -> int:\n    return 2\n", encoding="utf-8")

    assert (shared, Sampling.sourced()["rewritten:read"] != before) == (True, True)


def test_the_sources_refuse_a_definition_its_module_does_not_hold(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that `Sampling.sourced` raises on a definition its module does
    not hold, naming it, rather than leaving its code out of the manifest.
    """
    (
        tmp_path / "held.py"
    ).write_text("def read() -> int:\n    return 1\n", encoding="utf-8")
    monkeypatch.syspath_prepend(tmp_path)
    monkeypatch.setattr(Sampling, "definitions", ("held:gone",))

    with raises(KeyError, match="held:gone"):
        Sampling.sourced()


@mark.usefixtures("data")
def test_voided_counts_what_a_void_term_removes_by_cycle_and_coast_band(table: Samples):
    """
    Asserts that, over Expert samples within 5 km of the gauge, a sample
    with no `load_tide_fes` counts as removed in the band of its coast
    distance beside the column behind it, one with no `ocean_tide_fes`
    alone is kept, a pass counts as removed only where it held at least
    `min_samples` eligible samples and fewer keep a height, and that a
    sample with no `ssh_karin_2`, one past 5 km, and one on the land side
    count nowhere.
    """
    tables = kept(
        Level.L2,
        [
            *(
                expert(
                    coast         = 500.0,
                    k             = k,
                    load_tide_fes = None if k < 4 else 0.0,
                    ocean         = k >= 3,
                    pass_number   = 214
                )
                for k in range(6)
            ),
            *(expert(
                coast       = 3_000.0,
                k           = k,
                ocean       = False,
                pass_number = 242
            ) for k in range(6)),
            *(expert(
                coast         = -100.0,
                k             = k,
                load_tide_fes = None,
                pass_number   = 270
            ) for k in range(4)),
            expert(
                coast         = 500.0,
                k             = 6,
                load_tide_fes = None,
                pass_number   = 214
            ) | {"ssh_karin_2": None},
            expert(
                coast         = 500.0,
                k             = 10,
                load_tide_fes = None,
                pass_number   = 214
            )
        ]
    )

    counted = (
        table.voided(PipelineConfig(), Catalog.shipped().stations, tables)
             .collect()
             .select(
                 "band",
                 "samples",
                 "removed",
                 "passes",
                 "removed_passes",
                 "empty_load_tide_fes",
                 "empty_ocean_tide_fes",
                 "cause_load_tide_fes",
                 "cause_ocean_tide_fes"
             )
    )

    assert counted.rows() == [
        ("0-1 km", 6, 4, 1, 1, 4, 3, 4, 3),
        ("2-5 km", 6, 0, 1, 0, 0, 6, 0, 0)
    ]


@mark.usefixtures("data")
def test_held_counts_the_passes_that_keep_enough_samples_and_sizes_the_empty_tide_terms(
    table: Samples
):
    """
    Asserts that, for the samples `voided` reads, a gauge's `passes` count
    the passes holding an eligible sample, its `held` count the ones that
    keep at least `min_samples` with a height, and its `empty` samples with
    no ocean tide keep theirs, sized by their load tide and the ocean share
    of their pole tide in millimeters.
    """
    tables = kept(
        Level.L2,
        [
            *(expert(
                coast         = 500.0,
                k             = k,
                load_tide_fes = None if k < 4 else 0.0,
                pass_number   = 214
            ) for k in range(6)),
            *(expert(
                coast       = 3_000.0,
                k           = k,
                load        = 0.002,
                ocean       = False,
                pass_number = 242,
                pole        = 0.01
            ) for k in range(6))
        ]
    )

    held = (
        table.held(PipelineConfig(), Catalog.shipped().stations, tables)
             .collect()
             .drop(KEY)
    )

    assert held.rows() == [(4, 6, 2, 1, approx(2.0), approx(10 * (1 - GROUND)))]


@mark.parametrize(
    ("coast", "band"),
    [
        param(1.0, "0-1 km", id="the first meter"),
        param(999.0, "0-1 km", id="below a kilometer"),
        param(1_000.0, "1-2 km", id="a kilometer"),
        param(2_000.0, "2-5 km", id="two kilometers"),
        param(5_000.0, "5-10 km", id="five kilometers"),
        param(10_000.0, "10+ km", id="ten kilometers")
    ]
)
@mark.usefixtures("data")
def test_voided_reads_each_coast_distance_into_the_band_it_opens(
    band  : str,
    coast : float,
    table : Samples
):
    """
    Asserts that a sample at each edge of `COAST_EDGES` counts in the band
    that edge opens, and that the one meter below it counts in the band
    before.
    """
    tables = kept(Level.L2, [expert(coast=coast, k=0, pass_number=214)])

    counted = table.voided(PipelineConfig(), Catalog.shipped().stations, tables)

    assert counted.collect()["band"].to_list() == [band]


@mark.usefixtures("data")
def test_held_keeps_a_pass_whose_height_count_is_exactly_min_samples(table: Samples):
    """
    Asserts that a pass with `min_samples` eligible samples, all with a
    height, is held, and one a void leaves with fewer than `min_samples`
    heights is not.
    """
    tables = kept(
        Level.L2,
        [
            *(expert(k=k, pass_number=214) for k in range(5)),
            *(
                expert(
                    k             = k,
                    load_tide_fes = None if k == 0 else 0.0,
                    pass_number   = 242
                )
                for k in range(5)
            )
        ]
    )

    held = (
        table.held(PipelineConfig(), Catalog.shipped().stations, tables)
             .collect()
             .select("removed", "passes", "held")
    )

    assert held.rows() == [(1, 2, 1)]


@mark.parametrize("name", ["height_cor_xover", "pole_tide", "solid_earth_tide"])
@mark.usefixtures("data")
def test_voided_removes_a_sample_whose_named_term_is_empty(name: str, table: Samples):
    """
    Asserts that an empty `name` removes a sample and counts against `name`,
    so each column `NULLED` names reaches the counts.
    """
    tables = kept(Level.L2, [expert(coast=500.0, k=0, pass_number=214) | {name: None}])

    counted = table.voided(PipelineConfig(), Catalog.shipped().stations, tables)

    assert counted.collect().select(
        "removed",
        f"empty_{name}",
        f"cause_{name}"
    ).rows() == [(1, 1, 1)]


@mark.usefixtures("data")
def test_voided_reads_the_expert_file_alone_and_keeps_a_short_pass(table: Samples):
    """
    Asserts that an Unsmoothed sample counts nowhere, and that a pass
    holding fewer than `min_samples` eligible samples, all with a height,
    counts as no removed pass.
    """
    tables = kept(
        Level.L2,
        [
            *(expert(coast=500.0, k=k, pass_number=214) for k in range(3)),
            sample(0.0, Level.L2, coast=500.0, meters=500.0, pass_number=214)
        ]
    )

    counted = table.voided(PipelineConfig(), Catalog.shipped().stations, tables)

    assert counted.collect().select(
        "band",
        "samples",
        "removed",
        "passes",
        "removed_passes"
    ).rows() == [("0-1 km", 3, 0, 1, 0)]


@mark.usefixtures("data")
def test_held_counts_each_cycle_of_a_pass_and_sizes_only_the_samples_off_the_ocean(
    table: Samples
):
    """
    Asserts that one pass number in three cycles counts as three passes, two
    of them held, and that `empty` and `load_mm` read only the samples with
    no ocean tide.
    """
    tables = kept(
        Level.L2,
        [
            *(expert(k=k, load=0.004, pass_number=214) for k in range(5)),
            *(
                expert(
                    k           = k,
                    load        = 0.002,
                    ocean       = False,
                    pass_number = 214
                )
                | {"cycle_number": 30}
                for k in range(4)
            ),
            *(
                expert(k=k, load=0.004, pass_number=214) | {"cycle_number": 31}
                for k in range(5)
            )
        ]
    )

    held = (
        table.held(PipelineConfig(), Catalog.shipped().stations, tables)
             .collect()
             .drop(KEY)
    )

    assert held.rows() == [(0, 4, 3, 2, approx(2.0), approx(0.0))]
