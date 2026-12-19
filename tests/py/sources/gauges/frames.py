"""
Pins the station table's schema and the series schema, covering the values
each column accepts, the ones it refuses, and the columns each fills
or leaves as text, beside the QARTOD codes a flag column holds and the
description every column of every table the package declares carries.
"""

from collections.abc  import Callable
from common.services  import erddap_readings
from datetime         import UTC, datetime
from inspect          import getmembers, isclass
from pandera.errors   import SchemaError
from pandera.polars   import Column
from polars           import DataFrame, Datetime, Float64, String, lit
from polars.selectors import contains
from pydantic         import ValidationError
from pytest           import mark, param, raises

from tidemark.analysis.geodesy.datums import Datum
from tidemark.sources.gauges          import frames
from tidemark.sources.gauges.catalog  import Catalog
from tidemark.sources.gauges.frames   import QartodFlag, SeriesSchema, TableSchema
from tidemark.sources.swot            import frames as swot_frames


def readings(**columns: list[object]) -> DataFrame:
    """
    Builds two readings of the Bath gauge six minutes apart, carrying the
    station a series names them under, with `columns` adding or replacing
    a column.
    """
    return erddap_readings(
        [0.259, 0.204],
        [0, 6],
        station = ["Hohonu_tide_Bath_ME"] * 2,
        **columns
    )


@mark.parametrize(
    ("described", "row"),
    [
        param(
            "The cycles table, one row for each cycle of the orbit, from the first.",
            "cycle of the orbit",
            id = "for-each"
        ),
        param("The table, one row per gauge, keyed by its station.", "gauge", id="per"),
        param(
            "The samples, one row per sample on its\n    2 km grid, holding it.",
            "sample on its 2 km grid",
            id = "wrapped"
        ),
        param("The means, one row per month.", "month", id="closed-by-a-period")
    ]
)
def test_a_table_reads_what_one_row_is_from_its_docstring(described: str, row: str):
    """
    Asserts that a schema reads what one row of its table is as the words
    after `one row per` or `one row for each` up to the next comma or
    period, across the lines the docstring wraps.
    """
    assert type("Described", (TableSchema,), {"__doc__": described}).row() == row


@mark.parametrize(
    "code, meaning, manual, says, grading",
    [
        param(
            1,
            "Good",
            "Pass",
            "Data have passed critical real-time quality control tests and are deemed "
            "adequate for use as preliminary data.",
            "graded",
            id = "pass"
        ),
        param(
            2,
            "Unknown",
            "Not evaluated",
            "Data have not been QC-tested, or the information on quality is not "
            "available.",
            "ungraded",
            id = "not-evaluated"
        ),
        param(
            3,
            "Suspect",
            "Suspect or Of High Interest",
            "Data are considered to be either suspect or of high interest to data "
            "providers and users. They are flagged suspect to draw further attention "
            "to them by operators.",
            "graded",
            id = "suspect"
        ),
        param(
            4,
            "Fail",
            "Fail",
            "Data are considered to have failed one or more critical real-time QC "
            "checks. If they are disseminated at all, it should be readily apparent "
            "that they are not of acceptable quality.",
            "graded",
            id = "fail"
        ),
        param(
            9,
            "Missing",
            "Missing data",
            "Data are missing; used as a placeholder.",
            "missing",
            id = "missing"
        )
    ]
)
def test_each_qartod_code_carries_the_manual_s_name_beside_the_server_s(
    code    : int,
    grading : str,
    manual  : str,
    meaning : str,
    says    : str
):
    """
    Asserts that the member numbered `code` takes the word the NERACOOS
    ERDDAP names it by beside the name and the definition the manual's Table
    2 gives it, and says whether a test graded the reading, no test did, or
    there is no reading.
    """
    flag = QartodFlag(code)

    assert (flag.meaning, flag.manual, flag.says, flag.grading) == (
        meaning, manual, says, grading
    )


def test_a_series_carries_a_reading_the_server_left_empty():
    """
    Asserts that an elevation the server left empty passes the schema beside
    the flag marking it missing.
    """
    series = SeriesSchema.validate(
        readings(navd88_meters=[0.259, None], qartod_qc_rollup=[1, QartodFlag.MISSING])
    )

    assert series["navd88_meters"].is_null().to_list() == [False, True]


def test_a_series_fills_each_flag_column_its_dataset_never_published():
    """
    Asserts that a series read from a dataset publishing no QARTOD column,
    as the USGS gauges and the Scarborough gauge do, carries every flag
    column empty, so every series reads the same columns.
    """
    flags = SeriesSchema.validate(readings()).select(contains("qartod"))

    assert flags.null_count().row(0) == (2,) * 5


def test_a_series_holds_each_instant_to_the_microsecond_in_utc():
    """
    Asserts that the millisecond instants the ERDDAP writes come back as the
    microsecond UTC instants every time column in the package holds.
    """
    assert SeriesSchema.validate(readings()).schema["time"] == Datetime("us", "UTC")


@mark.parametrize(
    "stray",
    [
        param({"qartod_qc_rollup": [1, 5]}, id="unknown-flag"),
        param({"coops_flat_tolerance": [0, 2]}, id="unknown-noaa-flag"),
        param({"coops_outliers_or_inferred": [0, -1]}, id="negative-noaa-count"),
        param({"navd88_feet": [0.85, 0.67]}, id="undeclared-column")
    ]
)
def test_a_series_refuses_a_code_or_a_column_it_does_not_declare(
    stray: dict[str, list[object]]
):
    """
    Asserts that a flag code outside the ones QARTOD or NOAA sets, a
    negative count of outlying samples, and a column the schema never
    declared each fail, so a server that starts writing any of them raises
    rather than handing a later step a value it cannot read.
    """
    with raises(SchemaError):
        SeriesSchema.validate(readings(**stray))


def test_a_series_leads_on_the_station_the_instant_and_each_elevation():
    """
    Asserts that a series' columns open on the station, the instant, the
    elevation above NAVD 88, the one above mean lower low water, and the one
    above the station datum, ahead of every flag and the rest.
    """
    assert SeriesSchema.columns()[:5] == [
        "station", "time", "navd88_meters", "mllw_meters", "stnd_meters"
    ]


def test_each_elevation_column_names_the_datum_it_sits_on():
    """
    Asserts that the metadata of each elevation column names the datum its
    heights sit above, which is how a NOAA station's series finds the column
    its heights on the catalog's datum land in.
    """
    assert SeriesSchema.elevations() == {
        Datum.MLLW : "mllw_meters",
        Datum.NAVD : "navd88_meters",
        Datum.STND : "stnd_meters"
    }


def test_no_distance_keeps_a_multi_day_top_plateau_over_a_lower_mode():
    """
    Asserts that `no_distance` keeps the highest level shared across more
    than one day even when a lower water level occurs more often, leaving
    gauges whose top plateau already appears across days unchanged.
    """
    frame = DataFrame(
        {
            "navd88_meters" : [1.0, 1.0, 1.0, 5.157, 1.0, 1.0, 1.0, 5.157],
            "time"          : [
                datetime(2026, 1, day, hour, tzinfo=UTC)
                for day in (1, 2)
                for hour in range(4)
            ]
        }
    )

    assert (
        frame.select(SeriesSchema.no_distance())
             .to_series()
             .to_list()
    ) == [
        False, False, False, True, False, False, False, True
    ]


@mark.parametrize(
    ("levels", "days"),
    [
        param(
            [0.5, 1.2, 1.8, 0.7, 1.4, 2.1, 3.2],
            [1, 1, 1, 2, 2, 2, 3],
            id = "single-day-peak"
        ),
        param(
            [0.1, 1.01, 0.1, 1.02, 0.1, 1.03, 0.1, 1.04, 1.5],
            [1, 1, 2, 2, 3, 3, 4, 4, 5],
            id = "dry-bed-floor"
        ),
        param(
            [0.5, 2.0, 2.0, 2.5, 0.5, 2.0, 2.0, 2.5, 3.5],
            [1, 1, 1, 1, 2, 2, 2, 2, 3],
            id = "higher-multi-day-level"
        ),
        param(
            [None, None, None],
            [1, 2, 3],
            id = "all-null"
        )
    ]
)
def test_no_distance_leaves_non_plateau_series_unmatched(
    days   : list[int],
    levels : list[float | None]
):
    """
    Asserts that `no_distance` matches nothing on a single-day peak over
    repeating tides, a dry-bed floor sitting below the water levels, a mode
    below another multi-day level, or an all-null series.
    """
    frame = DataFrame(
        {
            "navd88_meters" : levels,
            "time"          : [
                datetime(2026, 1, day, index, tzinfo=UTC)
                for index, day in enumerate(days)
            ]
        },
        schema_overrides = {"navd88_meters": Float64}
    )

    assert not (
        frame.select(SeriesSchema.no_distance())
             .to_series()
             .any()
    )


def test_no_distance_recovers_a_plateau_beneath_a_one_day_outlier():
    """
    Asserts that `no_distance` recovers a multi-day sensor plateau at 3.658
    m when a single day holds higher outlier readings at 3.856 m, matching
    the plateau readings and leaving both the water levels and the outliers
    unmatched.
    """
    frame = DataFrame(
        {
            "navd88_meters" : [
                0.8, 1.4, 3.658, 3.658, 0.9, 1.6,
                3.658, 3.658, 1.0, 3.658, 3.856, 3.856
            ],
            "time"          : [
                datetime(2026, 10, day, hour, tzinfo=UTC)
                for day in (26, 27, 28)
                for hour in range(4)
            ]
        }
    )

    assert (
        frame.select(SeriesSchema.no_distance())
             .to_series()
             .to_list()
    ) == [
        False, False, True, True, False, False,
        True, True, False, True, False, False
    ]


@mark.parametrize(
    "column, value",
    [
        ("anchor",    "no"),
        ("coops_id",  "84X8150"),
        ("datum",     "NAVD88"),
        ("latitude",  12.0),
        ("longitude", 12.0),
        ("sensor",    "laser"),
        ("source",    "noaa-coops"),
        ("vendor",    "acme")
    ]
)
def test_the_schema_refuses_a_value_its_column_does_not_accept(
    catalog : Catalog,
    column  : str,
    value   : object
):
    """
    Asserts that each column refuses a value outside the set it accepts, so
    a service that starts reporting something new fails the rebuild rather
    than writing the new value into the table unread.
    """
    with raises(ValidationError, match=f"'{column}'"):
        Catalog(stations=catalog.stations.with_columns(lit(value).alias(column)))


@mark.parametrize(
    "column",
    [
        param(column, id=f"{schema.__name__}.{name}")
        for module in (frames, swot_frames)
        for _, schema in getmembers(module, isclass)
        if issubclass(schema, TableSchema) and schema.__module__ == module.__name__
        for name, column in schema.to_schema().columns.items()
    ]
)
def test_every_column_of_every_table_carries_a_description(column: Column):
    """
    Asserts that each column of each table the package declares says what it
    holds, so the schema is the one place a reader learns the table without
    opening the site's data page.
    """
    assert column.description


def test_the_schema_fills_a_supplied_column_the_table_lost(catalog: Catalog):
    """
    Asserts that a column no service publishes comes back empty rather than
    absent when the file no longer carries it, so every later step reads the
    same columns whatever the file holds.
    """
    stations = catalog.stations.drop("survey_geoid")

    assert Catalog(stations=stations).stations["survey_geoid"].null_count() == len(
        stations
    )


def test_the_schema_holds_an_empty_survey_column_as_text(catalog: Catalog):
    """
    Asserts that a survey column every gauge leaves empty still reads as
    text, since `read_csv` infers an all-empty column as a float and the
    first date the stakeholder supplies would otherwise change its type.
    """
    stations = catalog.stations

    assert stations["survey_date"].dtype == String
    assert stations["survey_method"].dtype == String


@mark.parametrize(
    "stray",
    [
        param(
            lambda stations: stations.with_columns(lit(1.0).alias("sensor_navd88")),
            id = "unnamed-column"
        ),
        param(
            lambda stations: stations.with_columns(lit("nope").alias("latitude")),
            id = "uncoercible-value"
        )
    ]
)
def test_the_schema_raises_what_it_cannot_coerce_or_name(
    catalog : Catalog,
    stray   : Callable
):
    """
    Asserts that a column the schema never declared and a value it cannot
    coerce both fail, so a mistyped key in a service record and a service
    that starts reporting text where a number belongs each raise rather than
    being dropped or read unnoticed.

    Both reach a caller as the `ValidationError` every other failure
    carries, so one `except` covers the whole schema.
    """
    with raises(ValidationError):
        Catalog(stations=stray(catalog.stations))


def test_the_schema_refuses_a_noaa_row_missing_its_station_id(catalog: Catalog):
    """
    Asserts that a row the CO-OPS metadata API supplied fails without the
    station id NOAA operates it under, since that id is how the station's
    metadata is fetched again.
    """
    with raises(ValidationError):
        Catalog(
            stations = catalog.stations.with_columns(
                lit(None, dtype=String).alias("coops_id")
            )
        )


def test_the_schema_refuses_a_station_that_appears_twice(catalog: Catalog):
    """
    Asserts that a repeated station id fails, since every later step reads a
    gauge by that key and two rows under one key would read as one.
    """
    stations = catalog.stations

    with raises(ValidationError):
        Catalog(stations=stations.head(1).vstack(stations))
