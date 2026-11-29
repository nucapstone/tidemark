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

from tidemark.analysis.pipeline.graph   import checked
from tidemark.analysis.pipeline.schemas import Operation, Process
from tidemark.sources.gauges.catalog    import Catalog
from tidemark.sources.gauges.frames     import StationFrame
from tidemark.sources.gauges.ratings    import Ratings
from tidemark.sources.gauges.series     import GaugeSeries
from tidemark.sources.storage.store     import Snapshot


@Process(
    summary = (
        "Reads stations.parquet into memory on every run, skipping the cache, so a "
        "rebuilt gauge list is always picked up."
    ),
    operations = (Operation(runs=(Catalog.shipped,)),)
)
@cache(behavior="recompute")
def catalog() -> Catalog:
    """
    Reads the station catalog the package ships from `stations.parquet`, on
    every run.

    The key a step's result is kept under covers the package's Python files
    and no table it ships, so no key covers the catalog's file.
    """
    return Catalog.shipped()


@Process(
    summary = (
        "Holds the NOAA and USGS gauges, whose vertical reference an agency has "
        "already established. Comparing SWOT with these gauges shows how close SWOT "
        "comes to a surveyed answer."
    ),
    operations = (Operation(runs=(Catalog.anchors,)),)
)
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


@Process(
    summary =
        "Loads GMRI's trust tier for each gauge (high, lower, pending, or dropped).",
    operations = (
        Operation(runs=(Ratings.shipped,)),
        Operation(
            does =
                "Mark the dropped gauges, which every later SWOT comparison leaves out",
            runs = (Ratings.dropped,)
        )
    )
)
@cache(behavior="recompute")
def ratings() -> Ratings:
    """
    Reads the lab's rating of each gauge the package ships in
    `ratings.toml`, on every run, since the key a step's result is kept
    under covers no table the package ships.
    """
    return Ratings.shipped()


@Process(
    fetched = ("tidemark fetch gauges",),
    summary = (
        "Records a checksum of each gauge's readings, so the pairings step and every "
        "step after it rerun when new readings arrive. A gauge with no readings "
        "can't be matched to any SWOT pass."
    ),
    operations = (Operation(runs=(Catalog.series, Snapshot.of)),)
)
@cache(behavior="recompute")
def series(catalog: Catalog) -> list[Snapshot[GaugeSeries]]:
    """
    Takes a snapshot of each gauge's series `tidemark fetch gauges` keeps
    under `data/gauges/`, on every run, one per gauge the catalog holds.

    Args:
        catalog: The station catalog the package ships.
    """
    return [Snapshot.of(each) for each in catalog.series()]


@Process(
    summary = (
        "Holds the full gauge table, one row per gauge, where an anchor column marks "
        "each row as an anchor or a target."
    )
)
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


@Process(
    summary = (
        "Holds the low-cost gauges, whose vertical reference no agency has "
        "established. Tidemark evaluates whether SWOT can supply that reference in "
        "place of a field survey."
    ),
    operations = (Operation(runs=(Catalog.low_cost,)),)
)
@checked
def targets(catalog: Catalog) -> StationFrame:
    """
    Narrows the catalog to the low-cost gauges, whose vertical reference no
    agency has established. `Catalog.low_cost` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.low_cost
