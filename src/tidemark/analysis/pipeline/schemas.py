"""
Holds the records the analysis graph reports about its steps, meaning
`CachedStep`, what the cache records about one result, `DeclaredStep`, one
step as the site's drawing of the graph and its card read it, `Process`,
the operations a step runs, which each step declares beside itself, and
`Recheck`, what `tidemark cache --check` finds of the kept results.
"""

from collections.abc import Callable, Iterable
from hamilton.driver import Variable
from hamilton.htypes import custom_subclass_check
from inspect         import cleandoc
from pathlib         import Path
from polars          import DataFrame
from pydantic        import BaseModel, Field, JsonValue, TypeAdapter, field_validator, model_validator
from typing          import Any, Literal, Self

from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.pipeline.promises import Promises
from tidemark.site.identity.terminal     import Notice

type StepKind = Literal["object", "table"]


class CachedStep(BaseModel, extra="ignore", frozen=True):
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
        Finds the file holding the result.

        For a step whose `@cache(format=...)` names an adapter, such as
        `polars_parquet`, Hamilton writes the result to a file named for the
        fingerprint with the adapter's name as its extension, and keeps in
        the file named for the fingerprint alone only the instructions for
        reading it back. The file with the extension is returned wherever
        one exists, and the plain file otherwise.
        """
        return next(
            self.directory.glob(f"{self.fingerprint}.*"),
            self.directory / self.fingerprint
        )

    @property
    def standing(self) -> str:
        """
        Names what the most recent run did with the result, `computed` where
        it computed the step again and `kept` where it left the result as
        kept.
        """
        return "computed" if self.recomputed else "kept"


class Recheck(BaseModel, extra="forbid", frozen=True):
    """
    What computing each kept step again finds, meaning the version of the
    result each step computes beside the version the cache keeps under the
    same key, for each step whose key the cache holds.

    A step whose key the cache does not hold is unchecked, since no kept
    result shares its key to compare with, and after any change to the
    package that is every step.
    """

    computed : frozendict[str, str] = frozendict()
    held     : frozendict[str, str] = frozendict()

    @property
    def differing(self) -> list[str]:
        """
        Writes one line for each step whose result reads differently from
        the one the cache keeps under its key.
        """
        return [
            f"{step} computes a result other than the one the cache keeps under its key"
            for step, version in self.held.items()
            if version != self.computed[step]
        ]

    @property
    def unchecked(self) -> list[Notice]:
        """
        Names each step whose key the cache does not hold, as a notice.
        """
        return [
            Notice(
                item   = step,
                reason = "the cache keeps no result under its key to compare"
            )
            for step in self.computed
            if step not in self.held
        ]


class Setting(BaseModel, extra="forbid", frozen=True):
    """
    One field of `PipelineConfig` an operation reads, beside the default the
    field declares, as JSON writes it.
    """

    default : JsonValue
    name    : str

    @model_validator(mode="before")
    @classmethod
    def by_name(cls, given: object) -> object:
        """
        Reads a setting given by its field's name alone as `named` reads it,
        and leaves a setting given whole as it stands.
        """
        return cls.named(given).model_dump() if isinstance(given, str) else given

    @classmethod
    def named(cls, name: str) -> Self:
        """
        Reads the default `PipelineConfig` declares for the field `name`,
        rather than the value a `pyproject.toml` sets for a run.

        Raises:
            KeyError: Where `PipelineConfig` declares no field of that name.
        """
        field = PipelineConfig.model_fields[name]

        return cls(
            default = TypeAdapter(field.annotation).dump_python(
                field.get_default(call_default_factory=True),
                mode = "json"
            ),
            name = name
        )


class Operation(BaseModel, extra="forbid", frozen=True):
    """
    One operation of a step's process, meaning a sentence on what it does,
    the points it lists beneath that sentence, the function, method, or
    property each part of it runs, and the settings it reads.

    A function is given as the object itself and kept as its qualified name,
    so a step naming one its module does not hold fails as the module loads,
    and a setting is given by its field's name and kept beside its default.
    """

    does     : str                 = ""
    items    : tuple[str, ...]     = ()
    runs     : tuple[str, ...]     = ()
    settings : tuple[Setting, ...] = ()

    @field_validator("runs", mode="before")
    @classmethod
    def named(cls, runs: Iterable[object]) -> tuple[str, ...]:
        """
        Names each function, method, or property `runs` holds by its
        qualified name, such as `Samples.nearby`, reading a property's
        getter and a cached property's function, and leaves a name already
        written as it stands.
        """
        return tuple(
            each if isinstance(each, str)
            else (getattr(each, "fget", None) or getattr(
                each,
                "func",
                None
            ) or each).__qualname__
            for each in runs
        )


class Branch(BaseModel, extra="forbid", frozen=True):
    """
    One side of a `Split`, meaning its name and the operations it runs in
    order.
    """

    name       : str
    operations : tuple[Operation, ...]


class Split(BaseModel, extra="forbid", frozen=True):
    """
    Operations a step runs side by side, one `Branch` for each level or file
    it splits by, beside what it splits by.
    """

    branches : tuple[Branch, ...]
    over     : str


class Process(BaseModel, extra="forbid", frozen=True):
    """
    What a step does in plain words, meaning a summary of what it computes,
    the operations it runs in order, side by side where it splits by level
    or by file, each `tidemark fetch` subcommand writing a directory the
    step takes a snapshot of, and whether a run computes the step only where
    it names it.

    A step declares its process by taking the record as a decorator, which
    sets it on the function as `process`, where `DeclaredStep.of` reads it.
    """

    summary    : str
    fetched    : tuple[str, ...] = ()
    named      : bool            = False
    operations : tuple[Operation | Split, ...] = ()

    def __call__[F: Callable[..., Any]](self, step: F) -> F:
        """
        Sets the process on `step` and hands the step back unchanged.
        """
        step.process = self

        return step


class DeclaredStep(BaseModel, extra="forbid", frozen=True):
    """
    One step as the site's drawing of the analysis graph reads it, meaning
    its name, what it returns, the steps it reads, the sentence its
    docstring opens on, the promises the check on its table keeps, where it
    returns a table a schema names, and the process it declares, where it
    declares one.
    """

    kind     : StepKind
    name     : str
    promises : Promises | None
    reads    : tuple[str, ...]
    says     : str
    process  : Process | None = None

    @classmethod
    def of(cls, reads: Iterable[str], variable: Variable) -> Self:
        """
        Describes the step Hamilton holds as `variable`, beside the steps
        it reads.

        Args:
            reads: The steps it reads, in any order and with repeats.
            variable: The node Hamilton holds for the step.
        """
        return cls(
            kind     = cls.returned(variable),
            name     = variable.name,
            process  = getattr(variable.originating_functions[0], "process", None),
            promises = Promises.promised(variable.type),
            reads    = tuple(sorted(set(reads))),
            says     = cls.summarized(variable.documentation)
        )

    @staticmethod
    def returned(variable: Variable) -> StepKind:
        """
        Reads what a step produces from its return annotation alone, where
        a step annotated as a frame returns a table and a step returning
        anything else returns an object. Hamilton's own type check finds the
        frame, a frame annotated with its schema included.

        Args:
            variable: The node Hamilton holds for the step.
        """
        return "table" if custom_subclass_check(variable.type, DataFrame) else "object"

    @staticmethod
    def summarized(docstring: str | None) -> str:
        """
        Joins the opening paragraph of `docstring` into one line without
        its closing period, which the site's drawing shows for a step, the
        records page opens each record's section on, and each page listing
        a table's columns writes for each column and each table of the pass
        schedule.

        The split is on the blank line the formatter leaves after the
        summary rather than on a period, which an abbreviation inside the
        summary would otherwise cut the line at.

        Returns:
            That line, or an empty string where the docstring is absent.
        """
        said = cleandoc(docstring or "").partition("\n\n")[0]

        return " ".join(said.split()).removesuffix(".")
