"""
Packs what each source's fetch keeps under `data/` into the Zstandard
tars a release carries for it, in `data/packs/`. The `data:pack` task runs
`tidemark pack`, which the `🌊 Data` workflow runs before attaching the tars
to the week's draft release.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.consoles     import cli
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.series    import CoopsSeries, ErddapSeries
from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store
from tidemark.swot.aviso       import AvisoSubset
from tidemark.swot.schemas     import Subset


def holders(
    catalog: Catalog
) -> list[CoopsSeries | ErddapSeries | Subset | AvisoSubset]:
    """
    Lists every record whose files a tar packs, meaning each gauge's series,
    the fetch of each SWOT Level 2 file `Subset.packs` names a tar for, and
    the fetch of the Level 3 file, around every gauge `catalog` holds.
    """
    return [*catalog.series(), *Subset.packed(catalog), AvisoSubset.over(catalog)]


def pack(
    *packs : Annotated[
        Pack, Parameter(help="The tars to write, or none for every tar.")
    ],
    remove : Annotated[
        bool,
        Parameter(
            help = (
                "Remove each file from `data/` once its tar holds it, so the disk "
                "never holds a file and its packed copy whole at once, as a runner "
                "short of disk space needs."
            )
        )
    ] = False
) -> int | None:
    """
    Packs the files each source's fetch keeps under `data/` into the
    Zstandard tars a release carries, one for each gauge source and one
    for each SWOT file, in `data/packs/`, each file under its path below
    `data/`, in the order of those paths and with no time, owner, or group
    of its own:

    - `coops.tar.zst`, every NOAA station's manifest, months, and recorded
      monthly means
    - `erddap.tar.zst`, every other gauge's manifest and ranges
    - `swot-expert.tar.zst` and `swot-unsmoothed.tar.zst`, one for each
      file of PO.DAAC's Level 2 product the SWOT fetch keeps, and
      `swot-l3-unsmoothed.tar.zst` for AVISO's Level 3 Unsmoothed file,
      each holding that file's manifest, every pass's part, and the table
      of their samples

    Each tar opens on `CREDITS.md`, the credit its source's terms ask a copy
    shared onward to carry, which no seed moves into `data/`. A tar reaching
    the 2 GiB GitHub allows a release file is written across numbered
    pieces, `swot-unsmoothed.tar.zst.1` and on, each under that size.

    Prints one line for each tar as it is written, naming how many files and
    bytes it holds and, for a tar written across pieces, how many it takes,
    and exits 1, writing no later tar, where `data/` holds no file of a
    source named.

    Examples:
        Pack every source's files into `data/packs/`:

        ```bash
        mise run data:pack
        ```

        Name the tars to write the NOAA stations' and the ERDDAP gauges'
        alone:

        ```bash
        mise run data:pack -- coops erddap
        ```

        Pass `--remove` to pack the Unsmoothed file on a disk too small to
        hold it twice, as the `🌊 Data` workflow does:

        ```bash
        mise run data:pack -- swot-unsmoothed --remove
        ```
    """
    held  = holders(Catalog.shipped())
    store = Store()

    for each in packs or Pack:
        holding = [holder for holder in held if holder.pack is each]
        files   = [file for holder in holding for file in holder.files]

        if not files:
            cli().error_console.print(
                f"data/ holds none of the files {each.asset} packs"
            )
            return 1

        paths = each.write(
            files,
            credit    = holding[0].credit,
            directory = store.packs,
            remove    = remove,
            root      = store.root
        )
        pieces = f" across {len(paths)} pieces" if len(paths) > 1 else ""

        cli().console.print(
            f"Packed {each.asset}, holding {len(files):,} files in "
            f"{sum(path.stat().st_size for path in paths):,} bytes{pieces}"
        )

    return None
