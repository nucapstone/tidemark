"""
Runs the analysis steps that follow the fetch through Apache Hamilton. Each
step is a Python function whose arguments name the earlier results it needs,
and Hamilton reads those names to work out the order the steps run in.
Hamilton calls each step a node, the steps together a graph, and the object
that runs the graph a driver. `tidemark run` computes the steps and records
the run under `data/runs/`, and `tidemark cache` reports the results they
have kept.

Hamilton keeps each result under `.cache/hamilton/`, filed under a
fingerprint of the code and inputs that produced it, so a rerun repeats
only a step whose code or inputs changed, where that fingerprint covers
the step's own source alone. A step that reads a file the graph did not
write, or that delegates its work elsewhere, therefore sets its caching to
`RECOMPUTE`, so it runs on every run and makes each step reading its result
run again whenever that result moves. A step that supplies the path a table
is saved to returns that path as a `str`, because Hamilton cannot take a
fingerprint of a `Path`.

A frame-returning step can set its cache `format` to Parquet, since a
table kept that way reads back carrying the columns and the types the step
produced, which leaves the kept result a file a reader can open rather than
a pickle.

A step names the pandera schema its table must satisfy through `checking`,
which hands Hamilton a stand-in for that schema so the `inplace` flag
Hamilton passes never reaches pandera's polars backend. Hamilton reads only
whether the check passed and discards the table the check hands back, so
the frame a later step reads is the one its own step built and no column is
coerced on the way through.
"""

from collections.abc          import Callable, Collection, Iterator, Mapping
from dataclasses              import dataclass
from functools                import cached_property
from hamilton.caching.adapter import CachingEventType
from hamilton.driver          import Builder, Driver, Variable
from hamilton.function_modifiers import IS_DATA_VALIDATOR_TAG, cache, check_output
from hamilton.htypes             import is_parallelizable_type
from importlib      import import_module
from inspect        import cleandoc
from itertools      import chain
from loguru         import logger
from pandera.polars import DataFrameModel, DataFrameSchema
from pathlib        import Path
from polars         import DataFrame
from pydantic       import BaseModel, Field
from typing         import Any, Literal, Self, get_args, get_origin

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.runs   import Recorder, Run
from tidemark.storage.cache   import Store

StepKind = Literal["object", "table"]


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


class DeclaredStep(BaseModel, extra="forbid", frozen=True):
    """
    One step as the site's drawing of the analysis graph reads it, meaning
    its name, what it returns, the steps it reads, and the sentence its
    docstring opens on.
    """

    kind  : StepKind
    name  : str
    reads : tuple[str, ...]
    says  : str


class Graph(BaseModel, extra="forbid"):
    """
    The analysis steps Hamilton runs, the settings they read, and the cache
    their results are kept in.

    `over` builds one from a `PipelineConfig` or from the default each
    setting declares, `declared` names every step it can compute, `compute`
    runs them, `summary` tallies what a run returned, `cached` reports what
    the cache holds, `kept` narrows that to the declared steps, and `shape`
    describes the steps and the order among them for the site to draw.

    A stage is held as the dotted name of the module declaring its steps
    rather than as the module itself, so every field is a value this model
    checks and the modules are imported once the driver is built.

    A graph whose `recorded` is set records its run under `data/runs/`
    through Hamilton's experiment tracker, which `tidemark run` alone sets.
    The tracker moves the working directory into the run's own directory
    around every step that saves a file, and a step supplies an absolute
    path under `data/`, so the table still lands there. The stand-in
    steps the tests compute over save a file, so no graph over them sets
    `recorded`.
    """

    config   : PipelineConfig
    recorded : bool            = False
    stages   : tuple[str, ...] = ("tidemark.gauges.steps",)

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
        Returns a Hamilton builder over the steps the `stages` modules
        define, which `driver` gives a cache and `variables` leaves without
        one.

        Each read returns a builder of its own, because Hamilton's builder
        returns itself from every call that configures it, so two readers
        sharing one would share whatever either of them set.
        """
        return Builder().with_modules(*map(import_module, self.stages))

    @cached_property
    def cached(self) -> list[CachedStep]:
        """
        Returns what the cache records for each result, ordered by step
        name, marking every step the most recent run computed again.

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
        recomputed = {record["node_name"] for record in history[-1]}
        versions   = {
            record["node_name"]: record for record in chain.from_iterable(history)
        }

        return [
            CachedStep(
                **record,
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
        Returns the Hamilton driver over the steps the `stages` modules
        define, with its cache under `.cache/hamilton/` and the hooks
        `adapters` names.

        The settings reach the steps as the `config` input rather than
        through Hamilton's own configuration, so a step reads the whole
        `PipelineConfig` under one name. The cache therefore recomputes such
        a step when any setting moves rather than only the ones it reads,
        since one input carries one fingerprint over every field. Building
        the driver opens the metadata store, so it is built once and reused.
        """
        logger.debug(
            "Building the graph over {} against the cache at {}",
            ", ".join(self.stages) or "no stage module",
            self.destination()
        )
        return (
            self.builder
            .with_cache(path=self.destination())
            .with_adapters(*self.adapters)
            .build()
        )

    @property
    def executed(self) -> list[str]:
        """
        Returns the name of each step the most recent run computed rather
        than read back from the cache.

        The adapter keeps this record in memory for the process that ran,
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
        Returns what the cache records for each step whose result a later
        run reads back, ordered by step name.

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
        Returns the lines `tidemark cache` prints, naming the file holding
        each step's kept result and, beneath them, the steps the most recent
        run computed.

        A graph whose every step recomputes keeps no result for the next
        run to read, so the report says that rather than printing an empty
        table.
        """
        kept = self.kept

        if not self.cached:
            return [f"The cache at {self.destination()} holds no run yet."]

        if not kept:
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
        Returns every step a reader can ask for, naming the steps it reads
        and what it returns, which is what the site draws the analysis graph
        from.

        Hamilton adds a node holding a checked step's unchecked result and
        another holding the outcome of the check, neither of which a reader
        names, so a dependency running through them is followed until it
        reaches a step `declared` holds. Nothing here is written down twice,
        in that a step joins the drawing by being declared and leaves it by
        being removed.
        """
        declared = self.declared
        wanted   = set(declared)
        nodes    = {variable.name: variable for variable in self.variables}

        return [
            DeclaredStep(
                kind  = kind_of(nodes[name]),
                name  = name,
                reads = tuple(sorted(set(reads_of(name, nodes, wanted)))),
                says  = summary_of(nodes[name].documentation)
            )
            for name in sorted(declared)
        ]

    @cached_property
    def variables(self) -> list[Variable]:
        """
        Returns every node the graph declares, which `declared` and `shape`
        each read.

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
        targets = list(wanted) or self.declared
        logger.debug("Computing {}", ", ".join(targets) or "no step")

        return self.driver.execute(targets, inputs={"config": self.config})

    @classmethod
    def destination(cls) -> Path:
        """
        Returns `.cache/hamilton/`, the directory beside the repository's
        `data/` where Hamilton keeps its results, resolved through the
        installed package so it reads the same from any working directory.
        """
        return Store.repository() / ".cache" / "hamilton"

    @classmethod
    def over(
        cls,
        config   : PipelineConfig | None = None,
        *stages  : str,
        recorded : bool = False
    ) -> Self:
        """
        Builds a graph from the settings and the stage modules given.

        Args:
            config   : The settings every step reads, or nothing to take the
                       default each setting declares.
            stages   : The dotted name of each module whose functions define
                       the steps.
            recorded : Whether the driver records the run under
                       `data/runs/`.

        Returns:
            The graph over `stages`, or over the steps the package ships
            when none is named.
        """
        settings = config or PipelineConfig()

        return (
            cls(config=settings, recorded=recorded, stages=stages)
            if stages else cls(config=settings, recorded=recorded)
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


def checking(model: type[DataFrameModel]) -> Callable:
    """
    Builds the decorator that checks a step's table against `model`.

    Returns:
        The Hamilton decorator a step carries, holding the schema `model`
        declares.
    """
    return check_output(importance="fail", schema=Unflagged(model.to_schema()))


def kind_of(variable: Variable) -> StepKind:
    """
    Returns what a step produces, read from its return annotation alone.

    A step annotated as a frame returns a table, and a step returning
    anything else returns an object. Whether a step reads any other step is
    a separate question `reads` already answers.

    Args:
        variable: The node Hamilton holds for the step.
    """
    # A step computed once per item carries that item's type inside its own.
    inner = get_args(variable.type)[0] if is_parallelizable_type(
        variable.type
    ) else variable.type

    # A pandera frame annotated with its schema is a generic, whose origin is the frame.
    returns = get_origin(inner) or inner

    return "table" if isinstance(returns, type) and issubclass(
        returns,
        DataFrame
    ) else "object"


def reads_of(
    name   : str,
    nodes  : Mapping[str, Variable],
    wanted : Collection[str]
) -> Iterator[str]:
    """
    Yields the steps `name` reads, following a dependency through the nodes
    Hamilton adds around a checked step until it reaches a step a reader can
    ask for.

    Args:
        name   : The step whose dependencies to follow.
        nodes  : Every node the graph declares, under its own name.
        wanted : The names a reader can ask for.
    """
    for dependency in nodes[name].required_dependencies:
        if dependency in wanted:
            yield dependency
        elif dependency in nodes:
            yield from reads_of(dependency, nodes, wanted)


@dataclass(frozen=True)
class Unflagged:
    """
    Stands in for a pandera schema, passing every validation argument
    through except the `inplace` flag.

    Hamilton checks a step's table by calling `validate` with
    `inplace=True`, which pandera's polars backend warns has no effect, so
    the flag stops here rather than reaching that backend.
    """

    schema: DataFrameSchema

    def __str__(self) -> str:
        """
        Returns the schema's own text, which Hamilton reads for the message
        a passing check carries.
        """
        return str(self.schema)

    def validate(
        self,
        data    : DataFrame,
        *args   : Any,
        inplace : bool = False,
        **rest  : Any
    ) -> DataFrame:
        """
        Validates `data` against the schema this stands in for.

        Args:
            data    : The table the step returned.
            args    : The positional arguments pandera takes.
            inplace : The flag pandera's polars backend ignores.
            rest    : The remaining keyword arguments pandera takes.

        Returns:
            The table, once the schema accepts it.
        """
        return self.schema.validate(data, *args, **rest)


def summary_of(docstring: str | None) -> str:
    """
    Returns the opening paragraph of `docstring` as one line without its
    closing full stop, which is what the site's drawing shows for a step,
    and an empty string where no author wrote one, as for a node Hamilton
    generated.

    The split is on the blank line the formatter leaves after the summary
    rather than on a full stop, which an abbreviation inside the summary
    would otherwise cut the line at.
    """
    said = cleandoc(docstring or "").partition("\n\n")[0]

    return " ".join(said.split()).removesuffix(".")
