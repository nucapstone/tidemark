"""
Declares the station catalog as the first steps of the analysis graph,
which `tidemark run` computes. One step reads the catalog, a second
returns the whole table, and two more return the anchors and the targets,
which `docs/pages/methods/graph.md` tells apart. Each table step carries
`checked`, which holds its table to the `StationSchema` its return
annotation names. The last two read the lab's rating of each gauge and take
a snapshot of each gauge's series.
"""

from hamilton.function_modifiers import cache

from tidemark.analysis.pipeline.graph import checked
from tidemark.sources.gauges.catalog  import Catalog
from tidemark.sources.gauges.frames   import StationFrame
from tidemark.sources.gauges.ratings  import Ratings
from tidemark.sources.gauges.series   import CoopsSeries, ErddapSeries, UsgsSeries
from tidemark.sources.storage.store   import Snapshot


@cache(behavior="recompute")
def catalog() -> Catalog:
    """
    Reads the station catalog the package ships from `stations.parquet`, on
    every run.

    The key a step's result is kept under covers the package's Python files
    and no table it ships, so no key covers the catalog's file.
    """
    return Catalog.shipped()


@checked
def anchors(catalog: Catalog) -> StationFrame:
    """
    Narrows the catalog to the gauges whose vertical reference an agency
    has already established, meaning the NOAA stations and the USGS gauges.
    `Catalog.anchors` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.anchors


@cache(behavior="recompute")
def ratings() -> Ratings:
    """
    Reads the lab's rating of each gauge the package ships in
    `ratings.toml`, on every run, since the key a step's result is kept
    under covers no table the package ships.
    """
    return Ratings.shipped()


@cache(behavior="recompute")
def series(catalog: Catalog) -> list[Snapshot[CoopsSeries | ErddapSeries | UsgsSeries]]:
    """
    Takes a snapshot of each gauge's series `tidemark fetch gauges` keeps
    under `data/gauges/`, on every run, one per gauge the catalog holds.

    Args:
        catalog: The station catalog the package ships.
    """
    return [Snapshot.of(each) for each in catalog.series()]


@checked
def stations(catalog: Catalog) -> StationFrame:
    """
    Gathers every gauge the catalog covers.

    The check here holds the frame `Catalog` already validated, coerced,
    and filled. Hamilton's pandera validator discards the frame the check
    returns, so a column the schema fills reaches the next step only because
    `Catalog` filled it first.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.stations


@checked
def targets(catalog: Catalog) -> StationFrame:
    """
    Narrows the catalog to the low-cost gauges, whose vertical reference no
    agency has established. `Catalog.low_cost` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.low_cost
