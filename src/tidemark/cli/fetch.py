"""
Fetches each source's files into its directory under `data/`, one noun per
source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, and the
`data:fetch:swot` task runs `tidemark fetch swot`.
"""

from concurrent.futures import Future, ProcessPoolExecutor
from cyclopts           import Parameter
from datetime           import timedelta
from math               import ceil
from more_itertools     import partition
from pyarrow            import ArrowInvalid
from requests           import RequestException
from rich.console       import Console
from rich.progress      import BarColumn, MofNCompleteColumn, Progress, TextColumn, TimeRemainingColumn
from typing             import Annotated

from tidemark.cli.consoles       import cli
from tidemark.cli.login          import logging_in
from tidemark.credentials.logins import EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.ranges      import Range
from tidemark.gauges.schemas     import Fetched
from tidemark.gauges.series      import CoopsSeries
from tidemark.storage.releases   import Pack
from tidemark.swot.schemas       import Listing, Subset, Tally


def awaited[T](fetched: Future[T], *, failed: list[str], station: str) -> T | None:
    """
    Waits on `fetched` for the gauge `station` names, printing the line
    naming the gauge and the error where the server refused it or answered
    with something other than the Parquet file or the CSV table asked for,
    and adding the gauge to `failed`.

    Returns:
        What `fetched` returned, or `None` where it raised.
    """
    try:
        return fetched.result()
    except (ArrowInvalid, RequestException) as error:
        cli().error_console.print(f"{station} failed to fetch: {error}")
        failed.append(station)
        return None


def bars(console: Console, *, shown: bool) -> Progress:
    """
    Builds the bars a fetch counts its requests on, each naming what it
    counts, how many of them are done, and the time left, which leave the
    console once the fetch ends.

    Args:
        console : The console the bars draw on.
        shown   : Whether to draw them, which a fetch sets only at a
                  terminal.
    """
    return Progress(
        TextColumn("{task.description}"),
        BarColumn(),
        MofNCompleteColumn(),
        TimeRemainingColumn(),
        console   = console,
        disable   = not shown,
        transient = True
    )


def estimated(months: int) -> str:
    """
    Writes the line `gauges` prints before fetching `months` months from
    NOAA's CO-OPS Data API, naming about how long they take against the
    CO-OPS throttle.
    """
    # A whole fetch of every NOAA station takes about 674 s for its 1,561 months.
    minutes = ceil(months * timedelta(seconds=674) / 1561 / timedelta(minutes=1))

    return (
        f"Fetching {months:,} {'month' if months == 1 else 'months'} from NOAA's "
        f"CO-OPS Data API, which takes about {minutes} "
        f"{'minute' if minutes == 1 else 'minutes'}"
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
) -> int | None:
    """
    Fetches each gauge's water level series into `data/gauges/`, from its
    first reading to now, every NOAA station's from NOAA's CO-OPS Data API
    and every other gauge's from the NERACOOS ERDDAP, every gauge at once.

    For a gauge already holding part of its series, it compares the ERDDAP's
    tally of each month, and then of each day from the first month that
    differs on, with the readings it holds, fetches only the days that
    differ, and joins the files those fetches leave into one once they span
    30 days or number 30.

    Except under `--refresh`, it first reads the newest release the
    repository has published through `gh`, with whichever login `gh` holds,
    and where a NOAA station holds no month, records another request, or is
    one NOAA still operates whose newest reading falls before the release
    was published, downloads the release's tar of the NOAA stations, checks
    it against the SHA-256 digest GitHub lists for it, and moves each month
    a station lacks into place. It prints the release, how long ago it was
    published, and how many months it seeded, or why it seeded none, as
    where `gh` holds no login reading the private repository or the release
    carries no such tar, and goes on to fetch.

    Where a NOAA station still holds no month, records another request,
    or is still operated with its newest reading more than a week old, or
    under `--refresh`, it then prints how many months it fetches from NOAA
    and about how long they take. Each NOAA station is fetched a calendar
    month at a time, every month of every station at once, asking for each
    month the inventory lists that the station lacks, that falls past its
    newest reading, that NOAA has verified or revised since it was fetched,
    or, at a station NOAA still operates, that is still preliminary, and
    keeping each station's months oldest first, whatever order they land in.
    A request any service refuses as too many, as busy, or by dropping the
    connection, the CO-OPS throttle's 403 among them, is sent again once its
    host reopens, every request to that host held back while it is closed
    and fewer taken at once after each refusal. A terminal shows a bar for
    each NOAA station counting its months. A NOAA station's months hold its
    elevation above its station datum as `stnd_meters`, which the series
    reads on NAVD 88 or, at Bar Harbor, above mean lower low water, beside
    `sigma_meters`, the four `coops_` flags, and `verified`, which every
    other gauge leaves empty.

    Prints one line for each gauge, every gauge fetched from the ERDDAP
    ahead of every NOAA station, each in the order the gauges were named or
    the catalog lists them, naming how many readings it fetched and the days
    its series now spans, and one line for each gauge the server refused
    or answered with something other than the Parquet file or the CSV table
    asked for, then exits 1 once every other gauge is fetched. Prints one
    line for each name the station catalog does not list, beside a line
    naming the gauges it does, and exits 1 without fetching anything.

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
    catalog = Catalog.shipped()

    if unlisted := catalog.unlisted(*gauges):
        print("\n".join(unlisted))
        return 1

    console           = cli().console
    failed: list[str] = []
    wanted            = catalog.series(*gauges)
    others, noaa      = map(
        list,
        partition(lambda series: isinstance(series, CoopsSeries), wanted)
    )

    if noaa and not refresh and (
        line := Pack.COOPS.seed(
            lagging = lambda instant: [each for each in noaa if each.lags(instant)],
            take    = lambda chosen, staged: sum(each.seed(staged) for each in chosen)
        )
    ):
        console.print(line)

    with (
        bars(console, shown=console.is_terminal) as progress,
        Fetched.pool(len(wanted)) as gauge_requests
    ):
        fetches = {
            series.station: gauge_requests.submit(series.fetch, refresh=refresh)
            for series in others
        }
        asked = {
            series: gauge_requests.submit(series.months, refresh=refresh)
            for series in noaa
        }
        chosen = {
            series: months
            for series, future in asked.items()
            if (months := awaited(future, failed=failed, station=series.station))
            is not None
        }
        total = sum(map(len, chosen.values()))
        week  = Range.now() - timedelta(weeks=1)

        if total and (refresh or any(series.lags(week) for series in chosen)):
            console.print(estimated(total))

        with Fetched.pool(total) as month_requests:
            fetches |= {
                series.station: gauge_requests.submit(
                    series.save,
                    progress.track(
                        series.sent(months, month_requests),
                        description = f"Fetching {series.station}"
                    )
                )
                for series, months in chosen.items()
            }

            for station, fetched in fetches.items():
                if (line := awaited(
                    failed  = failed,
                    fetched = fetched,
                    station = station
                )) is not None:
                    print(line)

    return 1 if failed else None


def swot(*, threads: int | None = None) -> int | str:
    """
    Fetches every SWOT pass within reach of a gauge in the station catalog,
    from the first pass the collection holds to the newest, keeping every
    variable on the part of each pass within reach and writing one table of
    their samples beside them.

    Where `data/swot/` lacks a pass that began before the newest release
    the repository has published, read through `gh`, it first downloads the
    release's tar of the passes, checks it against the SHA-256 digest GitHub
    lists for it, and moves each part it holds of a pass the directory lacks
    into place, printing the release, how long ago it was published, and how
    many passes it seeded, or why it seeded none.

    Requests each pass `data/swot/` does not hold yet from PO.DAAC's OPeNDAP
    service, asking for its lines that cross the box around the gauges
    and keeping the response as the pass's part, and downloads whole from
    PO.DAAC's archive and cuts each pass the service does not serve. Every
    request goes through the login `tidemark login earthdata` saved, or
    through that command's prompt where none is saved. The collection, the
    file each pass is read from, and the reach are the ones the settings
    name.

    Prints how many passes it listed, fetched, and kept, and how many
    samples it wrote and where, and exits 1 when:

    - Earthdata lists no pass over the box around every gauge's reach
    - A pass has to be fetched, no login is saved, and no terminal is
      attached to type one at
    - Earthdata rejects the saved or the typed login
    - A pass fails to fetch, after the table is written from the rest

    Args:
        threads: The most requests in flight at once, which is every request
                 the passes it fetches send where none is given.

    Examples:
        Fetch every pass within reach of a gauge, beside the table of their
        samples:

        ```bash
        mise run data:fetch:swot
        ```

        Pass `--threads` after `--` to cap how many requests are in flight
        at once, such as to measure the service at one count:

        ```bash
        mise run data:fetch:swot -- --threads 64
        ```
    """
    subset  = Subset.over()
    listing = Listing.searched(subset)

    if not listing:
        cli().error_console.print(
            f"NASA Earthdata lists no SWOT pass {subset.reach.over}"
        )
        return 1

    subset.prepare()
    console = cli().console

    if absent := subset.absent(listing):
        if line := Pack.SWOT.seed(
            lagging = lambda instant: [
                granule for granule in absent if granule.start < instant
            ],
            take = subset.seed
        ):
            console.print(line)
        absent = subset.absent(listing)

    if absent:
        with logging_in(EarthdataLogin) as login:
            if line := login.obtained():
                console.print(line)

    with ProcessPoolExecutor() as cores:
        with bars(console, shown=bool(absent) and console.is_terminal) as progress:
            failed = [
                granule
                for granule, error in progress.track(
                    subset.fetched(cores, absent, threads),
                    description = "Fetching passes",
                    total       = len(absent)
                )
                if error is not None
            ]

        subset.prune(listing)

        if not subset.passes:
            cli().error_console.print(
                f"Every one of the {len(absent):,} passes listed failed to fetch"
            )
            return 1

        tally = Tally.counted(
            absent  = absent,
            failed  = failed,
            listing = listing,
            samples = subset.write(cores),
            subset  = subset
        )

    if tally.failed:
        console.print(tally.line)
        cli().error_console.print(tally.shortfall)
        return 1

    return tally.line
