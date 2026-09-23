"""
Declares the station catalog as the first steps of the analysis graph, which
`tidemark run` computes. The catalog itself is one step, the whole table is
a second, and the two kinds of gauge the comparison treats differently are a
step each, so a later stage names the subset it reads rather than filtering
the table again. Each subset comes from the `Catalog` property that already
defines it, and `docs/pages/sources/coverage.md` explains what separates the
two kinds.

Each subset step carries the one `checked` decorator this module declares,
which holds the returned table to `StationSchema`, so a frame a later change
breaks fails at the step that produced it rather than three steps later.

Each subset step sets its caching to `RECOMPUTE`, because Hamilton takes a
step's fingerprint from that step's own source alone, and each of these is a
single call into `Catalog`. Without it, an edit to the property a step reads
would leave that step serving the result it kept before the edit.
"""

from hamilton.function_modifiers import cache

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import StationFrame, StationSchema
from tidemark.pipeline.checks import checking

checked = checking(StationSchema)


@cache(behavior="recompute")
def catalog() -> Catalog:
    """
    Returns the station catalog the package ships, read from
    `stations.parquet`.

    This step sets its caching to `RECOMPUTE`, so it reads the file on every
    run and an edit to the table reaches the results, which a kept result
    would hide because Hamilton takes no fingerprint of a file it did not
    write. Hamilton still fingerprints what this step returns, so the steps
    below read their kept results whenever the table is unchanged.
    """
    return Catalog.shipped()


@cache(behavior="recompute")
@checked
def anchors(catalog: Catalog) -> StationFrame:
    """
    Returns the gauges whose vertical reference an agency has already
    established, meaning the NOAA reference stations and the USGS gauges,
    which the comparison holds rather than estimates. `Catalog.reference`
    defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.reference


@cache(behavior="recompute")
@checked
def stations(catalog: Catalog) -> StationFrame:
    """
    Returns every gauge the catalog covers, which is the table the two
    subsets below are drawn from.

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
    Returns the low-cost gauges whose sensor elevation this project exists
    to estimate without a survey, some of which already have a GNSS survey
    to judge an estimate against. `Catalog.low_cost` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.low_cost
