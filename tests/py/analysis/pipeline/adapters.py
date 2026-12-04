"""
Pins the Parquet reader and writer Hamilton keeps a polars frame through,
covering a column of every kind polars declares, bare or held in another,
reading back as it was written, the row index arguments reaching polars
under the names polars 2.0 takes, and Hamilton's reader gathering its
arguments through the private method `ParquetReader` overrides.
"""

from common.columns import holdings, kinds
from pathlib        import Path
from polars         import DataFrame, Expr, Series, read_parquet
from polars.testing import assert_frame_equal
from pytest         import MonkeyPatch, fixture, mark, param

from tidemark.analysis.pipeline.adapters import ParquetReader, ParquetWriter


@fixture
def stations(tmp_path: Path) -> Path:
    """
    Writes a table of two stations as Parquet, the file a case reads back.
    """
    kept = tmp_path / "stations.parquet"
    DataFrame({"station": ["8418150", "8413320"]}).write_parquet(kept)

    return kept


@mark.parametrize("holding", holdings())
@mark.parametrize("column", kinds())
def test_a_column_the_writer_keeps_reads_back_as_it_was_kept(
    column   : Series,
    holding  : Expr,
    tmp_path : Path
):
    """
    Asserts that a column `ParquetWriter` writes, of each kind polars
    declares, bare or held in a list, an array, a map, or a struct, and
    with a gap in its first row, reads back through `ParquetReader` with
    the same name, kind, and values, through the arguments the reader passes
    `read_parquet` when a step sets none.
    """
    kept  = tmp_path / "kept.parquet"
    frame = column.to_frame().select(holding)
    ParquetWriter(file=kept).save_data(frame)
    loaded, _ = ParquetReader(file=kept).load_data(DataFrame)

    assert_frame_equal(loaded, frame)


@mark.parametrize(
    "arguments, offset",
    [
        param({"row_count_name": "row"}, 0, id="a row index"),
        param(
            {"row_count_name": "row", "row_count_offset": 214},
            214,
            id = "a row index from an offset"
        )
    ]
)
def test_the_reader_numbers_each_row_under_the_name_and_from_the_offset_given(
    arguments : dict[str, object],
    offset    : int,
    stations  : Path
):
    """
    Asserts that the row index name and offset Hamilton's reader takes reach
    polars as `row_index_name` and `row_index_offset`, numbering each row
    read under that name from that offset.
    """
    loaded, _ = ParquetReader(file=stations, **arguments).load_data(DataFrame)

    assert_frame_equal(loaded, read_parquet(stations).with_row_index("row", offset))


def test_the_plugin_s_reader_reads_its_arguments_through_the_method_overridden(
    monkeypatch : MonkeyPatch,
    stations    : Path
):
    """
    Asserts that Hamilton's reader passes `read_parquet` whatever
    `_get_loading_kwargs` gathers, the private method `ParquetReader`
    overrides.
    """
    monkeypatch.setattr(ParquetReader, "_get_loading_kwargs", lambda _: {"n_rows": 1})
    loaded, _ = ParquetReader(file=stations).load_data(DataFrame)

    assert loaded.height == 1
