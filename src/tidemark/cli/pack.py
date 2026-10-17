"""
Packs what each source's fetch keeps under `data/` into the Zstandard
tars a release carries for it, in `data/packs/`. The `data:pack` task runs
`tidemark pack`, which the `🌊 Data` workflow runs before attaching the tars
to the week's draft release.
"""

from tidemark.cli.consoles     import cli
from tidemark.gauges.catalog   import Catalog
from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store
from tidemark.swot.schemas     import Subset


def pack(*packs: Pack) -> int | None:
    """
    Packs the files each source's fetch keeps under `data/` into the
    Zstandard tars a release carries, one for each gauge source and one for
    each SWOT Level 2 file, in `data/packs/`, each file under its path below
    `data/`, in the order of those paths and with no time, owner, or group
    of its own:

    - `coops.tar.zst`, every NOAA station's manifest, months, and recorded
      monthly means
    - `erddap.tar.zst`, every other gauge's manifest and ranges
    - `swot-expert.tar.zst` and `swot-unsmoothed.tar.zst`, one for each
      file of PO.DAAC's Level 2 product the SWOT fetch keeps, holding that
      file's manifest, every pass's part, and the table of their samples

    No tar holds AVISO's Level 3 passes, which the project reads §3.2 of
    the AVISO License as keeping out of a release. A tar reaching the 2
    GiB GitHub allows a release file is written across numbered pieces,
    `swot-unsmoothed.tar.zst.1` and on, each under that size.

    Prints one line for each tar as it is written, naming how many files and
    bytes it holds and, for a tar written across pieces, how many it takes,
    and exits 1, writing no later tar, where `data/` holds no file of a
    source named.

    Args:
        packs: The tars to write, or none for every tar.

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
    """
    catalog = Catalog.shipped()
    holders = [*catalog.series(), *Subset.packed(catalog)]
    store   = Store()

    for each in packs or Pack:
        holding = [holder for holder in holders if holder.pack is each]
        files   = [file for holder in holding for file in holder.files]

        if not files:
            cli().error_console.print(
                f"data/ holds none of the files {each.asset} packs"
            )
            return 1

        paths  = each.write(files, directory=store.packs, root=store.root)
        pieces = f" across {len(paths)} pieces" if len(paths) > 1 else ""

        cli().console.print(
            f"Packed {each.asset}, holding {len(files):,} files in "
            f"{sum(path.stat().st_size for path in paths):,} bytes{pieces}"
        )

    return None
