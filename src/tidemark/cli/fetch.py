"""
Fetches each source's files into its directory under `data/`, one noun
per source. The `data:fetch:gauges` task runs `tidemark fetch gauges`, the
`data:fetch:geoid` task runs `tidemark fetch geoid`, the `data:fetch:gnss`
task runs `tidemark fetch gnss`, and the `data:fetch:swot` task runs
`tidemark fetch swot`.
"""

from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from cyclopts           import Parameter
from pyarrow            import ArrowInvalid
from requests           import RequestException
from rich.progress      import BarColumn, MofNCompleteColumn, Progress, TextColumn, TimeRemainingColumn
from typing             import Annotated

from tidemark.cli.login          import cli, logging_in
from tidemark.credentials.logins import EarthdataLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.geodesy.exceptions import Unverified
from tidemark.geodesy.geoid      import GeoidGrid
from tidemark.geodesy.motion     import MidasTable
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
) -> int | None:
    """
    Fetches each gauge's water level series from the NERACOOS ERDDAP into
    `data/gauges/`, from its first reading to now, two gauges at a time.

    For a gauge already holding part of its series, it compares the ERDDAP's
    tally of each month, and then of each day of a month that differs, with
    the readings it holds, fetches only the days that differ, and joins the
    files those fetches leave into one once they span 30 days or number 30.

    Prints one line for each gauge as its series lands, naming how many
    readings it fetched and the days its series now spans, and one line
    for each gauge the server refused or answered with a file that is not
    Parquet, then exits 1 once every other gauge is fetched. Prints one line
    for each name the station catalog lists no ERDDAP series under, beside a
    line naming the gauges it does, and exits 1 without fetching anything.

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
    catalog = Catalog.shipped()

    if unpublished := catalog.unpublished(*gauges):
        print("\n".join(unpublished))
        return 1

    failed: list[str] = []

    # The NERACOOS ERDDAP processes two requests at once from one address by default.
    with ThreadPoolExecutor(2) as workers:
        fetches = {
            series.station: workers.submit(series.fetch, refresh=refresh)
            for series in catalog.series(*gauges)
        }

        for station, fetched in fetches.items():
            try:
                print(fetched.result())
            except (ArrowInvalid, RequestException) as error:
                cli().error_console.print(f"{station} failed to fetch: {error}")
                failed.append(station)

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
        with Progress(
            TextColumn("{task.description}"),
            BarColumn(),
            MofNCompleteColumn(),
            TimeRemainingColumn(),
            console   = console,
            disable   = not (absent and console.is_terminal),
            transient = True
        ) as progress:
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
