"""
Pins the `tidemark pack` command, covering the tar it writes for each
source, the files each holds, the line it prints for each, the pieces a tar
too large for one release file is written across, and the source holding no
file that it refuses.
"""

from common.cli      import invoke
from common.series   import saved, saved_levels, whole_month
from common.services import Answering, erddap_readings
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from tarfile         import open as opened

from tidemark.gauges.catalog   import Catalog
from tidemark.storage.releases import Pack, Release
from tidemark.storage.store    import Store
from tidemark.swot.aviso       import AvisoSubset
from tidemark.swot.schemas     import Subset


@fixture
def filled(answering: Answering, catalog: Catalog, clone: Store) -> Store:
    """
    Fills the data root with one month of the NOAA station at Portland, one
    range of the Hohonu gauge at Bath, and the manifest and one part of the
    fetch of each Level 2 file, the files each source's tar packs, beside
    the manifest and one part of the Level 3 fetch, which no tar packs.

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
    for subset in [*Subset.packed(catalog), AvisoSubset.over(catalog)]:
        subset.prepare()
        (subset.directory / "pass.nc").write_bytes(b"part")

    return clone


@mark.parametrize(
    "named, packed",
    [
        param(
            ["coops"],
            {
                "coops.tar.zst": [
                    "gauges/NWLON_8418150/20250601T000000Z--20250701T000000Z.parquet",
                    "gauges/NWLON_8418150/manifest.json"
                ]
            },
            id = "one source"
        ),
        param(
            [],
            {
                "coops.tar.zst": [
                    "gauges/NWLON_8418150/20250601T000000Z--20250701T000000Z.parquet",
                    "gauges/NWLON_8418150/manifest.json"
                ],

                "erddap.tar.zst": [
                    "gauges/Hohonu_tide_Bath_ME/"
                    "19700101T000000Z--20250603T000000Z.parquet",
                    "gauges/Hohonu_tide_Bath_ME/manifest.json"
                ],

                "swot-expert.tar.zst": [
                    "swot/SWOT_L2_LR_SSH_D/Expert/manifest.json",
                    "swot/SWOT_L2_LR_SSH_D/Expert/pass.nc"
                ],

                "swot-unsmoothed.tar.zst": [
                    "swot/SWOT_L2_LR_SSH_D/Unsmoothed/manifest.json",
                    "swot/SWOT_L2_LR_SSH_D/Unsmoothed/pass.nc"
                ]
            },
            id = "every source"
        )
    ]
)
def test_pack_writes_one_tar_per_source_named_holding_each_file_it_keeps(
    filled : Store,
    named  : list[str],
    packed : dict[str, list[str]]
):
    """
    Asserts that each source named, or every source where none is named,
    takes one tar in `data/packs/`, holding each file its fetch keeps under
    its path below `data/` and no part of the Level 3 product, and that a
    line names each tar, how many files it holds, and its size in bytes.
    """
    result = invoke("pack", *named)
    tars   = sorted(filled.packs.iterdir())

    assert (result.code, {tar.name: members(tar) for tar in tars}) == (0, packed)
    assert result.output.splitlines() == [
        f"Packed {tar.name}, holding {len(packed[tar.name])} files in "
        f"{tar.stat().st_size:,} bytes"
        for tar in tars
    ]


def members(tar: Path) -> list[str]:
    """
    Lists the path of each entry the Zstandard tar at `tar` holds, in the
    order it holds them.
    """
    with opened(tar, "r:zst") as packed:
        return packed.getnames()


def test_pack_refuses_a_source_holding_no_file(data: Store):
    """
    Asserts that a source whose fetch keeps no file under `data/` exits 1
    naming its tar, writing nothing.
    """
    result = invoke("pack", "swot-expert")

    assert (result.code, result.reported) == (
        1, "data/ holds none of the files swot-expert.tar.zst packs"
    )
    assert not data.packs.exists()


@mark.parametrize("pack", Pack)
def test_every_source_takes_the_tar_its_holders_name(catalog: Catalog, pack: Pack):
    """
    Asserts that each tar is the one some record holding a source's files
    names, so `tidemark pack` writes every tar a release carries.
    """
    assert pack in {
        holder.pack for holder in [*catalog.series(), *Subset.packed(catalog)]
    }


def test_pack_writes_a_tar_past_the_largest_file_github_attaches_in_pieces(
    filled      : Store,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a tar larger than the largest file GitHub attaches to a
    release is written across pieces, beneath a line naming the bytes they
    hold between them and how many it takes.
    """
    monkeypatch.setattr(Release, "largest", 64)
    result = invoke("pack", "coops")
    pieces = len(list(filled.packs.iterdir()))
    held   = sum(path.stat().st_size for path in filled.packs.iterdir())

    assert (result.code, pieces > 1) == (0, True)
    assert result.output.strip().endswith(f"{held:,} bytes across {pieces} pieces")
