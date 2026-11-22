"""
Holds the records the analysis graph reports about its steps, meaning
`CachedStep`, what the cache records about one result, `DeclaredStep`, one
step as the site's drawing of the graph and its card read it, and `Recheck`,
what `tidemark cache --check` finds of the kept results.
"""

from collections.abc import Iterable
from hamilton.driver import Variable
from hamilton.htypes import custom_subclass_check
from inspect         import cleandoc
from pathlib         import Path
from polars          import DataFrame
from pydantic        import BaseModel, Field
from typing          import Literal, Self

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


class DeclaredStep(BaseModel, extra="forbid", frozen=True):
    """
    One step as the site's drawing of the analysis graph reads it, meaning
    its name, what it returns, the steps it reads, the sentence its
    docstring opens on, and the promises the check on its table keeps, where
    it returns a table a schema names.
    """

    kind     : StepKind
    name     : str
    promises : Promises | None
    reads    : tuple[str, ...]
    says     : str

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
    def compared_none(self) -> bool:
        """
        Tells whether the check compared none of the steps it computed,
        where it computed any.
        """
        return bool(self.computed) and not self.held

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
