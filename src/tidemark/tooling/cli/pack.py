"""
Packs what each source's fetch keeps under `data/` into deterministic
Zstandard tars in `data/packs/`, assembles an offline OCI Image Layout under
`.cache/oci/` (or `ORAS_CACHE`) in canonical JSON, pins the pre-commit data
digest and layer metadata in `snapshot.json`, and writes the Level 3 tar an
earlier release carries as the modified product every release carries. The
`data:pack` task runs `tidemark pack`.

The help for `--check`, `--hold`, and `--release` sits in each
one's annotation rather than in an `Args` block, for the reason
`tidemark.tooling.cli.logs` sets out.
"""

from collections.abc    import Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib         import ExitStack
from cyclopts           import Parameter
from more_itertools     import map_reduce
from operator           import itemgetter
from os                 import cpu_count
from pathlib            import Path
from pydantic           import ValidationError
from shutil             import rmtree
from typing             import Annotated

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.geodesy.geoid     import GeoidGrid
from tidemark.analysis.geodesy.motion    import MidasTable
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.tides.heads       import predicted
from tidemark.site.citations.licenses    import Licensing
from tidemark.site.citations.schemas     import Bibliography
from tidemark.site.identity.logs         import pool
from tidemark.site.identity.terminal     import Failure, Guide, Item, Screen, Sheet, documented, relative
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.responses   import Responses
from tidemark.sources.gauges.series      import CoopsSeries, ErddapSeries, Series, UsgsSeries
from tidemark.sources.storage.atomic     import locked, published as published_tables, refreshing
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import (
    DEFAULT_REGISTRY, LayerDescriptor, OciLayout, PACK_LAYER_MEDIA_TYPE,
    SnapshotManifest, file_lock
)
from tidemark.sources.storage.releases import Pack, Packed, Packs, Release, Tar, WrittenTar
from tidemark.sources.storage.store    import Fingerprint, Source, Store
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Parts, Subset
from tidemark.tooling.cli.screen       import screen

# `Holder` is every record whose files one of the tars packs.
type Holder = (
    Coastline
    | CoopsPredictions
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
    the order `Pack` declares them, leaving out a tar no record fills, such
    as the predicted tide where no head reads NOAA, meaning the station
    catalog's recorded service answers, the OpenStreetMap coastline, each
    gauge's series, the predicted tide at each station the default heads
    read, the GEOID18 grid, NGL's table, the fetch of each SWOT Level 2
    file `Subset.packs` names a tar for, and the fetch of the Level 3 file,
    around every gauge `catalog` holds.
    """
    held = [
        Responses(),
        Coastline.over(catalog),
        *catalog.series(),
        *(
            CoopsPredictions(station=station)
            for station in predicted(PipelineConfig(), catalog.stations)
        ),
        GeoidGrid(),
        MidasTable(),
        *Subset.packed(catalog),
        AvisoSubset.over(catalog)
    ]

    return {
        each: holding
        for each in Pack
        if (holding := [holder for holder in held if holder.pack is each])
    }


def ledgered(
    each  : Pack,
    files : int,
    tars  : Sequence[Path],
    *,
    kept  : int = 0
) -> Item:
    """
    Writes the ledger's row for the tars of `each`, naming how many `files`
    they hold and their size in bytes across `tars`, beside how many tars
    they take where they take more than one, and how many of them a pack
    `kept`.
    """
    size = f"{sum(path.stat().st_size for path in tars):,} bytes"
    note = f"{size} in {len(tars)} tars" if len(tars) > 1 else size

    return Item(
        count = files,
        label = each.asset,
        link  = tars[0],
        rest  = (
            "file",
            note if not kept
            else f"{note}, kept" if kept == len(tars)
            else f"{note}, {kept} kept"
        )
    )


def modified(shown: Screen, tars: Sequence[Path]) -> bool:
    """
    Reads each newly written Level 3 tar in `tars` in parallel across
    CPU cores for any part a release would carry as the fetch cut it, as
    `AvisoSubset.unmodified` reads them, printing a failure line for each.

    Args:
        shown: Terminal screen for status and failure output.
        tars: Newly written Level 3 `.tar.zst` archive paths.

    Returns:
        Whether every part holds what `AvisoSubset.added` names and none of
        what `AvisoSubset.dropped` names.
    """
    if not tars:
        return True

    with shown.waiting("Checking"):
        if len(tars) == 1:
            lacking = AvisoSubset.unmodified(tars[0])
        else:
            with pool() as cores:
                lacking = [
                    name
                    for found in cores.map(AvisoSubset.unmodified, tars)
                    for name in found
                ]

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
                "Packs nothing, and compares the SHA-256 `snapshot.json` records for "
                "`parts.json` with the digest of the `parts.json` the package ships, "
                "printing a failure line and exiting 1 where they differ or the "
                "package ships no `snapshot.json`, and printing nothing otherwise. It "
                "reads no data and no release."
            )
        )
    ] = False,
    hold    : Annotated[
        tuple[Pack, ...],
        Parameter(
            help = (
                "Pack to carry forward unchanged from the prior `snapshot.json`, "
                "repeatable when a partial update holds packs whose fetches failed."
            )
        )
    ] = (),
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
    Zstandard tars a snapshot carries, one for each source and, for each
    SWOT file, one manifest tar beside one tar per settled 10-cycle science
    decade (`001-010`, `011-020`, ...), one tar per active science cycle,
    and one `calval` tar bundling frozen CalVal cycles (`cycle >= 400`), in
    `data/packs/`, each file under its path below `data/`, in sorted order
    with no time, owner, or group of its own:

    - `catalog.tar.zst`, the answers the NERACOOS ERDDAP, NOAA, and the USGS
      gave the last rebuild of the station catalog, beside their manifest
      and their index, from which `tidemark catalog --check` rebuilds it
    - `coast.tar.zst`, the cut of the OpenStreetMap coastline beside its
      manifest
    - `coops.tar.zst`, every NOAA station's manifest, months, and recorded
      monthly means
    - `coops-predictions.tar.zst`, NOAA's predicted tide at each station a
      head reads, each station's manifest and years
    - `erddap.tar.zst`, every gauge's manifest and ranges the NERACOOS
      ERDDAP serves
    - `usgs.tar.zst`, every USGS gauge's manifest and ranges
    - `geoid.tar.zst`, the GEOID18 grid beside its manifest
    - `gnss.tar.zst`, NGL's table of MIDAS velocities beside its manifest
    - `swot-expert.tar.zst` and `swot-unsmoothed.tar.zst`, one for each
      file of PO.DAAC's Level 2 product the SWOT fetch keeps, and
      `swot-l3-unsmoothed.tar.zst` for AVISO's Level 3 Unsmoothed file,
      each holding that file's manifest, beside one tar per settled 10-cycle
      science decade, one tar per active science cycle, and
      `swot-expert-calval.tar.zst` / `swot-unsmoothed-calval.tar.zst`
      bundling frozen CalVal cycles at or above cycle 400

    The directory of each gauge and of each SWOT file travels with the
    `revisions.json` its fetches wrote, wherever they replaced a range or a
    pass once its source revised it.

    Ahead of packing, it adds `coastline_distance`, the distance to the
    OpenStreetMap coastline of each sample within reach of a gauge, to
    each Level 3 part lacking it, as `tidemark fetch swot l3` adds it to
    each part it keeps, leaving every variable the fetch kept as it stood.
    It removes `correction`, `height`, and `gauge_distance` from a part
    an earlier pack gave them, since each is worked out again from the
    variables a part keeps.

    `NOTICE.md` beside the tars holds the notice of every source whose terms
    are established and of every license, then how the fetch cut the files
    of each tar, under the tar's name.

    Beside each tar it writes the record of what the tar was packed from,
    such as `coops.json`, recording the fingerprint of its files beside its
    compressed and uncompressed byte sizes and SHA-256 digest. A tar whose
    record matches on the next pack and whose SHA-256 verifies is kept as
    it stands without decompressing, and dirty tars are written in parallel
    across CPU cores.

    Once every tar is written, it ingests each blob sealed read-only
    at `0o444` into `.cache/oci/` (or `ORAS_CACHE`), assembles the
    deterministic pre-commit OCI Image Index offline in canonical JSON
    (without invoking `gh` or `oras`), and writes `snapshot.json` beside
    `parts.json`. Under `--hold`, held packs are skipped and their layer
    descriptors from the prior `snapshot.json` are carried forward into the
    recomputed canonical index.

    Under `--release`, it packs nothing under `data/packs/`,
    and instead writes the Level 3 tar that release carries into
    `.cache/repacked/<tag>/` as a tar of parts holding those additions,
    measured from the coastline `data/coast/` holds, keeping that tar's
    manifest and every variable, so the tag's own code reads the new tar's
    parts as it read the old tar's.

    Examples:
        Pack every source's files into `data/packs/` and assemble `.cache/oci/`:

        ```bash
        mise run data:pack
        ```

        Write the Level 3 tar release 1.1.0 carries as a modified product:

        ```bash
        mise run data:pack -- --release 1.1.0
        ```

        Check that `snapshot.json` pins the snapshot packed beside `parts.json`:

        ```bash
        mise run data:pack -- --check
        ```
    """
    shown = screen()

    with published_tables():
        if check:
            return pinned(shown)

        catalog = Catalog.shipped()
        origins = Origins.shipped()

    if release is not None:
        return repacked(catalog, release, shown)

    held_packs = set(hold)
    earlier    = SnapshotManifest.shipped() if held_packs else None
    if held_packs and (
        earlier is None
        or any(not earlier.pack_layers([str(each)]) for each in held_packs)
    ):
        missing = sorted(
            str(each)
            for each in held_packs
            if earlier is None or not earlier.pack_layers([str(each)])
        )
        shown.errors.print(
            Failure(
                item    = relative(SnapshotManifest.destination()),
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = (
                    f"cannot hold {', '.join(missing)} without prior "
                    "snapshot.json layers"
                ),
                remedy = "mise run data:pack"
            )
        )
        return 1

    held   = holders(catalog)
    active = {each: records for each, records in held.items() if each not in held_packs}
    store  = Store()

    if empty := [
        record
        for records in active.values()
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

    store.root.mkdir(exist_ok=True, parents=True)
    store.packs.mkdir(exist_ok=True, parents=True)

    with locked(store.root), file_lock(store.packs):
        coastline = Coastline.over(catalog)
        level3    = AvisoSubset.over(catalog)

        if level3.pack in active and (parts := level3.underived(coastline)):
            with (
                shown.waiting("Deriving"),
                pool() as cores,
                refreshing(store.directory(Source.SWOT)) as staged
            ):
                samples = Samples.over(catalog)
                for fetch in samples.fetches:
                    fetch._root = staged
                working = samples.level3
                working.derive(
                    coastline,
                    cores,
                    [working.directory / path.name for path in parts]
                )
                if (staged / Samples.folder().name).is_dir() and any(
                    (staged / Samples.folder().name / samples.table(path).name).exists()
                    for path in parts
                ):
                    samples.update(cores)

        tars = {
            each: tarred(each, records, store.root)
            for each, records in active.items()
        }
        kept  : dict[Tar, tuple[Path, Packed]]             = {}
        dirty : list[tuple[Pack, Tar, Packed, list[Path]]] = []

        for each, grouped in tars.items():
            for tar, (record, files) in grouped.items():
                if (reused := record.kept_record(store.packs, tar)) is not None:
                    kept[tar] = reused
                else:
                    dirty.append((each, tar, record, files))

        keeping = {
            *(path for path, _ in kept.values()),
            *(store.packs / tar.packed for tar in kept)
        }
        if store.packs.is_dir():
            for path in {*store.packs.iterdir()} - keeping:
                if path.is_file():
                    path.unlink()

        newly_written : dict[Tar, WrittenTar] = {}
        completed     : list[tuple[Pack, Tar, WrittenTar, Packed]] = []
        if dirty:
            def _write_one(
                item: tuple[Pack, Tar, Packed, list[Path]]
            ) -> tuple[Pack, Tar, WrittenTar, Packed]:
                each, tar, record, files = item
                result = tar.write_measured(
                    files,
                    directory = store.packs,
                    root      = store.root
                )
                return each, tar, result, record.with_written(result)

            with shown.waiting("Packing"):
                workers = min(len(dirty), max(cpu_count() or 1, 1))
                if workers == 1:
                    completed = [_write_one(item) for item in dirty]
                else:
                    with ThreadPoolExecutor(max_workers=workers) as threads:
                        completed = list(threads.map(_write_one, dirty))

        l3_completed: list[tuple[Tar, WrittenTar, Packed]] = []
        for each, tar, result, updated in completed:
            if each is level3.pack:
                l3_completed.append((tar, result, updated))
            else:
                updated.write(store.packs, tar)
                newly_written[tar] = result

        new_l3_tars = [result.path for _, result, _ in l3_completed]
        if new_l3_tars and not modified(shown, new_l3_tars):
            for path in new_l3_tars:
                path.unlink(missing_ok=True)
            return 1

        for tar, result, updated in l3_completed:
            updated.write(store.packs, tar)
            newly_written[tar] = result

        layout = OciLayout()
        pack_layers  : list[LayerDescriptor] = []
        written_rows : list[Item]            = []

        for each, grouped in tars.items():
            pack_paths: list[Path] = []
            total_files            = 0

            for tar, (_, files) in grouped.items():
                if tar in newly_written:
                    result       = newly_written[tar]
                    digest, size = layout.put_file(
                        result.path,
                        verified_digest = result.digest
                    )
                    uncompressed = result.uncompressed_size
                    count        = result.files
                    path         = result.path
                else:
                    path, recorded = kept[tar]
                    digest, size   = layout.put_file(
                        path,
                        verified_digest = recorded.digest
                    )
                    uncompressed = recorded.uncompressed_size
                    count        = recorded.file_count or len(files)

                pack_paths.append(path)
                total_files += count
                pack_layers.append(
                    LayerDescriptor(
                        digest            = digest,
                        files             = count,
                        media_type        = PACK_LAYER_MEDIA_TYPE,
                        pack              = str(each),
                        role              = "pack",
                        segment           = tar.segment,
                        size              = size,
                        title             = tar.asset,
                        uncompressed_size = uncompressed
                    )
                )

            written_rows.append(
                ledgered(
                    each  = each,
                    files = total_files,
                    kept  = len(grouped.keys() & kept.keys()),
                    tars  = pack_paths
                )
            )

        notice_path = store.packs / Release.notice
        notice_path.parent.mkdir(exist_ok=True, parents=True)
        cuts = {each.asset: records[0].credit.cut for each, records in held.items()}
        with Store.replacing(notice_path) as partial:
            partial.write_text(
                licensing.notice(Bibliography.shipped(), cuts),
                encoding = "utf-8"
            )

        with published_tables():
            if Origins.shipped() != origins:
                raise RuntimeError("Published inputs changed while packing")
            snapshot = SnapshotManifest.assembled(
                pack_layers,
                earlier     = earlier,
                held        = [str(each) for each in held_packs],
                layout      = layout,
                notice_path = notice_path,
                parts_path  = Origins.destination(),
                registry    = DEFAULT_REGISTRY,
                repository  = f"{Release.repository()}-data"
            )
            snapshot.write()

    shown.closed(
        guide = Guide(read="data/#the-release"),
        sheet = Sheet.counts(written_rows),
        where = store.packs,
        word  = "Packed"
    )

    return 0


def pinned(shown: Screen) -> int:
    """
    Compares the SHA-256 the package's `snapshot.json` records for
    `parts.json` with the digest of the package's `parts.json`, falling
    back to `packs.json` where the package ships no `snapshot.json` yet, and
    printing a failure line where they differ or neither is shipped.

    Returns:
        The exit status, 1 after a failure line and 0 otherwise.
    """
    parts = Origins.destination()

    if (snapshot := SnapshotManifest.shipped()) is not None:
        if snapshot.agrees(parts):
            return 0
        shown.errors.print(
            Failure(
                item    = relative(SnapshotManifest.destination()),
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = "pins the snapshot packed beside another parts.json",
                remedy  = "mise run data:pack, then commit snapshot.json"
            )
        )
        return 1

    if (legacy := Packs.shipped()) is not None:
        if legacy.agrees(parts):
            return 0
        shown.errors.print(
            Failure(
                item    = relative(Packs.destination()),
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = "pins the tars packed beside another parts.json",
                remedy  = "mise run data:pack, then commit snapshot.json"
            )
        )
        return 1

    shown.errors.print(
        Failure(
            item    = relative(SnapshotManifest.destination()),
            link    = documented("reproduce/commands#tidemark-pack"),
            problem = "pins no snapshot",
            remedy  = "mise run data:pack, then commit snapshot.json"
        )
    )

    return 1


def records(catalog: Catalog) -> dict[Tar, Packed]:
    """
    Reads the record of what each tar a pack would write now is packed from,
    the fingerprint of the files under `data/` of every record `holders`
    groups under it, as `tarred` reads them, writing no tar.
    """
    root = Store().root

    return {
        tar: record
        for each, held in holders(catalog).items()
        for tar, (record, _) in tarred(each, held, root).items()
    }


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
    try:
        tag = Release.chosen_tag(named)
        if Path(tag).name != tag or tag in {"", ".."}:
            raise Unseeded(f"invalid release tag {tag!r}")
    except Unseeded as why:
        shown.errors.print(
            Failure(
                item    = named,
                problem = f"names no release to seed from, since {why}",
                remedy  = "gh release list"
            )
        )
        return 1

    each      = Pack.SWOT_L3_UNSMOOTHED
    coastline = Coastline.over(catalog)
    subset    = AvisoSubset.over(catalog)
    cache     = Store.cache("repacked")

    coastline.held()

    try:
        with shown.waiting("Repacking"), ExitStack() as stack, pool() as cores:
            staged = unpacked(
                each  = each,
                root  = cache,
                stack = stack,
                tag   = tag
            )
            directory = subset.unpacked(staged)
            parts     = sorted(directory.glob("*.nc"))
            files     = [*Store.records(directory), *parts]

            subset.derive(coastline, cores, parts)
            rmtree(cache / tag, ignore_errors=True)

            written = each.tar.write_measured(
                files,
                directory = cache / tag,
                root      = staged
            )
    except (Unseeded, ValidationError) as why:
        shown.errors.print(
            Failure(
                item    = tag,
                link    = documented("reproduce/commands#tidemark-pack"),
                problem = str(why),
                remedy  = "gh release list"
            )
        )
        return 1

    if not modified(shown, [written.path]):
        return 1

    shown.closed(
        guide = Guide(read="data/#the-release"),
        sheet = Sheet.counts([ledgered(each, len(files), [written.path])]),
        where = written.path.parent,
        word  = "Packed"
    )

    return 0


def tarred(
    each    : Pack,
    records : Iterable[Holder],
    root    : Path
) -> dict[Tar, tuple[Packed, list[Path]]]:
    """
    Groups the files of `records`, each holding files of `each`, into the
    tars of `each`, beside the record of what each tar is packed from, the
    fingerprint of its files under each record's directory below `root`.
    The pack's own tar holds every file of a pack `Pack.cycled` leaves out,
    under each record's own fingerprint, and of a SWOT pack each record's
    manifest and record of revisions, while each segment tar holds either
    one science cycle's parts or all frozen CalVal cycles (`cycle >= 400`)
    bundled under `calval`, under a fingerprint holding no manifest, since
    the tar holds none.

    Returns:
        Each tar beside its record and its files, the pack's own tar first,
        then each segment's in sorted order.
    """
    if not each.cycled:
        return {
            each.tar: (
                Packed(
                    fingerprints = {
                        str(record.directory.relative_to(root)): (
                            Fingerprint.read(record.directory, record.files)
                            if isinstance(record, Series) else record.fingerprint
                        )
                        for record in records
                    }
                ),
                [*record.files for record in records]
            )
        }

    pairs   = [(record.directory, path) for record in records for path in record.files]
    settled = Pack.settled_through(
        int(Parts.numbered(path)[0]) for _, path in pairs if path.suffix == ".nc"
    )
    grouped = map_reduce(
        pairs,
        lambda held: Tar(
            cycle = (
                Pack.segment_for(
                    Parts.numbered(held[1])[0],
                    settled_through = settled
                )
                if held[1].suffix == ".nc"
                else None
            ),
            pack = each
        )
    )

    return {
        tar: (
            Packed(
                fingerprints = {
                    str(directory.relative_to(root)): Fingerprint.read(
                        directory,
                        paths
                    ).model_copy(update={"manifest": None} if tar.cycle else {})
                    for directory, paths in map_reduce(
                        held,
                        itemgetter(0),
                        itemgetter(1)
                    ).items()
                }
            ),
            [path for _, path in held]
        )
        for tar, held in sorted(grouped.items(), key=lambda item: item[0].cycle or "")
    }


def unpacked(each: Pack, root: Path, stack: ExitStack, tag: str) -> Path:
    """
    Stages one pack on `stack`. A tag's own snapshot is authoritative.
    Until a catalog snapshot is available, its original release tars remain
    usable.
    """
    snapshot = SnapshotManifest.resolved(tag)
    if snapshot is not None:
        try:
            return stack.enter_context(snapshot.unpacked(str(each), root))
        except Unseeded:
            if SnapshotManifest.at(tag) is not None:
                raise

    return stack.enter_context(Release.tagged(tag).unpacked(each, root))
