"""
Fetches each source's files into its directory under `data/`, one noun per
source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, and the
`data:fetch:swot` task runs `tidemark fetch swot`.
"""

from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from cyclopts           import Parameter
from pyarrow            import ArrowInvalid
from requests           import RequestException
from typing             import Annotated

from tidemark.cli.login          import logging_in
from tidemark.cli.screen         import screen
from tidemark.credentials.logins import EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.frames      import KEY
from tidemark.identity.terminal  import Choices, Failure, Guide, Item, Sheet, Unit, documented, indented, relative
from tidemark.storage.store      import Source, Store
from tidemark.swot.schemas       import Listing, Subset, Tally


def gauges(
    *gauges : Annotated[
        str,
        Parameter(
            help = (
                "The catalog keys of the gauges to fetch, or none for every gauge "
                "whose series the NERACOOS ERDDAP publishes."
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
    Fetches each gauge's water level series from the NERACOOS ERDDAP into
    `data/gauges/`, from its first reading to now, two gauges at a time.

    For a gauge already holding part of its series, it compares the ERDDAP's
    tally of each month, and then of each day of a month that differs, with
    the readings it holds, fetches only the days that differ, and joins the
    files those fetches leave into one once they span 30 days or number 30.

    Prints a ledger row for each gauge as its series lands, naming how many
    readings it fetched and the days of the first and the newest reading
    its series holds, and closes on the total fetched beside the time the
    command took. Prints a failure line for each gauge the server refused
    or answered with a file that is not Parquet, then exits 1 once every
    other gauge is fetched. Prints a failure line for each name the station
    catalog lists no ERDDAP series under, over a line listing the gauges it
    does, and exits 1 without fetching anything.

    Examples:
        Fetch what each gauge's series lacks, from its first reading to now:

        ```bash
        mise run data:fetch:gauges
        ```

        Name gauges after `--` to fetch those alone:

        ```bash
        mise run data:fetch:gauges -- Hohonu_tide_Bath_ME USGS_tide_Saco_ME
        ```

        Fetch each gauge's whole series again, replacing every range it holds:

        ```bash
        mise run data:fetch:gauges -- --refresh
        ```
    """
    shown   = screen()
    catalog = Catalog.shipped()
    page    = documented("reference/commands#tidemark-fetch-gauges")

    if unpublished := catalog.unpublished(*gauges):
        shown.errors.print(
            *(
                Failure(
                    item    = name,
                    link    = page,
                    problem = "no series on the ERDDAP",
                    remedy  = "mise run data:fetch:gauges -- GAUGE"
                )
                for name in unpublished
            ),
            Choices(names=tuple(catalog.erddap[KEY]), word="Gauges")
        )
        return 1

    folder = Store().directory(Source.GAUGES)
    series = catalog.series(*gauges)
    sheet  = Sheet(
        heads  = ("gauge", "fetched", "from", "to"),
        widths = (
            max(len(relative(folder)), *(len(each.station) for each in series)),
            9, 10, 10
        )
    )
    failed = []
    added  = 0

    shown.console.print(indented(sheet))

    # The NERACOOS ERDDAP processes two requests at once from one address by default.
    with ThreadPoolExecutor(2) as workers:
        fetches = {
            each.station: workers.submit(each.fetch, refresh=refresh)
            for each in series
        }

        for station, fetching in shown.track(
            fetches.items(),
            unit = Unit.GAUGE,
            word = "Fetching"
        ):
            try:
                fetched = fetching.result()
            except (ArrowInvalid, RequestException) as error:
                failed.append(
                    Failure(
                        item    = station,
                        link    = page,
                        problem = str(error),
                        remedy  = f"mise run data:fetch:gauges -- {station}"
                    )
                )
                continue

            added += fetched.added
            shown.console.print(
                indented(
                    sheet.row(fetched.item),
                    status = fetched.status,
                    word   = fetched.word
                )
            )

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
        shown.errors.print(*failed)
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

    with ProcessPoolExecutor() as cores:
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
