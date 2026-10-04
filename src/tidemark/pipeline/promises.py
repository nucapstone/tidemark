"""
Holds `Promises`, the sentences the methods page's card states for the
table a step returns, each read from the pandera schema the step's return
annotation names, which `docs:render` writes beside the step into the site's
`graph.json`. Every kind of check the schema carries takes one phrase,
and a check, a column, or a flag that would leave a sentence untrue raises
`Unphrased`.
"""

from collections.abc    import Callable, Iterable, Iterator, Mapping, Sequence
from decimal            import Decimal
from itertools          import chain
from pandera.api.checks import Check
from pandera.polars     import Column, DataFrameModel, DataFrameSchema
from pydantic           import BaseModel
from typing             import Any, Self, get_args


class Phrase(BaseModel, extra="forbid", frozen=True):
    """
    How one kind of built-in check reads, meaning a test of whether its
    statistics take the phrase at all and the words stating what the column
    holds once they do.
    """

    said   : Callable[[Mapping[str, Any]], str]
    admits : Callable[[Mapping[str, Any]], bool] = lambda held: True


class Promises(BaseModel, extra="forbid", frozen=True):
    """
    What the check on one table states to a reader, meaning the schema the
    table is checked against and one sentence for each promise the check
    keeps, its backticks marking each name as code.
    """

    model     : str
    sentences : tuple[str, ...]

    @classmethod
    def accepted(cls, values: Iterable[object]) -> str:
        """
        Names each value a column accepts as code, an enumeration member by
        its value, joined as a list of alternatives.
        """
        return cls.listed(
            [cls.named(str(getattr(one, "value", one))) for one in values],
            "or"
        )

    @classmethod
    def checked(cls, column: Column) -> Iterator[str]:
        """
        States the promise each built-in check on `column` keeps, the column
        named as filled wherever it may be empty.

        Raises:
            Unphrased: Where no phrase states a check, an exclusive bound,
                       or a pattern other than a run of digits.
        """
        who = cls.named(column.name) + (", where filled," if column.nullable else "")
        for check in column.checks:
            phrase = PHRASES.get(check.name)
            if phrase is None or not phrase.admits(check.statistics):
                raise Unphrased(
                    f"No phrase states the {check.name} check on {column.name}"
                )

            yield f"{who} {phrase.said(check.statistics)}"

    @staticmethod
    def described(check: Check) -> str:
        """
        States the promise a check on the table as a whole keeps, read from
        the docstring of the method the schema declares it through, with the
        docstring's opening "Checks that" left off.

        Raises:
            Unphrased: Where the check is one of pandera's own, or where the
                       docstring opens on anything else.
        """
        said   = " ".join((check.description or "").split())
        stated = said.removeprefix("Checks that ").removesuffix(".")
        if Check.is_builtin_check(check.name) or stated == said.removesuffix("."):
            raise Unphrased(
                f"No phrase states the {check.name} check on the whole table"
            )

        return stated[0].upper() + stated[1:]

    @classmethod
    def emptied(cls, columns: Sequence[Column]) -> str:
        """
        States which columns may be empty, naming whichever of the empty and
        the filled columns is the shorter list.
        """
        empty  = [cls.named(column.name) for column in columns if column.nullable]
        filled = [cls.named(column.name) for column in columns if not column.nullable]
        if not empty:
            return "No column is ever empty"

        if len(empty) <= len(filled):
            return f"Only {cls.listed(empty)} may be empty"

        return f"{cls.listed(filled)} are never empty"

    @staticmethod
    def figure(value: float) -> str:
        """
        Writes `value` the way the page sets a number, with no trailing
        zeros, a comma between each group of three digits, and a true minus
        sign.
        """
        return f"{Decimal(str(value)).normalize():,f}".replace("-", "\N{MINUS SIGN}")

    @classmethod
    def framed(cls, schema: DataFrameSchema) -> str:
        """
        States which columns the table carries and of what type, where a
        schema filling a missing column or letting the table go without one
        promises only that no other column is there, and a column the check
        casts is held to its declared type once cast.

        Raises:
            Unphrased: Where the schema lets through or drops a column it
                       never declared, or drops a row that fails it.
        """
        columns = schema.columns.values()
        count   = len(columns)
        if schema.strict is not True or schema.drop_invalid_rows:
            raise Unphrased(
                f"No phrase states {schema.name}, which is loose or drops rows"
            )

        carried = (
            f"It carries no column beyond its {count}"
            if schema.add_missing_columns or not all(one.required for one in columns)
            else f"It carries exactly its {count} column{'s' * (count != 1)}"
        )
        cast    = schema.coerce or any(column.coerce for column in columns)
        cast_to = " or one that casts to it" if cast else ""

        return f"{carried}, each of its declared type{cast_to}"

    @classmethod
    def keyed(cls, schema: DataFrameSchema) -> Iterator[str]:
        """
        States the key no two rows share, where the schema declares one.
        """
        match [cls.named(name) for name in schema.unique or []]:
            case []    : return
            case [one] : yield f"No two rows share a {one}"
            case names : yield f"No two rows share the same {cls.listed(names)}"

    @staticmethod
    def listed(words: Sequence[str], last: str = "and") -> str:
        """
        Joins `words` the way English writes a list, two of them by `last`
        and three or more by commas with `last` before the final one.
        """
        if len(words) < 3:
            return f" {last} ".join(words)

        return f"{', '.join(words[:-1])}, {last} {words[-1]}"

    @staticmethod
    def named(name: str) -> str:
        """
        Marks `name` as code.
        """
        return f"`{name}`"

    @classmethod
    def of(cls, model: type[DataFrameModel]) -> Self:
        """
        States every promise the check against the schema `model` keeps, its
        key first, then each column's checks in the order the columns are
        declared, each check the schema declares itself, which columns may
        be empty, and which columns the table carries.

        Raises:
            Unphrased: Where any of them takes no phrase.
        """
        schema  = model.to_schema()
        columns = list(schema.columns.values())
        if odd := [column.name for column in columns if column.unique or column.regex]:
            raise Unphrased(
                f"No phrase states a unique or a regex column, {', '.join(odd)}"
            )

        return cls(
            model     = model.__name__,
            sentences = (
                *cls.keyed(schema),
                *chain.from_iterable(map(cls.checked, columns)),
                *(cls.described(check) for check in schema.checks),
                cls.emptied(columns),
                cls.framed(schema)
            )
        )

    @classmethod
    def promised(cls, annotation: Any) -> Self | None:
        """
        Finds the schema a step's return annotation names, through any
        wrapper around it, and states its promises.

        Returns:
            Those promises, or `None` where the annotation names no schema.
        """
        if isinstance(annotation, type) and issubclass(annotation, DataFrameModel):
            return cls.of(annotation)

        return next(filter(None, map(cls.promised, get_args(annotation))), None)


class Unphrased(ValueError):
    """
    Raised for a check, a flag, or a column no phrase states, naming the
    schema and what in it went unstated.
    """


# The phrase for each kind of built-in check a column carries, keyed by the
# name pandera files the check under.
PHRASES: Mapping[str, Phrase] = {
    "greater_than_or_equal_to": Phrase(
        said = lambda held: f"is {Promises.figure(held['min_value'])} or more"
    ),

    "in_range": Phrase(
        admits = lambda held: held["include_min"] and held["include_max"],
        said   = lambda held: (
            f"lies between {Promises.figure(held['min_value'])} "
            f"and {Promises.figure(held['max_value'])}"
        )
    ),

    "isin": Phrase(
        said = lambda held: f"is {Promises.accepted(held['allowed_values'])}"
    ),

    "str_matches": Phrase(
        admits = lambda held: held["pattern"] == r"^\d+$",
        said   = lambda held: "holds digits alone"
    )
}
