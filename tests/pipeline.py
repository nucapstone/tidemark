"""
Pins the pipeline driver's contract, covering where the cache lands, what
a module's nodes declare, which nodes a run computes, what a node naming
`config` receives, how a rerun reads a frame back rather than recomputing
it, what the cache reports afterwards, and how a frame outside its schema
fails.
"""

import pandas as pd

from common          import graph, malformed
from hamilton.driver import Driver
from loguru          import logger
from pathlib         import Path
from pytest          import fixture, raises

from tidemark.config   import PipelineConfig
from tidemark.pipeline import (
    CacheEntry,
    build,
    compute,
    directory,
    entries,
    render,
    result_path
)


@fixture
def config(root: Path) -> PipelineConfig:
    """
    Returns the configuration a test reads, built once `root` has pointed
    the manifest and the cache at this test's own directory.
    """
    return PipelineConfig()


def computable(driver: Driver) -> list[str]:
    """
    Returns the sorted names of every node the graph computes, leaving out
    the external inputs.

    Args:
        driver: The driver `build` returned.
    """
    return sorted(
        variable.name
        for variable in driver.list_available_variables()
        if not variable.is_external_input
    )


def run_twice(config: PipelineConfig) -> list[CacheEntry]:
    """
    Computes the saved frame through two drivers over one cache directory,
    which is what a second `tidemark run` does, and returns the entries the
    cache holds afterwards.

    Args:
        config: The analytic choices each node reads.
    """
    for _ in range(2):
        driver = build(config, graph)
        compute(config=config, driver=driver, targets=["saved_samples"])

    return entries(driver)


def test_a_frame_outside_its_schema_fails_at_its_own_node(config: PipelineConfig):
    """
    Asserts that a node returning a frame the schema rejects raises rather
    than passing the frame to the nodes beneath it.
    """
    with raises(Exception, match="strays"):
        compute(config=config, driver=build(config, malformed), targets=["strays"])


def test_a_node_naming_config_receives_it(root: Path):
    """
    Asserts that the object passed to `compute` reaches a node whose
    parameter list names `config`, so a choice arrives as one field rather
    than as a literal inside the node.
    """
    config  = PipelineConfig(collection_short_name="PROBE_COLLECTION")
    results = compute(config=config, driver=build(config, graph), targets=["granules"])

    assert results["granules"] == ["PROBE_COLLECTION_000", "PROBE_COLLECTION_001"]


def test_a_rerun_recomputes_only_what_the_disabled_fetch_forces(config: PipelineConfig):
    """
    Asserts that a second run reads the validated frame and the saved file
    back from the cache, recomputing only the node reading the fetch, whose
    caching is disabled so `data/` stays the one copy of a fetched file.
    """
    recomputed = {entry.node for entry in run_twice(config) if entry.recomputed}

    assert "samples_raw" in recomputed
    assert "saved_samples" not in recomputed


def test_build_declares_every_node_the_module_carries(config: PipelineConfig):
    """
    Asserts that the driver reads the graph from the stage module, including
    the raw and validator nodes `@check_output` adds and the saver node
    `@save_to.parquet` adds.
    """
    assert computable(build(config, graph)) == [
        "granules", "samples", "samples_pandera_schema_validator",
        "samples_path", "samples_raw", "saved_samples"
    ]


def test_build_without_a_stage_module_computes_nothing(config: PipelineConfig):
    """
    Asserts that the driver builds with no stage module and declares no node
    to compute, which is the graph every stage joins as it lands.
    """
    assert computable(build(config)) == []


def test_compute_reports_each_result_by_node_name(config: PipelineConfig):
    """
    Asserts that computing the whole graph returns every node the module
    declares and leaves out the raw frame's own name.
    """
    driver  = build(config, graph)
    results = compute(config=config, driver=driver)

    assert sorted(results) == computable(driver)
    assert isinstance(results["samples"], pd.DataFrame)


def test_compute_runs_only_the_nodes_it_is_given(config: PipelineConfig):
    """
    Asserts that naming a node computes that node alone, which is what
    `tidemark run granules` does.
    """
    assert list(
        compute(config=config, driver=build(config, graph), targets=["granules"])
    ) == ["granules"]


def test_entries_names_the_file_each_node_cached(config: PipelineConfig):
    """
    Asserts that every entry the cache reports points at a file that exists
    under the cache directory, which is the node-to-file map `tidemark
    cache` prints.
    """
    records = run_twice(config)

    assert records
    for entry in records:
        assert entry.path.is_file()
        assert entry.path.parent == directory()

    assert {entry.node: entry.path.suffix for entry in records}["samples"] == ".parquet"


def test_entries_reports_nothing_before_a_run(config: PipelineConfig):
    """
    Asserts that a cache no run has written reports no entry rather than
    raising.
    """
    assert entries(build(config)) == []


def test_every_config_field_reaches_the_graph_as_an_input(config: PipelineConfig):
    """
    Asserts that every setting is passed to the driver as an input a step
    can read through `@config.when`, and that none of those settings is a
    step the run computes.
    """
    inputs = {
        variable.name
        for variable in build(config, graph).list_available_variables()
        if variable.is_external_input
    }

    assert inputs >= set(PipelineConfig.model_fields)
    assert "config" in inputs


def test_render_creates_the_directory_it_writes_into(
    config : PipelineConfig,
    root   : Path
):
    """
    Asserts that the render creates a missing parent directory rather than
    raising, so a fresh clone draws the figure before `docs/figures/` holds
    one.
    """
    assert render(build(config), root / "absent" / "pipeline.png").is_file()


def test_render_draws_the_graph_as_a_png(config: PipelineConfig, root: Path):
    """
    Asserts that the render writes a PNG of the graph the driver declares,
    laying the driver's own DOT source out through the Graphviz libraries
    pygraphviz's wheel carries rather than a system install.
    """
    drawn = render(build(config, graph), root / "figures" / "pipeline.png")

    assert drawn.is_file()
    assert drawn.read_bytes().startswith(b"\x89PNG")


def test_result_path_falls_back_to_the_plain_file(root: Path):
    """
    Asserts that a version with no suffixed file resolves to the plain file,
    which holds the pickled value of a node carrying no cache `format`.
    """
    store = directory()
    store.mkdir(parents=True)
    (store / "version").write_bytes(b"")

    assert result_path("version", store).name == "version"


def test_result_path_prefers_the_materialized_file(root: Path):
    """
    Asserts that a version carrying both the plain file and one under a
    saver's suffix, which is what Hamilton writes for a node with a cache
    `format`, resolves to the suffixed file holding the value rather than
    the plain file holding its loader.
    """
    store = directory()
    store.mkdir(parents=True)
    (store / "version").write_bytes(b"")
    (store / "version.parquet").write_bytes(b"")

    assert result_path("version", store).name == "version.parquet"


def test_save_to_parquet_writes_the_frame_under_data(config: PipelineConfig):
    """
    Asserts that the saver writes the frame to the path its own node
    supplies, which needs the `packaging` dependency that Hamilton's pandas
    plugin imports without declaring.
    """
    results = compute(
        config  = config,
        driver  = build(config, graph),
        targets = ["samples_path", "saved_samples"]
    )
    written = Path(results["samples_path"])

    assert written.is_file()
    assert list(pd.read_parquet(written).columns) == ["height_m", "station"]


def test_the_cache_sits_beside_the_data_root(root: Path):
    """
    Asserts that the cache directory is `.cache/hamilton/` beside the
    repository's `data/` rather than beneath the working directory.
    """
    assert directory() == root / ".cache" / "hamilton"


def test_the_driver_records_what_it_builds_and_computes(config: PipelineConfig):
    """
    Asserts that building and computing emit the records `--verbose` routes
    to standard error, naming the cache directory and the nodes asked for.
    """
    records = []
    logger.remove()
    logger.add(records.append, level="DEBUG")

    compute(config=config, driver=build(config, graph), targets=["granules"])
    logger.remove()

    written = " ".join(str(record) for record in records)

    assert "Building the graph" in written
    assert "Computing granules" in written
