"""
Fetches each source's records into its directory under `data/`, one noun per
source. The `data:gauges` task runs `tidemark fetch gauges`.
"""

from cyclopts import Group, Parameter
from typing   import Annotated

from tidemark.gauges.catalog  import Catalog
from tidemark.pipeline.config import Days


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

    Examples:
        Fetch every gauge's series over the days the task names:

        ```bash
        mise run data:gauges
        ```

        Name gauges after `--` to fetch those alone:

        ```bash
        mise run data:gauges -- Hohonu_tide_Bath_ME USGS_tide_Saco_ME
        ```
    """
    catalog = Catalog.shipped()

    if unpublished := catalog.unpublished(*stations):
        print("\n".join(unpublished))
        return 1

    for series in catalog.series(span, *stations):
        print(series.fetch())
