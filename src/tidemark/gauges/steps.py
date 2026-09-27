"""
Declares the station catalog as the first steps of the analysis graph,
which `tidemark run` computes. One step reads the catalog, a second returns
the whole table, and one step returns each subset of gauges the comparison
treats differently, which `docs/pages/sources/coverage.md` tells apart. Each
table step carries `checked`, which holds its table to `StationSchema`, so
a frame a later change breaks fails at the step that produced it. Every step
sets its caching to `RECOMPUTE`, because Hamilton takes a step's fingerprint
from that step's own source alone, which misses an edit to the `Catalog`
code the step calls.
"""

from hamilton.function_modifiers import cache

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import StationFrame, StationSchema
from tidemark.pipeline.graph import checking

checked = checking(StationSchema)


@cache(behavior="recompute")
def catalog() -> Catalog:
    """
    Reads the station catalog the package ships from `stations.parquet`.

    This step sets its caching to `RECOMPUTE`, so it reads the file on every
    run. Hamilton takes no fingerprint of a file it did not write, so a kept
    result would otherwise hide an edit to the table.
    """
    return Catalog.shipped()


@cache(behavior="recompute")
@checked
def anchors(catalog: Catalog) -> StationFrame:
    """
    Narrows the catalog to the gauges whose vertical reference an agency
    has already established, meaning the NOAA reference stations and
    the USGS gauges, which the comparison holds rather than estimates.
    `Catalog.reference` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.reference


@cache(behavior="recompute")
@checked
def stations(catalog: Catalog) -> StationFrame:
    """
    Gathers every gauge the catalog covers, which is the table the subsets
    below are drawn from.

    The frame arrives already validated, coerced, and filled by the
    `Catalog` that holds it, and the check here states the same contract at
    the step, so a frame a later change breaks fails where it was produced.
    Hamilton's pandera validator reads the validated frame and discards
    it, so a column the schema fills reaches the next step only because
    `Catalog` filled it first.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.stations


@cache(behavior="recompute")
@checked
def targets(catalog: Catalog) -> StationFrame:
    """
    Narrows the catalog to the low-cost gauges whose sensor elevation this
    project exists to estimate without a survey, some of which already have
    a GNSS survey to judge an estimate against. `Catalog.low_cost` defines
    them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.low_cost
