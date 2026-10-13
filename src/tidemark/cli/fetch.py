"""
Fetches each source's files into its directory under `data/`, one noun per
source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, and the
`data:fetch:swot` task runs `tidemark fetch swot`.
"""

from concurrent.futures import Future, ProcessPoolExecutor, ThreadPoolExecutor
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
from tidemark.gauges.series      import CoopsSeries
from tidemark.storage.store      import Store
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
    # A whole fetch of every NOAA station takes about 980 s for its 1,561 months.
    minutes = ceil(months * timedelta(seconds=980) / 1561 / timedelta(minutes=1))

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
    and every other gauge's from the NERACOOS ERDDAP two at a time.

    For a gauge already holding part of its series, it compares the ERDDAP's
    tally of each month, and then of each day from the first month that
    differs on, with the readings it holds, fetches only the days that
    differ, and joins the files those fetches leave into one once they span
    30 days or number 30.

    Where a NOAA station holds no month yet or records another request
    than it is fetched with, or under `--refresh`, it first prints how
    many months it fetches from NOAA and about how long they take. Each
    NOAA station is fetched a calendar month at a time, every station at
    once, each request sent again after a growing wait wherever the CO-OPS
    throttle refuses it, asking for each month the inventory lists that
    the station lacks, that falls past its newest reading, that NOAA has
    verified or revised since it was fetched, or, at a station NOAA still
    operates, that is still preliminary. A terminal shows a bar for each
    NOAA station counting its months. A NOAA station's months hold its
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
    others, noaa      = partition(
        lambda series: isinstance(series, CoopsSeries),
        catalog.series(*gauges)
    )

    with bars(console, shown=console.is_terminal) as progress:
        # The ERDDAP processes two requests at once from one address by default.
        with ThreadPoolExecutor(2) as erddap, ThreadPoolExecutor() as coops:
            fetches = {
                series.station: erddap.submit(series.fetch, refresh=refresh)
                for series in others
            }
            asked = {
                series: coops.submit(series.months, refresh=refresh)
                for series in noaa
            }
            chosen = {
                series: months
                for series, future in asked.items()
                if (months := awaited(future, failed=failed, station=series.station))
                is not None
            }

            if (refresh or not all(
                series.ranges.held and Store.matches(series.directory, series.request)
                for series in chosen
            )) and (total := sum(map(len, chosen.values()))):
                console.print(estimated(total))

            fetches |= {
                series.station: coops.submit(
                    series.save,
                    progress.track(months, description=f"Fetching {series.station}")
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


def swot(*, threads: int = 64) -> int | str:
    """
    Fetches every SWOT pass within reach of a gauge in the station catalog,
    from the first pass the collection holds to the newest, keeping every
    variable on the part of each pass within reach and writing one table of
    their samples beside them.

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
        threads: How many requests are in flight at once.

    Examples:
        Fetch every pass within reach of a gauge, beside the table of their
        samples:

        ```bash
        mise run data:fetch:swot
        ```

        Pass `--threads` after `--` to change how many requests are in
        flight at once:

        ```bash
        mise run data:fetch:swot -- --threads 256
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
    absent  = subset.absent(listing)
    console = cli().console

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
