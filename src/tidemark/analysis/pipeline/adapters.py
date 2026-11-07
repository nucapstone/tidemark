"""
Holds `ParquetReader` and `ParquetWriter`, the Parquet reader and
writer Hamilton keeps a polars frame through under the adapter name
`polars_parquet`, which `tidemark.analysis.pipeline.graph` registers as it
loads Hamilton's polars extension.
"""

from hamilton.plugins.polars_post_1_0_0_extensions import PolarsParquetReader, PolarsParquetWriter
from typing import Any


class ParquetReader(PolarsParquetReader):
    """
    The Parquet reader Hamilton's polars plugin ships, passing
    `read_parquet` each of its arguments under the name polars 2.0 takes.

    The plugin in apache-hamilton 1.90.0 passes `rechunk` and
    `row_count_offset` on every read, and `row_count_name` wherever a step
    sets one, three arguments polars 2.0 removed, so its own reader raises
    on every read. This reader leaves `rechunk` out and passes the other two
    as `row_index_name` and `row_index_offset`, the names polars 2.0 gives
    them.

    Hamilton's cache reads a result a step keeps under `@cache(format=...)`
    through the first reader registered under that name, whereas `save_to`,
    `load_from`, `to`, and `from_` take the last, and the plugin registers
    its own reader under `parquet` first, so this reader and `ParquetWriter`
    take a name of their own.
    """

    def _get_loading_kwargs(self) -> dict[str, Any]:
        """
        Gathers the arguments the plugin's reader passes `read_parquet`,
        each under its polars 2.0 name, with `rechunk` left out.
        """
        return {
            name.replace("row_count", "row_index"): value
            for name, value in super()._get_loading_kwargs().items()
            if name != "rechunk"
        }

    @classmethod
    def name(cls) -> str:
        """
        Names the adapter a step keeps a polars frame through.
        """
        return "polars_parquet"


class ParquetWriter(PolarsParquetWriter):
    """
    The Parquet writer Hamilton's polars plugin ships, under the name
    `ParquetReader` takes, since Hamilton's cache keeps a result only
    through a writer and a reader registered under one name.
    """

    @classmethod
    def name(cls) -> str:
        """
        Names the adapter a step keeps a polars frame through, the one
        `ParquetReader` reads it back by.
        """
        return ParquetReader.name()
