"""
Runs the analysis steps that follow the fetch through Apache Hamilton. Each
step is a Python function whose arguments name the earlier results it needs,
and Hamilton reads those names to work out the order the steps run in.
Hamilton calls each step a node, the steps together a graph, and the object
that runs the graph a driver. `tidemark run` computes the steps, `tidemark
cache` reports the results they have kept, and the `figures:pipeline` task
draws them as `docs/figures/pipeline.png`.

Hamilton keeps each result under `.cache/hamilton/`, filed under a
fingerprint of the code and inputs that produced it, so a rerun repeats
only a step whose code or inputs changed. The step standing for a fetch sets
its caching to `DISABLE`, because the file the fetch wrote under `data/`
is already the one copy the analysis needs. A step that supplies the path
a table is saved to returns that path as a `str`, because Hamilton cannot
take a fingerprint of a `Path`, and a step Hamilton holds no fingerprint for
makes every step after it run again.
"""

from functools       import cached_property
from hamilton.driver import Builder, Driver, Variable
from importlib       import import_module
from itertools       import chain
from loguru          import logger
from pathlib         import Path
from pydantic        import BaseModel, Field
from pygraphviz      import AGraph
from types           import ModuleType
from typing          import Self

from tidemark.pipeline.config import PipelineConfig
from tidemark.storage.cache   import Store


class CachedStep(BaseModel, extra="ignore"):
    """
    What the cache records about one step's result, meaning the step's name,
    the fingerprint Hamilton filed the result under, the directory holding
    it, and whether the most recent run computed the result again or reused
    it.

    Hamilton records the name and the fingerprint under its own spellings,
    which the aliases read, and the remaining fields are what the report
    adds around them.
    """

    directory   : Path
    recomputed  : bool
    fingerprint : str = Field(validation_alias="data_version")
    step        : str = Field(validation_alias="node_name")

    @property
    def path(self) -> Path:
        """
        Returns the file holding the result.

        For a step saved in a particular file format, such as Parquet,
        Hamilton writes the result to a file named for the fingerprint
        with that format's extension, and keeps in the file named for the
        fingerprint alone only the instructions for reading it back. The
        file with the extension is returned wherever one exists, and the
        plain file otherwise.
        """
        return next(
            self.directory.glob(f"{self.fingerprint}.*"),
            self.directory / self.fingerprint
        )

    @classmethod
    def recorded(
        cls,
        record     : dict[str, str],
        *,
        directory  : Path,
        recomputed : bool
    ) -> Self:
        """
        Returns the entry `record` describes, which is one row of Hamilton's
        metadata store.

        Args:
            record     : One row of the metadata store, naming the step and
                         the fingerprint among the fields it carries.
            directory  : The directory Hamilton writes its results into.
            recomputed : Whether the most recent run computed the step
                         again.
        """
        return cls.model_validate(
            record | {"directory": directory, "recomputed": recomputed}
        )


class Graph(BaseModel, extra="forbid"):
    """
    The analysis steps Hamilton runs, the settings they read, and the cache
    their results are kept in.

    `over` builds one from a `PipelineConfig` or from the default each
    setting declares, `declared` names every step it can compute, `compute`
    runs them, `cached` reports what the cache holds, `kept` narrows that to
    the declared steps, and `draw` writes the steps and the order among them
    as a PNG.

    A stage is held as the dotted name of the module declaring its steps
    rather than as the module itself, so every field is a value this model
    checks and the modules are imported once the driver is built.
    """

    config : PipelineConfig
    stages : tuple[str, ...] = ("tidemark.gauges.steps",)

    @property
    def cached(self) -> list[CachedStep]:
        """
        Returns what the cache records for each result, ordered by step
        name, marking every step the most recent run computed again.

        Every node the cache holds an entry for is reported, including the
        two Hamilton adds around a checked step, since what the cache holds
        is the question this answers. `kept` narrows that to the steps a
        reader named.
        """
        store = self.driver.cache.metadata_store
        runs  = store.get_run_ids()

        if not runs:
            return []

        logger.debug("Reading {} runs from {}", len(runs), type(store).__name__)
        history    = [store.get_run(run_id) for run_id in runs]
        recomputed = {record["node_name"] for record in history[-1]}
        versions   = {
            record["node_name"]: record for record in chain.from_iterable(history)
        }

        return [
            CachedStep.recorded(
                record,
                directory  = self.driver.cache.result_store.path,
                recomputed = step in recomputed
            )
            for step, record in sorted(versions.items())
        ]

    @property
    def declared(self) -> list[str]:
        """
        Returns the name of every step a reader can ask for, in the order
        the graph holds them.

        Left out are the inputs a caller supplies and the two nodes Hamilton
        adds around each step carrying `@check_output`, which hold the
        result before the check ran and the outcome of the check itself.
        Hamilton names the step each of those belongs to in a tag, which is
        how they are found.
        """
        source     = "hamilton.data_quality.source_node"
        variables  = self.variables
        validators = [variable for variable in variables if source in variable.tags]
        hidden     = {variable.name for variable in validators} | {
            f"{variable.tags[source]}_raw" for variable in validators
        }

        return [
            variable.name
            for variable in variables
            if not variable.is_external_input and variable.name not in hidden
        ]

    @cached_property
    def driver(self) -> Driver:
        """
        Returns the Hamilton driver over the steps the `stages` modules
        define, with its cache under `.cache/hamilton/`.

        The settings reach the steps as the `config` input rather than
        through Hamilton's own configuration, so a step reads the whole
        `PipelineConfig` under one name and the cache recomputes that
        step when a setting it reads moves. Building the driver opens the
        metadata store, so it is built once and reused.
        """
        logger.debug(
            "Building the graph over {} against the cache at {}",
            ", ".join(self.stages) or "no stage module",
            self.destination()
        )
        return (
            Builder().with_modules(*self.imported)
                     .with_cache(path=self.destination())
                     .build()
        )

    @property
    def imported(self) -> list[ModuleType]:
        """
        Returns the module each dotted name in `stages` resolves to, which
        is where Hamilton reads the step functions.
        """
        return [import_module(name) for name in self.stages]

    @property
    def inputs(self) -> dict[str, object]:
        """
        Returns the values a caller supplies to the steps, which is the
        settings under `config` where a step reads them, and nothing at
        all where no step does, since Hamilton refuses an input no step
        declares.
        """
        supplied = {
            variable.name for variable in self.variables if variable.is_external_input
        }

        return {"config": self.config} if "config" in supplied else {}

    @property
    def kept(self) -> list[CachedStep]:
        """
        Returns what the cache records for each step a reader can ask for,
        ordered by step name.

        The two nodes Hamilton adds around a checked step stay out, because
        each holds the same result as the step it belongs to or the outcome
        of its check.
        """
        declared = set(self.declared)

        return [entry for entry in self.cached if entry.step in declared]

    @property
    def report(self) -> list[str]:
        """
        Returns the lines `tidemark cache` prints, naming the file holding
        each step's kept result and, beneath them, the steps the most recent
        run computed again.
        """
        kept = self.kept

        if not kept:
            return [f"The cache at {self.destination()} holds no run yet."]

        width      = max(len(entry.step) for entry in kept)
        recomputed = ", ".join(entry.step for entry in kept if entry.recomputed)

        return [
            f"Cache: {self.destination()}",
            *(f"  {entry.step:<{width}}  {entry.path.name}" for entry in kept),
            "",
            f"Recomputed by the most recent run: {recomputed or 'nothing'}"
        ]

    @cached_property
    def variables(self) -> list[Variable]:
        """
        Returns every node the driver declares, which `declared` and
        `inputs` each read.

        The list is read from the driver once and then kept, because
        the driver is built once and the steps it holds cannot change
        afterwards.
        """
        return self.driver.list_available_variables()

    def compute(self, *wanted: str) -> dict[str, object]:
        """
        Computes the steps `wanted` names, or every step the graph declares
        when it names none, and returns each result under the name of the
        step that produced it.

        Args:
            wanted: The names of the steps to compute.
        """
        targets = list(wanted) or self.declared
        logger.debug("Computing {}", ", ".join(targets) or "no step")

        return self.driver.execute(targets, inputs=self.inputs)

    @classmethod
    def destination(cls) -> Path:
        """
        Returns `.cache/hamilton/`, the directory beside the repository's
        `data/` where Hamilton keeps its results, resolved through the
        installed package so it reads the same from any working directory.
        """
        return Store.repository() / ".cache" / "hamilton"

    def draw(self, path: Path) -> Path:
        """
        Draws the steps and the order among them as a PNG at `path`, and
        returns `path`.

        The drawing starts from the graph description that Hamilton's
        display function returns and is laid out by the Graphviz libraries
        that come inside the pygraphviz package. The `config` a step reads
        is drawn as one box no matter how many steps read it, and the legend
        is left off, since every box the drawing carries is a step or an
        input to one.

        Args:
            path: The file the PNG is written to.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        AGraph(
            string = self.driver.display_all_functions(
                deduplicate_inputs = True,
                show_legend        = False
            ).source
        ).draw(str(path), format="png", prog="dot")

        return path

    @classmethod
    def over(cls, config: PipelineConfig | None = None, *stages: str) -> Self:
        """
        Returns the graph over the steps `stages` names, or over the steps
        the package ships when no module is named.

        Args:
            config : The settings every step reads, or nothing to take the
                     default each setting declares.
            stages : The dotted name of each module whose functions define
                     the steps.
        """
        settings = config or PipelineConfig()

        return cls(config=settings, stages=stages) if stages else cls(config=settings)

    def unknown(self, *wanted: str) -> list[str]:
        """
        Returns the lines `tidemark run` prints for a name the graph
        declares no step for, and an empty list where it declares them all.

        The last line names every step the graph does declare, so a reader
        who mistyped a name sees what to type instead without running a
        second command.

        Args:
            wanted: The names a caller asked to compute.
        """
        declared = self.declared
        missing  = [
            f"{name} is not a step this graph declares"
            for name in wanted
            if name not in declared
        ]

        return [
            *missing,
            f"The graph declares {', '.join(declared)}"
        ] if missing else []
