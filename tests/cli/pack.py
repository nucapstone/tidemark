"""
Pins the `tidemark pack` command, covering the tar it writes for each
source, the files each holds beneath the credits of its source, the ledger
it closes on, the tars and pieces of an earlier pack it clears, the pieces
a tar too large for one release file is written across, and each record
holding no file that it refuses before writing any tar.
"""

from common.cli      import invoke
from common.series   import saved, saved_levels, whole_month
from common.services import Answering, erddap_readings
from hashlib         import sha256
from importlib       import import_module
from pathlib         import Path
from polars          import col
from pytest          import MonkeyPatch, fixture, mark, param
from re              import escape, search
from shutil          import rmtree
from tarfile         import open as opened

from tidemark.cli.pack         import holders
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.frames    import KEY
from tidemark.geodesy.geoid    import GeoidGrid
from tidemark.geodesy.motion   import MidasTable
from tidemark.storage.releases import Credit, Pack, Release
from tidemark.storage.store    import Fingerprint, Store
from tidemark.swot.aviso       import AvisoSubset
from tidemark.swot.samples     import Samples
from tidemark.swot.schemas     import Subset

# `PACKED` names the files each tar holds below `data/` once `filled` fills the
# data root, beneath the `CREDITS.md` each opens on.
PACKED = {
    "coops.tar.zst": [
        "gauges/NWLON_8418150/20250601T000000Z--20250701T000000Z.parquet",
        "gauges/NWLON_8418150/manifest.json"
    ],

    "erddap.tar.zst": [
        "gauges/Hohonu_tide_Bath_ME/19700101T000000Z--20250603T000000Z.parquet",
        "gauges/Hohonu_tide_Bath_ME/manifest.json"
    ],

    "geoid.tar.zst" : ["geoid/manifest.json", "geoid/us_noaa_g2018u0.tif"],
    "gnss.tar.zst"  : ["gnss/manifest.json", "gnss/midas.IGS.txt"],

    "swot-expert.tar.zst": [
        "swot/l2/expert/manifest.json", "swot/l2/expert/pass.nc"
    ],

    "swot-l3-unsmoothed.tar.zst": [
        "swot/l3/unsmoothed/manifest.json", "swot/l3/unsmoothed/pass.nc"
    ],

    "swot-unsmoothed.tar.zst": [
        "swot/l2/unsmoothed/manifest.json", "swot/l2/unsmoothed/pass.nc"
    ]
}


@fixture
def filled(
    answering   : Answering,
    catalog     : Catalog,
    clone       : Store,
    landing     : Store,
    monkeypatch : MonkeyPatch
) -> Store:
    """
    Fills the data root with one month of the NOAA station at Portland, one
    range of the Hohonu gauge at Bath, the GEOID18 grid, NGL's table, and
    the manifest and one part of the fetch of each Level 2 file and of the
    Level 3 file, the files each source's tar packs, beside one file of the
    samples table, which no tar packs, with the station catalog narrowed to
    those two gauges and the command run from the folder holding it.

    Returns:
        The store holding them.
    """
    portland, bath = catalog.series("NWLON_8418150", "Hohonu_tide_Bath_ME")
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    saved(bath, readings=erddap_readings([0.2], [0]))
    for download in (GeoidGrid(), MidasTable()):
        Store.prepare(download.directory, download)
        download.write(b"held")
    for subset in [*Subset.packed(catalog), AvisoSubset.over(catalog)]:
        subset.prepare()
        (subset.directory / "pass.nc").write_bytes(b"part")

    Samples.folder().mkdir()
    (Samples.folder() / "pass.parquet").write_bytes(b"samples")

    narrowed = Catalog(
        stations = catalog.stations.filter(
            col(KEY).is_in(["NWLON_8418150", "Hohonu_tide_Bath_ME"])
        )
    )
    monkeypatch.setattr(
        import_module("tidemark.cli.pack").Catalog,
        "shipped",
        lambda: narrowed
    )

    return clone


def members(tar: Path) -> list[str]:
    """
    Lists the path of each entry the Zstandard tar at `tar` holds, in the
    order it holds them.
    """
    with opened(tar, "r:zst") as packed:
        return packed.getnames()


@mark.parametrize("each", list(Pack))
def test_each_holder_fingerprints_every_file_its_tar_packs(each: Pack, filled: Store):
    """
    Asserts that the fingerprint of the record holding each tar's files
    reads the text of its `manifest.json` beside the SHA-256 of every other
    file the tar packs, under the file's name, so the samples folder, a
    pack, and a run compare the same record.
    """
    (holder,) = [holder for holder in holders(Catalog.shipped()) if holder.pack is each]

    assert holder.fingerprint == Fingerprint(
        digests = {
            path.name: sha256(path.read_bytes()).hexdigest()
            for path in (filled.root / name for name in PACKED[each.asset])
            if path.name != "manifest.json"
        },
        manifest = Store.manifest(holder.directory).read_text(encoding="utf-8")
    )


def test_pack_clears_every_tar_and_piece_an_earlier_pack_left(filled: Store):
    """
    Asserts that a pack removes every file an earlier pack left in
    `data/packs/`, a piece past the new count and a tar no `Pack` names
    among them, before it writes the tars.
    """
    filled.packs.mkdir()
    for name in ("coops.tar.zst.9", "retired.tar.zst"):
        (filled.packs / name).write_bytes(b"stale")

    assert invoke("pack").code == 0
    assert sorted(path.name for path in filled.packs.iterdir()) == sorted(PACKED)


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
        import_module("tidemark.cli.pack").Catalog,
        "shipped",
        lambda: widened
    )

    result = invoke("pack")

    assert (result.code, result.refused) == (
        1,
        "data/gauges/NWLON_8413320 no file under it to pack · mise run "
        "data:fetch:gauges"
    )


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


def test_pack_writes_a_tar_past_the_largest_file_github_attaches_in_pieces(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a tar larger than the largest file GitHub attaches to a
    release is written across pieces, on a ledger row naming the bytes they
    hold between them and how many it takes.
    """
    monkeypatch.setattr(Release, "largest", 64)
    result = invoke("pack")
    pieces = Pack.COOPS.pieces({path.name for path in filled.packs.iterdir()})
    held   = sum((filled.packs / piece).stat().st_size for piece in pieces)

    assert (result.code, len(pieces) > 1) == (0, True)
    assert f" coops.tar.zst 2 file {held:,} bytes in {len(pieces)} pieces " in (
        result.unwrapped
    )


@mark.parametrize("pack", Pack)
def test_each_tar_carries_the_credits_every_holder_of_its_files_declares(
    catalog : Catalog,
    filled  : Store,
    pack    : Pack
):
    """
    Asserts that each tar is the one some record holding a source's files
    names, so `tidemark pack` writes every tar a release carries, and
    that it opens on a `CREDITS.md` holding the credits every such record
    declares alike.
    """
    (credit,) = {holder.credit for holder in holders(catalog) if holder.pack is pack}
    invoke("pack")

    with opened(filled.packs / pack.asset, "r:zst") as tar:
        assert (
            tar.extractfile(Credit.path)
               .read()
               .decode()
        ) == credit.text


@mark.parametrize(
    ("pack", "cited"),
    [
        param(Pack.COOPS, ("coops2026",), id="coops"),
        param(Pack.ERDDAP, ("gmri2026", "usgs1994"), id="erddap"),
        param(Pack.GEOID, ("ngs2019",), id="geoid"),
        param(Pack.GNSS, ("blewitt2018",), id="gnss"),
        param(Pack.SWOT_EXPERT, ("swot2025",), id="swot-expert"),
        param(Pack.SWOT_L3_UNSMOOTHED, ("aviso2024",), id="swot-l3-unsmoothed"),
        param(Pack.SWOT_UNSMOOTHED, ("swot2025",), id="swot-unsmoothed")
    ]
)
def test_each_tar_cites_the_entry_of_each_product_it_holds(
    catalog : Catalog,
    cited   : tuple[str, ...],
    pack    : Pack
):
    """
    Asserts that the credit every record holding a tar's files declares
    cites the entry in `docs/references.bib` of each product the tar holds,
    NGL's table through the study NGL asks its data products be cited by.
    """
    (credit,) = {holder.credit for holder in holders(catalog) if holder.pack is pack}

    assert credit.cited == cited


def test_pack_writes_one_tar_per_source_holding_each_file_it_keeps(filled: Store):
    """
    Asserts that every source takes one tar in `data/packs/`, holding
    `CREDITS.md` and then each file its fetch keeps under its path below
    `data/`, never a SWOT samples file, and that the command closes on
    `data/packs/` over a ledger row for each tar naming how many files of
    its source it holds and its size in bytes, above the page section that
    explains the weekly release.
    """
    result = invoke("pack")
    tars   = sorted(filled.packs.iterdir())

    assert (result.code, {tar.name: members(tar) for tar in tars}) == (
        0,
        {name: ["CREDITS.md", *files] for name, files in PACKED.items()}
    )
    assert search(
        r"^Packed data/packs/ \d+:\d\d:\d\d count each note ─+ "
        + escape(
            " ".join(
                f"{tar.name} {len(PACKED[tar.name])} file {tar.stat().st_size:,} bytes"
                for tar in tars
            )
        )
        + r" Read tidemark\.fyi/data/$",
        result.unwrapped
    )
