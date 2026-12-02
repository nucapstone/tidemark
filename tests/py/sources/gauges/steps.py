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

from tidemark.analysis.pipeline.graph import Graph
from tidemark.sources.gauges          import steps
from tidemark.sources.gauges.catalog  import Catalog
from tidemark.sources.gauges.frames   import COOPS, KEY, NERACOOS, StationSchema

pytestmark = mark.usefixtures("shelved")


@mark.usefixtures("data")
def test_a_kept_result_comes_back_as_the_table_it_was():
    """
    Asserts that a second run returns each column under the type the first
    run produced, so the schema accepts a kept result as readily as a
    computed one.
    """
    def computed() -> DataFrame:
        return Graph.over().compute("stations")["stations"]

    first, kept = computed(), computed()

    assert first.schema == kept.schema
    assert StationSchema.validate(kept, lazy=True) is not None


@mark.usefixtures("data")
def test_a_rerun_reads_every_subset_back_and_the_shipped_files_again():
    """
    Asserts that a second run reads the catalog, the ratings, and each
    gauge's series again and reads back each subset drawn from the catalog,
    since the catalog reads the same.
    """
    Graph.over(None, steps.__name__).compute()
    graph = Graph.over(None, steps.__name__)
    graph.compute()

    assert set(graph.declared) & set(graph.executed) == {"catalog", "ratings", "series"}
    assert [entry.step for entry in graph.kept] == ["anchors", "stations", "targets"]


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


def test_only_the_shipped_files_and_the_series_are_read_again_on_every_run():
    """
    Asserts that the catalog, the ratings, and the snapshot of each gauge's
    series alone are computed on every run, since the key a result is kept
    under covers the package's Python files and no file it ships or reads
    under `data/`, whereas each subset is read back while the catalog reads
    the same.
    """
    graph = built(steps.__name__)

    assert set(graph.declared) - graph.reused == {"catalog", "ratings", "series"}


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


def test_the_module_declares_the_catalog_its_subsets_the_ratings_and_the_series():
    """
    Asserts that the module declares the catalog, the three subsets drawn
    from it, the lab's ratings, and the snapshot of each gauge's series.
    """
    assert set(built(steps.__name__).declared) == {
        "anchors", "catalog", "ratings", "series", "stations", "targets"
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
