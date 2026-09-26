"""
Fetches each source's records into its directory under `data/`, one noun
per source. The `data:gauges` task runs `tidemark fetch gauges`, and the
`data:swot` task runs `tidemark fetch swot`.
"""

from concurrent.futures     import ProcessPoolExecutor
from cyclopts               import Group, Parameter
from earthaccess.exceptions import LoginAttemptFailure
from rich.progress          import BarColumn, DownloadColumn, Progress, TextColumn, TimeRemainingColumn
from rich.progress          import TransferSpeedColumn
from sys    import stdin
from typing import Annotated

from tidemark.cli.login       import Strategy, cli, login, reason, refuse
from tidemark.gauges.catalog  import Catalog
from tidemark.pipeline.config import Days, PipelineConfig
from tidemark.swot.schemas    import Granule, Listing, Subset


def gauges(
    *stations : str,
    span      : Annotated[
        Days,
        Parameter(
            group = Group(
                "Span",
                help = "The first and the last day to fetch, both whole and in UTC."
            ),
            name = "*"
        )
    ]
) -> int | None:
    """
    Fetches each gauge's water level series over the span's days from the
    NERACOOS ERDDAP into `data/gauges/`.

    Prints one line for each gauge as its series lands, naming how many
    readings it fetched or kept from an earlier fetch of the same days.
    Prints one line for each name the station catalog lists no ERDDAP series
    under, beside a line naming the gauges it does, and exits 1 without
    fetching anything.

    Args:
        stations: The catalog keys of the gauges to fetch, or none for every
                  gauge whose series the NERACOOS ERDDAP publishes.
    """
    catalog = Catalog.shipped()

    if unpublished := catalog.unpublished(*stations):
        print("\n".join(unpublished))
        return 1

    for series in catalog.series(span, *stations):
        print(series.fetch())


def logged_in() -> int | None:
    """
    Logs in to NASA Earthdata from the first source that supplies a login,
    and where none does, opens the prompt `tidemark login` opens, so a fetch
    run at a terminal asks for a login once rather than stopping.

    Returns:
        `None` once logged in, or 1 where Earthdata rejects the login or no
        terminal is attached to answer the prompt, after printing why.
    """
    try:
        if Strategy.supplied() is not None:
            return None
    except LoginAttemptFailure as error:
        return refuse(
            problem = f"NASA Earthdata rejected the saved login ({reason(error)}), "
            "so no pass was downloaded."
        )

    if not stdin.isatty():
        return refuse(
            problem = "No NASA Earthdata login is saved, so no pass was downloaded."
        )

    answer = login()

    if answer == 1:
        return 1

    cli().console.print(answer)
    return None


def swot(*, threads: int = 24) -> int | str:
    """
    Fetches every SWOT pass that comes within reach of a gauge, meaning
    within the distance the `reach-m` setting names, from the first pass
    the collection holds to the newest, keeping every variable on the part
    of each pass within reach, and writes one table of their samples beside
    them.

    Lists the passes through NASA Earthdata, and downloads each pass
    `data/swot/` does not hold yet from PO.DAAC's archive, several at once,
    cutting each on one of the machine's processor cores as it lands and
    logging in with the login `tidemark login` saved. Where none is saved,
    it opens the same prompt `tidemark login` opens. The collection, the
    file each pass is read from, and the reach are the ones the settings
    name, and the gauges are every gauge in the station catalog.

    Prints how many passes it listed, downloaded, and kept from an earlier
    fetch, beside how many samples it wrote and where, and exits 1 when:

    - Earthdata lists no pass within reach of a gauge
    - A pass has to be downloaded, no login is saved, and no terminal is
      attached to type one at
    - Earthdata rejects the saved or the typed login
    - A pass fails to download, after the table is written from the rest,
      so the next fetch downloads only the passes that failed

    Args:
        threads: How many passes download at once.
    """
    subset  = Subset.over(Catalog.shipped(), PipelineConfig())
    listing = Listing.searched(subset)
    reach   = f"{subset.reach.meters / 1000:g} km"

    if not listing:
        cli().error_console.print(
            f"NASA Earthdata lists no SWOT pass within {reach} of a gauge"
        )
        return 1

    subset.prepare()
    absent                = subset.absent(listing)
    failed: list[Granule] = []

    with ProcessPoolExecutor() as cores:
        if absent:
            if (refused := logged_in()) is not None:
                return refused

            console = cli().console

            with Progress(
                TextColumn("{task.description}"),
                BarColumn(),
                DownloadColumn(binary_units=False),
                TransferSpeedColumn(),
                TimeRemainingColumn(),
                console   = console,
                disable   = not console.is_terminal,
                transient = True
            ) as progress:
                task = progress.add_task(
                    "Downloading passes",
                    total = sum(granule.size for granule in absent)
                )

                for granule, error in subset.fetched(cores, absent, threads):
                    if error is not None:
                        failed.append(granule)

                    progress.advance(task, granule.size)

        subset.prune(listing)

        if not subset.passes:
            cli().error_console.print(
                f"Every one of the {len(absent):,} passes listed failed to download"
            )
            return 1

        samples = subset.write(cores)
    empty = len(listing) - len(failed) - (
        samples.select("cycle_number", "pass_number")
               .n_unique()
    )
    line = (
        f"Listed {len(listing):,} passes within {reach} of a gauge, downloading "
        f"{len(absent) - len(failed):,} and keeping {len(listing) - len(absent):,} "
        f"from an earlier fetch, where {empty:,} hold no sample within reach, and "
        f"wrote {samples.height:,} samples to {subset.table}"
    )

    if failed:
        cli().console.print(line)
        cli().error_console.print(
            f"{len(failed):,} of the passes listed failed to download, and the next "
            "fetch downloads them again"
        )
        return 1

    return line
