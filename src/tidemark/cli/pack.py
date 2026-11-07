"""
Packs what each source's fetch keeps under `data/` into the Zstandard
tars a release carries for it, in `data/packs/`. The `data:pack` task runs
`tidemark pack`, which `gha:attach` runs before it puts the tars on the
week's draft release.
"""

from tidemark.citations.licenses import Licensing
from tidemark.citations.schemas  import Bibliography
from tidemark.cli.screen         import screen
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.responses   import Responses
from tidemark.gauges.series      import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.geodesy.coast      import Coastline
from tidemark.geodesy.geoid      import GeoidGrid
from tidemark.geodesy.motion     import MidasTable
from tidemark.identity.terminal  import Failure, Guide, Item, Sheet, documented, relative
from tidemark.storage.releases   import Pack, Packed, Release
from tidemark.storage.store      import Store
from tidemark.swot.aviso         import AvisoSubset
from tidemark.swot.schemas       import Subset

# `Holder` is every record whose files one of the tars packs.
type Holder = (
    Coastline
    | CoopsSeries
    | ErddapSeries
    | UsgsSeries
    | GeoidGrid
    | MidasTable
    | Responses
    | Subset
    | AvisoSubset
)


def holders(catalog: Catalog) -> dict[Pack, list[Holder]]:
    """
    Groups every record whose files a tar packs under the tar's `Pack`, in
    the order `Pack` declares them, meaning the station catalog's recorded
    service answers, the OpenStreetMap coastline, each gauge's series,
    the GEOID18 grid, NGL's table, the fetch of each SWOT Level 2 file
    `Subset.packs` names a tar for, and the fetch of the Level 3 file,
    around every gauge `catalog` holds.
    """
    held = [
        Responses(),
        Coastline.over(catalog),
        *catalog.series(),
        GeoidGrid(),
        MidasTable(),
        *Subset.packed(catalog),
        AvisoSubset.over(catalog)
    ]

    return {each: [holder for holder in held if holder.pack is each] for each in Pack}


def pack() -> int:
    """
    Packs the files each source's fetch keeps under `data/` into the
    Zstandard tars a release carries, one for each source and one for each
    SWOT file, in `data/packs/`, each file under its path below `data/`, in
    the order of those paths and with no time, owner, or group of its own:

    - `catalog.tar.zst`, the answers the NERACOOS ERDDAP, NOAA, and the USGS
      gave the last rebuild of the station catalog, beside their manifest
      and their index, from which `tidemark catalog --check` rebuilds it
    - `coast.tar.zst`, the cut of the OpenStreetMap coastline beside its
      manifest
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
      a fetch reads their samples again

    The directory of each gauge and of each SWOT file travels with the
    `revisions.json` its fetches wrote, wherever they replaced a range or a
    pass once its source revised it.

    Each tar opens on `CREDITS.md`, the notice of every source and license
    `licenses.toml` names it under, which no seed moves into `data/`, and
    `NOTICE.md` beside the tars holds the notice of every source whose
    terms are established and of every license. A tar reaching the 2
    GiB GitHub allows a release file is written across numbered pieces,
    `swot-unsmoothed.tar.zst.1` and on, each under that size.

    Beside each tar it writes the record of what the tar was packed from,
    such as `coops.json`, meaning the fingerprint of each record whose files
    it holds, the text of its credits, the digest of the code writing it,
    and the version of zstd. A tar whose record reads the same on the next
    pack and whose files are whole is kept as it stands, and every other tar
    is written again.

    Where the catalog's answers, any gauge, the grid, the table, or a
    SWOT file holds no file under `data/` beyond its `manifest.json`
    and `revisions.json`, it prints a failure line for each, naming its
    directory and the fetch that fills it, and exits 1 writing no tar. A tar
    falling under no source in `licenses.toml`, or holding a source whose
    terms it does not list, prints a failure line and exits 1 the same way.
    Otherwise it keeps each tar whose record reads the same beside that
    record, removes every other file in `data/packs/`, such as a piece past
    a count that shrank, then draws a bar with no count while each other tar
    is written, and closes on the folder it packed into beside the time the
    command took, over a ledger naming each tar, how many files it holds,
    and its size in bytes, beside how many pieces it takes where it takes
    more than one and `kept` where it kept the tar.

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
        record
        for records in held.values()
        for record in records
        if not {*record.files} - {*Store.records(record.directory)}
    ]:
        shown.errors.print(
            *(
                Failure(
                    item    = relative(record.directory),
                    link    = documented("reproduce/commands#tidemark-pack"),
                    problem = "no file under it to pack",
                    remedy  = record.pack.fetch()
                )
                for record in empty
            )
        )
        return 1

    licensing = Licensing.shipped()

    if failures := [
        *(
            Failure(
                item    = each.asset,
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = "falls under no source",
                remedy  = f"list its source in {Licensing.file}"
            )
            for each in held
            if not licensing.holding(each.asset)
        ),
        *(
            Failure(
                item    = each.asset,
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = f"holds {', '.join(names)}, whose terms are not listed",
                remedy  = f"list the terms in {Licensing.file}"
            )
            for each in held
            if (names := licensing.refused(each.asset))
        )
    ]:
        shown.errors.print(*failures)
        return 1

    bibliography = Bibliography.shipped()
    packed       = {
        each: Packed(
            credits      = records[0].credit.text(each.asset, bibliography, licensing),
            fingerprints = {
                str(record.directory.relative_to(store.root)): record.fingerprint
                for record in records
            }
        )
        for each, records in held.items()
    }
    kept = {
        each: paths
        for each, record in packed.items()
        if (paths := record.kept(store.packs, each))
    }

    notice  = store.packs / Release.notice
    keeping = {
        *[*paths, store.packs / each.packed] for each, paths in kept.items()
    } | {notice}
    for path in {*store.packs.glob("*")} - keeping:
        path.unlink()

    written = []

    for each, records in held.items():
        files = [*record.files for record in records]

        if not (paths := kept.get(each)):
            with shown.waiting("Packing"):
                paths = each.write(
                    files,
                    credits   = packed[each].credits,
                    directory = store.packs,
                    root      = store.root
                )
            packed[each].write(store.packs, each)

        size = f"{sum(path.stat().st_size for path in paths):,} bytes"
        note = f"{size} in {len(paths)} pieces" if paths[1:] else size
        written.append(
            Item(
                count = len(files),
                label = each.asset,
                link  = paths[0],
                rest  = ("file", f"{note}, kept" if each in kept else note)
            )
        )

    notice.write_text(licensing.notice(bibliography), encoding="utf-8")

    shown.closed(
        guide = Guide(read="data/#the-weekly-release"),
        sheet = Sheet.counts(written),
        where = store.packs,
        word  = "Packed"
    )

    return 0
