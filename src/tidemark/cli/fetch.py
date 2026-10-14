"""
Fetches each source's files into its directory under `data/`, one noun per
source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, and the
`data:fetch:swot` task runs `tidemark fetch swot`.
"""

from concurrent.futures import Future, ThreadPoolExecutor
from cyclopts           import Parameter
from datetime           import timedelta
from math               import ceil
from more_itertools     import partition
from pyarrow            import ArrowInvalid
from requests           import RequestException
from typing             import Annotated

from tidemark.cli.login          import logging_in
from tidemark.cli.screen         import screen
from tidemark.credentials.logins import EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.frames      import KEY
from tidemark.gauges.series      import CoopsSeries
from tidemark.identity.logs      import pool
from tidemark.identity.terminal  import Choices, Failure, Guide, Item, Notice, Sheet, Unit, documented, indented
from tidemark.identity.terminal  import relative
from tidemark.storage.store      import Source, Store
from tidemark.swot.schemas       import Listing, Subset, Tally


def awaited[T](
    fetched : Future[T],
    *,
    failed  : dict[str, Exception],
    station : str
) -> T | None:
    """
    Waits on `fetched` for the gauge `station` names, filing the error
    under the gauge in `failed` where the server refused it or answered with
    something other than the Parquet file or the CSV table asked for.

    Returns:
        What `fetched` returned, or `None` where it raised.
    """
    try:
        return fetched.result()
    except (ArrowInvalid, RequestException) as error:
        failed[station] = error
        return None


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
            f"{months:,} {Unit.MONTH.counted(months)} to fetch, "
            f"about {timedelta(minutes=minutes)}"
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
    first reading to now, every NOAA station's from NOAA's CO-OPS Data API
    and every other gauge's from the NERACOOS ERDDAP two at a time.

    For a gauge already holding part of its series, it compares the ERDDAP's
    tally of each month, and then of each day from the first month that
    differs on, with the readings it holds, fetches only the days that
    differ, and joins the files those fetches leave into one once they span
    30 days or number 30.

    Where a NOAA station holds no month yet or records another request
    than it is fetched with, or under `--refresh`, it first prints a notice
    naming how many months it fetches from NOAA and about how long they
    take. Each NOAA station is fetched a calendar month at a time, every
    station at once, each request sent again after a growing wait wherever
    the CO-OPS throttle refuses it, asking for each month the inventory
    lists that the station lacks, that falls past its newest reading, that
    NOAA has verified or revised since it was fetched, or, at a station
    NOAA still operates, that is still preliminary. A terminal shows a bar
    counting the gauges fetched, beside one counting the NOAA months while
    any is fetched. A NOAA station's months hold its elevation above its
    station datum as `stnd_meters`, which the series reads on NAVD 88 or, at
    Bar Harbor, above mean lower low water, beside `sigma_meters`, the four
    `coops_` flags, and `verified`, which every other gauge leaves empty.

    Prints a ledger row for each gauge as its series lands, every gauge
    fetched from the ERDDAP ahead of every NOAA station, each in the
    order the gauges were named or the catalog lists them, naming how many
    readings it fetched and the days of the first and the newest reading
    its series holds, and closes on the total fetched beside the time the
    command took. Prints a failure line for each gauge the server refused
    or answered with something other than the Parquet file or the CSV table
    asked for, then exits 1 once every other gauge is fetched. Prints a
    failure line for each name the station catalog does not list, over a
    line listing the gauges it does, and exits 1 without fetching anything.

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
    page    = documented("reference/commands#tidemark-fetch-gauges")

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
    added        = 0
    others, noaa = partition(
        lambda each: isinstance(each, CoopsSeries),
        series
    )

    # The ERDDAP processes two requests at once from one address by default.
    with ThreadPoolExecutor(2) as erddap, ThreadPoolExecutor() as coops:
        fetches = {
            each.station: erddap.submit(each.fetch, refresh=refresh)
            for each in others
        }
        asked  = {each: coops.submit(each.months, refresh=refresh) for each in noaa}
        chosen = {
            each: months
            for each, future in asked.items()
            if (months := awaited(future, failed=failed, station=each.station))
            is not None
        }
        total = sum(map(len, chosen.values()))

        if total and (refresh or not all(
            each.ranges.held and Store.matches(each.directory, each.request)
            for each in chosen
        )):
            shown.noted([estimated(total)])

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
        Guide(read="sources/series")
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


def swot(*, threads: int = 64) -> int:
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

    Closes on the folder it fetched into beside the time the command took,
    over a ledger counting the passes it listed, fetched, kept, and found
    empty, and the samples it wrote, and prints a failure line and exits
    1 when:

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
    shown  = screen()
    subset = Subset.over()

    with shown.waiting("Listing"):
        listing = Listing.searched(subset)

    if not listing:
        shown.errors.print(
            Failure(
                item    = subset.short_name,
                link    = documented("methods/graph#every-setting-declared-once"),
                problem = f"lists no pass {subset.reach.over}",
                remedy  = "set collection-short-name under [tool.tidemark]"
            )
        )
        return 1

    subset.prepare()
    absent = subset.absent(listing)

    if absent:
        with logging_in(EarthdataLogin) as login:
            if line := login.obtained():
                shown.console.print(line)

    with pool() as cores:
        failed = [
            granule
            for granule, error in shown.track(
                subset.fetched(cores, absent, threads),
                total = len(absent),
                unit  = Unit.PASS,
                word  = "Fetching"
            )
            if error is not None
        ]

        subset.prune(listing)

        if not subset.passes:
            shown.errors.print(unfetched(len(absent)))
            return 1

        with shown.waiting("Writing"):
            tally = Tally.counted(
                absent  = absent,
                failed  = failed,
                listing = listing,
                samples = subset.write(cores),
                subset  = subset
            )

    shown.closed(
        guide = Guide(next="mise run data:schedule", read="sources/swot"),
        sheet = tally.ledger,
        where = subset.directory,
        word  = "Fetched"
    )

    if tally.failed:
        shown.errors.print(unfetched(tally.failed))
        return 1

    return 0


def unfetched(passes: int) -> Failure:
    """
    Writes the failure a SWOT fetch closes on where `passes` passes failed
    to fetch, which the next fetch requests again.
    """
    return Failure(
        item    = f"{passes:,} {Unit.PASS.counted(passes)}",
        link    = documented("reference/commands#tidemark-fetch-swot"),
        problem = "failed to fetch",
        remedy  = "mise run data:fetch:swot"
    )
