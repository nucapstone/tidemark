"""
Runs the analysis steps that follow the fetch through Apache Hamilton. Each
step is a Python function whose arguments name the earlier results it needs,
and Hamilton reads those names to work out the order the steps run in.
Hamilton calls each step a node, the steps together a graph, and the object
that runs the graph a driver. `tidemark run` computes the steps, `tidemark
cache` reports the results they have kept, and the `docs:draw` task draws
them as `docs/pages/figures/pipeline.png`.

Hamilton keeps each result under `.cache/hamilton/`, filed under a
fingerprint of the code and inputs that produced it, so a rerun repeats
only a step whose code or inputs changed, where that fingerprint covers
the step's own source alone. A step that reads a file the graph did not
write, or that delegates its work elsewhere, therefore sets its caching to
`RECOMPUTE`, so it runs on every run and makes each step reading its result
run again whenever that result moves. A step that supplies the path a table
is saved to returns that path as a `str`, because Hamilton cannot take a
fingerprint of a `Path`.

No frame-returning step sets a cache `format`, so Hamilton keeps each result
in the format it pickles rather than as Parquet. Its Parquet reader asks
pandas for the nullable extension types, which turns a `bool` column into
`boolean` and a `float64` column into `Float64`, and a step reading a kept
result would then return a frame its own schema rejects while the check that
would catch it is itself read back rather than run. Pickling returns each
column as the type the step produced.
"""

from functools                import cached_property
from hamilton.caching.adapter import CachingEventType
from hamilton.driver          import Builder, Driver, Variable
from hamilton.function_modifiers.validation import DATA_VALIDATOR_ORIGINAL_OUTPUT_TAG
from importlib  import import_module
from itertools  import chain
from loguru     import logger
from pathlib    import Path
from pydantic   import BaseModel, Field
from pygraphviz import AGraph
from typing     import Self

from tidemark.identity.schemas import Palette
from tidemark.pipeline.config  import PipelineConfig
from tidemark.storage.cache    import Store

COLORS = Palette.shipped().colors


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
        variables  = self.variables
        validators = [
            variable
            for variable in variables
            if DATA_VALIDATOR_ORIGINAL_OUTPUT_TAG in variable.tags
        ]
        hidden = {
            name
            for variable in validators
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
        define, with its cache under `.cache/hamilton/`.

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
            Builder().with_modules(*map(import_module, self.stages))
                     .with_cache(path=self.destination())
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
            if variable.tags.get("cache.behavior") != "recompute"
        }
        declared = set(self.declared) & rereadable

        return [entry for entry in self.cached if entry.step in declared]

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

        return self.driver.execute(targets, inputs={"config": self.config})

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
                custom_style_function = self.styled,
                deduplicate_inputs    = True,
                graphviz_kwargs       = {
                    "edge_attr"  : {"color": COLORS["muted"]},
                    "graph_attr" : {"bgcolor": COLORS["dark"]},
                    "node_attr"  : {"fontcolor": COLORS["ground"]}
                },
                show_legend = False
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

    @staticmethod
    def styled(*, node: object, node_class: str) -> tuple[dict[str, str], None, None]:
        """
        Returns the Graphviz attributes each box in the drawing takes, which
        are the project's primary against the light neutral of its palette.

        Hamilton passes the node and the class it sorted that node into, and
        reads back the attributes beside a legend name and a legend label,
        neither of which the drawing carries.

        Args:
            node       : The node Hamilton is about to draw.
            node_class : The class Hamilton sorted that node into.
        """
        return {
            "color"     : COLORS["toronto"],
            "fillcolor" : COLORS["toronto"],
            "fontcolor" : COLORS["ground"]
        }, None, None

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
