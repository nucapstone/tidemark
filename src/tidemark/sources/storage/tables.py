"""
Holds `Tables`, the record of the tables a subpackage ships as Parquet
files in its `tables` folder, which a subcommand computes again through the
analysis graph and compares with the files the package carries.
"""

from collections.abc     import Mapping
from importlib.resources import files
from pathlib             import Path
from polars              import DataFrame, col, read_parquet
from pydantic            import BaseModel
from typing              import Self, get_args

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Item, Sheet
from tidemark.sources.gauges.frames   import TableSchema
from tidemark.sources.storage.atomic  import publication, published


class Tables(BaseModel, extra="forbid"):
    """
    The tables a subpackage ships, one field under the name of each step
    that computes a table, each annotated with the frame of the schema that
    checks it, so constructing one validates every table.
    """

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
                *(f"  {each}" for each in moved(rebuilt=theirs, shipped=mine))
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


def moved(*, rebuilt: DataFrame, shipped: DataFrame) -> list[str]:
    """
    Names what differs between the rows of `shipped` and of `rebuilt` that
    the other does not hold, as `unmatched` separates them out. Two such
    rows pair up where every column the two share outside the floating-point
    ones reads alike, and each floating-point column is named beside the
    largest absolute change across the pairs. A row pairing with none is
    counted on its side, and a column one side alone holds is named.

    Returns:
        A line for the columns that moved, one for the rows that paired with
        none, and one for each side's own columns, each where it has any.
    """
    shared  = [name for name in shipped.columns if name in rebuilt.columns]
    floats  = [name for name in shared if shipped.schema[name].is_float()]
    keys    = [name for name in shared if name not in floats]
    package = unmatched(shipped.select(shared), rebuilt.select(shared))
    rebuild = unmatched(rebuilt.select(shared), shipped.select(shared))
    paired  = package.join(
        rebuild,
        how         = "inner",
        nulls_equal = True,
        on          = keys,
        suffix      = "_rebuilt"
    ) if keys else package.clear()
    changes = paired.select(
        (col(name) - col(f"{name}_rebuilt")).abs().max() for name in floats
    ).row(0, named=True) if floats and not paired.is_empty() else {}
    alone = [
        len(side) - len(side.join(other, how="semi", nulls_equal=True, on=keys))
        if keys else len(side)
        for side, other in ((package, rebuild), (rebuild, package))
    ]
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
