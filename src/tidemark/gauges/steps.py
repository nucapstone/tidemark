"""
Declares the station catalog as the first steps of the analysis graph, which
`tidemark run` computes. The catalog itself is one step, the whole table is
a second, and the two kinds of gauge the comparison treats differently are a
step each, so a later stage names the subset it reads rather than filtering
the table again. Each subset comes from the `Catalog` property that already
defines it, and `docs/data.md` explains what separates the two kinds.

Each subset step carries the one `checked` decorator this module declares,
which holds the returned table to `StationSchema`, so a frame a later change
breaks fails at the step that produced it rather than three steps later.

None of these steps sets a cache `format`, so Hamilton keeps each result in
the format it pickles rather than as Parquet. Its Parquet reader asks pandas
for the nullable extension types, which turns the table's `bool` column
into `boolean` and its `float64` columns into `Float64`, and a step reading
a kept result would then return a table `StationSchema` rejects while the
check that would catch it is itself read back rather than run. Pickling
returns each column as the type the step produced.
"""

from hamilton.function_modifiers import cache, check_output

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import StationFrame, StationSchema

checked = check_output(importance="fail", schema=StationSchema)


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


@checked
def targets(catalog: Catalog) -> StationFrame:
    """
    Returns the gauges whose sensor elevation rests on a survey, which
    is the low-cost network this project exists to place without one.
    `Catalog.low_cost` defines them.

    Args:
        catalog: The station catalog the package ships.
    """
    return catalog.low_cost
