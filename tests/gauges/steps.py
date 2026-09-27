"""
Pins the gauge steps, covering the subset each one returns, the caching each
declares, and the split between the two kinds of gauge holding over tables
the schema itself generates.
"""

from common.strategies           import drawn
from hamilton.function_modifiers import cache
from hypothesis     import given
from pathlib        import Path
from polars         import DataFrame, read_parquet
from polars.testing import assert_frame_equal
from pytest         import mark

from tidemark.gauges         import steps
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY, StationSchema
from tidemark.pipeline.graph import Graph
from tidemark.storage.cache  import Store


def test_a_kept_result_comes_back_as_the_table_it_was(data: Store):
    """
    Asserts that a second run returns each column under the type the first
    run produced, so the schema accepts a kept result as readily as a
    computed one.
    """
    def computed() -> DataFrame:
        return Graph.over().compute("stations")["stations"]

    assert computed().schema == computed().schema
    assert StationSchema.validate(computed(), lazy=True) is not None


def test_a_rerun_computes_every_gauge_step_again(data: Store):
    """
    Asserts that a second run computes every step the module declares rather
    than reading any of them back, since each one reads the shipped table or
    a property over it and so declares `RECOMPUTE`.
    """
    Graph.over(None, "tidemark.gauges.steps").compute()
    graph = Graph.over(None, "tidemark.gauges.steps")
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

    assert_frame_equal(steps.stations(catalog), catalog.stations)
    assert_frame_equal(steps.anchors(catalog), catalog.reference)
    assert_frame_equal(steps.targets(catalog), catalog.low_cost)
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
    graph     = Graph.over(None, "tidemark.gauges.steps")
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
    declared = {variable.name for variable in Graph.over().variables}

    assert f"{step}_pandera_schema_validator" in declared


def test_the_catalog_step_never_serves_a_stale_table(data: Store, shipped: Path):
    """
    Asserts that a second run reads the shipped table again rather than
    returning the rows the first run kept, so an edit to that file reaches
    the results.
    """
    Graph.over().compute("stations")
    edited = read_parquet(shipped).slice(1)
    edited.write_parquet(shipped)

    assert len(Graph.over().compute("stations")["stations"]) == len(edited)


def test_the_catalog_step_reads_the_shipped_table():
    """
    Asserts that the first step returns the catalog the package ships, which
    is what every subset below is drawn from.
    """
    assert_frame_equal(steps.catalog().stations, Catalog.shipped().stations)


@given(stations=drawn())
def test_the_two_kinds_of_gauge_partition_any_table(stations: DataFrame):
    """
    Asserts that every gauge is either an anchor or a target and never both,
    over tables Hypothesis draws from the schema itself rather than over the
    one table the package ships.
    """
    catalog = Catalog(stations=stations)

    assert len(catalog.reference) + len(catalog.low_cost) == len(stations)
    assert catalog.reference.join(catalog.low_cost, how="semi", on=KEY).is_empty()
