"""
Pins the gauge steps, covering the subset each one returns, the caching each
declares, and the split between the two kinds of gauge holding over tables
the schema itself generates.
"""

from copy import deepcopy
from hamilton.function_modifiers import cache
from hypothesis            import given, settings
from hypothesis.strategies import SearchStrategy
from pandas                import DataFrame, read_parquet
from pathlib               import Path
from pytest                import mark

from tidemark.gauges          import steps
from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import StationSchema
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.storage.cache   import Store


def consistent(stations: DataFrame) -> DataFrame:
    """
    Returns `stations` with the two rules about a NOAA station applied,
    meaning that a row the CO-OPS metadata API supplied is an anchor
    carrying a station id of digits, and that no other row carries one at
    all.

    Both rules read more than one column, so the schema states the first
    as a check over the whole frame and the second only in the `coops_id`
    description. Pandera draws each column on its own, so a drawn table
    satisfies neither until they are applied here.

    Args:
        stations: A table drawn from the schema's own strategy.
    """
    noaa = stations.source == "coops"
    stations.loc[noaa, "anchor"]    = True
    stations.loc[noaa, "coops_id"]  = "8418150"
    stations.loc[~noaa, "coops_id"] = None

    return stations


def tables(size: int = 3) -> SearchStrategy:
    """
    Returns the strategy the property test draws station tables from, built
    from the schema itself so a column added to the table is generated
    without the test naming it.

    The check the schema states over the whole frame is dropped first,
    because pandera has no way to generate for one and falls back to drawing
    values and discarding the frames that fail, which rejects nearly every
    draw. `consistent` applies that rule to the drawn table instead.

    The drop lands on a copy, because `to_schema` returns one memoized
    object to every caller and clearing its checks in place would take the
    check away from the running code as well.

    Args:
        size: How many gauges each drawn table holds.
    """
    schema        = deepcopy(StationSchema.to_schema())
    schema.checks = []

    return schema.strategy(size=size)


def test_a_kept_result_comes_back_as_the_table_it_was(data: Store):
    """
    Asserts that a second run returns each column under the type the first
    run produced, so the schema accepts a kept result as readily as a
    computed one.
    """
    cold = Graph.over(PipelineConfig()).compute("stations")["stations"]
    warm = Graph.over(PipelineConfig()).compute("stations")["stations"]

    assert cold.dtypes.equals(warm.dtypes)
    assert cold.index.dtype == warm.index.dtype
    assert StationSchema.validate(warm, lazy=True) is not None


def test_a_rerun_computes_every_gauge_step_again(data: Store):
    """
    Asserts that a second run computes every step the module declares rather
    than reading any of them back, since each one reads the shipped table or
    a property over it and so declares `RECOMPUTE`.
    """
    Graph.over(PipelineConfig()).compute()
    graph = Graph.over(PipelineConfig())
    graph.compute()

    assert set(graph.declared) <= set(graph.executed)
    assert graph.kept == []


def test_each_subset_returns_what_its_name_promises():
    """
    Asserts that the anchors are the gauges an agency has already placed,
    the targets are the low-cost network, and the two together are the whole
    table.
    """
    catalog = Catalog.shipped()

    assert steps.stations(catalog).equals(catalog.stations)
    assert steps.anchors(catalog).equals(catalog.reference)
    assert steps.targets(catalog).equals(catalog.low_cost)
    assert len(steps.anchors(catalog)) + len(steps.targets(catalog)) == len(
        catalog.stations
    )


def test_every_gauge_step_is_read_again_on_every_run(data: Store):
    """
    Asserts that each step the module declares carries `recompute`, so the
    shipped table is read on every run and an edit to a `Catalog` property
    reaches the results.

    Hamilton fingerprints a step from that step's own source alone, and each
    of these is a single call into `Catalog`, so without `recompute` an edit
    to the property would leave the step serving what it kept before.
    """
    graph     = Graph.over(PipelineConfig())
    behaviors = {
        variable.name: variable.tags.get(cache.BEHAVIOR_KEY)
        for variable in graph.variables
    }

    assert set(graph.declared) == {"anchors", "catalog", "stations", "targets"}
    assert all(behaviors[step] == "recompute" for step in graph.declared)


@mark.parametrize("step", ["anchors", "stations", "targets"])
def test_every_subset_step_is_checked_against_the_schema(data: Store, step: str):
    """
    Asserts that each subset step carries the validator node the shared
    check adds, so a frame breaking `StationSchema` fails at the step that
    produced it rather than several steps later.
    """
    declared = {variable.name for variable in Graph.over(PipelineConfig()).variables}

    assert f"{step}_pandera_schema_validator" in declared


def test_the_catalog_step_never_serves_a_stale_table(data: Store, shipped: Path):
    """
    Asserts that a second run reads the shipped table again rather than
    returning the rows the first run kept, so an edit to that file reaches
    the results.
    """
    first = Graph.over(PipelineConfig()).compute("stations")["stations"]
    read_parquet(shipped).iloc[1:].to_parquet(shipped)
    second = Graph.over(PipelineConfig()).compute("stations")["stations"]

    assert len(second) == len(first) - 1


def test_the_catalog_step_reads_the_shipped_table():
    """
    Asserts that the first step returns the catalog the package ships, which
    is what every subset below is drawn from.
    """
    assert steps.catalog().stations.equals(Catalog.shipped().stations)


@given(stations=tables())
@settings(deadline=None)
def test_the_two_kinds_of_gauge_partition_any_table(stations: DataFrame):
    """
    Asserts that every gauge is either an anchor or a target and never both,
    over tables Hypothesis draws from the schema itself rather than over the
    one table the package ships.
    """
    catalog = Catalog(stations=consistent(stations))

    assert len(catalog.reference) + len(catalog.low_cost) == len(stations)
    assert set(catalog.reference.index) & set(catalog.low_cost.index) == set()
