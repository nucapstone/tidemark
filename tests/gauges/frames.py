"""
Pins the station table's schema, covering the values each column accepts,
the ones it refuses, and the columns it fills or leaves as text.
"""

from collections.abc  import Callable
from pandas.api.types import is_string_dtype
from pandera.errors   import SchemaErrors
from pydantic         import ValidationError
from pytest           import mark, raises

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import StationSchema


@mark.parametrize(
    "column, value",
    [
        ("anchor",    "no"),
        ("coops_id",  "84X8150"),
        ("latitude",  12.0),
        ("longitude", 12.0),
        ("sensor",    "laser"),
        ("source",    "noaa-coops"),
        ("vendor",    "acme")
    ]
)
def test_the_schema_refuses_a_value_its_column_does_not_accept(
    column : str,
    value  : object
):
    """
    Asserts that each column refuses a value outside the set it accepts, so
    a service that starts reporting something new fails the rebuild rather
    than writing the new value into the table unread.
    """
    with raises(ValidationError):
        Catalog(stations=Catalog.shipped().stations.assign(**{column: value}))


def test_every_column_the_schema_declares_carries_a_description():
    """
    Asserts that each column says what it holds, so the schema is the one
    place a reader learns the table without opening the site's data page.
    """
    schema = StationSchema.to_schema()

    assert all(column.description for column in schema.columns.values())
    assert schema.index.description


def test_the_schema_fills_a_supplied_column_the_table_lost():
    """
    Asserts that a column no service publishes comes back empty rather than
    absent when the file no longer carries it, so every later stage reads
    the same columns whatever the file holds.
    """
    stations = Catalog.shipped().stations.drop(columns=["survey_geoid"])

    assert Catalog(stations=stations).stations.survey_geoid.isna().all()


def test_the_schema_holds_an_empty_survey_column_as_text():
    """
    Asserts that a survey column every gauge leaves empty still reads as
    text, since `read_csv` infers an all-empty column as a float and the
    first date the stakeholder supplies would otherwise change its type.
    """
    stations = Catalog.shipped().stations

    assert is_string_dtype(stations.survey_date)
    assert is_string_dtype(stations.survey_method)


@mark.parametrize(
    "stray",
    [
        lambda stations: stations.assign(sensor_navd88=1.0),
        lambda stations: stations.assign(latitude="not a number")
    ],
    ids = ["unnamed-column", "uncoercible-value"]
)
def test_the_schema_raises_what_it_cannot_coerce_or_name(stray: Callable):
    """
    Asserts that a column the schema never declared and a value it cannot
    coerce both fail, so a mistyped key in a service record and a service
    that starts reporting text where a number belongs each raise rather than
    being dropped or read unnoticed.

    Both reach a caller as pandera's own `SchemaErrors`, whereas a missing
    column, a repeated station, and a value outside a declared range or set
    each arrive as the `ValidationError` every other failure carries, so a
    caller catching one catches only part.
    """
    with raises(SchemaErrors):
        Catalog(stations=stray(Catalog.shipped().stations))


def test_the_schema_refuses_a_noaa_row_missing_its_station_id():
    """
    Asserts that a row the CO-OPS metadata API supplied fails without the
    station id NOAA operates it under, since that id is how the record is
    fetched again.
    """
    with raises(ValidationError):
        Catalog(stations=Catalog.shipped().stations.assign(coops_id=None))


def test_the_schema_refuses_a_station_that_appears_twice():
    """
    Asserts that a repeated station id fails, since every later stage reads
    a gauge by that key and two rows under one key would read as one.
    """
    stations = Catalog.shipped().stations

    with raises(ValidationError):
        Catalog(
            stations = stations.rename(
                index = {stations.index[1]: stations.index[0]}
            )
        )


def test_the_schema_refuses_a_transposed_position():
    """
    Asserts that a longitude read into the latitude column fails, which is
    what bounding the position to Maine's extent catches rather than any
    claim that a gauge sits where the services place it.
    """
    stations = Catalog.shipped().stations

    with raises(ValidationError):
        Catalog(stations=stations.assign(latitude=stations.longitude))
