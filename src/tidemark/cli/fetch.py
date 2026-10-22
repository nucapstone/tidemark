"""
Fetches each source's files into its directory under `data/`, one noun
per source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, the
`data:fetch:geoid` task runs `tidemark fetch geoid`, the `data:fetch:gnss`
task runs `tidemark fetch gnss`, and the `data:fetch:swot` task runs
`tidemark fetch swot`, which keeps PO.DAAC's Level 2 Expert and Unsmoothed
passes and, for `l3`, AVISO's Level 3 passes.
"""

from collections.abc    import Callable, Iterator, Sized
from concurrent.futures import Executor, Future, ThreadPoolExecutor
from contextlib         import suppress
from cyclopts           import Parameter
from dataclasses        import dataclass
from datetime           import timedelta
from functools          import cache
from math               import ceil
from more_itertools     import partition
from operator           import attrgetter
from pyarrow            import ArrowInvalid
from requests           import RequestException
from rich.prompt        import Confirm
from rich.text          import Text
from sys                import stdin
from typing             import Annotated

from tidemark.cli.login          import logging_in
from tidemark.cli.screen         import screen
from tidemark.credentials.logins import AvisoLogin, EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.exceptions  import Unreferenced
from tidemark.gauges.frames      import KEY
from tidemark.gauges.series      import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.geodesy.exceptions import Unverified
from tidemark.geodesy.geoid      import GeoidGrid
from tidemark.geodesy.motion     import MidasTable
from tidemark.identity.logs      import pool
from tidemark.identity.terminal  import Choices, Failure, Guide, Item, Notice, Screen, Sheet, Unit, documented, indented
from tidemark.identity.terminal  import relative
from tidemark.pipeline.config    import Level
from tidemark.storage.store      import Source, Store
from tidemark.swot.aviso         import AvisoPass, AvisoSubset, tracks
from tidemark.swot.schemas       import Granule, Listing, Parts, Subset, Tally

ASKED_FROM = 1
"""
The gigabytes a fetch of SWOT passes comes to before it asks whether to go
on.
"""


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


def downloaded(*, fetch: Callable[[], bool], request: GeoidGrid | MidasTable) -> int:
    """
    Runs `fetch`, which downloads the one file `request` names, and closes
    on `Fetched` or `Kept` beside the folder holding it, over the ledger
    `request` lists.

    Returns:
        0 on a fetch, or 1 where the server refused the request or answered
        with bytes whose digest differs, naming the failure beside the link
        and the task that the source of `request` names.
    """
    shown = screen()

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
    # A whole fetch of every NOAA station takes about 980 s for its 1,561 months.
    minutes = ceil(months * timedelta(seconds=980) / 1561 / timedelta(minutes=1))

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
    ] = False
) -> int:
    """
    Fetches each gauge's water level series into `data/gauges/`, from its
    first reading to now, every NOAA station's from NOAA's CO-OPS Data API,
    every USGS gauge's from the USGS Water Data API two at a time, and every
    other gauge's from the NERACOOS ERDDAP two at a time.

    For a gauge fetched from the ERDDAP already holding part of its series,
    it compares the ERDDAP's tally of each month, and then of each day from
    the first month that differs on, with the readings it holds, fetches
    only the days that differ, and joins the files those fetches leave into
    one once they span 30 days or number 30.

    Where a NOAA station holds no month yet or records another request
    than it is fetched with, or under `--refresh`, it first prints a notice
    naming how many months it fetches from NOAA and about how long they
    take. Every NOAA station is fetched at once, a calendar month at a
    time, each request sent again after a growing wait wherever the CO-OPS
    throttle refuses it, and a terminal shows a bar counting the gauges
    fetched beside one counting the NOAA months while any is fetched. The
    fetch asks for each month the inventory lists that the station lacks,
    that falls past its newest reading, that NOAA has verified or revised
    since it was fetched, or, at a station NOAA still operates, that is
    still preliminary. A NOAA station's months hold its elevation above its
    station datum as `stnd_meters`, which the series reads on NAVD 88 or, at
    Bar Harbor, above mean lower low water, beside `sigma_meters`, the four
    `coops_` flags, and `verified`, which a USGS gauge also fills and every
    other gauge leaves empty.

    Each USGS gauge's series is read from its monitoring location's gage
    height, parameter `00065`, a window of at most 1,100 days at a time
    across its whole record on the first fetch, and on a rerun as every
    reading USGS modified since the newest modification the gauge holds,
    which covers the readings published since and every one USGS revised.
    Each reading keeps its gage height in feet as `gage_feet` beside its
    elevation above NAVD 88, the gage height plus the altitude of the gage
    datum the monitoring location records, and carries its approval as
    `verified` and its qualifier codes as `usgs_qualifiers`. A page the API
    leaves unanswered or cuts off is sent again, and a notice names each
    USGS gauge whose gage datum no survey set before anything is fetched.

    Prints a ledger row for each gauge as its series lands, every gauge
    fetched from the ERDDAP ahead of every USGS gauge and every USGS gauge
    ahead of every NOAA station, each in the order the gauges were named or
    the catalog lists them, naming how many readings it fetched and the days
    of the first and the newest reading its series holds, and closes on the
    total fetched beside the time the command took. Prints a failure line
    for each gauge the server refused or answered with something other than
    the Parquet file or the CSV table asked for, including a USGS gauge past
    the API's hourly limit on requests without a key or whose gage datum
    sits on a datum other than NAVD 88 or on none, then exits 1 once every
    other gauge is fetched. Prints a failure line for each name the station
    catalog does not list, over a line listing the gauges it does, and exits
    1 without fetching anything.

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
    """
    shown   = screen()
    catalog = Catalog.shipped()
    page    = documented("reproduce/commands#tidemark-fetch-gauges")

    if unlisted := catalog.unlisted(*gauges):
        shown.errors.print(
            *(
                Failure(
                    item    = name,
                    link    = page,
                    problem = "not in the station catalog",
                    remedy  = "mise run data:fetch:gauges -- GAUGE"
                )
                for name in unlisted
            ),
            Choices(names=tuple(catalog.stations[KEY]), word="Gauges")
        )
        return 1

    folder = Store().directory(Source.GAUGES)
    series = catalog.series(*gauges)
    sheet  = Sheet.fetches([relative(folder), *(each.station for each in series)])
    failed: dict[str, Exception] = {}
    added = 0
    noaa  = [each for each in series if isinstance(each, CoopsSeries)]
    usgs  = [each for each in series if isinstance(each, UsgsSeries)]

    # The ERDDAP processes two requests at once from one address by default, and two
    # at once keep a USGS fetch's retried pages inside the API's hourly limit.
    with (
        ThreadPoolExecutor(2) as erddap,
        ThreadPoolExecutor(2) as waterdata,
        ThreadPoolExecutor() as coops
    ):
        fetches = {
            each.station: erddap.submit(each.fetch, refresh=refresh)
            for each in series
            if isinstance(each, ErddapSeries)
        }
        located = {
            each: waterdata.submit(attrgetter("unsurveyed"), each) for each in usgs
        }
        asked  = {each: coops.submit(each.months, refresh=refresh) for each in noaa}
        chosen = {
            each: months
            for each, future in asked.items()
            if (months := awaited(future, failed=failed, station=each.station))
            is not None
        }
        total   = sum(map(len, chosen.values()))
        notices = [
            notice
            for each, future in located.items()
            if (notice := awaited(future, failed=failed, station=each.station))
        ]

        if total and (refresh or not all(
            each.ranges.held and Store.matches(each.directory, each.request)
            for each in chosen
        )):
            notices.append(estimated(total))

        if notices:
            shown.noted(notices)

        fetches |= {
            each.station: waterdata.submit(each.fetch, refresh=refresh)
            for each in usgs
            if each.station not in failed
        }

        shown.console.print(indented(sheet))

        with shown.bar(Unit.GAUGE) as drawn:
            gauged = drawn.add_task("Fetching", total=len(fetches) + len(chosen))

            if total:
                monthly = drawn.add_task("Fetching", total=total, unit=Unit.MONTH)
                chosen  = {
                    each: drawn.counting(months, monthly)
                    for each, months in chosen.items()
                }

            fetches |= {
                each.station: coops.submit(each.save, months)
                for each, months in chosen.items()
            }

            for station, fetching in fetches.items():
                if (fetched := awaited(
                    failed  = failed,
                    fetched = fetching,
                    station = station
                )) is not None:
                    added += fetched.added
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
                Item(count=added, label=relative(folder), link=folder),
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


def geoid() -> int:
    """
    Fetches the GEOID18 grid PROJ's CDN serves into `data/geoid/`, the geoid
    height NGS publishes for turning a height on the NAD83(2011) ellipsoid
    into one on NAVD 88.

    Downloads the grid only where `data/geoid/` does not hold it yet, and
    keeps it only once its SHA-256 digest matches the one PROJ's catalog
    records.

    Closes on `Fetched` or `Kept` beside the folder holding the grid, over a
    ledger naming the grid's file and its size, and exits 1 when PROJ's CDN
    refuses the request or answers with bytes whose digest differs.

    Examples:
        Fetch the GEOID18 grid:

        ```bash
        mise run data:fetch:geoid
        ```
    """
    grid = GeoidGrid()

    return downloaded(fetch=grid.fetch, request=grid)


def gnss(*, refresh: bool = False) -> int:
    """
    Fetches the Nevada Geodetic Laboratory's table of MIDAS velocities
    in the IGS20 frame into `data/gnss/`, the vertical rate of each GNSS
    station a gauge reads its land motion from.

    NGL rewrites the table every week, so a fetch keeps the table
    `data/gnss/` holds and records the day NGL wrote it, downloading the
    newest only under `--refresh`.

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
        request = table
    )


@dataclass(frozen=True, kw_only=True)
class Planned:
    """
    One file of one level a fetch has listed, holding the passes it lacks
    and what fetching them takes, which `fetched` reads to fetch them.
    """

    absent: list[Granule] | list[AvisoPass]
    """
    The listed passes the file's directory holds no part of yet.
    """

    level: Level
    """
    The level the file belongs to, which a fetch names to request it again.
    """

    listing: Sized
    """
    Every pass the search or the catalog listed.
    """

    login: Callable[[], None] | None
    """
    The login a request of the file needs, which `fetched` runs once before
    the first, or `None` where the record's own session carries it.
    """

    subset: Parts
    """
    The manifest of the file's fetch.
    """

    threads: int
    """
    How many requests are in flight at once.
    """

    @property
    def gigabytes(self) -> float:
        """
        Estimates the gigabytes fetching the missing parts downloads, at the
        size per request `pace` gives.
        """
        return len(self.absent) * self.subset.pace[0] / 1000

    @property
    def notice(self) -> Notice:
        """
        Names the passes the file lacks and what fetching them takes, as the
        notice `declined` prints before it asks.
        """
        duration = timedelta(seconds=round(self.seconds))

        return Notice(
            item   = self.subset.kind,
            reason = (
                f"{Unit.PASS.amount(len(self.absent))} to fetch, about "
                f"{self.gigabytes:.1f} GB, at least {duration} at {self.threads} "
                "requests at once"
            )
        )

    @property
    def seconds(self) -> float:
        """
        Estimates the fewest seconds the missing parts take to fetch, at the
        time per part `pace` gives, with every request in flight taking as
        long as one alone does, so a connection too slow to carry them all
        at that pace takes longer.
        """
        return len(self.absent) * self.subset.pace[1] / min(
            self.threads,
            len(self.absent) or 1
        )

    def fetched(self, cores: Executor, shown: Screen) -> Failure | None:
        """
        Fetches every pass the file lacks into its directory under a bar
        on `shown`, settling each Level 2 part on the worker processes
        `cores` holds, where `Parts.prepare` first empties a directory whose
        manifest records another fetch. It then writes the file's samples
        table from every part the directory holds on those processes and
        closes on the file's ledger.

        Returns:
            The failure naming how many passes failed to fetch, or `None`
            where every pass fetched.
        """
        subset = self.subset

        if self.absent and self.login is not None:
            self.login()

        subset.prepare()

        failed = [
            found
            for found, error in shown.track(
                subset.fetched(cores, self.absent, self.threads)
                if isinstance(subset, Subset)
                else subset.fetched(self.absent, self.threads),
                total = len(self.absent),
                unit  = Unit.PASS,
                word  = "Fetching"
            )
            if error is not None
        ]

        subset.prune(self.listing)

        if not subset.passes:
            return self.unfetched(len(self.absent))

        with shown.waiting("Writing"):
            tally = Tally.counted(
                absent  = self.absent,
                failed  = failed,
                listing = self.listing,
                samples = subset.write(cores),
                subset  = subset
            )

        shown.closed(sheet=tally.ledger, where=subset.directory, word="Fetched")

        return self.unfetched(tally.failed) if tally.failed else None

    def unfetched(self, passes: int) -> Failure:
        """
        Writes the failure the fetch closes on where `passes` of the file's
        passes failed to fetch, which a fetch of the file's level requests
        again.
        """
        return Failure(
            item    = self.subset.kind,
            link    = documented("reproduce/commands#tidemark-fetch-swot"),
            problem = f"{Unit.PASS.amount(passes)} failed to fetch",
            remedy  = f"mise run data:fetch:swot {self.level}"
        )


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
    threads : Annotated[
        int,
        Parameter(
            help = (
                "How many requests to PO.DAAC's OPeNDAP service or AVISO's DAP2 "
                "service are in flight at once."
            )
        )
    ] = 64,
    yes     : Annotated[
        bool,
        Parameter(
            help = (
                "Fetch without asking first, however large the fetch, which a "
                "fetch run without a terminal needs once it comes to a gigabyte."
            )
        )
    ] = False
) -> int:
    """
    Fetches every SWOT pass within reach of a gauge in the station catalog
    at each level named, keeping the part of each pass within reach and
    writing one table of each file's samples beside its passes.

    For `l2`, it lists every pass of the collection the settings name
    through NASA Earthdata, from the first the collection holds to the
    newest, requests each pass `data/swot/` does not hold yet from PO.DAAC's
    OPeNDAP service, asking for the lines and the pixels within reach of
    a gauge of each variable its table reads, and downloads whole from
    PO.DAAC's archive and cuts each pass the service does not serve. It
    fetches the file the settings name first, the Expert file by default,
    within `reach_m` of a gauge, and then the Unsmoothed file within
    `unsmoothed_reach_m`, whose samples take the terms of each correction
    from the Expert sample nearest them. Every request goes through the
    login `tidemark login earthdata` saved, or through that command's prompt
    where none is saved.

    For `l3`, it lists every pass of AVISO's Level 3 Unsmoothed product on
    a track whose swath covers a gauge from AVISO's THREDDS catalog, taking
    the reprocessed file of a pass wherever one sits beside its forward
    file, and requests the lines and the pixels of each within reach through
    the server's DAP2 service with the login `tidemark login aviso` saved,
    which only this level needs.

    It lists every file before it requests any pass, and where the passes
    still missing come to a gigabyte or more, it prints a notice naming
    each file's passes, their size, and the time they take, then asks at
    the terminal whether to fetch them, which `--yes` answers ahead of time,
    and empties no directory before the answer. A fetch of every file from
    nothing downloads about 9 GB, most of it the Level 3 passes. It refuses
    outright where a file provider such as iCloud Drive syncs `data/`, which
    would upload every pass.

    Closes each file it fetched on the folder it fetched into beside the
    time the command has taken, over a ledger counting the passes it listed,
    fetched, kept, and found empty, and the samples it wrote. The fetch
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
    - `l3` is named and no AVISO+ login is saved
    - A pass fails to fetch, after its file's table is written from the
      rest

    An answer of no at the prompt fetches nothing and exits 0.

    Examples:
        Fetch every Level 2 pass within reach of a gauge, beside the table
        of their samples:

        ```bash
        mise run data:fetch:swot
        ```

        Fetch AVISO's Level 3 passes alone, or both levels:

        ```bash
        mise run data:fetch:swot l3
        mise run data:fetch:swot l2 l3
        ```

        Pass `--threads` to change how many requests to PO.DAAC are in
        flight at once:

        ```bash
        mise run data:fetch:swot --threads 256
        ```

        Pass `--yes` to fetch without being asked, as an unattended run
        does:

        ```bash
        mise run data:fetch:swot l2 l3 --yes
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

    named            = levels or (Level.L2,)
    listings         = {Level.L2: level2, Level.L3: level3}
    refused, planned = map(
        list,
        partition(
            lambda plan: isinstance(plan, Planned),
            [
                plan
                for level in Level
                if level in named
                for plan in listings[level](shown, threads)
            ]
        )
    )

    if refused:
        shown.errors.print(*refused)

    if (code := declined(planned, shown, yes)) is not None:
        return code

    with pool() as cores:
        failed = [
            failure for plan in planned if (failure := plan.fetched(cores, shown))
        ]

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
    duration = timedelta(seconds=round(sum(plan.seconds for plan in planned)))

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


def level2(shown: Screen, threads: int) -> Iterator[Planned | Failure]:
    """
    Lists every pass of PO.DAAC's SWOT Level 2 product within reach of a
    gauge in each file `Subset.kept` names, which `swot` runs for `l2`, each
    under a bar on `shown`.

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

    for subset in Subset.kept():
        with shown.waiting("Listing"):
            listing = Listing.searched(subset)

        if not listing:
            yield Failure(
                item    = subset.kind,
                link    = documented("methods/graph#every-setting-declared-once"),
                problem = f"NASA Earthdata lists no pass {subset.reach.over}",
                remedy  = "set collection-short-name under [tool.tidemark]"
            )
            continue

        yield Planned(
            absent  = subset.absent(listing),
            level   = Level.L2,
            listing = listing,
            login   = login,
            subset  = subset,
            threads = threads
        )


def level3(shown: Screen, threads: int) -> Iterator[Planned | Failure]:
    """
    Lists every pass of AVISO's SWOT Level 3 Unsmoothed product on a track
    whose swath covers a gauge, which `swot` runs for `l3`, under a bar on
    `shown`, to be fetched `threads` requests at once.

    Yields:
        The plan of the file, or the failure naming a catalog that lists no
        pass or does not answer.

    Raises:
        Refused: When no AVISO+ login is saved.
    """
    with logging_in(AvisoLogin, shown) as login:
        if login.saved() is None:
            raise login.refused(f"No AVISO+ login is saved in {login.entry()}.")

    subset = AvisoSubset.over()

    try:
        with shown.waiting("Listing"):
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

    yield Planned(
        absent  = subset.absent(listing),
        level   = Level.L3,
        listing = listing,
        login   = None,
        subset  = subset,
        threads = threads
    )
