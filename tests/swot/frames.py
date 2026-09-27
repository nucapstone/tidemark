"""
Pins what the samples table declares about its own columns, meaning where a
granule holds each one and which flag each quality band is read from.
"""

from pytest import mark

from tidemark.swot.frames import Held, SampleSchema


@mark.parametrize(("band", "flag"), SampleSchema.bands().items())
def test_each_band_reads_a_quality_flag_the_table_keeps_as_its_integer(
    band : str,
    flag : str
):
    """
    Asserts that the band names a `_qual` variable the table also keeps, and
    takes that flag's name with `_qual` spelled out as `_quality`.
    """
    assert flag in SampleSchema.held(Held.VARIABLE)
    assert band == flag.replace("_qual", "_quality")


@mark.parametrize("kind", list(Held))
def test_the_columns_of_each_kind_come_back_sorted(kind: Held):
    """
    Asserts that each kind's columns come back in sorted order, so a read
    selects the variables of a part in the same order on every run.
    """
    held = SampleSchema.held(kind)

    assert held == sorted(held)


def test_every_column_carries_a_description():
    """
    Asserts that no column leaves its description empty, since the table is
    read through them.
    """
    assert all(
        column.description for column in SampleSchema.to_schema().columns.values()
    )


def test_every_column_names_where_a_granule_holds_it():
    """
    Asserts that each column is read from a variable, a coordinate, or an
    attribute, or holds the band of a flag, and never more than one.
    """
    sources = [
        *(name for kind in Held for name in SampleSchema.held(kind)),
        *SampleSchema.bands()
    ]

    assert sorted(sources) == sorted(SampleSchema.columns())
