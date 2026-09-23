"""
Checks the table a pipeline step returns against the pandera schema that
step declares, which every step under `tidemark.gauges.steps` carries.

Hamilton reads only whether the check passed and discards the table the
check hands back, so the frame a later step reads is the one its own step
built and no column is coerced on the way through.
"""

from collections.abc             import Callable
from dataclasses                 import dataclass
from hamilton.function_modifiers import check_output
from pandera.polars              import DataFrameModel, DataFrameSchema
from polars import DataFrame
from typing import Any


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


def checking(model: type[DataFrameModel]) -> Callable:
    """
    Builds the decorator that checks a step's table against `model`.

    Returns:
        The Hamilton decorator a step carries, holding the schema `model`
        declares.
    """
    return check_output(importance="fail", schema=Unflagged(model.to_schema()))
