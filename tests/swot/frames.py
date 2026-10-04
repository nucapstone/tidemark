"""
Pins what the SWOT tables declare about their own columns, meaning where a
granule holds each one, which flag each quality band is read from, and the
half swath each cross-track distance falls in.
"""

from inspect        import getmembers, isclass
from pandera.errors import SchemaError
from pandera.polars import DataFrameModel
from polars         import DataFrame, lit
from pytest         import mark, raises

from tidemark.swot        import frames
from tidemark.swot.frames import CrossingSchema, CycleSchema, Half, Held, Orbit, PartSchema, PassSchema, SampleSchema
from tidemark.swot.frames import TrackSchema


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


@mark.parametrize(
    ("cycle_number", "nominal"),
    [(1, True), (399, True), (400, False), (578, False)]
)
def test_a_pass_from_cycle_400_on_falls_outside_the_21_day_orbit(
    cycle_number : int,
    nominal      : bool
):
    """
    Asserts that a pass counts toward the 21-day orbit up to cycle 399 and
    no further, since cycles 400 to 578 belong to the 1-day orbit SWOT flew
    first, both in a table and for a single pass.
    """
    assert DataFrame({"cycle_number": [cycle_number]}).select(
        PassSchema.nominal()
    ).item() == nominal
    assert (Orbit.flown(cycle_number) is Orbit.NOMINAL) == nominal


@mark.parametrize(
    ("cycle_number", "half", "covering"),
    [(1, "left", True), (1, None, False), (480, "right", False)]
)
def test_a_crossing_covers_its_gauge_from_a_half_swath_of_the_21_day_orbit(
    covering     : bool,
    cycle_number : int,
    half         : str | None
):
    """
    Asserts that a crossing covers its gauge where the 21-day orbit's swath
    holds the gauge in a half swath, and neither where the gauge sits in the
    gap nor where the crossing belongs to the 1-day orbit.
    """
    assert DataFrame(
        {"cycle_number": [cycle_number], "half_swath": [half]}
    ).select(CrossingSchema.covering()).item() == covering


@mark.parametrize(
    ("pass_number", "offset"),
    [(1, 0.0), (2, 3_000.0), (585, 1_752_000.0)]
)
def test_a_pass_began_its_share_of_the_cycle_after_the_cycle_did(
    offset      : float,
    pass_number : int
):
    """
    Asserts that a pass places the start of its cycle one 584th of the
    repeat period earlier for each pass flown before it, so the first pass
    began as its cycle did.
    """
    assert DataFrame({"pass_number": [pass_number]}).select(
        PassSchema.opening(lit(1_752_000.0 + offset), lit(1_752_000.0))
    ).item() == 1_752_000.0


@mark.parametrize(
    ("distance", "half"),
    [
        (-60_000.0, Half.LEFT),
        (-35_000.0, Half.LEFT),
        (-10_000.0, Half.LEFT),
        (-9_999.0, None),
        (0.0, None),
        (9_999.0, None),
        (10_000.0, Half.RIGHT),
        (35_000.0, Half.RIGHT),
        (60_000.0, Half.RIGHT),
        (60_001.0, None)
    ]
)
def test_a_distance_falls_in_the_half_swath_from_10_to_60_km_on_its_side(
    distance : float,
    half     : Half | None
):
    """
    Asserts that a cross-track distance from 10 to 60 km falls in the half
    swath on its side of the nadir track, both edges included, and one
    nearer the track or further from it falls in none.
    """
    assert DataFrame({"x": [distance]}).select(Half.of("x")).item() == half


@mark.parametrize("schema", [SampleSchema, TrackSchema])
@mark.parametrize("kind", list(Held))
def test_the_columns_of_each_kind_come_back_sorted(
    kind   : Held,
    schema : type[PartSchema]
):
    """
    Asserts that each kind's columns come back in sorted order, so a read
    selects the variables of a part in the same order on every run.
    """
    held = schema.held(kind)

    assert held == sorted(held)


def test_a_table_missing_a_declared_column_fails_its_schema():
    """
    Asserts that a table missing a column its schema declares fails the
    schema, naming the column, rather than escaping as the error polars
    raises for a column it cannot find, which a schema that coerces would
    let through.
    """
    with raises(SchemaError, match="start"):
        CycleSchema.validate(DataFrame({"cycle_number": [1]}))


@mark.parametrize(
    "schema",
    [
        schema
        for _, schema in getmembers(frames, isclass)
        if issubclass(schema, frames.TableSchema)
    ]
)
def test_every_column_carries_a_description(schema: type[DataFrameModel]):
    """
    Asserts that no column leaves its description empty, since each table is
    read through them.
    """
    assert all(column.description for column in schema.to_schema().columns.values())


@mark.parametrize(
    ("schema", "bands"),
    [(SampleSchema, SampleSchema.bands()), (TrackSchema, {})]
)
def test_every_column_names_where_a_granule_holds_it(
    bands  : dict[str, str],
    schema : type[PartSchema]
):
    """
    Asserts that each column is read from a variable, a coordinate, or an
    attribute, or holds the band of a flag, and never more than one.
    """
    sources = [*(name for kind in Held for name in schema.held(kind)), *bands]

    assert sorted(sources) == sorted(schema.columns())


@mark.parametrize(
    ("half", "edges"),
    [(Half.LEFT, (-10_000, -60_000)), (Half.RIGHT, (10_000, 60_000))]
)
def test_a_half_swath_spans_10_to_60_km_on_the_side_its_sign_names(
    edges : tuple[int, int],
    half  : Half
):
    """
    Asserts that each half swath runs from 10 to 60 km off the nadir track,
    negative on the left as JPL D-56407 counts a cross-track distance.
    """
    assert half.edges == edges
