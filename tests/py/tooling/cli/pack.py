"""
Pins the `tidemark pack` command, covering the tar it writes for each
source, the files each holds, the notice setting how each was cut under
its name, the record pinning every file beside `parts.json`, the ledger
it closes on, the tars and pieces of an earlier pack it clears, the pieces
a tar too large for one release file is written across, and each record
holding no file that it refuses before writing any tar, beside the record of
what each tar was packed from, every tar a second pack keeps as it stands,
the one tar a change to what it was packed from writes again, what a Level
3 tar holds beside what the fetch cut, and the Level 3 tar of an earlier
release written again as the modified product.
"""

from collections.abc    import Callable
from common.cli         import CliRun, invoke
from common.coast       import coasted
from common.granules    import level3
from common.releases    import Releasing, tarred
from common.series      import saved, saved_levels, utc, whole_month
from common.services    import Answering, erddap_readings, taped
from common.snapshots   import snapshotted
from concurrent.futures import ThreadPoolExecutor
from hashlib            import sha256
from importlib          import import_module
from json               import dumps, loads
from pathlib            import Path
from polars             import DataFrame, col
from pytest             import MonkeyPatch, fixture, mark, param, raises
from re                 import escape, findall, search
from shutil             import rmtree
from tarfile            import open as opened
from unittest.mock      import Mock, call

from tidemark.analysis.geodesy.geoid     import GeoidGrid
from tidemark.analysis.geodesy.motion    import MidasTable
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.site.citations.licenses    import Licensing
from tidemark.site.citations.schemas     import Bibliography
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.responses   import Responses
from tidemark.sources.storage.oci        import (
    ArchivedSnapshot, LayerDescriptor, NOTICE_LAYER_MEDIA_TYPE, OciLayout,
    OciPuller, Provenance, SnapshotManifest
)
from tidemark.sources.storage.releases import Pack, Packed, Packs, Release, Tar, WrittenTar
from tidemark.sources.storage.store    import Fingerprint, Store
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Subset
from tidemark.tooling.cli.pack         import holders, records

pytestmark = [mark.reads("pyproject.toml"), mark.usefixtures("shelved")]

ANSWERED = "https://data.neracoos.org/erddap/info"
"""
The one address `filled` records an answer for.
"""

PART = "SWOT_L2_LR_SSH_Unsmoothed_012_007_20250601T000000_20250601T005112_PIC2_01.nc"
"""
The name `filled` gives the part of each SWOT file, of pass 7 in cycle 12.
"""

# `PACKED` names the files each tar holds below `data/` once `filled` fills the
# data root, and `RECORDS` the record of what each was packed from.
PACKED = {
    "catalog.tar.zst": sorted(
        [
            f"gauges/catalog/{sha256(ANSWERED.encode()).hexdigest()}",
            "gauges/catalog/answers.json", "gauges/catalog/manifest.json"
        ]
    ),

    "coast.tar.zst": ["coast/coastline.parquet", "coast/manifest.json"],

    "coops-predictions.tar.zst": [
        "gauges/predictions/8423898/2025.parquet",
        "gauges/predictions/8423898/manifest.json"
    ],

    "coops.tar.zst": [
        "gauges/NWLON_8418150/20250601T000000Z--20250701T000000Z.parquet",
        "gauges/NWLON_8418150/manifest.json"
    ],

    "erddap.tar.zst": [
        "gauges/Hohonu_tide_Bath_ME/19700101T000000Z--20250603T000000Z.parquet",
        "gauges/Hohonu_tide_Bath_ME/manifest.json"
    ],

    "geoid.tar.zst"           : ["geoid/manifest.json", "geoid/us_noaa_g2018u0.tif"],
    "gnss.tar.zst"            : ["gnss/manifest.json", "gnss/midas.IGS.txt"],
    "swot-expert-012.tar.zst" : [f"swot/l2/expert/{PART}"],
    "swot-expert.tar.zst"     : ["swot/l2/expert/manifest.json"],
    "swot-l3-unsmoothed-012.tar.zst" : [f"swot/l3/unsmoothed/{PART}"],
    "swot-l3-unsmoothed.tar.zst"     : ["swot/l3/unsmoothed/manifest.json"],
    "swot-unsmoothed-012.tar.zst"    : [f"swot/l2/unsmoothed/{PART}"],
    "swot-unsmoothed.tar.zst"        : ["swot/l2/unsmoothed/manifest.json"],

    "usgs.tar.zst": [
        "gauges/USGS_tide_Gardiner_ME/19700101T000000Z--20250603T000000Z.parquet",
        "gauges/USGS_tide_Gardiner_ME/manifest.json"
    ]
}
RECORDS = [f"{asset.removesuffix('.tar.zst')}.json" for asset in PACKED]


@fixture
def filled(
    answering   : Answering,
    catalog     : Catalog,
    clone       : Store,
    landing     : Store,
    monkeypatch : MonkeyPatch,
    pins        : Path,
    release     : Releasing
) -> Store:
    """
    Fills the data root with one recorded answer of the station catalog,
    the cut of the OpenStreetMap coastline, one month of the NOAA station
    at Portland, one year of the predicted tide at Fort Point, one range
    of the Hohonu gauge at Bath and one of the USGS gauge at Gardiner, the
    GEOID18 grid, NGL's table, and the manifest and one part of the fetch of
    each Level 2 file and of the Level 3 file, the files each source's tar
    packs, beside one file of the samples table, which no tar packs, with
    the station catalog narrowed to those three gauges, the command run from
    the folder holding it, and a repository that has published no release.

    Returns:
        The store holding them.
    """
    responses = Responses()
    Store.prepare(responses.directory, responses)
    taped(responses.directory, (ANSWERED, b"{}"))
    portland, bath, gardiner = catalog.series(
        "NWLON_8418150",
        "Hohonu_tide_Bath_ME",
        "USGS_tide_Gardiner_ME"
    )
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    predicted = CoopsPredictions(station="8423898")
    Store.prepare(predicted.directory, predicted)
    DataFrame({"time": [utc(2025, 1, 1)], "tide": [1.0]}).write_parquet(
        predicted.path(2025)
    )
    coasted()
    saved(bath, readings=erddap_readings([0.2], [0]))
    saved(gardiner, readings=erddap_readings([0.3], [0]))
    for download in (GeoidGrid(), MidasTable()):
        Store.prepare(download.directory, download)
        download.write(b"held")
    for subset in Subset.packed(catalog):
        subset.prepare()
        (subset.directory / PART).write_bytes(b"part")

    level = AvisoSubset.over(catalog)
    level.prepare()
    level3(level.directory / PART)
    monkeypatch.setattr(
        import_module("tidemark.tooling.cli.pack"),
        "pool",
        ThreadPoolExecutor
    )

    Samples.folder().mkdir()
    (Samples.folder() / "pass.parquet").write_bytes(b"samples")

    narrowed = Catalog(
        stations = catalog.stations.filter(
            col(KEY).is_in(
                ["NWLON_8418150", "Hohonu_tide_Bath_ME", "USGS_tide_Gardiner_ME"]
            )
        )
    )
    monkeypatch.setattr(
        import_module("tidemark.tooling.cli.pack").Catalog,
        "shipped",
        lambda: narrowed
    )

    return clone


def altered(store: Store, tar: Tar, **fields: object):
    """
    Rewrites the record of what `tar` was packed from with `fields` in place
    of its own.
    """
    path = store.packs / tar.packed
    path.write_text(dumps(loads(path.read_text(encoding="utf-8")) | fields))


def carrying_the_parts(filled: Store, released: Releasing, tmp_path: Path):
    """
    Serves a release whose Level 3 tar holds the parts `filled` wrote.
    """
    pack = Pack.SWOT_L3_UNSMOOTHED

    released(
        carried = {
            pack: tarred(
                pack,
                AvisoSubset.over().directory,
                directory = tmp_path,
                root      = filled.root
            )
        }
    )


@mark.parametrize("each", list(Pack))
def test_each_holder_fingerprints_every_file_its_tar_packs(each: Pack, filled: Store):
    """
    Asserts that the fingerprint of the record holding each tar's files
    reads the text of its `manifest.json` beside the SHA-256 of every other
    file the tar packs, under the file's name, so the samples folder, a
    pack, and a run compare the same record.
    """
    (holder,) = holders(Catalog.shipped())[each]

    assert holder.fingerprint == Fingerprint(
        digests = {
            path.name: sha256(path.read_bytes()).hexdigest()
            for path in (
                filled.root / name
                for asset in each.matching(PACKED)
                for name in PACKED[asset]
            )
            if path.name != "manifest.json"
        },
        manifest = Store.manifest(holder.directory).read_text(encoding="utf-8")
    )


def members(tar: Path) -> list[str]:
    """
    Lists the path of each entry the Zstandard tar at `tar` holds, in the
    order it holds them.
    """
    with opened(tar, "r:zst") as packed:
        return packed.getnames()


def noted(result: CliRun) -> set[str]:
    """
    Names each tar whose row in the ledger a pack closes on notes it kept.
    """
    return set(
        findall(
            r"(\S+\.tar\.zst) \d+ file [\d,]+ bytes(?: in \d+ (?:pieces|tars))?, kept",
            result.unwrapped
        )
    )


def stamps(store: Store) -> dict[str, tuple[int, int]]:
    """
    Reads the inode and the modification time of each tar and piece in
    `data/packs/`, which a tar written again changes and a kept tar keeps.
    """
    return {
        path.name: ((stat := path.stat()).st_ino, stat.st_mtime_ns)
        for path in store.packs.glob("*.tar.zst*")
    }


def test_a_pack_bundles_calval_cycles_400_and_above(filled: Store):
    """
    Asserts that frozen CalVal cycles (`cycle >= 400`) bundle into one
    `calval` archive per SWOT Level 2 pack (`swot-expert-calval.tar.zst` and
    `swot-unsmoothed-calval.tar.zst`).
    """
    for folder in ("swot/l2/expert", "swot/l2/unsmoothed"):
        for cycle in ("474", "500"):
            name = (
                f"SWOT_L2_LR_SSH_Unsmoothed_{cycle}_007_"
                "20230501T000000_20230501T005112_PIC2_01.nc"
            )
            (filled.root / folder / name).write_bytes(b"calval")

    assert invoke("pack").code == 0
    assert (filled.packs / "swot-expert-calval.tar.zst").is_file()
    assert (filled.packs / "swot-unsmoothed-calval.tar.zst").is_file()
    assert not (filled.packs / "swot-expert-474.tar.zst").exists()
    assert not (filled.packs / "swot-expert-500.tar.zst").exists()

    snap = SnapshotManifest.shipped()
    assert snap is not None
    assert snap.by_title["swot-expert-calval.tar.zst"].segment == "calval"
    assert snap.by_title["swot-expert-calval.tar.zst"].files == 2


def test_a_pack_bundles_settled_ten_cycle_science_decades(filled: Store):
    """
    Asserts that completed 10-cycle science decades (`001-010`) bundle into
    one archive per SWOT pack once a cycle in a newer decade (`012`) is
    present, while active-decade cycles (`012`) stay individual.
    """
    expert_dir = filled.root / "swot" / "l2" / "expert"
    for cycle in ("001", "010"):
        (expert_dir / PART.replace("_012_", f"_{cycle}_")).write_bytes(
            f"cycle-{cycle}".encode()
        )

    assert invoke("pack").code == 0
    assert (filled.packs / "swot-expert-001-010.tar.zst").is_file()
    assert (filled.packs / "swot-expert-012.tar.zst").is_file()
    assert not (filled.packs / "swot-expert-001.tar.zst").exists()
    assert not (filled.packs / "swot-expert-010.tar.zst").exists()

    snap = SnapshotManifest.shipped()
    assert snap is not None
    assert snap.by_title["swot-expert-001-010.tar.zst"].segment == "001-010"
    assert snap.by_title["swot-expert-001-010.tar.zst"].files == 2
    assert snap.by_title["swot-expert-012.tar.zst"].segment == "012"


def test_a_pack_carries_each_level_3_part_with_what_the_pipeline_adds(filled: Store):
    """
    Asserts that a pack adds what `AvisoSubset.added` names to the part a
    fetch cut, so the tar it writes holds no part as the fetch cut it.
    """
    assert invoke("pack").code == 0
    assert AvisoSubset.unmodified(
        filled.packs / "swot-l3-unsmoothed-012.tar.zst"
    ) == []


@mark.parametrize("pack", Pack)
def test_the_notice_sets_the_cut_every_holder_of_a_tar_s_files_declares(
    catalog : Catalog,
    filled  : Store,
    pack    : Pack
):
    """
    Asserts that each tar is the one some record holding a source's files
    names, so `tidemark pack` writes every tar a release carries, and
    that the notice sets how the fetch cut its files, as every such record
    declares alike, under the tar's name.
    """
    (credit,) = {holder.credit for holder in holders(catalog)[pack]}
    invoke("pack")

    assert f"## {pack.asset}\n\n{credit.cut}\n" in (
        filled.packs / Release.notice
    ).read_text(encoding="utf-8")


def test_a_pack_keeping_every_tar_clears_a_piece_an_earlier_pack_left_beside_them(
    filled: Store
):
    """
    Asserts that a pack keeping every tar as it stands still removes a file
    beside them that no record keeps, such as a piece past a tar's count.
    """
    invoke("pack")
    (filled.packs / "coops.tar.zst.9").write_bytes(b"stale")
    result = invoke("pack")

    assert (noted(result), sorted(path.name for path in filled.packs.iterdir())) == (
        {pack.asset for pack in Pack},
        sorted([*PACKED, *RECORDS, Release.notice])
    )


def test_a_pack_pins_every_file_it_leaves_and_keeps_each_in_the_cache(
    filled : Store,
    pins   : Path
):
    """
    Asserts that a pack assembles `.cache/oci/` offline, writes
    `snapshot.json` beside `parts.json`, seals every blob in the OCI layout,
    and passes `tidemark pack --check`.
    """
    assert invoke("pack").code == 0

    snapshot = SnapshotManifest.shipped()
    layout   = OciLayout()

    assert snapshot is not None
    assert snapshot.agrees(Origins.destination())
    assert layout.has_blob(snapshot.digest, verify=True)
    for layer in snapshot.layers:
        assert layout.has_blob(layer.digest, verify=True)
    assert invoke("pack", "--check").code == 0


def test_a_pack_refuses_a_tar_holding_a_part_as_the_fetch_cut_it(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a tar reading back with a part lacking what the pipeline
    adds fails the pack on a line naming the part and how to pack it again,
    unlinks the failing Level 3 archive without writing its sidecar, and
    still catches the unmodified part on a rerun.
    """
    monkeypatch.setattr(AvisoSubset, "derive", lambda *_: None)

    first = invoke("pack")

    assert first.code == 1
    assert f"swot/l3/unsmoothed/{PART}" in "".join(first.errors.split())
    assert "as the fetch cut it" in " ".join(first.errors.split())
    l3_cycle = Tar(cycle="012", pack=Pack.SWOT_L3_UNSMOOTHED)
    assert not (filled.packs / l3_cycle.asset).exists()
    assert not (filled.packs / l3_cycle.packed).exists()

    second = invoke("pack")

    assert second.code == 1
    assert f"swot/l3/unsmoothed/{PART}" in "".join(second.errors.split())
    assert not (filled.packs / l3_cycle.asset).exists()
    assert not (filled.packs / l3_cycle.packed).exists()


def test_a_pack_runs_fully_offline_without_gh_or_oras(
    filled   : Store,
    released : Releasing
):
    """
    Asserts that `tidemark pack` runs 100% offline with zero `gh` or `oras`
    subprocesses even when GitHub auth is unavailable.
    """
    released(refused="HTTP 401: Bad credentials")

    assert invoke("pack").code == 0
    assert SnapshotManifest.shipped() is not None


def test_a_second_pack_adds_only_to_a_part_that_needs_it(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a pack over parts already holding what the pipeline adds
    adds nothing to them, and one over a further part adds to that part
    alone.
    """
    assert invoke("pack").code == 0

    further = AvisoSubset.over().directory / PART.replace("_012_", "_013_")
    level3(further)
    original = AvisoSubset.derive
    added    = []

    monkeypatch.setattr(
        AvisoSubset,
        "derive",
        lambda *given: (added.append(given[-1]), original(*given))
    )

    assert invoke("pack").code == 0
    assert invoke("pack").code == 0
    assert [[path.name for path in batch] for batch in added] == [[further.name]]
    assert added[0][0] != further


def test_a_second_pack_keeps_every_tar_as_it_stands(filled: Store):
    """
    Asserts that a pack finding every tar beside a record reading the same
    as what it would pack the tar from writes no tar again, keeping each tar
    as it stands without decompressing it, on a ledger row noting each kept.
    """
    invoke("pack")
    before, result, after = stamps(filled), invoke("pack"), stamps(filled)

    assert (result.code, after, noted(result)) == (
        0, before,
        {pack.asset for pack in Pack}
    )


def test_a_second_pack_leaves_the_cached_notice_of_the_first_under_its_digest(
    filled      : Store,
    monkeypatch : MonkeyPatch,
    pins        : Path
):
    """
    Asserts that a pack writing a notice that reads otherwise leaves the
    notice the first pack kept in `.cache/oci/` holding the bytes its digest
    names.
    """
    invoke("pack")
    first   = SnapshotManifest.shipped().notice
    shipped = Licensing.notice
    monkeypatch.setattr(
        Licensing,
        "notice",
        lambda licensing, *given: shipped(licensing, *given) + "\nRead otherwise.\n"
    )
    invoke("pack")

    assert Fingerprint.digest(OciLayout().blob(first.hexdigest)) == first.hexdigest


def test_a_second_pack_skips_unmodified_check_for_kept_l3_tars(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `AvisoSubset.unmodified` runs only on newly written Level 3
    archives and is skipped for kept archives on a second pack.
    """
    assert invoke("pack").code == 0

    called = []
    monkeypatch.setattr(
        AvisoSubset,
        "unmodified",
        classmethod(lambda cls, tar: called.append(tar) or [])
    )

    assert invoke("pack").code == 0
    assert called == []


@mark.parametrize(
    "written, files",
    [
        param({}, 3, id="parts alone"),
        param({"manifest.json": b"{}"}, 3, id="manifest"),
        param({"revisions.json": b"[]"}, 4, id="revisions")
    ]
)
def test_a_pass_arriving_in_one_cycle_writes_that_cycle_s_tar_alone(
    files   : int,
    filled  : Store,
    written : dict[str, bytes]
):
    """
    Asserts that a part of a further cycle reaching a SWOT file's directory
    writes that cycle's tar beside the ones a pack kept, keeping the tar of
    every earlier cycle in the same bytes, and the file's own tar too unless
    the fetch wrote the manifest or the record of revisions again, which
    only that tar holds.
    """
    invoke("pack")
    before = stamps(filled)
    subset = Subset.packed(Catalog.shipped())[0]
    for name, held in {PART.replace("_012_", "_013_"): b"further", **written}.items():
        (subset.directory / name).write_bytes(held)

    result = invoke("pack")
    after  = stamps(filled)

    assert result.code == 0
    assert {name for name in after if after[name] != before.get(name)} == {
        f"{subset.pack}-013.tar.zst",
        *([subset.pack.asset] if written else [])
    }
    assert f"{subset.pack.asset} {files} file" in result.unwrapped
    assert f"in 3 tars, {1 if written else 2} kept" in result.unwrapped


@mark.parametrize("asset", PACKED)
def test_each_tar_is_recorded_beside_what_it_was_packed_from(asset: str, filled: Store):
    """
    Asserts that each tar is written beside the record of what it was
    packed from, the fingerprint of the files it holds of each record under
    the record's directory below `data/`, with no manifest for a cycle's
    tar, which holds none, and the whole record's for a tar of a pack
    `Pack.cycled` leaves out.
    """
    invoke("pack")
    (pack,) = [each for each in Pack if each.matching([asset])]
    (tar,)  = pack.tars([asset])
    files   = [filled.root / name for name in PACKED[asset]]

    recorded = Packed.recorded(filled.packs, tar)
    assert recorded is not None
    assert recorded.fingerprints == frozendict(
        {
            str(holder.directory.relative_to(filled.root)): (
                Fingerprint.read(holder.directory, files).model_copy(
                    update = {"manifest": None} if tar.cycle else {}
                )
                if pack.cycled
                else holder.fingerprint
            )
            for holder in holders(Catalog.shipped())[pack]
        }
    )
    assert recorded.digest == f"sha256:{Fingerprint.digest(filled.packs / asset)}"
    assert recorded.size == (filled.packs / asset).stat().st_size
    assert recorded.uncompressed_size and recorded.uncompressed_size > 0
    assert recorded.file_count == len(files)


def test_a_tar_cut_short_leaves_no_record_so_the_next_pack_writes_it_again(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a pack stopped while it writes a tar leaves no record of
    what that tar was packed from, since the record is written once the tar
    is whole, so the next pack writes that tar again and keeps every other.
    """
    invoke("pack")
    MidasTable().write(b"revised")
    writing = Tar.write_measured

    def failing(tar: Tar, *arguments: object, **options: object) -> WrittenTar:
        """
        Writes `tar` as `Tar.write_measured` does, except the tar of NGL's
        table, whose write fails as a full disk fails it.
        """
        if tar.pack is Pack.GNSS:
            raise OSError("No space left on device")

        return writing(tar, *arguments, **options)

    monkeypatch.setattr(Tar, "write_measured", failing)

    with raises(OSError):
        invoke("pack")

    assert not (filled.packs / Pack.GNSS.tar.packed).exists()

    monkeypatch.setattr(Tar, "write_measured", writing)

    assert noted(invoke("pack")) == {pack.asset for pack in Pack} - {Pack.GNSS.asset}


def test_interrupted_derivation_preserves_the_live_parts(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    A failure after writing a part must leave the active generation intact.
    """
    live     = AvisoSubset.over().directory / PART
    original = live.read_bytes()
    assert original

    def interrupted(self: AvisoSubset, coast: object, cores: object, paths: list[Path]):
        paths[0].write_bytes(b"incomplete")
        raise RuntimeError("interrupted derivation")

    monkeypatch.setattr(AvisoSubset, "derive", interrupted)
    with raises(RuntimeError, match="interrupted derivation"):
        invoke("pack")
    assert live.read_bytes() == original


def test_no_tar_is_held_for_predictions_no_head_reads(monkeypatch: MonkeyPatch):
    """
    Asserts that `holders` leaves out the predicted tide's tar where no
    head reads a NOAA station, so a pack takes no credit from a tar with
    no record.
    """
    monkeypatch.setattr(
        import_module("tidemark.tooling.cli.pack"),
        "PipelineConfig",
        lambda: PipelineConfig(heads={})
    )

    held = holders(Catalog.shipped())

    assert Pack.COOPS_PREDICTIONS not in held
    assert all(held.values())


def test_pack_clears_every_tar_and_piece_an_earlier_pack_left(filled: Store):
    """
    Asserts that a pack removes every file an earlier pack left in
    `data/packs/` beside no record of what it was packed from, a piece past
    the new count and a tar no `Pack` names among them, before it writes
    each tar beside its record.
    """
    filled.packs.mkdir()
    for name in ("coops.tar.zst.9", "retired.tar.zst"):
        (filled.packs / name).write_bytes(b"stale")

    assert invoke("pack").code == 0
    assert sorted(path.name for path in filled.packs.iterdir()) == sorted(
        [*PACKED, *RECORDS, Release.notice]
    )


def test_pack_refuses_a_station_holding_no_file_beside_one_holding_files(
    catalog     : Catalog,
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a NOAA station holding no file is refused even where
    another station fills the same tar, so no tar ships short of a record.
    """
    widened = Catalog(
        stations = catalog.stations.filter(
            col(KEY).is_in(["NWLON_8413320", "NWLON_8418150", "Hohonu_tide_Bath_ME"])
        )
    )
    monkeypatch.setattr(
        import_module("tidemark.tooling.cli.pack").Catalog,
        "shipped",
        lambda: widened
    )

    result = invoke("pack")

    assert (result.code, result.refused) == (
        1,
        "data/gauges/NWLON_8413320 no file under it to pack · mise run "
        "data:fetch:gauges"
    )


def test_pack_refuses_a_tar_falling_under_no_source_before_writing_any_tar(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark pack` exits 1 writing no tar where the
    declaration lists no source under a tar, naming the tar.
    """
    licensing = Licensing.shipped()
    monkeypatch.setattr(
        Licensing,
        "shipped",
        classmethod(
            lambda cls: licensing.model_copy(
                update = {
                    "sources": {
                        key: each
                        for key, each in licensing.sources.items()
                        if not each.carries(Pack.GNSS.asset)
                    }
                }
            )
        )
    )

    result = invoke("pack")

    assert result.code == 1
    assert Pack.GNSS.asset in result.errors
    assert "falls under no source" in result.errors
    assert not {*filled.packs.glob("*.zst")}


def test_pack_refuses_a_tar_holding_a_source_with_no_established_terms(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark pack` exits 1 writing no tar where the
    declaration lists a source with no terms under a tar, naming the tar and
    the source.
    """
    licensing = Licensing.shipped()
    source    = licensing.sources["usgs1994"].model_copy(
        update = {"name": "Unlisted", "terms": None, "assets": (Pack.COOPS.asset,)}
    )
    monkeypatch.setattr(
        Licensing,
        "shipped",
        classmethod(
            lambda cls: licensing.model_copy(
                update = {"sources": {**licensing.sources, "unlisted": source}}
            )
        )
    )

    result = invoke("pack")

    assert result.code == 1
    assert Pack.COOPS.asset in result.errors
    assert "Unlisted" in result.errors
    assert not {*filled.packs.glob("*.zst")}


def test_pack_refuses_every_record_holding_no_file_before_writing_any_tar(
    filled: Store
):
    """
    Asserts that a gauge, the grid, the table, or a SWOT file whose fetch
    keeps no file under `data/` beyond its `manifest.json` exits 1 on a
    failure line for each, naming its directory and the fetch that fills it,
    writing no tar, clearing no earlier one, and closing on no ledger.
    """
    rmtree(filled.root / "gauges" / "Hohonu_tide_Bath_ME")
    rmtree(GeoidGrid().directory)
    MidasTable().path.unlink()
    filled.packs.mkdir()
    (filled.packs / "coops.tar.zst").write_bytes(b"earlier")

    result = invoke("pack")

    assert (result.code, result.output, result.refused) == (
        1,
        "",
        "data/gauges/Hohonu_tide_Bath_ME no file under it to pack · mise run "
        "data:fetch:gauges Failed ▌ data/geoid no file under it to pack · mise run "
        "data:fetch:geoid Failed ▌ data/gnss/ no file under it to pack · mise run "
        "data:fetch:gnss --refresh"
    )
    assert [path.name for path in filled.packs.iterdir()] == ["coops.tar.zst"]


def test_pack_with_hold_carries_forward_prior_layers_and_refuses_missing_prior(
    filled: Store
):
    """
    Asserts that `tidemark pack --hold <pack>` fails when no prior
    `snapshot.json` holds that pack, and once packed, carries forward the
    held pack's prior layer descriptors while repacking other changed packs.
    """
    refused = invoke("pack", "--hold", "gnss")
    assert refused.code == 1
    assert "cannot hold gnss" in refused.refused

    assert invoke("pack").code == 0
    first = SnapshotManifest.shipped()
    assert first is not None

    MidasTable().write(b"mutated-while-held")
    (filled.root / PACKED[Pack.COOPS.asset][0]).write_bytes(b"updated-coops")

    assert invoke("pack", "--hold", "gnss").code == 0
    second = SnapshotManifest.shipped()
    assert second is not None
    assert second.by_title["gnss.tar.zst"] == first.by_title["gnss.tar.zst"]
    assert second.by_title["coops.tar.zst"] != first.by_title["coops.tar.zst"]
    assert second.digest != first.digest


def test_pack_writes_every_source_s_notice_beside_the_tars(
    filled     : Store,
    references : Bibliography
):
    """
    Asserts that `tidemark pack` writes `Release.notice` beside the tars
    from the declaration and the cut of each tar, and that a second pack
    keeps it in place.
    """
    written = Licensing.shipped().notice(
        references,
        {
            each.asset: records[0].credit.cut
            for each, records in holders(Catalog.shipped()).items()
        }
    )
    invoke("pack")
    assert (filled.packs / Release.notice).read_text(encoding="utf-8") == written

    invoke("pack")
    assert (filled.packs / Release.notice).read_text(encoding="utf-8") == written


@mark.parametrize(
    ("changed", "change"),
    [
        param(
            Pack.COOPS.tar,
            lambda store, monkeypatch: (
                store.root / PACKED[Pack.COOPS.asset][0]
            ).write_bytes(b"revised"),
            id = "a file the tar holds"
        ),
        param(
            Pack.GEOID.tar,
            lambda store, monkeypatch: Store.manifest(GeoidGrid().directory).write_text(
                "{}",
                encoding = "utf-8"
            ),
            id = "a manifest"
        ),
        param(
            Tar(cycle="012", pack=Pack.SWOT_EXPERT),
            lambda store, monkeypatch: altered(
                fingerprints = {},
                store        = store,
                tar          = Tar(cycle="012", pack=Pack.SWOT_EXPERT)
            ),
            id = "the fingerprints"
        ),
        param(
            Pack.ERDDAP.tar,
            lambda store, monkeypatch: (
                store.packs / Pack.ERDDAP.tar.packed
            ).write_text("{"),
            id = "a record that is not JSON"
        ),
        param(
            Pack.SWOT_UNSMOOTHED.tar,
            lambda store, monkeypatch: (
                store.packs / Pack.SWOT_UNSMOOTHED.asset
            ).unlink(),
            id = "the tar missing"
        )
    ]
)
def test_a_pack_writes_again_only_the_tar_whose_record_reads_otherwise(
    change      : Callable[[Store, MonkeyPatch], object],
    changed     : Tar,
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a change to a file a tar holds, to a manifest, or to
    the fingerprints a record names, a record that is not JSON, and a tar
    missing each write that tar again on the next pack, keeping every other
    tar as it stands and noting it kept on its ledger row.
    """
    invoke("pack")
    before = stamps(filled)
    change(filled, monkeypatch)
    result = invoke("pack")
    after  = stamps(filled)

    assert (
        result.code,
        {name for name in before if after.get(name) != before[name]}
    ) == (
        0,
        set(
            changed.pieces(before)
        )
    )
    assert noted(result) == {pack.asset for pack in Pack} - {changed.pack.asset}


def test_pack_writes_one_tar_per_source_holding_each_file_it_keeps(filled: Store):
    """
    Asserts that every source takes one tar in `data/packs/`, and each SWOT
    file one more for each cycle holding that cycle's parts, holding each
    file its fetch keeps under its path below `data/`, never a SWOT samples
    file, and that the command closes on `data/packs/` over a ledger row for
    each source naming how many files its tars hold, their size in bytes,
    and how many tars they take where they take more than one, above the
    page section that explains the release.
    """
    result = invoke("pack")
    tars   = {tar.name: tar for tar in sorted(filled.packs.glob("*.tar.zst"))}
    rows   = {
        pack: (
            sum(len(PACKED[name]) for name in pack.matching(PACKED)),
            sum(tars[name].stat().st_size for name in pack.matching(PACKED)),
            len(pack.matching(PACKED))
        )
        for pack in Pack
    }

    assert (result.code, {name: members(tar) for name, tar in tars.items()}) == (
        0, PACKED
    )
    assert search(
        r"^Packed data/packs/ \d+:\d\d:\d\d count each note ─+ "
        + escape(
            " ".join(
                f"{pack.asset} {files} file {size:,} bytes"
                + (f" in {count} tars" if count > 1 else "")
                for pack, (files, size, count) in rows.items()
            )
        )
        + r" Read tidemark\.fyi/data/$",
        result.unwrapped
    )


def test_packing_and_verification_lock_data_before_the_repository(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Observe the data lock at the instant each command requests publication.
    """
    from contextlib               import AbstractContextManager
    from tidemark.sources.storage import atomic
    from tidemark.tooling.release.verify import prove_in_process

    locked = atomic.locked
    order  = []

    def observed(directory: Path) -> AbstractContextManager[None]:

        if directory == Store.repository():
            order.append(filled.root in getattr(atomic.HELD, "directories", set()))
        return locked(directory)

    monkeypatch.setattr(atomic, "locked", observed)
    assert invoke("pack").code == 0
    assert order[-1]
    order.clear()

    def stop():
        raise RuntimeError("reached verification")

    monkeypatch.setattr(Origins, "shipped", staticmethod(stop))
    with raises(RuntimeError, match="reached verification"):
        prove_in_process(Store.repository())
    assert order == [True]


def test_the_bibliography_is_read_once_for_the_notice(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark pack` reads `references.bib` once, however many
    tars it writes.
    """
    read = Mock(wraps=Bibliography.read)
    monkeypatch.setattr(Bibliography, "read", read)
    invoke("pack")

    assert read.call_args_list == [call(Bibliography.located())]


@mark.parametrize(
    ("named", "said"),
    [
        param("2020-01-01", "names no release to seed from", id="unread"),
        param("0.4.0", "carries no whole", id="no-tar")
    ]
)
def test_the_tar_of_an_earlier_release_refuses_a_release_it_cannot_read(
    filled   : Store,
    named    : str,
    released : Releasing,
    said     : str,
    tmp_path : Path
):
    """
    Asserts that `--release` fails on one line where `gh` cannot read the
    release or the release carries no Level 3 tar, writing no tar.
    """
    other = tmp_path / Pack.COOPS.asset
    other.write_bytes(b"tar")
    released(carried={Pack.COOPS: [other]})

    result = invoke("pack", "--release", named)

    assert result.code == 1
    assert said in " ".join(result.errors.split())
    assert not (Store.cache("repacked") / "0.4.0").exists()


def test_the_records_read_now_match_those_a_pack_wrote_until_data_changes(
    filled: Store
):
    """
    Asserts that `records` reads, without writing a tar, the record a pack
    wrote beside each tar while `data/` stands as the pack read it, and
    reads another for the tar holding a file once that file changes.
    """
    invoke("pack")
    names   = [path.name for path in filled.packs.iterdir()]
    written = {
        tar: Packed.recorded(filled.packs, tar).fingerprints
        for pack in Pack
        for tar in pack.tars(names)
    }
    before = {tar: record.fingerprints for tar, record in records(
        Catalog.shipped()
    ).items()}
    (filled.root / PACKED[Pack.COOPS.asset][0]).write_bytes(b"changed")
    after = {tar: record.fingerprints for tar, record in records(
        Catalog.shipped()
    ).items()}

    assert (before, [tar.asset for tar in after if after[tar] != before[tar]]) == (
        written,
        [Pack.COOPS.asset]
    )


@mark.parametrize(
    "written, problem",
    [
        param(None, "pins no snapshot", id="no record"),
        param(
            b"other parts",
            "pins the snapshot packed beside another parts.json",
            id = "another parts.json"
        ),
        param(b"parts", None, id="agreeing")
    ]
)
@mark.usefixtures("pins")
def test_a_check_of_the_pins_compares_them_with_parts_json_alone(
    problem  : str | None,
    recorded : Path,
    written  : bytes | None
):
    """
    Asserts that `--check` exits 1 naming `snapshot.json` where the
    package ships none or one pinning the snapshot packed beside another
    `parts.json`, and exits 0 printing nothing where the digest it records
    is that of `parts.json`, reading no data.
    """
    recorded.write_bytes(b"parts")

    if written is not None:
        recorded.with_name("other").write_bytes(written)
        notice = LayerDescriptor(
            digest            = "sha256:" + "0" * 64,
            files             = 1,
            media_type        = NOTICE_LAYER_MEDIA_TYPE,
            pack              = None,
            role              = "notice",
            size              = 1,
            title             = Release.notice,
            uncompressed_size = 1
        )
        SnapshotManifest(
            compressed_bytes   = 1,
            digest             = "sha256:" + "1" * 64,
            layers             = (notice,),
            notice             = notice,
            parts_sha256       = Fingerprint.digest(recorded.with_name("other")),
            uncompressed_bytes = 1
        ).write()

    result = invoke("pack", "--check")

    assert (
        result.code,
        problem and problem in result.refused,
        "mise run data:pack, then commit snapshot.json" in result.refused
    ) == (int(problem is not None), problem and True, problem is not None)


@mark.parametrize(
    "written, expected_code, problem",
    [
        param(b"parts", 0, None, id="legacy-packs-agrees"),
        param(
            b"other parts",
            1,
            "pins the tars packed beside another parts.json",
            id = "legacy-packs-differs"
        )
    ]
)
@mark.usefixtures("pins")
def test_a_check_falls_back_to_packs_json_when_snapshot_json_is_absent(
    expected_code : int,
    problem       : str | None,
    recorded      : Path,
    written       : bytes
):
    """
    Asserts that `--check` falls back to `packs.json` when no
    `snapshot.json` is shipped yet, exiting 0 where `packs.json` agrees with
    `parts.json` and exiting 1 naming the mismatch otherwise.
    """
    recorded.write_bytes(b"parts")
    other = recorded.with_name("other")
    other.write_bytes(written)
    Packs(assets=frozendict(), parts=Fingerprint.digest(other)).write()

    result = invoke("pack", "--check")

    assert result.code == expected_code
    if problem is not None:
        assert problem in result.refused
        assert "mise run data:pack, then commit snapshot.json" in result.refused


@mark.parametrize("own", [True, False])
@mark.parametrize("available", [True, False])
def test_repacking_resolves_the_snapshot_before_reading_release_assets(
    available   : bool,
    cataloged   : dict[str, ArchivedSnapshot],
    filled      : Store,
    monkeypatch : MonkeyPatch,
    own         : bool,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that a cached Level 3 layer needs no release lookup and only an
    unavailable catalog layer permits the original tars as a fallback.
    """
    pack  = Pack.SWOT_L3_UNSMOOTHED
    files = {
        path.relative_to(filled.root).as_posix(): path.read_bytes()
        for path in AvisoSubset.over().directory.iterdir()
        if path.is_file()
    }
    snapshot = snapshotted(OciLayout(), {pack: files}, root=tmp_path / "snapshot")
    if own:
        monkeypatch.setattr(
            SnapshotManifest,
            "at",
            classmethod(lambda cls, ref: snapshot)
        )
    else:
        cataloged["0.4.0"] = ArchivedSnapshot(
            provenance = Provenance.PARTS,
            published  = False,
            snapshot   = snapshot
        )
    if not available:
        from tidemark.sources.storage.exceptions import Unseeded
        monkeypatch.setattr(
            OciPuller,
            "pull_layers",
            Mock(side_effect=Unseeded("denied"))
        )
    carrying_the_parts(filled, released, tmp_path)

    result = invoke("pack", "--release", "0.4.0")

    assert result.code == int(own and not available)
    assert bool(released.calls) == (not own and not available)
    assert (Store.cache(
        "repacked"
    ) / "0.4.0" / pack.asset).is_file() == (result.code == 0)


def test_the_tar_of_an_earlier_release_clears_a_piece_an_earlier_run_left(
    filled   : Store,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `--release` leaves no piece of an earlier run beside the
    tar it writes, which an upload from that directory would carry.
    """
    carrying_the_parts(filled, released, tmp_path)
    stale = Store.cache("repacked") / "0.4.0" / f"{Pack.SWOT_L3_UNSMOOTHED.asset}.3"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"piece")

    assert invoke("pack", "--release", "0.4.0").code == 0
    assert not stale.exists()


def test_the_tar_of_an_earlier_release_is_written_again_as_the_modified_product(
    filled   : Store,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `--release` writes the release's Level 3 tar under the
    repacked cache holding the manifest it held in the same bytes, every
    part holding what the pipeline adds, leaving the parts under `data/` and
    `data/packs/` as they were.
    """
    pack     = Pack.SWOT_L3_UNSMOOTHED
    subset   = AvisoSubset.over()
    held     = (subset.directory / PART).read_bytes()
    manifest = (subset.directory / "manifest.json").read_bytes()

    carrying_the_parts(filled, released, tmp_path)

    result = invoke("pack", "--release", "0.4.0")
    tar    = Store.cache("repacked") / "0.4.0" / pack.asset

    assert result.code == 0
    assert f"{pack.asset} 2 file" in result.unwrapped
    assert AvisoSubset.unmodified(tar) == []
    assert (subset.directory / PART).read_bytes() == held
    assert not filled.packs.exists()

    with opened(tar, "r:zst") as written:
        assert written.getnames() == [
            f"swot/l3/unsmoothed/{PART}",
            "swot/l3/unsmoothed/manifest.json"
        ]
        assert written.extractfile(
            "swot/l3/unsmoothed/manifest.json"
        ).read() == manifest


def test_the_tar_of_an_earlier_release_refuses_a_missing_coastline_first(
    filled   : Store,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `--release` names the missing coastline before it downloads
    any of the release's tar.
    """
    carrying_the_parts(filled, released, tmp_path)
    rmtree(filled.root / "coast")

    with raises(FileNotFoundError, match="coastline"):
        invoke("pack", "--release", "0.4.0")

    assert "download" not in {call[2] for call in released.calls}


def test_the_tar_of_an_earlier_release_refuses_a_part_as_the_fetch_cut_it(
    filled      : Store,
    monkeypatch : MonkeyPatch,
    released    : Releasing,
    tmp_path    : Path
):
    """
    Asserts that `--release` fails on a line naming the part where the tar
    it wrote reads back with a part lacking what the pipeline adds.
    """
    carrying_the_parts(filled, released, tmp_path)
    monkeypatch.setattr(AvisoSubset, "derive", lambda *_: None)

    result = invoke("pack", "--release", "0.4.0")

    assert result.code == 1
    assert f"swot/l3/unsmoothed/{PART}" in "".join(result.errors.split())
