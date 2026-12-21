"""
Holds `Tables`, the record of the tables a subpackage ships as Parquet
files in its `tables` folder, which a subcommand computes again through the
analysis graph and compares with the files the package carries.
"""

from collections.abc     import Mapping, Sequence
from importlib.resources import files
from pathlib             import Path
from polars              import DataFrame, col, read_parquet
from pydantic            import BaseModel
from typing              import Self, get_args

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Item, Sheet
from tidemark.sources.gauges.frames   import TableSchema
from tidemark.sources.storage.atomic  import publication, published


class Agreement(BaseModel, extra="forbid", frozen=True):
    """
    Whether every row agrees, whether it agrees exactly, and the greatest
    finite difference in each floating-point column that changed.
    """

    exact      : bool
    passed     : bool
    max_deltas : frozendict[str, float] = frozendict()


class Tables(BaseModel, extra="forbid"):
    """
    The tables a subpackage ships, one field under the name of each step
    that computes a table, each annotated with the frame of the schema that
    checks it, so constructing one validates every table.
    """

    @staticmethod
    def compare(
        left   : DataFrame,
        right  : DataFrame,
        *,
        limits : Mapping[str, tuple[float, float]] | None = None,
        unique : Sequence[str] = ()
    ) -> Agreement:
        """
        Pairs rows on their declared identity. Only finite measurements
        named in `limits` admit absolute and relative error. Tables with no
        key must agree exactly, counting repeated rows.
        """
        shipped, rebuilt = left, right
        failed           = Agreement(exact=False, passed=False)
        if shipped.schema != rebuilt.schema or len(shipped) != len(rebuilt):
            return failed
        if not unique:
            exact = same_rows(
                *(
                    side.with_columns(
                        ((col(name) == 0) & (1 / col(name) < 0)).alias(
                            f"{name}_negative_zero"
                        )
                        for name, dtype in side.schema.items() if dtype.is_float()
                    ) for side in (shipped, rebuilt)
                )
            )
            return Agreement(exact=exact, passed=exact)
        if not set(unique).issubset(shipped.columns) or any(
            side.n_unique(unique) != len(side) for side in (shipped, rebuilt)
        ):
            return failed

        paired = pairs(unique, shipped, rebuilt)
        if len(paired) != len(shipped):
            return failed

        exact = passed = True
        deltas = {}
        for name, dtype in shipped.schema.items():
            left, right = paired[name], paired[f"{name}_rebuilt"]
            equal       = left.eq_missing(right)
            if not dtype.is_float():
                if not equal.all():
                    exact = passed = False
                continue

            if ((left == 0) & (right == 0) & (1 / left != 1 / right)).any():
                exact = passed = False
            if equal.all():
                continue
            exact  = False
            finite = left.is_finite() & right.is_finite()
            delta  = (
                (left - right).abs()
                              .filter(finite)
                              .max()
            )
            if delta:
                deltas[name] = delta
            absolute, relative = (limits or {}).get(name, (0.0, 0.0))
            close              = left.is_close(
                right,
                abs_tol = absolute,
                rel_tol = relative
            )
            if not (equal | (finite & close).fill_null(False)).all():
                passed = False

        return Agreement(exact=exact, max_deltas=deltas, passed=passed)

    @classmethod
    def computed(
        cls,
        graph     : Graph | None                = None,
        overrides : Mapping[str, object] | None = None
    ) -> Self:
        """
        Computes every table through `graph`, or through the analysis graph
        over the default each setting declares, reading back each table the
        graph's cache keeps under the same key.

        Args:
            graph: The graph computing the tables.
            overrides: A result under the name of each step it stands in
                       for, as `Graph.compute` takes them.
        """
        return cls(
            **(graph or Graph.over()).compute(*cls.model_fields, overrides=overrides)
        )

    @classmethod
    def destination(cls, table: str) -> Path:
        """
        Locates the Parquet file the package ships `table` in, resolving it
        through the installed package that holds the record's module.

        Returns:
            The path of that file, which reads the same from any working
            directory.
        """
        return files(cls.__module__.rpartition(".")[0]) / "tables" / f"{table}.parquet"

    @classmethod
    def destinations(cls) -> tuple[Path, ...]:
        """
        Locates the file each table of the record is written to, as
        `destination` locates it.
        """
        return tuple(map(cls.destination, cls.model_fields))

    def drift(self, live: Self) -> list[str]:
        """
        Compares these tables against `live` one table at a time, with these
        tables as the shipped side of every line, as `same_rows` compares
        them.

        Returns:
            For each table the two read differently, a line naming how many
            rows each holds and how many of them the two share, beneath it
            the lines `moved` writes, and an empty list where the two agree.
        """
        return [
            line
            for table, mine, theirs in (
                (table, getattr(self, table), getattr(live, table))
                for table in type(self).model_fields
            )
            if not same_rows(mine, theirs)
            for line in [
                f"{table} holds {len(mine)} rows in the package and {len(theirs)} in a "
                f"rebuild, the two sharing {len(mine) - len(unmatched(mine, theirs))}",
                *(
                    f"  {each}" for each in moved(
                        rebuilt = theirs,
                        shipped = mine,
                        unique  = type(self).schemas()[table].to_schema().unique or ()
                    )
                )
            ]
        ]

    @classmethod
    def folder(cls) -> Path:
        """
        Locates the folder the package ships every table in, the one each
        file `destination` names sits in.
        """
        return cls.destination(next(iter(cls.model_fields))).parent

    @classmethod
    def schemas(cls) -> dict[str, type[TableSchema]]:
        """
        Names the schema each table the package ships is checked against,
        read off the annotation of the field holding the table.

        Returns:
            Each schema, under the name of the table it checks.
        """
        return {
            table: get_args(field.annotation)[0]
            for table, field in cls.model_fields.items()
        }

    @classmethod
    @published()
    def shipped(cls) -> Self:
        """
        Reads every table the package ships.
        """
        return cls(
            **{table: read_parquet(
                cls.destination(table)
            ) for table in cls.model_fields}
        )

    def tabled(self, notes: dict[str, tuple[str, ...]]) -> Sheet:
        """
        Lists each table `notes` names as the ledger a rebuild closes on,
        naming its file, how many rows it holds, and the words `notes` sets
        beside it, what one row is and a note read from the table.
        """
        return Sheet.tables(
            [
                Item(
                    count = len(getattr(self, table)),
                    label = f"{table}.parquet",
                    link  = self.destination(table),
                    rest  = rest
                )
                for table, rest in notes.items()
            ]
        )

    def write(self):
        """
        Writes each table to the Parquet file the package ships it in.
        """
        with publication() as stage:
            for table in type(self).model_fields:
                getattr(self, table).write_parquet(stage(self.destination(table)))


def moved(
    *,
    rebuilt : DataFrame,
    shipped : DataFrame,
    unique  : Sequence[str] = ()
) -> list[str]:
    """
    Names what differs between the rows of `shipped` and of `rebuilt` that
    the other does not hold, as `unmatched` separates them out. Two such
    rows pair up where the schema's unique key and every other nonnumeric or
    integer column agree. A floating-point key, such as the length of a tide
    gap, identifies a row even where several lengths have the same trial
    count. Each remaining floating-point column is named beside the largest
    absolute change across the pairs.

    Returns:
        A line for the columns that moved, one for the rows that paired with
        none, and one for each side's own columns, each where it has any.
    """
    schema = shipped.schema
    shared = [name for name in schema if name in rebuilt.columns]
    floats = [name for name in shared if name not in unique and schema[name].is_float()]
    keys   = [name for name in shared if name not in floats]
    package = unmatched(shipped.select(shared), rebuilt.select(shared))
    rebuild = unmatched(rebuilt.select(shared), shipped.select(shared))
    paired  = pairs(keys, package, rebuild) if keys and all(
        side.n_unique(keys) == len(side) for side in (package, rebuild)
    ) else package.clear()
    changes = paired.select(
        (col(name) - col(f"{name}_rebuilt")).abs().max() for name in floats
    ).row(0, named=True) if floats and not paired.is_empty() else {}
    alone   = [len(side) - len(paired) for side in (package, rebuild)]
    columns = {
        "the package" : [name for name in shipped.columns if name not in shared],
        "a rebuild"   : [name for name in rebuilt.columns if name not in shared]
    }

    return [
        *(
            [
                f"{len(paired):,} rows moved, "
                + " and ".join(
                    f"{name} by up to {change:.3g}"
                    for name, change in changes.items()
                    if change
                )
            ]
            if any(changes.values())
            else []
        ),
        *(
            [f"{alone[0]:,} rows only in the package, {alone[1]:,} only in a rebuild"]
            if any(alone)
            else []
        ),
        *(
            f"columns only in {side}: {', '.join(names)}"
            for side, names in columns.items()
            if names
        )
    ]


def pairs(keys: Sequence[str], left: DataFrame, right: DataFrame) -> DataFrame:
    """
    Pairs each row with at most one row under the same key.
    """
    return left.join(
        right,
        coalesce    = False,
        nulls_equal = True,
        on          = keys,
        suffix      = "_rebuilt",
        validate    = "1:1"
    )


def same_rows(frame: DataFrame, other: DataFrame) -> bool:
    """
    Reads whether `frame` and `other` hold the same columns and the same
    rows, each as many times, in any row or column order, by counting each
    distinct row of either and separating out the counts the other does not
    hold, which hashes every row once rather than sorting either frame.
    """
    return (
        set(frame.columns) == set(other.columns)
        and len(frame)     == len(other)
        and unmatched(
            *(rows.group_by(frame.columns).len("copies") for rows in (frame, other))
        ).is_empty()
    )


def unmatched(frame: DataFrame, other: DataFrame) -> DataFrame:
    """
    Separates out the rows of `frame` that `other` does not hold across the
    columns the two share, reading two empty values as matching.
    """
    return frame.join(
        other,
        how         = "anti",
        nulls_equal = True,
        on          = [name for name in frame.columns if name in other.columns]
    )
