"""
Pins the `tidemark pack` command, covering the tar it writes for each
source, the files each holds beneath the credits of its source, the ledger
it closes on, the files `--remove` leaves, the pieces a tar too large for
one release file is written across, and the source holding no file that
it refuses.
"""

from common.cli      import invoke
from common.series   import saved, saved_levels, whole_month
from common.services import Answering, erddap_readings
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from re              import escape, search
from tarfile         import open as opened

from tidemark.cli.pack         import holders
from tidemark.gauges.catalog   import Catalog
from tidemark.storage.releases import Credit, Pack, Release
from tidemark.storage.store    import Store
from tidemark.swot.aviso       import AvisoSubset
from tidemark.swot.schemas     import Subset


@fixture
def filled(
    answering : Answering,
    catalog   : Catalog,
    clone     : Store,
    landing   : Store
) -> Store:
    """
    Fills the data root with one month of the NOAA station at Portland,
    one range of the Hohonu gauge at Bath, and the manifest and one part of
    the fetch of each Level 2 file and of the Level 3 file, the files each
    source's tar packs, with the command run from the folder holding it.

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

                "swot-l3-unsmoothed.tar.zst": [
                    "swot/SWOT_L3_LR_SSH/Unsmoothed/manifest.json",
                    "swot/SWOT_L3_LR_SSH/Unsmoothed/pass.nc"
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
    takes one tar in `data/packs/`, holding `CREDITS.md` and then each
    file its fetch keeps under its path below `data/`, and that the command
    closes on `data/packs/` over a ledger row for each tar naming how many
    files of its source it holds and its size in bytes, above the page
    section that explains the weekly release.
    """
    result = invoke("pack", *named)
    tars   = sorted(filled.packs.iterdir())

    assert (result.code, {tar.name: members(tar) for tar in tars}) == (
        0,
        {name: ["CREDITS.md", *files] for name, files in packed.items()}
    )
    assert search(
        r"^Packed data/packs/ \d+:\d\d:\d\d count each note ─+ "
        + escape(
            " ".join(
                f"{tar.name} {len(packed[tar.name])} file {tar.stat().st_size:,} bytes"
                for tar in tars
            )
        )
        + r" Read tidemark\.fyi/data/$",
        result.unwrapped
    )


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
    on a failure line naming its tar and the fetch that keeps its files,
    writing nothing and closing on no ledger.
    """
    result = invoke("pack", "swot-expert")

    assert (result.code, result.output, result.refused) == (
        1, "",
        "swot-expert.tar.zst no file under data/ to pack · mise run data:fetch:swot"
    )
    assert not data.packs.exists()


@mark.usefixtures("landing")
def test_pack_closes_on_the_tars_it_wrote_before_a_source_holding_no_file(
    answering : Answering,
    catalog   : Catalog,
    clone     : Store
):
    """
    Asserts that a source holding no file, named after one holding its
    files, stops the pack there, closing on the tar written before it ahead
    of the failure line and writing no later tar.
    """
    (portland,) = catalog.series("NWLON_8418150")
    saved_levels(
        answering,
        whole_month(2025, 6),
        portland,
        ("2025-06-01 00:00", 1.0, "v")
    )
    result = invoke("pack", "coops", "swot-expert", "erddap")

    assert (result.code, sorted(path.name for path in clone.packs.iterdir())) == (
        1,
        [Pack.COOPS.asset]
    )
    assert search(r"^Packed data/packs/ .* coops\.tar\.zst 2 file ", result.unwrapped)
    assert result.refused.startswith("swot-expert.tar.zst no file under data/ to pack")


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
    invoke("pack", pack.value)

    with opened(filled.packs / pack.asset, "r:zst") as tar:
        assert (
            tar.extractfile(Credit.path)
               .read()
               .decode()
        ) == credit.text


def test_pack_under_remove_leaves_none_of_the_files_its_tar_holds(filled: Store):
    """
    Asserts that `--remove` writes the same tar and removes each file it
    holds from `data/`, leaving every other source's files in place.
    """
    invoke("pack", "swot-l3-unsmoothed")
    kept = (filled.packs / Pack.SWOT_L3_UNSMOOTHED.asset).read_bytes()

    result = invoke("pack", "swot-l3-unsmoothed", "--remove")

    assert (result.code, list(AvisoSubset.over().directory.iterdir())) == (0, [])
    assert (filled.packs / Pack.SWOT_L3_UNSMOOTHED.asset).read_bytes() == kept
    assert list(Subset.over().directory.iterdir())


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
    result = invoke("pack", "coops")
    pieces = len(list(filled.packs.iterdir()))
    held   = sum(path.stat().st_size for path in filled.packs.iterdir())

    assert (result.code, pieces > 1) == (0, True)
    assert f" coops.tar.zst 2 file {held:,} bytes in {pieces} pieces " in (
        result.unwrapped
    )
