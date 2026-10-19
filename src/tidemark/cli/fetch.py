"""
Fetches each source's files into its directory under `data/`, one noun
per source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, the
`data:fetch:geoid` task runs `tidemark fetch geoid`, the `data:fetch:gnss`
task runs `tidemark fetch gnss`, and the `data:fetch:swot` task runs
`tidemark fetch swot`, which keeps PO.DAAC's Level 2 Expert and Unsmoothed
passes and, for `l3`, AVISO's Level 3 passes.
"""

from collections.abc    import Callable, Iterator, Sized
from concurrent.futures import Future, ProcessPoolExecutor, ThreadPoolExecutor
from cyclopts           import Parameter
from dataclasses        import dataclass
from datetime           import timedelta
from functools          import cache, partial
from math               import ceil
from more_itertools     import partition
from pyarrow            import ArrowInvalid
from requests           import RequestException
from rich.console       import Console
from rich.progress      import BarColumn, MofNCompleteColumn, Progress, TextColumn, TimeRemainingColumn
from rich.prompt        import Confirm
from sys                import stdin
from typing             import Annotated

from tidemark.cli.consoles       import cli
from tidemark.cli.login          import logging_in
from tidemark.credentials.logins import AvisoLogin, EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.series      import CoopsSeries
from tidemark.geodesy.exceptions import Unverified
from tidemark.geodesy.geoid      import GeoidGrid
from tidemark.geodesy.motion     import MidasTable
from tidemark.pipeline.config    import PipelineConfig, Variant
from tidemark.storage.store      import Store
from tidemark.swot.aviso         import AvisoPass, AvisoSubset, tracks
from tidemark.swot.schemas       import Granule, Level, Listing, Parts, Subset, Tally

ASKED_FROM = 1
"""
The gigabytes a fetch of SWOT passes comes to before it asks whether to go
on.
"""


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


def geoid() -> int | str:
    """
    Fetches the GEOID18 grid PROJ's CDN serves into `data/geoid/`, the geoid
    height NGS publishes for turning a height on the NAD83(2011) ellipsoid
    into one on NAVD 88.

    Downloads the grid only where `data/geoid/` does not hold it yet, and
    keeps it only once its SHA-256 digest matches the one PROJ's catalog
    records.

    Prints the path of the grid and whether this fetch downloaded it, and
    exits 1 when PROJ's CDN refuses the request or answers with bytes whose
    digest differs.

    Examples:
        Fetch the GEOID18 grid:

        ```bash
        mise run data:fetch:geoid
        ```
    """
    try:
        return GeoidGrid().fetch()
    except (RequestException, Unverified) as error:
        cli().error_console.print(f"GEOID18 failed to fetch: {error}")
        return 1


def gnss(*, refresh: bool = False) -> int | str:
    """
    Fetches the Nevada Geodetic Laboratory's table of MIDAS velocities
    in the IGS20 frame into `data/gnss/`, the vertical rate of each GNSS
    station a gauge reads its land motion from.

    NGL rewrites the table every week, so a fetch keeps the table
    `data/gnss/` holds and records the day NGL wrote it, downloading the
    newest only under `--refresh`.

    Prints the path of the table, the day NGL wrote it, and whether this
    fetch downloaded it, and exits 1 when NGL's server refuses the request.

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
    try:
        return MidasTable().fetch(refresh=refresh)
    except RequestException as error:
        cli().error_console.print(f"NGL's table failed to fetch: {error}")
        return 1


@dataclass(frozen=True)
class Planned:
    """
    One file of one level a fetch has listed and is about to request,
    holding the passes it lacks and what fetching them takes.
    """

    absent: list[Granule] | list[AvisoPass]
    """
    The listed passes the file's directory holds no part of yet.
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
    def line(self) -> str:
        """
        Words the passes the file lacks and what fetching them takes, as the
        prompt `declined` opens lists it.
        """
        duration = timedelta(seconds=round(self.seconds))

        return (
            f"{self.subset.kind}: {len(self.absent):,} passes, about "
            f"{self.gigabytes:.1f} GB, at least {duration} at {self.threads} requests "
            "at once"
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
) -> int | str | None:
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
    still missing come to a gigabyte or more, it names each file's passes,
    their size, and the time they take, then asks at the terminal whether
    to fetch them, which `--yes` answers ahead of time, and empties
    no directory before the answer. A fetch of every file from nothing
    downloads about 9 GB, most of it the Level 3 passes. It refuses outright
    where a file provider such as iCloud Drive syncs `data/`, which would
    upload every pass.

    Prints, for each file of each level, how many passes it listed, fetched,
    and kept, and how many samples it wrote and where, and exits 1 when:

    - A file provider syncs `data/`
    - Earthdata lists no Level 2 pass, or AVISO's catalog no Level 3 pass,
      on the box around every gauge's reach, or AVISO's catalog does not
      answer
    - The fetch comes to a gigabyte or more, `--yes` is not set, and no
      terminal is attached to ask at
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
    if (folder := Store().synced) is not None:
        cli().error_console.print(
            f"A file provider such as iCloud Drive syncs {folder}, which holds "
            f"{Store().root}, so nothing was fetched, since the sync would upload "
            "every pass. Leave the data folder out of the sync with `xattr -w "
            f"com.apple.fileprovider.ignore#P 1 '{Store().root}'`, or clone outside "
            "it."
        )
        return 1

    listings = {Level.L2: partial(level2, threads), Level.L3: partial(level3, threads)}
    listed   = [
        plan
        for level in Level
        if level in (levels or (Level.L2,))
        for plan in listings[level]()
    ]
    refused, planned = map(
        list,
        partition(lambda plan: isinstance(plan, Planned), listed)
    )

    if (code := declined(planned, yes)) is not None:
        return code

    answers = [*refused, *map(fetched, planned)]
    failed  = 1 in answers
    lines   = [answer for answer in answers if isinstance(answer, str)]

    for line in lines if failed else lines[:-1]:
        cli().console.print(line)

    return 1 if failed else lines[-1]


def declined(planned: list[Planned], yes: bool) -> int | None:
    """
    Asks at the terminal whether to fetch what `planned` lacks, naming each
    file's passes, size, and time, wherever the whole comes to `ASKED_FROM`
    gigabytes or more and `yes` is not set.

    Returns:
        `None` to go on, 1 where no terminal is attached to ask at, or 0
        where the answer is no.
    """
    gigabytes = sum(plan.gigabytes for plan in planned)

    if yes or gigabytes < ASKED_FROM:
        return None

    lines = "\n".join(plan.line for plan in planned if plan.absent)
    hours = sum(plan.seconds for plan in planned) / 3600

    if not stdin.isatty():
        cli().error_console.print(
            f"{lines}\nThe fetch comes to about {gigabytes:.1f} GB over at least "
            f"{hours:.1f} hours, so nothing was fetched without a terminal to "
            "confirm it at. Pass `--yes` to fetch it anyway."
        )
        return 1

    return None if Confirm.ask(
        f"{lines}\nFetch about {gigabytes:.1f} GB over at least {hours:.1f} hours into "
        f"{Store().root}?",
        console = cli().console,
        default = False
    ) else 0


def fetched(plan: Planned) -> int | str:
    """
    Fetches every pass `plan` lacks into the file's directory, which
    `Parts.prepare` empties first where its manifest records another fetch,
    settling each Level 2 part on a pool of processes, and writes the file's
    samples table from every part the directory holds.

    Returns:
        The tally line, or 1 where every pass failed to fetch or a pass
        fails to fetch.
    """
    subset  = plan.subset
    console = cli().console

    if plan.absent and plan.login is not None:
        plan.login()

    subset.prepare()

    with ProcessPoolExecutor() as cores:
        with bars(console, shown=bool(plan.absent) and console.is_terminal) as progress:
            failed = [
                found
                for found, error in progress.track(
                    subset.fetched(cores, plan.absent, plan.threads)
                    if isinstance(subset, Subset)
                    else subset.fetched(plan.absent, plan.threads),
                    description = f"Fetching {subset.kind} passes",
                    total       = len(plan.absent)
                )
                if error is not None
            ]

        subset.prune(plan.listing)

        if not subset.passes:
            cli().error_console.print(
                f"Every one of the {len(plan.absent):,} passes listed failed to fetch"
            )
            return 1

        tally = Tally.counted(
            absent  = plan.absent,
            failed  = failed,
            listing = plan.listing,
            samples = subset.write(cores),
            subset  = subset
        )

    if tally.failed:
        console.print(tally.line)
        cli().error_console.print(tally.shortfall)
        return 1

    return tally.line


def level2(threads: int) -> Iterator[Planned | int]:
    """
    Lists every pass of PO.DAAC's SWOT Level 2 product within reach of a
    gauge, first in the file the settings name and then in the Unsmoothed
    file, whose samples take their corrections from the Expert parts, which
    `swot` runs for `l2`.

    Yields:
        The plan of each file, or 1 for a file Earthdata lists no pass of,
        where each plan logs in to NASA Earthdata at most once across both.
    """
    variants = dict.fromkeys([PipelineConfig().collection_variant, Variant.UNSMOOTHED])

    @cache
    def login():
        """
        Logs in to NASA Earthdata once for every file, printing the line a
        login typed at the prompt prints.
        """
        with logging_in(EarthdataLogin) as earthdata:
            if line := earthdata.obtained():
                cli().console.print(line)

    for variant in variants:
        subset  = Subset.over(variant=variant)
        listing = Listing.searched(subset)

        if not listing:
            cli().error_console.print(
                f"NASA Earthdata lists no {subset.kind} pass {subset.reach.over}"
            )
            yield 1
            continue

        yield Planned(subset.absent(listing), listing, login, subset, threads)


def level3(threads: int) -> Iterator[Planned | int]:
    """
    Lists every pass of AVISO's SWOT Level 3 Unsmoothed product on a track
    whose swath covers a gauge, which `swot` runs for `l3`, to be fetched
    `threads` requests at once.

    Yields:
        The plan of the file, or 1 where the catalog lists no pass or does
        not answer.

    Raises:
        Refused: When no AVISO+ login is saved.
    """
    with logging_in(AvisoLogin) as login:
        if login.saved() is None:
            raise login.refused(f"No AVISO+ login is saved in {login.entry()}.")

    subset = AvisoSubset.over()

    try:
        listing = AvisoPass.listed(tracks())
    except RequestException as error:
        cli().error_console.print(
            f"AVISO's catalog could not be read ({type(error).__name__}), so no "
            f"{subset.kind} pass was fetched"
        )
        yield 1
        return

    if not listing:
        cli().error_console.print(
            f"AVISO's catalog lists no {subset.kind} pass {subset.reach.over}"
        )
        yield 1
        return

    yield Planned(subset.absent(listing), listing, None, subset, threads)
