"""
Runs the analysis steps that follow the fetch through Apache Hamilton. Each
step is a Python function whose arguments name the earlier results it needs,
and Hamilton reads those names to work out the order the steps run in.
Hamilton calls each step a node, the steps together a graph, and the object
that runs the graph a driver. `tidemark run` computes the graph through that
driver, and `tidemark cache` reports the results it has kept.

Hamilton keeps each result under `.cache/hamilton/`, filed under a
fingerprint of the code and inputs that produced it, so a rerun repeats
only a step whose code or inputs changed. The step standing for a fetch sets
its caching to `DISABLE`, because the file the fetch wrote under `data/`
is already the one copy the analysis needs. A step that supplies the path a
table is saved to returns that path as a `str`, because Hamilton cannot take
a fingerprint of a `Path`, and a step without one makes every step after it
run again.
"""

from dataclasses     import dataclass
from hamilton.driver import Builder, Driver
from loguru          import logger
from pathlib         import Path
from pygraphviz      import AGraph
from types           import ModuleType

from tidemark        import cache
from tidemark.config import PipelineConfig


@dataclass(frozen=True)
class CacheEntry:
    """
    Holds what the cache records about one step's result: the step's name,
    the fingerprint Hamilton filed the result under, the file holding the
    result, and whether the most recent run computed the result again or
    reused it.
    """

    data_version : str
    node         : str
    path         : Path
    recomputed   : bool


def build(config: PipelineConfig, *stages: ModuleType) -> Driver:
    """
    Builds the Hamilton driver over the steps the `stages` modules
    define, with its cache under `.cache/hamilton/`. Every setting in
    `config` is passed to the driver as well, so a step can use Hamilton's
    `@config.when` to run only under a given setting.

    Passing no module builds a driver with no steps, which each module joins
    as it is added.

    Args:
        config : The settings every step reads.
        stages : The modules whose functions define the steps.
    """
    path = directory()
    logger.debug(
        "Building the graph over {} against the cache at {}",
        ", ".join(stage.__name__ for stage in stages) or "no stage module",
        path
    )
    return (
        Builder().with_config(config.model_dump(mode="json"))
                 .with_modules(*stages)
                 .with_cache(path=str(path))
                 .build()
    )


def compute(
    config  : PipelineConfig,
    driver  : Driver,
    targets : list[str] | None = None
) -> dict[str, object]:
    """
    Computes the steps named in `targets` through `driver`, or every step
    when `targets` is empty, and returns each result under the name of the
    step that produced it.

    Args:
        config  : The settings passed to every step that lists `config`
                  among its arguments.
        driver  : The driver `build` returned.
        targets : The names of the steps to compute, or `None` for every
                  step.
    """
    wanted = targets or [
        variable.name
        for variable in driver.list_available_variables()
        if not variable.is_external_input
    ]
    logger.debug("Computing {}", ", ".join(wanted) or "no node")
    return driver.execute(wanted, inputs={"config": config})


def directory() -> Path:
    """
    Returns `.cache/hamilton/`, the directory beside the repository's
    `data/` where Hamilton keeps its results.
    """
    return cache.data.parent / ".cache" / "hamilton"


def render(driver: Driver, path: Path) -> Path:
    """
    Draws the steps `driver` runs, and the order among them, as a PNG at
    `path`, and returns `path`.

    The drawing starts from the graph description that Hamilton's display
    function returns and is laid out by the Graphviz libraries that come
    inside the pygraphviz package. The `config` argument appears once
    however many steps read it, and each setting passed to the driver
    appears as its own box beside the steps.

    Args:
        driver : The driver whose steps are drawn.
        path   : The file the PNG is written to.
    """
    path.parent.mkdir(exist_ok=True, parents=True)
    AGraph(string=driver.display_all_functions(deduplicate_inputs=True).source).draw(
        str(path),
        format = "png",
        prog   = "dot"
    )
    return path


def result_path(data_version: str, store: Path) -> Path:
    """
    Returns the file under `store` holding the result Hamilton filed under
    the fingerprint `data_version`.

    For a step saved in a particular file format, such as Parquet, Hamilton
    writes the result to a file named for the fingerprint with that format's
    extension, and keeps in the file named for the fingerprint alone only
    the instructions for reading it back. The file with the extension is
    returned wherever one exists, and the plain file otherwise.

    Args:
        data_version : The fingerprint Hamilton recorded for a step's
                       result.
        store        : The directory Hamilton writes its results into.
    """
    return next(store.glob(f"{data_version}.*"), store / data_version)


def entries(driver: Driver) -> list[CacheEntry]:
    """
    Returns what the cache records for each step's result, ordered by step
    name, marking every step the most recent run computed again.

    Args:
        driver: A driver built against the cache directory to report on.
    """
    store = driver.cache.metadata_store
    runs  = store.get_run_ids()

    if not runs:
        return []

    logger.debug("Reading {} runs from {}", len(runs), store.__class__.__name__)
    history    = [store.get_run(run_id) for run_id in runs]
    recomputed = {record["node_name"] for record in history[-1]}
    versions   = {
        record["node_name"]: record["data_version"]
        for run in history
        for record in run
    }

    return [
        CacheEntry(
            data_version = version,
            node         = node,
            path         = result_path(version, driver.cache.result_store.path),
            recomputed   = node in recomputed
        )
        for node, version in sorted(versions.items())
    ]
