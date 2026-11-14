"""
Packs what each source's fetch keeps under `data/` into the Zstandard tars
a release carries for it, in `data/packs/`, pins them in `packs.json`, which
`gha:attach` puts on a draft release from, and writes the Level 3 tar an
earlier release carries as the modified product every release carries. The
`data:pack` task runs `tidemark pack`.

The help for `--check` and for `--release` sits in each one's annotation
rather than in an `Args` block, for the reason `tidemark.tooling.cli.logs`
sets out.
"""

from collections.abc import Iterable, Sequence
from cyclopts        import Parameter
from pathlib         import Path
from shutil          import rmtree
from typing          import Annotated

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.geodesy.geoid     import GeoidGrid
from tidemark.analysis.geodesy.motion    import MidasTable
from tidemark.site.citations.licenses    import Licensing
from tidemark.site.citations.schemas     import Bibliography
from tidemark.site.identity.logs         import pool
from tidemark.site.identity.terminal     import Failure, Guide, Item, Screen, Sheet, documented, relative
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.responses   import Responses
from tidemark.sources.gauges.series      import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Pack, Packed, Packs, Release
from tidemark.sources.storage.store      import Store
from tidemark.sources.swot.aviso         import AvisoSubset
from tidemark.sources.swot.origins       import Origins
from tidemark.sources.swot.schemas       import Subset
from tidemark.tooling.cli.fetch          import published
from tidemark.tooling.cli.screen         import screen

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


def ledgered(
    each  : Pack,
    files : int,
    paths : Sequence[Path],
    *,
    kept  : bool = False
) -> Item:
    """
    Writes the ledger's row for the tar of `each`, naming how many `files`
    it holds and its size in bytes across `paths`, beside how many pieces it
    takes where it takes more than one and whether a pack `kept` it.
    """
    size = f"{sum(path.stat().st_size for path in paths):,} bytes"
    note = f"{size} in {len(paths)} pieces" if paths[1:] else size

    return Item(
        count = files,
        label = each.asset,
        link  = paths[0],
        rest  = ("file", f"{note}, kept" if kept else note)
    )


def modified(paths: Iterable[Path], shown: Screen) -> bool:
    """
    Reads the Level 3 tar at `paths`, or its pieces, for any part a release
    would carry as the fetch cut it, as `AvisoSubset.unmodified` reads them,
    printing a failure line for each.

    Returns:
        Whether every part holds what `AvisoSubset.added` names.
    """
    with shown.waiting("Checking"):
        lacking = AvisoSubset.unmodified(paths)

    shown.errors.print(
        *(
            Failure(
                item    = name,
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = "a release would carry this part as the fetch cut it",
                remedy  = "mise run data:pack"
            )
            for name in lacking
        )
    )

    return not lacking


def pack(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Packs nothing, and compares the SHA-256 `packs.json` records for "
                "`parts.json` with the digest of the `parts.json` the package ships, "
                "printing a failure line and exiting 1 where they differ or the "
                "package ships no `packs.json`, and printing nothing otherwise. It "
                "reads no data and no release."
            )
        )
    ] = False,
    release : Annotated[
        str | None,
        Parameter(
            help = "The release whose Level 3 tar to write again, by its tag or by a "
            "day written as `2026-10-29`."
        )
    ] = None
) -> int:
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

    Ahead of packing, it adds to each Level 3 part what the pipeline works
    out from the pass, which makes the part a Value-Added Product rather
    than a copy of AVISO's file, leaving every variable the fetch kept as
    it stood:

    - `correction`, the sum of `mss`, `ocean_tide`, `dac`, and `internal_tide`
    - `height`, `ssha_unfiltered` plus `correction`, ahead of taking out the
      load tide the Level 2 Expert file supplies
    - `gauge_distance`, each sample's distance to the nearest gauge
    - `coastline_distance`, each sample's distance to the OpenStreetMap
      coastline, for each sample within reach of a gauge

    `NOTICE.md` beside the tars holds the notice of every source whose
    terms are established and of every license, then how the fetch cut
    the files of each tar, under the tar's name. A tar reaching the 2
    GiB GitHub allows a release file is written across numbered pieces,
    `swot-unsmoothed.tar.zst.1` and on, each under that size.

    Beside each tar it writes the record of what the tar was packed from,
    such as `coops.json`, the fingerprint of each record whose files it
    holds. A tar whose record reads the same on the next pack and whose
    files are whole is kept as it stands, and every other tar is written
    again.

    Once every tar is written, it pins each tar or piece and `NOTICE.md`
    in the package's `packs.json`, by the SHA-256 and the size of each,
    beside the SHA-256 of the package's `parts.json`, and links each into
    `.cache/releases/` under its SHA-256, where `gha:attach` uploads it
    from and a seed finds it, so committing `packs.json` beside `parts.json`
    names what the next release carries.

    Where the catalog's answers, any gauge, the grid, the table, or a
    SWOT file holds no file under `data/` beyond its `manifest.json`
    and `revisions.json`, it prints a failure line for each, naming its
    directory and the fetch that fills it, and exits 1 writing no tar. A
    tar falling under no source in `docs/licenses.toml`, or holding a source
    whose terms it does not list, prints a failure line and exits 1 the
    same way. Otherwise it keeps each tar whose record reads the same beside
    that record, removes every other file in `data/packs/`, such as a piece
    past a count that shrank, then draws a bar with no count while each
    other tar is written, and closes on the folder it packed into beside the
    time the command took, over a ledger naming each tar, how many files it
    holds, and its size in bytes, beside how many pieces it takes where it
    takes more than one and `kept` where it kept the tar. Should the Level 3
    tar, read back, hold a part lacking what the pipeline adds, it prints a
    failure line for each and exits 1.

    Under `--release`, it packs nothing under `data/packs/`,
    and instead writes the Level 3 tar that release carries into
    `.cache/repacked/<tag>/` as a tar of parts holding those additions,
    measured from the coastline `data/coast/` holds, keeping that tar's
    manifest and every variable, so the tag's own code reads the new tar's
    parts as it read the old tar's.

    Examples:
        Pack every source's files into `data/packs/`:

        ```bash
        mise run data:pack
        ```

        Write the Level 3 tar release 1.1.0 carries as a modified product:

        ```bash
        mise run data:pack -- --release 1.1.0
        ```

        Check that `packs.json` pins the tars packed beside `parts.json`:

        ```bash
        mise run data:pack -- --check
        ```
    """
    shown = screen()

    if check:
        return pinned(shown)

    catalog = Catalog.shipped()

    if release is not None:
        return repacked(catalog, release, shown)

    held  = holders(catalog)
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

    coastline = Coastline.over(catalog)
    level3    = AvisoSubset.over(catalog)

    if parts := level3.underived(coastline):
        with shown.waiting("Deriving"), pool() as cores:
            level3.derive(coastline, cores, parts)

    packed = {
        each: Packed(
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
                paths = each.write(files, directory=store.packs, root=store.root)
            packed[each].write(store.packs, each)

        if each is level3.pack and not modified(paths, shown):
            return 1

        written.append(
            ledgered(
                each  = each,
                files = len(files),
                kept  = each in kept,
                paths = paths
            )
        )

    notice.write_text(
        licensing.notice(
            Bibliography.shipped(),
            {each.asset: records[0].credit.cut for each, records in held.items()}
        ),
        encoding = "utf-8"
    )

    pins = Packs.pinned(store.packs, Origins.destination())
    pins.cache(store.packs)
    pins.write()

    shown.closed(
        guide = Guide(read="data/#the-release"),
        sheet = Sheet.counts(written),
        where = store.packs,
        word  = "Packed"
    )

    return 0


def pinned(shown: Screen) -> int:
    """
    Compares the SHA-256 the package's `packs.json` records for `parts.json`
    with the digest of the package's `parts.json`, printing a failure line
    where they differ or the package ships no `packs.json`.

    Returns:
        The exit status, 1 after a failure line and 0 otherwise.
    """
    pins = Packs.shipped()

    if pins is not None and pins.agrees(Origins.destination()):
        return 0

    shown.errors.print(
        Failure(
            item    = relative(Packs.destination()),
            link    = documented("reproduce/commands#tidemark-pack"),
            problem = (
                "pins no tars" if pins is None
                else "pins the tars packed beside another parts.json"
            ),
            remedy = "mise run data:pack, then commit packs.json"
        )
    )

    return 1


def repacked(catalog: Catalog, named: str, shown: Screen) -> int:
    """
    Writes the Level 3 tar the release `named` names carries
    into `.cache/repacked/<tag>/` as a tar of parts holding what
    `AvisoSubset.added` names, measured from the coastline `data/coast/`
    holds, beside the manifest and the record of revisions the release's own
    tar holds.

    Returns:
        The exit status, 1 where `gh` cannot read the release, it carries
        no whole tar, or the new tar fails `modified`, after a failure line,
        and 0 otherwise.

    Raises:
        FileNotFoundError: When `data/coast/` holds no coastline, naming the
                           task that fetches it.
    """
    if (release := published(named, shown)) is None:
        return 1

    each      = Pack.SWOT_L3_UNSMOOTHED
    coastline = Coastline.over(catalog)
    subset    = AvisoSubset.over(catalog)
    cache     = Store.cache("repacked")

    coastline.held()

    try:
        with (
            shown.waiting("Repacking"),
            release.unpacked(each, cache) as staged,
            pool() as cores
        ):
            directory = subset.unpacked(staged)
            parts     = sorted(directory.glob("*.nc"))
            files     = [*Store.records(directory), *parts]

            subset.derive(coastline, cores, parts)
            rmtree(cache / release.tag, ignore_errors=True)

            paths = each.write(files, directory=cache / release.tag, root=staged)
    except Unseeded as why:
        shown.errors.print(
            Failure(
                item    = release.tag,
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = str(why),
                remedy  = "gh release list"
            )
        )
        return 1

    if not modified(paths, shown):
        return 1

    shown.closed(
        guide = Guide(read="data/#the-release"),
        sheet = Sheet.counts([ledgered(each, len(files), paths)]),
        where = paths[0].parent,
        word  = "Packed"
    )

    return 0
