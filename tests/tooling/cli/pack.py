"""
Pins the `tidemark pack` command, covering the tar it writes for each
source, the files each holds beneath the credits of its source, the ledger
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
from common.releases    import CREDIT, Releasing, tarred
from common.series      import saved, saved_levels, whole_month
from common.services    import Answering, erddap_readings, taped
from concurrent.futures import ThreadPoolExecutor
from hashlib            import sha256
from importlib          import import_module
from json               import dumps, loads
from pathlib            import Path
from polars             import col
from pytest             import MonkeyPatch, fixture, mark, param, raises
from re                 import escape, findall, search
from shutil             import rmtree
from tarfile            import open as opened
from unittest.mock      import Mock, call

from tidemark.analysis.geodesy.geoid   import GeoidGrid
from tidemark.analysis.geodesy.motion  import MidasTable
from tidemark.site.citations.licenses  import Licensing
from tidemark.site.citations.schemas   import Bibliography
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.responses import Responses
from tidemark.sources.storage.releases import Credit, Pack, Packed, Release
from tidemark.sources.storage.store    import Fingerprint, Store
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Subset
from tidemark.tooling.cli.pack         import holders

ANSWERED = "https://data.neracoos.org/erddap/info"
"""
The one address `filled` records an answer for.
"""

# `PACKED` names the files each tar holds below `data/` once `filled` fills the
# data root, beneath the `CREDITS.md` each opens on.
PACKED = {
    "catalog.tar.zst": sorted(
        [
            f"gauges/catalog/{sha256(ANSWERED.encode()).hexdigest()}",
            "gauges/catalog/answers.json", "gauges/catalog/manifest.json"
        ]
    ),

    "coast.tar.zst": ["coast/coastline.parquet", "coast/manifest.json"],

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
    ],

    "usgs.tar.zst": [
        "gauges/USGS_tide_Gardiner_ME/19700101T000000Z--20250603T000000Z.parquet",
        "gauges/USGS_tide_Gardiner_ME/manifest.json"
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
    Fills the data root with one recorded answer of the station catalog,
    the cut of the OpenStreetMap coastline, one month of the NOAA station
    at Portland, one range of the Hohonu gauge at Bath and one of the USGS
    gauge at Gardiner, the GEOID18 grid, NGL's table, and the manifest and
    one part of the fetch of each Level 2 file and of the Level 3 file, the
    files each source's tar packs, beside one file of the samples table,
    which no tar packs, with the station catalog narrowed to those three
    gauges and the command run from the folder holding it.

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
    coasted()
    saved(bath, readings=erddap_readings([0.2], [0]))
    saved(gardiner, readings=erddap_readings([0.3], [0]))
    for download in (GeoidGrid(), MidasTable()):
        Store.prepare(download.directory, download)
        download.write(b"held")
    for subset in Subset.packed(catalog):
        subset.prepare()
        (subset.directory / "pass.nc").write_bytes(b"part")

    level = AvisoSubset.over(catalog)
    level.prepare()
    level3(level.directory / "pass.nc")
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


def altered(pack: Pack, store: Store, **fields: object):
    """
    Rewrites the record of what the tar of `pack` was packed from with
    `fields` in place of its own, as a pack by other code or another zstd
    writes it.
    """
    path = store.packs / pack.packed
    path.write_text(dumps(loads(path.read_text(encoding="utf-8")) | fields))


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
            for path in (filled.root / name for name in PACKED[each.asset])
            if path.name != "manifest.json"
        },
        manifest = Store.manifest(holder.directory).read_text(encoding="utf-8")
    )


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
            r"(\S+\.tar\.zst) \d+ file [\d,]+ bytes(?: in \d+ pieces)?, kept",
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


@mark.parametrize(
    "largest",
    [param(Release.largest, id="whole"), param(63, id="in pieces")]
)
def test_a_second_pack_keeps_every_tar_as_it_stands(
    filled      : Store,
    largest     : int,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a pack finding every tar beside a record reading the same
    as what it would pack the tar from writes no tar again, keeping each tar
    whole or in pieces as it stands, on a ledger row noting each kept, at
    a piece size no tar here fills exactly, since `Pack.held` reads a last
    piece of that full size as one with more to follow.
    """
    monkeypatch.setattr(Release, "largest", largest)
    invoke("pack")
    before, result, after = stamps(filled), invoke("pack"), stamps(filled)

    assert (result.code, after, noted(result)) == (
        0, before,
        {pack.asset for pack in Pack}
    )


def test_a_pack_carries_each_level_3_part_with_what_the_pipeline_adds(filled: Store):
    """
    Asserts that a pack adds what `AvisoSubset.added` names to the part a
    fetch cut, so the tar it writes holds no part as the fetch cut it.
    """
    assert invoke("pack").code == 0
    assert AvisoSubset.unmodified([filled.packs / Pack.SWOT_L3_UNSMOOTHED.asset]) == []


@mark.parametrize("pack", Pack)
def test_each_tar_carries_the_credits_every_holder_of_its_files_declares(
    catalog    : Catalog,
    filled     : Store,
    pack       : Pack,
    references : Bibliography
):
    """
    Asserts that each tar is the one some record holding a source's files
    names, so `tidemark pack` writes every tar a release carries, and
    that it opens on a `CREDITS.md` holding the credits every such record
    declares alike.
    """
    (credit,) = {holder.credit for holder in holders(catalog)[pack]}
    invoke("pack")

    with opened(filled.packs / pack.asset, "r:zst") as tar:
        assert (
            tar.extractfile(Credit.path)
               .read()
               .decode()
        ) == credit.text(pack.asset, references, Licensing.shipped())


@mark.parametrize(
    ("pack", "names"),
    [
        param(
            Pack.CATALOG,
            (
                "NOAA CO-OPS, USGS Water Data API, NERACOOS ERDDAP, NGS Data Explorer, "
                "VDatum"
            ),
            id = "catalog"
        ),
        param(Pack.COAST, "OpenStreetMap coastline", id="coast"),
        param(Pack.COOPS, "NOAA CO-OPS", id="coops"),
        param(Pack.ERDDAP, "NERACOOS ERDDAP", id="erddap"),
        param(Pack.GEOID, "GEOID18 at PROJ's CDN", id="geoid"),
        param(Pack.GNSS, "Nevada Geodetic Laboratory", id="gnss"),
        param(Pack.SWOT_EXPERT, "SWOT Level 2 at PO.DAAC", id="swot-expert"),
        param(
            Pack.SWOT_L3_UNSMOOTHED,
            "SWOT Level 3 at AVISO, OpenStreetMap coastline",
            id = "swot-l3-unsmoothed"
        ),
        param(Pack.SWOT_UNSMOOTHED, "SWOT Level 2 at PO.DAAC", id="swot-unsmoothed"),
        param(Pack.USGS, "USGS Water Data API", id="usgs")
    ]
)
def test_each_tar_s_heading_names_the_sources_the_declaration_lists_it_under(
    catalog    : Catalog,
    names      : str,
    pack       : Pack,
    references : Bibliography
):
    """
    Asserts that the credits every record holding a tar's files declares
    open on one heading naming each source `docs/licenses.toml` lists the
    tar under.
    """
    (credit,) = {holder.credit for holder in holders(catalog)[pack]}
    text      = credit.text(pack.asset, references, Licensing.shipped())

    assert text.splitlines()[0] == f"# Credits for {names}"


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
        sorted([*PACKED, *(pack.packed for pack in Pack), Release.notice])
    )


def test_a_pack_refuses_a_kept_tar_holding_a_part_as_the_fetch_cut_it(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a tar a pack keeps is read back as a tar it writes is.
    """
    assert invoke("pack").code == 0

    monkeypatch.setattr(
        AvisoSubset,
        "unmodified",
        classmethod(lambda cls, tar: ["swot/l3/unsmoothed/pass.nc"])
    )
    result = invoke("pack")

    assert result.code == 1
    assert "swot/l3/unsmoothed/pass.nc" in result.errors


def test_a_pack_refuses_a_tar_holding_a_part_as_the_fetch_cut_it(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a tar reading back with a part lacking what the pipeline
    adds fails the pack on a line naming the part and how to pack it again.
    """
    monkeypatch.setattr(AvisoSubset, "derive", lambda *_: None)

    result = invoke("pack")

    assert result.code == 1
    assert "swot/l3/unsmoothed/pass.nc" in result.errors
    assert "as the fetch cut it" in " ".join(result.errors.split())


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

    directory = AvisoSubset.over().directory
    level3(directory / "further.nc")
    original = AvisoSubset.derive
    added    = []

    monkeypatch.setattr(
        AvisoSubset,
        "derive",
        lambda *given: (added.append(given[-1]), original(*given))
    )

    assert invoke("pack").code == 0
    assert invoke("pack").code == 0
    assert added == [[directory / "further.nc"]]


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
    writing = Pack.write

    def failing(pack: Pack, *arguments: object, **options: object) -> list[Path]:
        """
        Writes the tar of `pack` as `Pack.write` does, except NGL's table,
        whose write fails as a full disk fails it.
        """
        if pack is Pack.GNSS:
            raise OSError("No space left on device")

        return writing(pack, *arguments, **options)

    monkeypatch.setattr(Pack, "write", failing)

    with raises(OSError):
        invoke("pack")

    assert not (filled.packs / Pack.GNSS.packed).exists()

    monkeypatch.setattr(Pack, "write", writing)

    assert noted(invoke("pack")) == {pack.asset for pack in Pack} - {Pack.GNSS.asset}


def test_each_tar_is_recorded_beside_what_it_was_packed_from(
    filled     : Store,
    references : Bibliography
):
    """
    Asserts that each tar is written beside the record of what it was packed
    from, the fingerprint of each record whose files it holds under the
    record's directory below `data/`, the text of the credits it opens on,
    the digest of the module writing it, and the zstd version.
    """
    invoke("pack")
    assert {each: Packed.recorded(filled.packs, each) for each in Pack} == {
        each: Packed(
            credits = records[0].credit.text(
                each.asset,
                references,
                Licensing.shipped()
            ),
            fingerprints = {
                str(record.directory.relative_to(filled.root)): record.fingerprint
                for record in records
            }
        )
        for each, records in holders(Catalog.shipped()).items()
    }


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
        [*PACKED, *(pack.packed for pack in Pack), Release.notice]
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


def test_pack_writes_every_source_s_notice_beside_the_tars(
    filled     : Store,
    references : Bibliography
):
    """
    Asserts that `tidemark pack` writes `Release.notice` beside the tars
    from the declaration, and that a second pack keeps it in place.
    """
    written = Licensing.shipped().notice(references)
    invoke("pack")
    assert (filled.packs / Release.notice).read_text(encoding="utf-8") == written

    invoke("pack")
    assert (filled.packs / Release.notice).read_text(encoding="utf-8") == written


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
    tars   = sorted(filled.packs.glob("*.tar.zst"))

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


def test_the_bibliography_is_read_once_for_the_credits_of_every_tar(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `tidemark pack` reads `docs/references.bib` once, however
    many tars it writes the credits of.
    """
    read = Mock(wraps=Bibliography.read)
    monkeypatch.setattr(Bibliography, "read", read)
    invoke("pack")

    assert read.call_args_list == [call(Bibliography.located())]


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


@mark.parametrize(
    ("changed", "change"),
    [
        param(
            Pack.COOPS,
            lambda store, monkeypatch: (
                store.root / PACKED[Pack.COOPS.asset][0]
            ).write_bytes(b"revised"),
            id = "a file the tar holds"
        ),
        param(
            Pack.GEOID,
            lambda store, monkeypatch: Store.manifest(GeoidGrid().directory).write_text(
                "{}",
                encoding = "utf-8"
            ),
            id = "a manifest"
        ),
        param(
            Pack.GNSS,
            lambda store, monkeypatch: monkeypatch.setattr(
                MidasTable,
                "credit",
                CREDIT
            ),
            id = "the credits"
        ),
        param(
            Pack.SWOT_EXPERT,
            lambda store, monkeypatch: altered(Pack.SWOT_EXPERT, store, code="0" * 64),
            id = "the code"
        ),
        param(
            Pack.SWOT_L3_UNSMOOTHED,
            lambda store, monkeypatch: altered(
                pack  = Pack.SWOT_L3_UNSMOOTHED,
                store = store,
                zstd  = [1, 5, 6]
            ),
            id = "the zstd version"
        ),
        param(
            Pack.ERDDAP,
            lambda store, monkeypatch: (store.packs / Pack.ERDDAP.packed).write_text(
                "{"
            ),
            id = "a record that is not JSON"
        ),
        param(
            Pack.SWOT_UNSMOOTHED,
            lambda store, monkeypatch: (
                store.packs / Pack.SWOT_UNSMOOTHED.asset
            ).unlink(),
            id = "the tar missing"
        )
    ]
)
def test_a_pack_writes_again_only_the_tar_whose_record_reads_otherwise(
    change      : Callable[[Store, MonkeyPatch], object],
    changed     : Pack,
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a change to a file a tar holds, to a manifest, to the
    credits it opens on, to the code or the zstd version a record names, a
    record that is not JSON, and a tar missing each write that tar again on
    the next pack, keeping every other tar as it stands and noting it kept
    on its ledger row.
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
        set(changed.matching(before))
    )
    assert noted(result) == {pack.asset for pack in Pack} - {changed.asset}


def test_the_tar_of_an_earlier_release_is_written_again_as_the_modified_product(
    filled   : Store,
    released : Releasing,
    tmp_path : Path
):
    """
    Asserts that `--release` writes the release's Level 3 tar under the
    repacked cache holding the manifest it held in the same bytes, every
    part holding what the pipeline adds, and the credits the package
    declares, leaving the parts under `data/` and `data/packs/` as they
    were.
    """
    pack     = Pack.SWOT_L3_UNSMOOTHED
    subset   = AvisoSubset.over()
    held     = (subset.directory / "pass.nc").read_bytes()
    manifest = (subset.directory / "manifest.json").read_bytes()

    carrying_the_parts(filled, released, tmp_path)

    result = invoke("pack", "--release", "0.4.0")
    tar    = Store.cache("repacked") / "0.4.0" / pack.asset

    assert result.code == 0
    assert f"{pack.asset} 2 file" in result.unwrapped
    assert AvisoSubset.unmodified([tar]) == []
    assert (subset.directory / "pass.nc").read_bytes() == held
    assert not filled.packs.exists()

    with opened(tar, "r:zst") as written:
        assert written.getnames() == [
            Credit.path, "swot/l3/unsmoothed/manifest.json",
            "swot/l3/unsmoothed/pass.nc"
        ]
        assert written.extractfile(
            "swot/l3/unsmoothed/manifest.json"
        ).read() == manifest
        assert (
            written.extractfile(Credit.path)
                   .read()
                   .decode()
        ) == subset.credit.text(
            pack.asset,
            Bibliography.shipped(),
            Licensing.shipped()
        )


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
    assert "swot/l3/unsmoothed/pass.nc" in result.errors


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
