"""
Packs what each source's fetch keeps under `data/` into the Zstandard
tars a release carries for it, in `data/packs/`. The `data:pack` task runs
`tidemark pack`, which `gha:attach` runs before it puts the tars on the
week's draft release.
"""

from shutil import rmtree

from tidemark.cli.screen        import screen
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.series     import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.geodesy.geoid     import GeoidGrid
from tidemark.geodesy.motion    import MidasTable
from tidemark.identity.terminal import Failure, Guide, Item, Sheet, documented, relative
from tidemark.storage.releases  import Pack
from tidemark.storage.store     import Store
from tidemark.swot.aviso        import AvisoSubset
from tidemark.swot.schemas      import Subset

# `Holder` is every record whose files one of the tars packs.
type Holder = (
    CoopsSeries
    | ErddapSeries
    | UsgsSeries
    | GeoidGrid
    | MidasTable
    | Subset
    | AvisoSubset
)


def holders(catalog: Catalog) -> list[Holder]:
    """
    Lists every record whose files a tar packs, meaning each gauge's series,
    the GEOID18 grid, NGL's table, the fetch of each SWOT Level 2 file
    `Subset.packs` names a tar for, and the fetch of the Level 3 file,
    around every gauge `catalog` holds.
    """
    return [
        *catalog.series(),
        GeoidGrid(),
        MidasTable(),
        *Subset.packed(catalog),
        AvisoSubset.over(catalog)
    ]


def pack() -> int:
    """
    Packs the files each source's fetch keeps under `data/` into the
    Zstandard tars a release carries, one for each source and one for each
    SWOT file, in `data/packs/`, each file under its path below `data/`, in
    the order of those paths and with no time, owner, or group of its own:

    - `coops.tar.zst`, every NOAA station's manifest, months, and recorded
      monthly means
    - `erddap.tar.zst`, every gauge's manifest and ranges the NERACOOS
      ERDDAP serves
    - `usgs.tar.zst`, every USGS gauge's manifest and ranges
    - `geoid.tar.zst`, the GEOID18 grid beside its manifest
    - `gnss.tar.zst`, NGL's table of MIDAS velocities beside its manifest
    - `swot-expert.tar.zst` and `swot-unsmoothed.tar.zst`, one for each
      file of PO.DAAC's Level 2 product the SWOT fetch keeps, and
      `swot-l3-unsmoothed.tar.zst` for AVISO's Level 3 Unsmoothed file,
      each holding that file's manifest and every pass's part, from which
      a fetch writes the table of their samples again

    Each tar opens on `CREDITS.md`, the credit its source's terms ask a copy
    shared onward to carry, which no seed moves into `data/`. A tar reaching
    the 2 GiB GitHub allows a release file is written across numbered
    pieces, `swot-unsmoothed.tar.zst.1` and on, each under that size.

    Where any gauge, the grid, the table, or a SWOT file holds no file under
    `data/` beyond its `manifest.json`, it prints a failure line for each,
    naming its directory and the fetch that fills it, and exits 1 writing
    no tar. Otherwise it removes every tar and piece an earlier pack left in
    `data/packs/`, then draws a bar with no count while each tar is written,
    and closes on the folder it packed into beside the time the command
    took, over a ledger naming each tar, how many files it holds, and its
    size in bytes, beside how many pieces it takes where it takes more than
    one.

    Examples:
        Pack every source's files into `data/packs/`:

        ```bash
        mise run data:pack
        ```
    """
    shown = screen()
    held  = holders(Catalog.shipped())
    store = Store()

    if empty := [
        holder
        for holder in held
        if not {*holder.files} - {Store.manifest(holder.directory)}
    ]:
        shown.errors.print(
            *(
                Failure(
                    item    = relative(holder.directory),
                    link    = documented("reproduce/commands#tidemark-pack"),
                    problem = "no file under it to pack",
                    remedy  = holder.pack.fetch
                )
                for holder in empty
            )
        )
        return 1

    if store.packs.exists():
        rmtree(store.packs)

    written = []

    for each in Pack:
        holding = [holder for holder in held if holder.pack is each]
        files   = [file for holder in holding for file in holder.files]

        with shown.waiting("Packing"):
            paths = each.write(
                files,
                credit    = holding[0].credit,
                directory = store.packs,
                root      = store.root
            )

        size = f"{sum(path.stat().st_size for path in paths):,} bytes"
        written.append(
            Item(
                count = len(files),
                label = each.asset,
                link  = paths[0],
                rest = ("file", f"{size} in {len(paths)} pieces" if paths[1:] else size)
            )
        )

    shown.closed(
        guide = Guide(read="data/#the-weekly-release"),
        sheet = Sheet.counts(written),
        where = store.packs,
        word  = "Packed"
    )

    return 0
