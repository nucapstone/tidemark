"""
Fetches each source's files into its directory under `data/`, one
noun per source. The `data:fetch:coast` task runs `tidemark fetch
coast`, the `data:fetch:gauges` task runs `tidemark fetch gauges`, the
`data:fetch:geoid` task runs `tidemark fetch geoid`, the `data:fetch:gnss`
task runs `tidemark fetch gnss`, the `data:fetch:swot` task runs `tidemark
fetch swot`, which keeps PO.DAAC's Level 2 Expert and Unsmoothed passes
and, for `l3`, AVISO's Level 3 passes, and the `data:fetch:tides` task runs
`tidemark fetch tides`.
"""

from collections.abc    import Callable, Collection, Iterator, Sequence
from concurrent.futures import Future
from contextlib         import suppress
from cyclopts           import Group, Parameter
from datetime           import timedelta
from functools          import cache, partial
from math               import ceil
from more_itertools     import map_reduce, partition
from operator           import attrgetter
from pyarrow            import ArrowInvalid
from requests           import RequestException
from rich.prompt        import Confirm
from rich.text          import Text
from sys                import stdin
from typing             import Annotated

from tidemark.analysis.geodesy.coast      import Coastline
from tidemark.analysis.geodesy.exceptions import Unverified
from tidemark.analysis.geodesy.geoid      import GeoidGrid
from tidemark.analysis.geodesy.motion     import MidasTable
from tidemark.analysis.pipeline.config    import Level, PipelineConfig, Variant
from tidemark.analysis.tides.databases    import TidalDatabase
from tidemark.analysis.tides.heads        import predicted
from tidemark.site.identity.logs          import pool
from tidemark.site.identity.terminal      import Choices, Failure, Guide, Item, Notice, Screen, Sheet, Unit, documented
from tidemark.site.identity.terminal      import indented, relative
from tidemark.sources.credentials.logins  import AvisoLogin, EarthdataLogin
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.exceptions   import Misdated, Unreferenced
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.nowcasts     import GomofsNowcasts
from tidemark.sources.gauges.predictions  import CoopsPredictions
from tidemark.sources.gauges.ranges       import Range
from tidemark.sources.gauges.series       import CoopsSeries, ErddapSeries, Fetch, RequestedSeries, UsgsSeries
from tidemark.sources.services.schemas    import Fetched
from tidemark.sources.storage.exceptions  import Unseeded
from tidemark.sources.storage.oci         import SnapshotManifest
from tidemark.sources.storage.releases    import Release, Seeded
from tidemark.sources.storage.store       import Source, Store
from tidemark.sources.swot.aviso          import AvisoPass, AvisoSubset, tracks
from tidemark.sources.swot.exceptions     import Truncated
from tidemark.sources.swot.origins        import Origins
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schedule       import Schedule
from tidemark.sources.swot.schemas        import Listing, Subset
from tidemark.tooling.cli.login           import logging_in
from tidemark.tooling.cli.plans           import Planned
from tidemark.tooling.cli.screen          import screen

ASKED_FROM = 1
"""
The gigabytes a fetch of SWOT passes comes to before it asks whether to go
on.
"""

type Released = Annotated[
    str | None,
    Parameter(
        group = Group(
            "Seeding",
            help = "Seed from one named release alone, fetching nothing from a source."
        ),
        help = (
            "The release to seed from, by its tag, such as `1.1.0`, or by a day "
            "written as `2026-10-29` for the newest release the repository published "
            "by the end of that day in UTC, which seeds what the store lacks from "
            "the tars this fetch reads and fetches nothing from any source."
        )
    )
]


def awaited[T](
    fetched : Future[T],
    *,
    failed  : dict[str, Exception],
    station : str
) -> T | None:
    """
    Waits on `fetched` for the gauge `station` names, filing the error
    under the gauge in `failed` where the server refused it, answered with
    something other than the Parquet file or the CSV table asked for, or
    named a USGS gage datum on a datum other than NAVD 88, or none.

    Returns:
        What `fetched` returned, or `None` where it raised.
    """
    try:
        return fetched.result()
    except (ArrowInvalid, RequestException, Unreferenced) as error:
        failed[station] = error
        return None


def coast(*, refresh: bool = False) -> int:
    """
    Fetches the OpenStreetMap coastline osmdata derives into `data/coast/`,
    cut to the box around every gauge, which each SWOT sample's distance to
    the coast is measured from.

    The box holds every point within twice the reach a SWOT fetch keeps
    samples within, so the nearest point of the coastline to any sample it
    keeps lies inside it.

    osmdata rebuilds the coastline every day, so a fetch keeps the cut
    `data/coast/` holds and records the day of the OpenStreetMap data
    it was derived from, downloading the newest only under `--refresh`.
    A refresh keeps the cut when osmdata's data has not changed since.
    Where the directory holds no cut and `--refresh` is not set, it first
    seeds the cut as `tidemark fetch geoid` seeds the grid, downloading it
    only where the seed takes none. The download, which osmdata's mirror
    at www.osmdata.org serves, is the whole world's coastline, about a
    gigabyte, of which nothing but the cut is kept.

    Closes on `Fetched` or `Kept` beside the folder holding the cut, over a
    ledger naming the cut's file, its points, and the day of the data it was
    derived from, and exits 1 when osmdata's mirror refuses the request.

    Args:
        refresh: Download the newest coastline again, replacing the cut
                 held, or keep the cut when osmdata's data has not changed
                 since.

    Examples:
        Fetch the coastline where none is held:

        ```bash
        mise run data:fetch:coast
        ```

        Pass `--refresh` after `--` to replace the cut with osmdata's newest:

        ```bash
        mise run data:fetch:coast -- --refresh
        ```
    """
    coastline = Coastline.over()

    return downloaded(
        fetch   = lambda: coastline.fetch(refresh=refresh),
        refresh = refresh,
        request = coastline
    )


def declined(planned: list[Planned], shown: Screen, yes: bool) -> int | None:
    """
    Asks at the terminal whether to fetch what `planned` lacks, below a
    notice naming each file's passes, size, and time, wherever the whole
    comes to `ASKED_FROM` gigabytes or more and `yes` is not set.

    Returns:
        `None` to go on, 1 where no terminal is attached to ask at or
        nothing answers the prompt, or 0 where the answer is no.
    """
    gigabytes = sum(plan.gigabytes for plan in planned)

    if yes or gigabytes < ASKED_FROM:
        return None

    shown.noted(plan.notice for plan in planned if plan.absent)
    duration = timedelta(seconds=round(max(plan.seconds for plan in planned)))

    if stdin.isatty():
        with suppress(EOFError):
            return None if Confirm.ask(
                Text(
                    f"Fetch about {gigabytes:.1f} GB over at least {duration} into "
                    f"{relative(Store().root)}?"
                ),
                console = shown.console,
                default = False
            ) else 0

    shown.errors.print(
        Failure(
            item    = f"{gigabytes:.1f} GB",
            link    = documented("data/swot#the-local-machine"),
            problem = "to fetch with no answer at a terminal to confirm it",
            remedy  = " ".join(
                [
                    "mise run data:fetch:swot",
                    *dict.fromkeys(plan.level for plan in planned),
                    "--yes"
                ]
            )
        )
    )
    return 1


def downloaded(
    *,
    fetch   : Callable[[], bool],
    request : Coastline | GeoidGrid | MidasTable,
    refresh : bool = False
) -> int:
    """
    Seeds the one file `request` names from the OCI snapshot `data.toml`
    pins, where `refresh` is not set, as `Download.seeded` sets out,
    printing the line the seed prints, then runs `fetch`, which downloads
    the file where the directory still lacks it, and closes on `Fetched` or
    `Kept` beside the folder holding it, over the ledger `request` lists.

    Returns:
        0 on a fetch, or 1 where the server refused the request or answered
        with bytes whose digest differs, naming the failure beside the link
        and the task that the source of `request` names.
    """
    shown = screen()

    if not refresh:
        seeding(request.seeded, shown)

    try:
        fetched = fetch()
    except (RequestException, Unverified) as error:
        shown.errors.print(
            Failure(
                item = request.holds,
                link = documented(
                    f"reproduce/commands#tidemark-fetch-{request.source}"
                ),
                problem = str(error),
                remedy  = f"mise run data:fetch:{request.source}"
            )
        )
        return 1

    shown.closed(
        sheet = request.ledger,
        where = request.directory,
        word  = "Fetched" if fetched else "Kept"
    )

    return 0


def estimated(months: int) -> Notice:
    """
    Writes the notice `gauges` prints before fetching `months` months from
    NOAA's CO-OPS Data API, naming about how long they take against the
    CO-OPS throttle, in whole minutes written the way a bar writes its time.
    """
    # A whole fetch of every NOAA station takes about 674 s for its 1,561 months.
    minutes = ceil(months * timedelta(seconds=674) / 1561 / timedelta(minutes=1))

    return Notice(
        item   = "CO-OPS",
        reason = (
            f"{Unit.MONTH.amount(months)} to fetch, about "
            f"{timedelta(minutes=minutes)}"
        )
    )


def gauges(
    *gauges : Annotated[
        str,
        Parameter(
            help = (
                "The catalog keys of the gauges to fetch, or none for every gauge "
                "the station catalog lists."
            )
        )
    ],
    refresh : Annotated[
        bool,
        Parameter(
            help = (
                "Fetch each gauge's whole series again, replacing every range it "
                "holds."
            )
        )
    ]                  = False,
    release : Released = None
) -> int:
    """
    Fetches each gauge's water level series into `data/gauges/`, from its
    first reading to now, every NOAA station's from NOAA's CO-OPS Data API,
    every USGS gauge's from the USGS Water Data API, and every other gauge's
    from the NERACOOS ERDDAP, every gauge at once.

    Each fetch writes every answer it keeps into the gauge's
    `series.parquet`, the readings of every range of its series in one
    file in time order, whose footer records each range. Even a fetch
    that adds no readings moves any ranges held in files of their own into
    `series.parquet`, and outside `--refresh` joins short ranges due to be
    joined under a matching recorded request, as set out below. For a NOAA
    station or a USGS gauge, the fetch first removes the stored water levels
    if `manifest.json` is missing, does not read as JSON, or records a
    different request, as when USGS changes a gage datum.

    For an ERDDAP gauge with readings and a recorded request, the fetch
    compares the ERDDAP's tally of each month, and then of each day from
    the first month that differs on, with the readings it holds, and fetches
    the days that differ. The footer of the gauge's `series.parquet` records
    the short ranges those fetches leave as one range once they span 30 days
    together or number 30. Under `--refresh`, or if the fetch finds that the
    columns have changed or cannot read the request from `manifest.json`, it
    fetches the whole series again.

    Within each requested range, the fetch replaces the stored readings
    for each UTC day the ERDDAP returns a reading for and carries over the
    readings for each day it omits, even if the answer is empty. A range
    fetched under `--refresh` or with a different request keeps those
    readings too, with only the requested columns and any new columns empty.

    Except under `--refresh`, it first seeds the NOAA stations from the OCI
    snapshot `data.toml` pins. Where a NOAA station holds no month, records
    another request, or is one NOAA still operates whose newest reading
    falls before the cutoff of the stations' pack, the newest reading the
    snapshot records for that pack, it pulls every layer of the pack from
    the local cache or GHCR, checks each against its digest before anything
    moves into `data/`, and moves each month a station lacks into place.
    It prints a line naming how many months it seeded from which snapshot,
    or a notice naming why it seeded none, as where GHCR denies the pull or
    the snapshot pins no layer of the pack, and goes on to fetch. It seeds
    each USGS gauge holding no range or recording another request the same
    way, from the pack of the USGS gauges, once it has read the gauge's
    monitoring location.

    Where a NOAA station still holds no month, records another request, or
    is still operated with its newest reading more than a week old, or under
    `--refresh`, it then prints a notice naming how many months it fetches
    from NOAA and about how long they take. Each NOAA station is fetched
    a calendar month at a time, every month of every station at once,
    asking for each month the inventory lists that the station lacks, that
    falls past its newest reading, that NOAA has verified or revised since
    it was fetched, or, at a station NOAA still operates, that is still
    preliminary, and keeping each station's months oldest first, whatever
    order they land in. A request any service refuses as too many, as busy,
    or by dropping the connection, the CO-OPS throttle's 403 among them but
    not a USGS 429, is sent again once its host reopens, every request to
    that host held back while it is closed and fewer taken at once after
    each refusal. A terminal shows a bar counting the gauges fetched beside
    one counting the NOAA months while any is fetched. A NOAA station's
    months hold its elevation above its station datum as `stnd_meters`,
    which the series reads on NAVD 88, at Bar Harbor through the NAVD 88
    offset the station catalog measures from mean lower low water, beside
    `sigma_meters`, the four `coops_` flags, and `verified`, which a USGS
    gauge also fills and every other gauge leaves empty.

    Each USGS gauge's series is read from its monitoring location's gage
    height, parameter `00065`, in windows of at most 1,100 days across its
    whole record on the first fetch, every window at once, and on a rerun
    as every reading USGS modified since the newest modification the gauge
    holds, which covers the readings published since and every one USGS
    revised. Each reading keeps its gage height in feet as `gage_feet`
    beside its elevation above NAVD 88, the gage height plus the altitude of
    the gage datum the monitoring location records, and carries its approval
    as `verified` and its qualifier codes as `usgs_qualifiers`. A notice
    names each USGS gauge whose gage datum no survey set before anything is
    fetched. Each request to the API carries the key `API_USGS_PAT` holds or
    `tidemark login usgs` saved, which raises its hourly limit on requests,
    and goes without one where neither holds a key.

    Each NOAA month a station held that NOAA has verified since or whose
    verified monthly mean changed, each run of days a gauge held whose tally
    on the ERDDAP changed, and each run of days a USGS gauge held in which
    USGS modified a reading since, the last two leaving out the day of the
    newest reading, is recorded in the `revisions.json` beside the gauge's
    `manifest.json` once the fetch replaces it, beside the instant of the
    fetch and what showed the revision.

    Under `--release`, it seeds each month every NOAA station lacks from
    the pack of the NOAA stations in the OCI snapshot `data.toml` pins for
    that release and fetches nothing, printing the seed's line, and exits
    1 where that snapshot pins no layer of the pack, or after one failure
    line naming the release where `data.toml` pins no snapshot for its tag,
    the snapshot's manifest cannot be read, or, for a release named by a
    day, `gh` cannot list the releases or none was published by the end of
    that day. The gauges the NERACOOS ERDDAP serves and the USGS gauges stay
    out of that seed, since the request each is fetched with is read from
    its service.

    Prints a ledger row for each gauge as its series lands, every gauge
    fetched from the ERDDAP ahead of every USGS gauge and every USGS gauge
    ahead of every NOAA station, each in the order the gauges were named or
    the catalog lists them, naming how many readings it fetched, how many
    months or ranges it fetched new and replaced as revised, and the days
    of the first and the newest reading its series holds, and closes on
    the totals beside the time the command took. Prints a failure line for
    each gauge the server refused or answered with something other than the
    Parquet file or the CSV table asked for, including a USGS gauge past
    the API's hourly limit on requests, one whose key the API rejects, or
    one whose gage datum sits on a datum other than NAVD 88 or on none, then
    exits 1 once every other gauge is fetched. Prints a failure line for
    each name the station catalog does not list, over a line listing the
    gauges it does, and exits 1 without fetching anything.

    Examples:
        Fetch what each gauge's series lacks, from its first reading to now:

        ```bash
        mise run data:fetch:gauges
        ```

        Name gauges after `--` to fetch those alone:

        ```bash
        mise run data:fetch:gauges -- Hohonu_tide_Bath_ME NWLON_8418150
        ```

        Fetch each gauge's whole series again, replacing every range it holds:

        ```bash
        mise run data:fetch:gauges -- --refresh
        ```

        Seed the NOAA stations from release 1.1.0 alone, fetching nothing:

        ```bash
        mise run data:fetch:gauges -- --release 1.1.0
        ```
    """
    shown   = screen()
    catalog = Catalog.shipped()
    page    = documented("reproduce/commands#tidemark-fetch-gauges")

    if missing := catalog.unlisted(*gauges):
        unlisted(
            catalog = catalog,
            link    = page,
            missing = missing,
            remedy  = "mise run data:fetch:gauges -- GAUGE",
            shown   = shown
        )
        return 1

    folder = Store().directory(Source.GAUGES)
    series = catalog.series(*gauges)
    sheet  = Sheet.fetches([relative(folder), *(each.station for each in series)])
    failed : dict[str, Exception] = {}
    landed : list[Fetch]          = []
    kinds              = map_reduce(series, type)
    erddap, usgs, noaa = (
        kinds.get(kind, []) for kind in (ErddapSeries, UsgsSeries, CoopsSeries)
    )

    if release is not None:
        if (picked := published(release, shown)) is None:
            return 1

        outcome = seeding(seeded(noaa, picked), shown) if noaa else None

        return int(outcome is not None and outcome.why is not None)

    if noaa and not refresh:
        seeding(seeded(noaa), shown)

    with Fetched.pool(len(series)) as gauge_requests:
        fetches = {
            each.station: gauge_requests.submit(each.fetch, refresh=refresh)
            for each in erddap
        }
        located = {
            each: gauge_requests.submit(attrgetter("unsurveyed"), each) for each in usgs
        }
        asked = {
            each: gauge_requests.submit(each.months, refresh=refresh) for each in noaa
        }
        chosen = {
            each: months
            for each, future in asked.items()
            if (months := awaited(future, failed=failed, station=each.station))
            is not None
        }
        total   = sum(map(len, chosen.values()))
        week    = Range.now() - timedelta(weeks=1)
        notices = [
            notice
            for each, future in located.items()
            if (notice := awaited(future, failed=failed, station=each.station))
        ]

        if total and (refresh or any(each.lags(week) for each in chosen)):
            notices.append(estimated(total))

        if notices:
            shown.noted(notices)

        reached = [each for each in usgs if each.station not in failed]

        if reached and not refresh:
            seeding(seeded(reached), shown)

        fetches |= {
            each.station: gauge_requests.submit(each.fetch, refresh=refresh)
            for each in reached
        }

        shown.console.print(indented(sheet))

        with shown.bar(Unit.GAUGE) as drawn:
            gauged = drawn.add_task("Fetching", total=len(fetches) + len(chosen))
            track  = partial(
                drawn.counting,
                task = drawn.add_task("Fetching", total=total, unit=Unit.MONTH)
            ) if total else iter
            fetches |= {
                each.station: gauge_requests.submit(each.save, months, track)
                for each, months in chosen.items()
            }

            for station, fetching in fetches.items():
                if (fetched := awaited(
                    failed  = failed,
                    fetched = fetching,
                    station = station
                )) is not None:
                    landed.append(fetched)
                    shown.console.print(
                        indented(
                            sheet.row(fetched.item),
                            status = fetched.status,
                            word   = fetched.word
                        )
                    )

                drawn.advance(gauged)

    shown.console.print(
        indented(
            sheet.row(
                Item(
                    count = sum(each.added for each in landed),
                    label = relative(folder),
                    link  = folder,
                    rest  = (
                        f"{sum(each.new for each in landed):,}",
                        f"{sum(each.revised for each in landed):,}"
                    )
                ),
                taken = shown.taken
            )
        ),
        Guide(read="data/series")
    )
    if failed:
        shown.errors.print(
            *(
                Failure(
                    item    = station,
                    link    = page,
                    problem = str(error),
                    remedy  = f"mise run data:fetch:gauges -- {station}"
                )
                for station, error in failed.items()
            )
        )
        return 1

    return 0


def geoid(*, refresh: bool = False) -> int:
    """
    Fetches the GEOID18 grid PROJ's CDN serves into `data/geoid/`, the geoid
    height NGS publishes for turning a height on the NAD83(2011) ellipsoid
    into one on NAVD 88.

    Where `data/geoid/` does not hold the grid yet and `--refresh` is not
    set, it first seeds the grid from the OCI snapshot `data.toml` pins,
    pulling the grid's pack from the local cache or GHCR as `tidemark
    fetch gauges` pulls one, checking each layer against its digest, and
    printing a line naming the snapshot or a notice naming why it seeded
    nothing. It downloads the grid where the directory still lacks it, or
    under `--refresh` in any case, and keeps it only once its SHA-256 digest
    matches the one PROJ's catalog records.

    Closes on `Fetched` or `Kept` beside the folder holding the grid, over a
    ledger naming the grid's file and its size, and exits 1 when PROJ's CDN
    refuses the request or answers with bytes whose digest differs.

    Args:
        refresh: Download the grid again, replacing the one held.

    Examples:
        Fetch the GEOID18 grid:

        ```bash
        mise run data:fetch:geoid
        ```

        Pass `--refresh` after `--` to download it again from PROJ's CDN:

        ```bash
        mise run data:fetch:geoid -- --refresh
        ```
    """
    grid = GeoidGrid()

    return downloaded(
        fetch   = lambda: grid.fetch(refresh=refresh),
        refresh = refresh,
        request = grid
    )


def gnss(*, refresh: bool = False) -> int:
    """
    Fetches the Nevada Geodetic Laboratory's table of MIDAS velocities
    in the IGS20 frame into `data/gnss/`, the vertical rate of each GNSS
    station a gauge reads its land motion from.

    NGL rewrites the table every week, so a fetch keeps the table
    `data/gnss/` holds and records the day NGL wrote it, downloading the
    newest only under `--refresh`. Where the directory holds no table and
    `--refresh` is not set, it first seeds the table from the OCI snapshot
    `data.toml` pins, the way `tidemark fetch coast` seeds the cut, and only
    where the seed takes none downloads it.

    Closes on `Fetched` or `Kept` beside the folder holding the table, over
    a ledger naming the table's file, its stations, and the day NGL wrote
    it, and exits 1 when NGL's server refuses the request.

    Args:
        refresh: Download the newest table again, replacing the one held.

    Examples:
        Fetch NGL's table where none is held:

        ```bash
        mise run data:fetch:gnss
        ```

        Pass `--refresh` after `--` to replace the table with NGL's newest:

        ```bash
        mise run data:fetch:gnss -- --refresh
        ```
    """
    table = MidasTable()

    return downloaded(
        fetch   = lambda: table.fetch(refresh=refresh),
        refresh = refresh,
        request = table
    )


def level2(
    shown   : Screen,
    threads : int | None,
    *,
    refresh : bool,
    config  : PipelineConfig | None = None,
    variant : Variant | None        = None
) -> Iterator[Planned | Failure]:
    """
    Lists every pass of PO.DAAC's SWOT Level 2 product within reach of
    a gauge in each file `Subset.kept` names for `variant`, which `swot`
    runs for `l2`, each under a bar on `shown`, seeding each file from
    the OCI snapshot `data.toml` pins first, as `Parts.seeded` sets out,
    and printing the line the seed prints, except under `refresh`, which
    requests every pass again.

    Yields:
        The plan of each file, or the failure naming a file Earthdata lists
        no pass of, where each plan logs in to NASA Earthdata at most once
        across both.
    """
    @cache
    def login():
        """
        Logs in to NASA Earthdata once for every file, printing the line a
        login typed at the prompt prints.
        """
        with logging_in(EarthdataLogin, shown) as earthdata:
            if line := earthdata.obtained():
                shown.console.print(line)

    for subset in Subset.kept(config, variant):
        with shown.waiting("Listing"):
            before  = subset.revisions
            listing = Listing.searched(subset)

        if not listing:
            yield Failure(
                item    = subset.kind,
                link    = documented("methods/graph#every-setting-declared-once"),
                problem = f"NASA Earthdata lists no pass {subset.reach.over}",
                remedy  = "set collection-short-name under [tool.tidemark]"
            )
            continue

        if not refresh:
            seeding(partial(subset.seeded, listing), shown)

        yield Planned(
            absent  = subset.absent(listing, refresh=refresh),
            before  = before,
            listing = listing,
            login   = login,
            refresh = refresh,
            subset  = subset,
            threads = threads
        )


def level3(
    shown   : Screen,
    threads : int | None,
    *,
    refresh : bool,
    config  : PipelineConfig | None = None
) -> Iterator[Planned | Failure]:
    """
    Lists every pass of AVISO's SWOT Level 3 Unsmoothed product on a track
    whose swath covers a gauge, which `swot` runs for `l3`, under a bar on
    `shown`, seeding the passes the directory lacks from the OCI snapshot
    `data.toml` pins first, as `Parts.seeded` sets out, and printing the
    line the seed prints, except under `refresh`, which requests every pass
    again, to be fetched `threads` requests at once, or one for each pass
    where `threads` is `None`.

    Yields:
        The plan of the file, or the failure naming a catalog that lists no
        pass or does not answer.

    Raises:
        SystemExit: With status 1, once the line naming the missing login
                    is printed, where a pass is still missing after the seed
                    and no AVISO+ login is saved.
    """
    subset = AvisoSubset.over(config=config)

    try:
        with shown.waiting("Listing"):
            before  = subset.revisions
            listing = AvisoPass.listed(tracks())
    except RequestException as error:
        yield Failure(
            item    = subset.kind,
            link    = documented("data/swot#fetching-level-3-passes"),
            problem = f"AVISO's catalog could not be read ({type(error).__name__})",
            remedy  = f"mise run data:fetch:swot {Level.L3}"
        )
        return

    if not listing:
        yield Failure(
            item    = subset.kind,
            link    = documented("methods/schedule"),
            problem =
                "AVISO's catalog lists no pass on a track the pass schedule covers",
            remedy = "mise run data:schedule"
        )
        return

    if not refresh:
        seeding(partial(subset.seeded, listing), shown)

    if (
        (absent := subset.absent(listing, refresh=refresh))
        and AvisoLogin.saved() is None
    ):
        with logging_in(AvisoLogin, shown) as login:
            raise login.refused(f"{login.missing()}.")

    yield Planned(
        absent  = absent,
        before  = before,
        listing = listing,
        login   = None,
        refresh = refresh,
        subset  = subset,
        threads = threads
    )


def published(named: str, shown: Screen) -> tuple[str, SnapshotManifest] | None:
    """
    Resolves the release `named` names, by its tag or by a day, as
    `Release.chosen_tag` resolves it, to the OCI snapshot `data.toml` pins
    for that tag, as `SnapshotManifest.resolved` reads it, printing one
    failure line on `shown` that names it and says why, where `data.toml`
    pins no snapshot for the tag, the snapshot's manifest cannot be read,
    or, for a day, `gh` cannot list the releases or none was published by
    the end of it.

    Returns:
        The tag beside its snapshot, or `None` once the failure line is
        printed.
    """
    try:
        tag = Release.chosen_tag(named)
        return tag, SnapshotManifest.resolved(tag)
    except Unseeded as why:
        shown.errors.print(
            Failure(
                item    = named,
                problem = f"names no release to seed from, since {why}",
                remedy  = "gh release list"
            )
        )

    return None


def restored(
    levels  : Collection[Level],
    named   : str,
    shown   : Screen,
    variant : Variant | None,
    config  : PipelineConfig | None = None
) -> int:
    """
    Seeds each file of the levels `levels` names, the Level 2 files
    `Subset.kept` names for `variant` and AVISO's Level 3 file, from
    the pack of it in the OCI snapshot `data.toml` pins for the release
    `named` names, as `Parts.restored` sets out, printing each seed's
    line, then checks the store holds every part `parts.json` records,
    unless it installed an earlier release's parts under another manifest,
    since `parts.json` records this code's parts, which `swot` runs under
    `--release`. A name `published` resolves to no snapshot is refused once,
    as `published` refuses it, before any part is read.

    Returns:
        The exit status, 1 where `published` resolves `named` to no
        snapshot, restoration fails, or a recorded part differs, after a
        failure line naming the release or each such part, and 0 otherwise.
    """
    if (release := published(named, shown)) is None:
        return 1

    subsets = [
        *(Subset.kept(config, variant) if Level.L2 in levels else []),
        *([AvisoSubset.over(config=config)] if Level.L3 in levels else [])
    ]

    outcomes = [seeding(partial(subset.restored, release), shown) for subset in subsets]

    historical = False
    for subset, outcome in zip(subsets, outcomes, strict=True):
        if outcome is None:
            continue
        if outcome.why is not None:
            return 1
        if not Store.matches(subset.directory, subset):
            if not outcome.taken:
                shown.errors.print(f"{subset.kind} was not restored from {named}")
                return 1
            historical = True

    if historical:
        return 0

    if lacking := Origins.shipped().failures("schedule"):
        shown.errors.print(*lacking)
        return 1

    return 0


def seeded(
    series  : Sequence[CoopsPredictions | RequestedSeries],
    release : Release | tuple[str, SnapshotManifest] | None = None
) -> Callable[[], Seeded | None]:
    """
    Writes the seed of `series`, every one a series or the predicted tide
    of the same source, from the tar their `pack` names, as `Pack.seed` sets
    out. Taken from the OCI snapshot `data.toml` pins, it takes what each
    of them that lags the snapshot's cutoff lacks, as `RequestedSeries.lags`
    and `RequestedSeries.seed` or `CoopsPredictions.lags` and
    `CoopsPredictions.seed` set out, and taken from `release`, it takes what
    each of them lacks.
    """
    return partial(
        series[0].pack.seed,
        lagging = lambda instant: [
            each for each in series if release is not None or each.lags(instant)
        ],
        release = release,
        take    = lambda chosen, staged: sum(each.seed(staged) for each in chosen)
    )


def seeding(seed: Callable[[], Seeded | None], shown: Screen) -> Seeded | None:
    """
    Runs `seed` under a bar on `shown` with no count, printing the line
    naming what it seeded or why it seeded nothing wherever it read a
    snapshot.

    Returns:
        What `seed` returned.
    """
    with shown.waiting("Seeding"):
        outcome = seed()

    if outcome is not None:
        shown.console.print(outcome)

    return outcome


def swot(
    *levels : Annotated[
        Level,
        Parameter(
            help = (
                "The levels to fetch, `l2` for PO.DAAC's Level 2 product and `l3` for "
                "AVISO's Level 3 Unsmoothed product, or none for `l2` alone."
            )
        )
    ],
    config  : Annotated[PipelineConfig | None, Parameter(name="*")] = None,
    refresh : Annotated[
        bool,
        Parameter(
            help = (
                "Seed nothing and request every pass again, replacing every part "
                "held."
            )
        )
    ] = False,
    release : Released = None,
    threads : Annotated[
        int | None,
        Parameter(
            help = (
                "The most requests of each file to PO.DAAC's OPeNDAP service or "
                "AVISO's DAP2 service in flight at once, which is one for each pass "
                "the file lacks where none is given."
            )
        )
    ] = None,
    variant : Annotated[
        Variant | None,
        Parameter(
            help = (
                "The one Level 2 file to fetch, or none for the file the settings "
                "name beside the Unsmoothed file, whose samples take their "
                "corrections from the Expert parts beside them."
            )
        )
    ] = None,
    yes     : Annotated[
        bool,
        Parameter(
            help = (
                "Fetch without asking first, however large the fetch, which a "
                "fetch run without a terminal needs once it comes to a gigabyte."
            )
        )
    ]                  = False
) -> int:
    """
    Fetches every SWOT pass within reach of a gauge in the station catalog
    at each level named, keeping the part of each pass within the reach the
    settings name for its file, and brings the samples table up to date with
    every part each file holds.

    For `l2`, it lists every pass of the collection the settings name
    through NASA Earthdata, from the first the collection holds to the
    newest, requests each pass `data/swot/` does not hold yet from PO.DAAC's
    OPeNDAP service, asking for the lines and the pixels within reach of
    a gauge of each variable its table reads, and downloads whole from
    PO.DAAC's archive and cuts each pass the service does not serve.
    It fetches the file the settings name, the Expert file by default,
    within `reach_m` of a gauge, beside the Unsmoothed file within
    `unsmoothed_reach_m`, whose samples take the terms of each correction
    from the Expert sample nearest them, or the one file `--variant` names
    alone. Every request goes through the login `tidemark login earthdata`
    saved, or through that command's prompt where none is saved.

    Where the directory of the Expert or the Unsmoothed file does not exist
    yet, or holds a `manifest.json` recording the same fetch, and lacks
    a pass that began before the cutoff of that file's pack in the OCI
    snapshot `data.toml` pins, one second past the newest pass start the
    snapshot records for that pack, it first pulls every layer of the pack
    from the local cache or GHCR, checks each against its digest before
    anything moves into `data/`, and moves each part it holds of a pass the
    directory lacks into place, printing a line naming how many passes it
    seeded from which snapshot, or a notice naming why it seeded none. The
    parts move only where the pack's own `manifest.json` records the same
    fetch as well, so a fetch under another reach than the pack's, such as
    `--unsmoothed-reach-m 50000` beside a pack at the default reach, seeds
    no pass, requesting every pass for a fresh or mismatched local directory
    and only the missing or revised passes where its `manifest.json` already
    records that fetch. No pack carries the Basic or the WindWave file, so
    neither seeds, and a directory holding no `manifest.json` seeds nothing
    even when empty, so the seed empties nothing before the answer below.
    Under `--refresh`, it seeds nothing and requests every pass again.

    For `l3`, it lists every pass of AVISO's Level 3 Unsmoothed product on
    a track whose swath covers a gauge from AVISO's THREDDS catalog, taking
    the reprocessed file of a pass wherever one sits beside its forward
    file, seeds the passes its directory lacks from the snapshot's pack
    of them the same way, which needs no AVISO+ login, and requests the
    lines and the pixels of each pass still missing within reach through
    the server's DAP2 service, with the login `tidemark login aviso` saved,
    which only this level needs. Each part keeps the `temporality` its file
    carries, and a pass whose part reads `forward` is requested again once
    the catalog lists it under `reproc`. Once the passes land, it adds to
    each part what `tidemark pack` adds ahead of packing, wherever the part
    lacks it, holds it measured from another coastline, or records another
    wording of the modifications the notice states, so a table recording the
    parts it read records each as the release's tar carries it.

    Each pass kept in place of a part its source revised, a Level 2 file
    of another CRID or product counter or a Level 3 file the catalog lists
    under `reproc` where the part reads `forward`, is recorded in the
    `revisions.json` beside the file's `manifest.json`, beside the instant
    of the fetch and what showed the revision.

    It lists every file before it requests any pass, and where the passes
    still missing come to a gigabyte or more, it prints a notice naming
    each file's passes, their size, and the time they take, then asks at
    the terminal whether to fetch them, which `--yes` answers ahead of time,
    and empties no directory before the answer. It then requests the passes
    every file lacks at once, under one bar counting them all, and brings
    the samples table up to date once they land. A fetch of every file from
    nothing downloads about 9 GB, most of it the Level 3 passes. It refuses
    outright where a file provider such as iCloud Drive syncs `data/`,
    which would upload every pass, and stops before listing any pass where
    `data/coast/` holds no coastline, which the samples table measures every
    sample's distance to the coast from, on an error naming the task that
    fetches it, which `data:fetch:swot` runs first.

    Closes each file it fetched on the folder it fetched into beside the
    time the command has taken, over a ledger counting the passes it listed,
    fetched new, replaced as revised, fetched again where any were, kept,
    and found empty, and the samples the table holds of the file. The fetch
    then closes on the page that explains the passes and, for `l2`, the task
    that rebuilds the pass schedule from them, and prints a failure line and
    exits 1 when:

    - A file provider syncs `data/`
    - Earthdata lists no Level 2 pass on the box around every gauge's
      reach, or AVISO's catalog no Level 3 pass on a covering track, or
      AVISO's catalog does not answer
    - The fetch comes to a gigabyte or more, `--yes` is not set, and no
      terminal is attached to ask at or nothing answers the prompt
    - A Level 2 pass has to be fetched, no login is saved, and no terminal
      is attached to type one at, or Earthdata rejects the login
    - A Level 3 pass has to be fetched and no AVISO+ login is saved
    - A pass fails to fetch, after the table takes the samples of the rest

    An answer of no at the prompt fetches nothing and exits 0.

    Under `--release`, it lists nothing and fetches nothing, seeding every
    part each file's pack in the OCI snapshot `data.toml` pins for that
    release holds of a pass the store lacks, printing each seed's line,
    and then prints a failure line and exits 1 for each part `parts.json`
    records that the store still lacks or holds under another SHA-256. A
    tar recording another manifest, as an earlier release's does, takes the
    whole directory under that manifest, at the path this code reads, and
    no part is checked. Where `data.toml` pins no snapshot for the release's
    tag, the snapshot's manifest cannot be read, or, for a release named by
    a day, `gh` cannot list the releases or none was published by the end
    of that day, it prints one failure line naming the release and exits 1
    before reading any part.

    Examples:
        Fetch every Level 2 pass within reach of a gauge and keep their
        samples:

        ```bash
        mise run data:fetch:swot
        ```

        Fetch AVISO's Level 3 passes alone, or both levels:

        ```bash
        mise run data:fetch:swot l3
        mise run data:fetch:swot l2 l3
        ```

        Pass `--threads` to cap how many requests are in flight at once,
        such as to measure a service at one count:

        ```bash
        mise run data:fetch:swot --threads 64
        ```

        Pass `--variant` to fetch one Level 2 file alone, such as the Expert
        file the analysis reads:

        ```bash
        mise run data:fetch:swot --variant expert
        ```

        Pass `--yes` to fetch without being asked, as an unattended run
        does:

        ```bash
        mise run data:fetch:swot l2 l3 --yes
        ```

        Pass `--refresh` to request every pass of both levels again:

        ```bash
        mise run data:fetch:swot l2 l3 --refresh
        ```

        Pass `--unsmoothed-reach-m` to keep the Unsmoothed samples out to the
        widest radius the sweep reads, which `tidemark run sweep` then reads
        under the same setting:

        ```bash
        mise run data:fetch:swot l2 l3 --unsmoothed-reach-m 50000
        ```

        Seed both Level 2 files from release 1.1.0 alone, fetching nothing:

        ```bash
        mise run data:fetch:swot --release 1.1.0
        ```
    """
    shown = screen()
    store = Store()

    if (folder := store.synced) is not None:
        shown.errors.print(
            Failure(
                item    = relative(folder),
                link    = documented("data/swot#the-local-machine"),
                problem = "synced by a file provider such as iCloud Drive",
                remedy  = f"xattr -w com.apple.fileprovider.ignore#P 1 '{store.root}'"
            )
        )
        return 1

    named = levels or (Level.L2,)

    if release is not None:
        return restored(
            config  = config,
            levels  = named,
            named   = release,
            shown   = shown,
            variant = variant
        )

    table = Samples.over(config=config)
    table.coastline.held()

    listings = {
        Level.L2 : partial(level2, config=config, variant=variant),
        Level.L3 : partial(level3, config=config)
    }
    refused, planned = map(
        list,
        partition(
            lambda plan: isinstance(plan, Planned),
            [
                *listings[level](shown, threads, refresh=refresh)
                for level in Level
                if level in named
            ]
        )
    )

    if refused:
        shown.errors.print(*refused)

    if (code := declined(planned, shown, yes)) is not None:
        return code

    with pool() as cores:
        failed = Planned.fetched(cores, planned, shown, table)

    if any(plan.subset.passes for plan in planned):
        shown.console.print(
            Guide(
                next = "mise run data:schedule" if Level.L2 in named else None,
                read = "data/swot"
            )
        )

    if failed:
        shown.errors.print(*failed)

    return 1 if refused or failed else 0


def tides(
    *,
    config  : Annotated[PipelineConfig | None, Parameter(name="*")] = None,
    refresh : bool = False
) -> int:
    """
    Fetches what each gauge's head reads into `data/gauges/`, as the
    `heads` setting names them: the EC2015 tidal database Szpilka and
    colleagues computed, cut to the box around every gauge's reach into
    `data/gauges/ec2015/`, NOAA's six-minute predicted tide on MSL at
    each harmonic station a head read from NOAA reads, each year from
    SWOT's launch on into `data/gauges/predictions/`, and the water level
    GoMOFS nowcasts each hour around each gauge a head read from GoMOFS
    reads and each gauge the sweep scores, whose GoMOFS transfer reads
    it, cut from NCEI's archive to the box around the gauge's reach into
    `data/gauges/gomofs/`.

    The database downloads where the directory does not hold its cut yet,
    or under `--refresh` in any case, and is kept only once its SHA-256
    digest matches the one it first gave. Where `--refresh` is not set, each
    station's predictions first seed from the OCI snapshot `data.toml` pins,
    printing a line naming the snapshot or a notice naming why it seeded
    none, and download for each year its directory still does not hold. The
    database stays local, since a release carries none of it. Each gauge's
    GoMOFS fields download for the hours on either side of each look the
    pass schedule lists there that the fetched passes hold, wherever its
    directory does not hold them and NCEI's archive does.

    Closes on `Fetched` or `Kept` beside `data/gauges/`, over a ledger
    naming the cut's nodes, each station's years, and each gauge's hours,
    and exits 1 when a server refuses a request or cuts an answer short
    past the last retry, when the database answers with bytes whose digest
    differs, or when a GoMOFS file holds another instant than its name
    reads. Prints a failure line for each gauge whose GoMOFS water level a
    run reads that the station catalog does not list, over a line listing
    the gauges it does, and exits 1 without fetching anything.

    Takes the settings `tidemark run` takes, so a `--heads` given here
    changes the stations whose predictions it fetches and the gauges whose
    GoMOFS fields it fetches, and a `--reach-m` or `--unsmoothed-reach-m`
    the boxes it cuts the database and the fields to.

    Args:
        refresh: Download the database again, replacing the cut held.

    Examples:
        Fetch the tidal database and the predicted tides:

        ```bash
        mise run data:fetch:tides
        ```

        Pass `--refresh` after `--` to download the database again:

        ```bash
        mise run data:fetch:tides -- --refresh
        ```

        Fetch GoMOFS's water level around Bar Harbor for a head read from
        GoMOFS there:

        ```bash
        mise run data:fetch:tides -- --heads '{NWLON_8413320 = {source = "gomofs"}}'
        ```
    """
    shown    = screen()
    settings = config or PipelineConfig()
    catalog  = Catalog.shipped()
    gauges   = settings.nowcasted
    page     = documented("reproduce/commands#tidemark-fetch-tides")
    remedy   = "mise run data:fetch:tides"

    if missing := catalog.unlisted(*gauges):
        unlisted(
            catalog = catalog,
            link    = page,
            missing = missing,
            remedy  = remedy,
            shown   = shown
        )
        return 1

    database = TidalDatabase.over(catalog=catalog, config=settings)
    stations = [
        CoopsPredictions(station=station)
        for station in predicted(settings, catalog.stations)
    ]
    nowcasts = [
        GomofsNowcasts.over(settings, station, catalog.stations) for station in gauges
    ]
    looks = Schedule.shipped().looks if nowcasts else None

    if stations and not refresh:
        seeding(seeded(stations), shown)

    try:
        fetched = database.fetch(refresh=refresh)
        years   = sum(station.fetch() for station in stations)
        hours   = sum(gauge.fetch(looks) for gauge in nowcasts)
    except (
        FileNotFoundError, Misdated, RequestException, Truncated, Unverified
    ) as error:
        shown.errors.print(
            Failure(
                item    = "the tides each gauge's head reads",
                link    = page,
                problem = str(error),
                remedy  = remedy
            )
        )
        return 1

    shown.closed(
        sheet = Sheet.counts(
            [
                database.item,
                *(station.item for station in stations),
                *(gauge.item for gauge in nowcasts)
            ]
        ),
        where = database.directory.parent,
        word  = "Fetched" if fetched or years or hours else "Kept"
    )

    return 0


def unlisted(
    catalog : Catalog,
    missing : Sequence[str],
    shown   : Screen,
    *,
    link    : str,
    remedy  : str
):
    """
    Prints one failure for each gauge in `missing`, followed by the keys the
    station `catalog` lists.
    """
    shown.errors.print(
        *(
            Failure(
                item    = name,
                link    = link,
                problem = "not in the station catalog",
                remedy  = remedy
            )
            for name in missing
        ),
        Choices(names=tuple(catalog.stations[KEY]), word="Gauges")
    )
