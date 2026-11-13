"""
Holds `Tables`, the record of the tables a subpackage ships as Parquet
files in its `tables` folder, which a subcommand computes again through the
analysis graph and compares with the files the package carries.
"""

from collections.abc     import Mapping
from importlib.resources import files
from pathlib             import Path
from polars              import DataFrame, read_parquet
from pydantic            import BaseModel
from typing              import Self, get_args

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Item, Sheet
from tidemark.sources.gauges.frames   import TableSchema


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
            graph     : The graph computing the tables.
            overrides : A result under the name of each step it stands in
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
            One line for each table the two read differently, naming how
            many rows each holds and how many of them the two share, and an
            empty list where the two agree.
        """
        return [
            f"{table} holds {len(mine)} rows in the package and {len(theirs)} in a "
            f"rebuild, the two sharing {len(mine) - len(unmatched(mine, theirs))}"
            for table, mine, theirs in (
                (table, getattr(self, table), getattr(live, table))
                for table in type(self).model_fields
            )
            if not same_rows(mine, theirs)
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
        for table in type(self).model_fields:
            getattr(self, table).write_parquet(self.destination(table))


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
    Separates out the rows of `frame` that `other` does not hold, reading
    two empty values as matching.
    """
    return frame.join(other, how="anti", nulls_equal=True, on=frame.columns)
