"""
Packs what each source's fetch keeps under `data/` into the Zstandard
tar a release carries for it, in `data/packs/`. The `data:pack` task runs
`tidemark pack`, which the `🌊 Data` workflow runs before attaching the tars
to the week's draft release.
"""

from tidemark.cli.consoles       import cli
from tidemark.gauges.catalog     import Catalog
from tidemark.storage.exceptions import Oversized
from tidemark.storage.releases   import Pack
from tidemark.storage.store      import Store
from tidemark.swot.schemas       import Subset


def pack(*packs: Pack) -> int | None:
    """
    Packs the files each source's fetch keeps under `data/` into one
    Zstandard tar per source in `data/packs/`, each file under its path
    below `data/`, in the order of those paths and with no time, owner, or
    group of its own:

    - `coops.tar.zst`, every NOAA station's manifest, months, and recorded
      monthly means
    - `erddap.tar.zst`, every other gauge's manifest and ranges
    - `swot.tar.zst`, the SWOT fetch's manifest, every pass's part, and the
      table of their samples

    Prints one line for each tar as it is written, naming how many files and
    bytes it holds, and exits 1, writing no later tar, where `data/` holds
    no file of a source named or a tar reaches the 2 GiB GitHub allows a
    release file.

    Args:
        packs: The tars to write, or none for one per source.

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
    holders = [*catalog.series(), Subset.over(catalog)]
    store   = Store()

    for each in packs or Pack:
        holding = [holder for holder in holders if holder.pack is each]
        files   = [file for holder in holding for file in holder.files]

        if not files:
            cli().error_console.print(
                f"data/ holds none of the files {each.asset} packs"
            )
            return 1

        try:
            path = each.write(files, directory=store.packs, root=store.root)
        except Oversized as refused:
            cli().error_console.print(str(refused))
            return 1

        cli().console.print(
            f"Packed {path.name}, holding {len(files):,} files in "
            f"{path.stat().st_size:,} bytes"
        )

    return None
