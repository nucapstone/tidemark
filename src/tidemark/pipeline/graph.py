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
from dataclasses              import dataclass
from functools                import cached_property
from hamilton                 import registry
from hamilton.caching.adapter import CachingEventType
from hamilton.driver          import Builder, Driver, Variable
from hamilton.function_modifiers import IS_DATA_VALIDATOR_TAG, cache, check_output
from importlib      import import_module
from itertools      import chain
from loguru         import logger
from pandera.polars import DataFrameModel, DataFrameSchema
from pathlib        import Path
from polars         import DataFrame
from pydantic       import BaseModel
from typing         import Any, Self, get_args, get_type_hints
from weakref        import finalize

from tidemark.pipeline.config  import PipelineConfig
from tidemark.pipeline.runs    import Recorder, Run
from tidemark.pipeline.schemas import CachedStep, DeclaredStep
from tidemark.storage.store    import Store

# Under mise, Hamilton loads no extension itself, so this module loads the ones
# the steps use.
registry.load_extension("polars")
registry.load_extension("pydantic")


class Graph(BaseModel, extra="forbid"):
    """
    The analysis steps Hamilton runs, the settings they read, and the cache
    their results are kept in.

    Hamilton calls each step a node, the steps together a graph, and the
    object that runs the graph a driver.

    Hamilton keeps each result under `.cache/hamilton/`, filed under a
    fingerprint of the code and inputs that produced it, so a rerun repeats
    only a step whose code or inputs changed. That fingerprint covers the
    step's own source alone, so a step that reads a file the graph did not
    write, or that calls code defined elsewhere to do its work, sets its
    caching to `RECOMPUTE`. Such a step runs on every run, and each step
    reading its result runs again whenever that result changes. A step that
    supplies the path a table is saved to returns that path as a `str`,
    because Hamilton cannot take a fingerprint of a `Path`.

    A frame-returning step can set its cache `format` to Parquet, since a
    table kept that way reads back carrying the columns and the types the
    step produced, which leaves the kept result a file a reader can open
    rather than a pickle.

    `over` builds one from a `PipelineConfig` or from the default each
    setting declares, `declared` names every step it can compute, `compute`
    runs them, `summary` tallies what a run returned, `cached` reports what
    the cache holds, `kept` narrows that to the declared steps, and `shape`
    describes the steps and the order among them for the site to draw.

    Each module of steps is held as its dotted name rather than as the
    module itself, so every field is a value this model checks and the
    modules are imported once the driver is built.

    A graph whose `recorded` is set records its run under `data/runs/`
    through Hamilton's experiment tracker, which `tidemark run` alone sets.
    The tracker moves the working directory into the run's own directory
    around every step that saves a file, and a step supplies an absolute
    path under `data/`, so the table still lands there. The stand-in
    steps the tests compute over save a file, so no graph over them sets
    `recorded`.
    """

    config   : PipelineConfig
    modules  : tuple[str, ...] = ("tidemark.gauges.steps", "tidemark.swot.steps")
    recorded : bool            = False

    @property
    def adapters(self) -> list[Recorder]:
        """
        Lists the hooks the driver runs beside its steps.

        Returns:
            The `recorder` where the graph has one, and nothing otherwise.
        """
        return [self.recorder] if self.recorder else []

    @property
    def builder(self) -> Builder:
        """
        Starts a Hamilton `Builder`, which assembles the object that runs
        the steps, over the steps the `modules` define. `driver` adds the
        cache to it, whereas `variables` builds from it with no cache.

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
        two Hamilton adds around a checked step, since what the cache holds
        is the question this answers. `kept` narrows that to the steps a
        reader named. The store is read once per graph.
        """
        store = self.driver.cache.metadata_store
        runs  = store.get_run_ids()

        if not runs:
            return []

        logger.debug("Reading {} runs from {}", len(runs), type(store).__name__)
        history    = [store.get_run(run_id) for run_id in runs]
        recomputed = {entry["node_name"] for entry in history[-1]}
        versions   = {
            entry["node_name"]: entry for entry in chain.from_iterable(history)
        }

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
            name
            for variable in variables
            if IS_DATA_VALIDATOR_TAG in variable.tags
            for name in (variable.name, *variable.required_dependencies)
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
        its cache under `.cache/hamilton/` and the hooks `adapters` names.

        The settings reach the steps as the `config` input rather than
        through Hamilton's own configuration, so a step reads the whole
        `PipelineConfig` under one name. The cache therefore recomputes such
        a step when any setting moves rather than only the ones it reads,
        since one input carries one fingerprint over every field. Building
        the driver opens the metadata store, so it is built once and reused.
        Hamilton's store closes only the connection of the thread that
        frees it, so the connection the store opened here is closed once the
        driver is released, whichever thread releases it.
        """
        logger.debug(
            "Building the graph over {} against the cache at {}",
            ", ".join(self.modules) or "no module",
            self.destination()
        )
        driver = (
            self.builder
            .with_cache(path=self.destination())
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
        Narrows what the cache records to each step whose result a later run
        reads back, ordered by step name.

        Left out are the two nodes Hamilton adds around a checked step,
        and every step set to recompute, whose entry names the first result
        it ever produced rather than the one the most recent run computed,
        because the metadata store ignores a second entry under a cache key
        it already holds.
        """
        rereadable = {
            variable.name
            for variable in self.variables
            if variable.tags.get(cache.BEHAVIOR_KEY) != "recompute"
        }
        declared = set(self.declared) & rereadable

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
    def shape(self) -> list[DeclaredStep]:
        """
        Describes every step a reader can ask for as a `DeclaredStep`, in
        name order, which is what the site draws the analysis graph from.

        Nothing here is written down twice, in that a step joins the drawing
        by being declared and leaves it by being removed.
        """
        return [
            DeclaredStep.of(self.followed(name), self.nodes[name])
            for name in sorted(self.declared)
        ]

    @cached_property
    def variables(self) -> list[Variable]:
        """
        Lists every node the graph declares, which `declared`, `kept`, and
        `nodes` each read.

        The nodes are read from a driver built without a cache, because
        opening the metadata store writes a database, and naming the steps
        is a question about the modules rather than about a run. The list
        is read once and then kept, since the steps a module holds cannot
        change afterwards.
        """
        return self.builder.build().list_available_variables()

    def compute(self, *wanted: str) -> dict[str, object]:
        """
        Computes the steps `wanted` names, or every step the graph declares
        when it names none, and returns each result under the name of the
        step that produced it.

        Args:
            wanted: The names of the steps to compute.
        """
        steps = list(wanted) or self.declared
        logger.debug("Computing {}", ", ".join(steps) or "no step")

        return self.driver.execute(steps, inputs={"config": self.config})

    @classmethod
    def destination(cls) -> Path:
        """
        Locates `.cache/hamilton/`, the directory beside the repository's
        `data/` where Hamilton keeps its results, resolved through the
        installed package so it reads the same from any working directory.
        """
        return Store.repository() / ".cache" / "hamilton"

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

    @classmethod
    def over(
        cls,
        config   : PipelineConfig | None = None,
        *modules : str,
        recorded : bool = False
    ) -> Self:
        """
        Builds a graph from the settings and the modules of steps given.

        Args:
            config   : The settings every step reads, or nothing to take the
                       default each setting declares.
            modules  : The dotted name of each module whose functions define
                       the steps.
            recorded : Whether the driver records the run under
                       `data/runs/`.

        Returns:
            The graph over `modules`, or over the steps the package ships
            when none is named.
        """
        settings = config or PipelineConfig()

        return (
            cls(config=settings, modules=modules, recorded=recorded)
            if modules else cls(config=settings, recorded=recorded)
        )

    def summary(self, results: Mapping[str, object]) -> str:
        """
        Tallies what a run returned, computed, and read back from the cache.

        Args:
            results: What `compute` returned, under each step's name.

        Returns:
            The line `tidemark run` prints, naming how many of the graph's
            steps the run returned, how many of those it computed rather
            than read back, where every result sits, and the run's own
            directory where the graph records one.
        """
        computed = len(set(self.executed) & set(results))
        line     = (
            f"Returned {len(results)} of the graph's steps, computing {computed} and "
            f"reading {len(results) - computed} back, with every result under "
            f"{self.destination()}"
        )

        return (
            f"{line} and the run recorded under {self.recorder.run_directory}"
            if self.recorder else line
        )

    def unknown(self, *wanted: str) -> list[str]:
        """
        Writes the lines `tidemark run` prints for each name the graph
        declares no step for.

        The last line names every step the graph does declare, so a reader
        who mistyped a name sees what to type instead without running a
        second command.

        Args:
            wanted: The names a caller asked to compute.

        Returns:
            Those lines, or an empty list where the graph declares every
            name.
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
            return check_output(importance="fail", schema=Unflagged(model.to_schema()))(
                step
            )
        case _: raise TypeError(f"{step.__name__} returns no table a schema names")


@dataclass(frozen=True)
class Unflagged:
    """
    Stands in for a pandera schema, passing every keyword argument of a
    validation through except the `inplace` flag.

    Hamilton checks a step's table by calling `validate` with
    `inplace=True`, which pandera's polars backend warns has no effect, so
    the flag stops here rather than reaching that backend.
    """

    schema: DataFrameSchema

    def __str__(self) -> str:
        """
        Writes out the schema's own text, which Hamilton reads for the
        message a passing check carries.
        """
        return str(self.schema)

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
        return self.schema.validate(data, **rest)
