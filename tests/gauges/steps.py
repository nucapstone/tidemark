"""
Pins the gauge steps, covering the subset each one returns, the caching each
declares, and the split between the two kinds of gauge holding over every
mix of the kinds of row a station table holds.
"""

from common.graphs  import built
from pathlib        import Path
from polars         import DataFrame, Expr, col, lit, read_parquet
from polars.testing import assert_frame_equal
from pytest         import mark, param

from tidemark.gauges         import steps
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import COOPS, KEY, NERACOOS, StationSchema
from tidemark.pipeline.graph import Graph


@mark.usefixtures("data")
def test_a_kept_result_comes_back_as_the_table_it_was():
    """
    Asserts that a second run returns each column under the type the first
    run produced, so the schema accepts a kept result as readily as a
    computed one.
    """
    def computed() -> DataFrame:
        return Graph.over().compute("stations")["stations"]

    assert computed().schema == computed().schema
    assert StationSchema.validate(computed(), lazy=True) is not None


@mark.usefixtures("data")
def test_a_rerun_computes_every_gauge_step_again():
    """
    Asserts that a second run computes every step the module declares rather
    than reading any of them back, since each one reads the shipped table or
    a property over it and so declares `RECOMPUTE`.
    """
    Graph.over(None, steps.__name__).compute()
    graph = Graph.over(None, steps.__name__)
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
    assert_frame_equal(steps.anchors(catalog), catalog.anchors)
    assert_frame_equal(steps.targets(catalog), catalog.low_cost)
    assert len(steps.anchors(catalog)) + len(steps.targets(catalog)) == len(
        catalog.stations
    )


@mark.parametrize("step", built(steps.__name__).declared)
def test_every_gauge_step_is_read_again_on_every_run(step: str):
    """
    Asserts that no step the module declares opts in to reading a kept
    result back, so the shipped table is read on every run and an edit to a
    `Catalog` property reaches the results.

    Hamilton fingerprints a step from that step's own source alone, and each
    of these is a single call into `Catalog`, so a step opting in would keep
    serving what it kept before an edit to the property.
    """
    assert step not in built(steps.__name__).reused


@mark.parametrize("step", built(steps.__name__).tables)
def test_every_subset_step_is_checked_against_the_schema(step: str):
    """
    Asserts that each step returning a table carries the validator node the
    shared check adds, so a frame breaking `StationSchema` fails at the step
    that produced it rather than several steps later.
    """
    assert f"{step}_pandera_schema_validator" in built(steps.__name__).nodes


@mark.usefixtures("data")
def test_the_catalog_step_never_serves_a_stale_table(shipped: Path):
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


def test_the_module_declares_the_catalog_and_its_subsets():
    """
    Asserts that the module declares the catalog and the three subsets drawn
    from it.
    """
    assert set(built(steps.__name__).declared) == {
        "anchors", "catalog", "stations", "targets"
    }


@mark.parametrize(
    "rows",
    [
        param(lit(False), id="no-gauge"),
        param(col("source") == COOPS, id="co-ops-anchors"),
        param((col("source") == NERACOOS) & col("anchor"), id="neracoos-anchors"),
        param(~col("anchor"), id="low-cost-gauges"),
        param(col("anchor"), id="every-anchor"),
        param(
            (col("source") == COOPS) | ~col("anchor"),
            id = "co-ops-anchors-and-low-cost-gauges"
        ),
        param(col("source") == NERACOOS, id="neracoos-anchors-and-low-cost-gauges"),
        param(lit(True), id="every-kind")
    ]
)
def test_the_two_kinds_of_gauge_partition_any_table(rows: Expr):
    """
    Asserts that every gauge is either an anchor or a target and never
    both, over the rows of the shipped table `rows` keeps. The split reads
    only a row's source and its anchor flag, so the cases keep every mix
    of the three kinds of row the schema accepts, an anchor from the CO-OPS
    metadata API, an anchor from the NERACOOS ERDDAP, and a low-cost gauge,
    from no row to all three.
    """
    stations = Catalog.shipped().stations.filter(rows)
    catalog  = Catalog(stations=stations)

    assert len(catalog.anchors) + len(catalog.low_cost) == len(stations)
    assert catalog.anchors.join(catalog.low_cost, how="semi", on=KEY).is_empty()
