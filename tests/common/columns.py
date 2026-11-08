"""
Holds `kinds`, which builds one column for each kind of column polars
declares, and `holdings`, which selects such a column bare or inside each
kind holding another, so a test reading or writing a table draws its cases
from the kinds polars declares.
"""

from common.classes import descendants
from datetime       import date, datetime, time, timedelta
from decimal        import Decimal
from polars         import Array, DataType, Enum, Extension, List, Map, Object, Series, Struct, Unknown, col
from polars         import concat_list, lit, struct
from pytest         import ParameterSet, param
from types          import NoneType


def holdings() -> list[ParameterSet]:
    """
    Selects a column named `column` in each way a table holds one, bare or
    inside a list, an array, a map, or a struct, each case named for the way
    it is held.
    """
    return [
        param(col("column"),                                     id="bare"),
        param(concat_list("column", "column"),                   id="in a list"),
        param(concat_list("column", "column").list.to_array(2), id="in an array"),
        param(struct("column"),                                  id="in a struct"),
        param(
            struct(struct("column")),
            id = "in a struct in a struct"
        ),
        param(
            concat_list(struct("column"), struct("column")),
            id = "in a list of structs"
        ),
        param(
            struct(concat_list("column", "column")),
            id = "in a list in a struct"
        ),
        param(
            (
                concat_list(struct(key=lit("left"), value="column"))
                .list.to_map()
                .alias("column")
            ),
            id = "in a map"
        )
    ]


def kinds() -> list[ParameterSet]:
    """
    Builds a column named `column` holding a gap and then a value, for each
    kind of column polars declares a class for that no other class extends,
    each built bare, beside an `Enum` holding that value, each case named
    for its class.

    Left out are `Object`, which Parquet holds no column of, `Unknown`,
    which stands for a kind polars has yet to infer, `Extension`, the base
    of a kind another library registers, and `Array`, `List`, `Map`, and
    `Struct`, which `holdings` holds a column in.
    """
    values = {
        NoneType  : None,
        bool      : True,
        date      : date(2025, 3, 4),
        datetime  : datetime(2025, 3, 4, 1, 14),
        Decimal   : Decimal(214),
        bytes     : b"\xff",
        float     : 0.5,
        int       : 1,
        str       : "left",
        time      : time(1, 14),
        timedelta : timedelta(minutes=52)
    }

    return [
        param(
            Series("column", [None, values[kind.to_python()]], dtype=kind),
            id = type(kind).__name__
        )
        for kind in (
            Enum([values[str]]),
            *(
                kind()
                for kind in descendants(DataType)
                if not kind.__subclasses__()
                and kind not in {
                    Array, Enum, Extension, List, Map, Object, Struct, Unknown
                }
            )
        )
    ]
