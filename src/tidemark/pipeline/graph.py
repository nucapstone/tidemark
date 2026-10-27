"""
Runs the analysis steps that follow the fetch through Apache Hamilton. Each
step is a Python function whose arguments name the earlier results it needs,
and Hamilton reads those names to work out the order the steps run in.
`Graph` holds the steps and their cache, and `checked` holds a step's table
to the schema its return annotation names. `tidemark run` computes the steps
and records the run under `data/runs/`, and `tidemark cache` reports the
results they have kept.
"""

from collections.abc          import Callable, Iterator, Mapping
from functools                import cached_property
from hamilton                 import registry
from hamilton.caching.adapter import CachingEventType
from hamilton.driver          import Builder, Driver, Variable
from hamilton.function_modifiers import IS_DATA_VALIDATOR_TAG, cache, check_output
from hamilton.io.materialization import MaterializerFactory, partial_materializer
from importlib      import import_module
from loguru         import logger
from pandera.polars import DataFrameModel, DataFrameSchema
from pathlib        import Path
from polars         import DataFrame
from pydantic       import BaseModel, InstanceOf
from typing         import Any, Self, get_args, get_type_hints
from weakref        import finalize

from tidemark.identity.terminal import Computing, Item, Sheet
from tidemark.pipeline.adapters import ParquetReader, ParquetWriter
from tidemark.pipeline.config   import PipelineConfig
from tidemark.pipeline.runs     import Legible, Recorder, Run
from tidemark.pipeline.schemas  import CachedStep, DeclaredStep
from tidemark.storage.store     import Store

# Hamilton's autoload is off, as `tidemark.startup.imports` sets it, so this
# module loads the polars extension its checks use and registers the Parquet
# reader and writer a step keeps a polars frame through.
registry.load_extension("polars")
registry.register_adapter(ParquetReader)
registry.register_adapter(ParquetWriter)


class Graph(BaseModel, extra="forbid"):
    """
    The analysis steps Hamilton runs, the settings they read, and the cache
    their results are kept in.

    Hamilton calls each step a node, the steps together a graph, and the
    object that runs the graph a driver.

    Hamilton keeps each result under `.cache/hamilton/`, filed under a
    fingerprint of the step's own source and its inputs, which misses a file
    the graph did not write and code the step calls, so the driver computes
    every step again on every run.

    Each module of steps is held as its dotted name rather than as the
    module itself, so every field is a value this model checks and the
    modules are imported once the driver is built.

    A graph whose `recorded` is set records its run under `data/runs/`
    through Hamilton's experiment tracker, which `tidemark run` alone sets,
    and writes each table `saved` names into the run's own directory, which
    the tracker moves into around each saver. A graph handed a `progress`
    hook counts each node it runs on the bar that hook moves.
    """

    config   : PipelineConfig
    modules  : tuple[str, ...] = ("tidemark.gauges.steps", "tidemark.swot.steps")
    progress : InstanceOf[Computing] | None = None
    recorded : bool = False

    @property
    def adapters(self) -> list[Recorder | Computing]:
        """
        Lists the hooks the driver runs beside its steps.

        Returns:
            The `recorder` and the `progress` hook, each where the graph
            has one.
        """
        return [hook for hook in (self.recorder, self.progress) if hook]

    @property
    def builder(self) -> Builder:
        """
        Starts a Hamilton `Builder`, which assembles the object that runs
        the steps, over the steps the `modules` define. `driver` adds the
        cache to it, whereas `uncached` builds from it with no cache.

        Each read returns a builder of its own, because Hamilton's builder
        returns itself from every call that configures it, so two readers
        sharing one would share whatever either of them set.
        """
        return Builder().with_modules(*map(import_module, self.modules))

    @cached_property
    def cached(self) -> list[CachedStep]:
        """
        Reads what the cache records for each result, ordered by step name,
        marking every step the most recent run computed again.

        Every node the cache holds an entry for is reported, including the
        two Hamilton adds around a checked step. The store is read once
        per graph.
        """
        store = self.driver.cache.metadata_store
        runs  = store.get_run_ids()

        if not runs:
            return []

        logger.debug("Reading {} runs from {}", len(runs), type(store).__name__)
        history    = [store.get_run(run_id) for run_id in runs]
        recomputed = {entry["node_name"] for entry in history[-1]}
        versions   = {entry["node_name"]: entry for entry in [*run for run in history]}

        return [
            CachedStep(
                **entry,
                directory  = self.driver.cache.result_store.path,
                recomputed = step in recomputed
            )
            for step, entry in sorted(versions.items())
        ]

    @property
    def declared(self) -> list[str]:
        """
        Names every step a reader can ask for, in the order the graph holds
        them.

        Left out are the inputs a caller supplies and the two nodes Hamilton
        adds around each step carrying `@check_output`, which hold the
        result before the check ran and the outcome of the check itself.
        Hamilton tags the validator node, which names the node holding the
        unchecked result as its one dependency, so both are found from it.
        """
        variables = self.variables
        hidden    = {
            *(variable.name, *variable.required_dependencies)
            for variable in variables
            if IS_DATA_VALIDATOR_TAG in variable.tags
        }

        return [
            variable.name
            for variable in variables
            if not variable.is_external_input and variable.name not in hidden
        ]

    @cached_property
    def driver(self) -> Driver:
        """
        Builds the Hamilton driver over the steps the `modules` define, with
        its cache under `.cache/hamilton/`, the savers `saved` names, and
        the hooks `adapters` names.

        The settings reach the steps as the `config` input rather than
        through Hamilton's own configuration, so a step reads the whole
        `PipelineConfig` under one name. Building the driver opens the
        metadata store, so it is built once and reused. Hamilton's store
        closes only the connection of the thread that frees it, so the
        connection the store opened here is closed once the driver is
        released, whichever thread releases it.
        """
        logger.debug(
            "Building the graph over {} against the cache at {}",
            ", ".join(self.modules) or "no module",
            self.destination()
        )
        driver = (
            self.builder
            .with_cache(
                default_behavior       = "recompute",
                default_saver_behavior = "recompute",
                path = self.destination()
            )
            .with_materializers(*self.saved.values())
            .with_adapters(*self.adapters)
            .build()
        )
        finalize(driver, driver.cache.metadata_store.connection.close)

        return driver

    @property
    def executed(self) -> list[str]:
        """
        Names each step the most recent run computed rather than read back
        from the cache.

        The adapter keeps this history in memory for the process that ran,
        so it answers after `compute` and nowhere else, which is where
        `tidemark run` reads it.
        """
        adapter = self.driver.cache

        return [
            step
            for step, events in adapter.logs(adapter.last_run_id).items()
            if any(
                event.event_type is CachingEventType.EXECUTE_NODE for event in events
            )
        ]

    @property
    def kept(self) -> list[CachedStep]:
        """
        Narrows what the cache records to each declared step that opts in to
        reading its result back, ordered by step name.
        """
        declared = set(self.declared) & self.reused

        return [entry for entry in self.cached if entry.step in declared]

    @cached_property
    def nodes(self) -> dict[str, Variable]:
        """
        Indexes every node the graph declares by its own name.
        """
        return {variable.name: variable for variable in self.variables}

    @cached_property
    def recorder(self) -> Recorder | None:
        """
        Opens the record of this graph's run where `recorded` is set.

        Returns:
            A `Recorder` holding these settings and the revision checked
            out, or `None` for a graph that records nothing.
        """
        return Recorder(Run.from_settings(self.config)) if self.recorded else None

    @property
    def report(self) -> list[str]:
        """
        Writes the lines `tidemark cache` prints, naming the file holding
        each step's kept result and, beneath them, the steps the most recent
        run computed.

        A graph whose every step recomputes keeps no result for the next
        run to read, so the report says that rather than printing an empty
        table.
        """
        if not self.cached:
            return [f"The cache at {self.destination()} holds no run yet."]

        if not (kept := self.kept):
            return [
                f"Cache: {self.destination()}",
                "",
                "Every step the graph declares runs again on each run, so none of "
                "them keeps a result the next run reads back."
            ]

        width    = max(len(entry.step) for entry in kept)
        computed = ", ".join(entry.step for entry in kept if entry.recomputed)

        return [
            f"Cache: {self.destination()}",
            *(f"  {entry.step:<{width}}  {entry.path.name}" for entry in kept),
            "",
            f"Computed by the most recent run: {computed or 'nothing'}"
        ]

    @property
    def reused(self) -> set[str]:
        """
        Names each node that opts in to reading its kept result back,
        through Hamilton's `default` cache behavior.
        """
        return {
            variable.name
            for variable in self.variables
            if variable.tags.get(cache.BEHAVIOR_KEY) == "default"
        }

    @cached_property
    def saved(self) -> dict[str, MaterializerFactory]:
        """
        Pairs each table a recorded run derives from another table with the
        saver writing it into the run's directory as Parquet, through the
        factory Hamilton builds `to.parquet` from, given `Legible` as its
        one writer.
        """
        tables = set(self.tables)

        return {
            step.name: partial_materializer([Legible])(
                dependencies = [step.name],
                file         = f"{step.name}.parquet",
                id           = f"{step.name}_saved"
            )
            for step in self.shape
            if self.recorded and step.name in tables and tables & set(step.reads)
        }

    @property
    def shape(self) -> list[DeclaredStep]:
        """
        Describes every step a reader can ask for as a `DeclaredStep`, in
        name order, which is what the site draws the analysis graph from.
        """
        return [
            DeclaredStep.of(self.followed(name), self.nodes[name])
            for name in sorted(self.declared)
        ]

    @property
    def tables(self) -> list[str]:
        """
        Names each step returning a table, in name order.
        """
        return [step.name for step in self.shape if step.kind == "table"]

    @cached_property
    def uncached(self) -> Driver:
        """
        Builds a driver over the steps the `modules` define with no cache,
        once, which answers what the graph declares and how its steps
        connect, since opening the metadata store writes a database.
        """
        return self.builder.build()

    @cached_property
    def variables(self) -> list[Variable]:
        """
        Lists every node the graph declares, read once from `uncached`.
        """
        return self.uncached.list_available_variables()

    def compute(
        self,
        *wanted   : str,
        overrides : Mapping[str, object] | None = None
    ) -> dict[str, object]:
        """
        Computes the steps `wanted` names, or every step the graph declares
        when it names none, and returns each result under the name of the
        step that produced it, writing each of those tables `saved` names
        into the run's directory.

        Args:
            wanted    : The names of the steps to compute.
            overrides : A result under the name of each step whose result
                        it stands in for, which Hamilton hands every step
                        reading that step in place of computing it.
        """
        steps = list(wanted) or self.declared
        logger.debug("Computing {}", ", ".join(steps) or "no step")
        results = self.driver.execute(
            [*steps, *(self.saved[step].id for step in steps if step in self.saved)],
            inputs    = {"config": self.config},
            overrides = dict(overrides or {})
        )

        return {step: results[step] for step in steps}

    @classmethod
    def destination(cls) -> Path:
        """
        Locates `.cache/hamilton/`, the directory beside the repository's
        `data/` where Hamilton keeps its results, as `Store.cache` resolves
        it.
        """
        return Store.cache("hamilton")

    def followed(self, name: str) -> Iterator[str]:
        """
        Yields the steps `name` reads, following each dependency until it
        reaches a step a reader can ask for. The walk passes through the
        nodes Hamilton adds around a checked step, one holding its unchecked
        result and one holding the outcome of the check.
        """
        for dependency in self.nodes[name].required_dependencies:
            if dependency in self.declared:
                yield dependency
            else:
                yield from self.followed(dependency)

    def ledger(self, results: Mapping[str, object]) -> Sheet:
        """
        Counts what a run returned as the ledger `tidemark run` closes on,
        meaning the steps it computed and the tables it saved into the run's
        own directory.

        Args:
            results: What `compute` returned, under each step's name.
        """
        return Sheet.counts(
            [
                Item(
                    count = len(set(self.executed) & set(results)),
                    label = "computed",
                    rest  = ("step",)
                ),
                Item(
                    count = len(self.saved.keys() & results.keys()),
                    label = "saved",
                    rest  = ("table",)
                )
            ]
        )

    @classmethod
    def over(
        cls,
        config   : PipelineConfig | None = None,
        *modules : str,
        progress : Computing | None = None,
        recorded : bool             = False
    ) -> Self:
        """
        Builds a graph from the settings and the modules of steps given.

        Args:
            config   : The settings every step reads, or nothing to take the
                       default each setting declares.
            modules  : The dotted name of each module whose functions define
                       the steps.
            progress : The hook counting each node the steps run on a
                       screen's bar, or nothing to count none.
            recorded : Whether the driver records the run under
                       `data/runs/`.

        Returns:
            The graph over `modules`, or over the steps the package ships
            when none is named.
        """
        return cls(
            config   = config or PipelineConfig(),
            progress = progress,
            recorded = recorded,
            **{"modules": modules} if modules else {}
        )

    def unknown(self, *wanted: str) -> list[str]:
        """
        Names each of `wanted` the graph declares no step for.

        Returns:
            Each such name, in the order given, and an empty list where the
            graph declares every name.
        """
        declared = self.declared

        return [name for name in wanted if name not in declared]


class Unflagged(BaseModel, extra="forbid", frozen=True):
    """
    Stands in for the pandera schema it wraps, passing every keyword
    argument of a validation through except the `inplace` flag.

    Hamilton checks a step's table by calling `validate` with
    `inplace=True`, which pandera's polars backend warns has no effect, so
    the flag stops here rather than reaching that backend.
    """

    wrapped: InstanceOf[DataFrameSchema]

    def __str__(self) -> str:
        """
        Writes out the schema's own text, which Hamilton reads for the
        message a passing check carries.
        """
        return str(self.wrapped)

    def validate(
        self,
        data    : DataFrame,
        inplace : bool = False,
        **rest  : Any
    ) -> DataFrame:
        """
        Validates `data` against the schema this stands in for.

        Args:
            data    : The table the step returned.
            inplace : The flag pandera's polars backend ignores.
            rest    : The remaining keyword arguments pandera takes.

        Returns:
            The table, once the schema accepts it.
        """
        return self.wrapped.validate(data, **rest)


def checked(step: Callable) -> Callable:
    """
    Holds the table `step` returns to the schema its return annotation
    names, handing Hamilton the schema through `Unflagged`.

    Hamilton reads only whether the check passed and discards the table the
    check returns, so a later step reads the frame the step itself built,
    with no column coerced by the check.

    Raises:
        TypeError: Where the annotation names no schema, as a bare polars
                   `DataFrame` does.
    """
    match get_args(get_type_hints(step).get("return")):
        case (model,) if isinstance(model, type) and issubclass(model, DataFrameModel):
            return check_output(
                importance = "fail",
                schema     = Unflagged(wrapped=model.to_schema())
            )(step)
        case _: raise TypeError(f"{step.__name__} returns no table a schema names")
