"""
Describes the station table the package ships as `stations.parquet` and the
water level series each gauge publishes, so every read and write of either
table is checked against one declaration of its columns, the type each one
holds, and the values each one accepts. `Catalog` holds a station table this
schema validated, and `tidemark catalog` writes one, whereas `load_series`
returns a series.

`QartodFlag` names the codes the QARTOD tests write beside the water surface
elevation of each low-cost gauge that runs them, which every flag column of
a series accepts.
"""

from enum import IntEnum
from pandera.engines.polars_engine import DateTime
from pandera.polars                import DataFrameModel, Field, dataframe_check
from pandera.typing.polars         import DataFrame
from polars import Expr, LazyFrame, col
from typing import Any

# `LATITUDE` and `LONGITUDE` hold Maine's extent in decimal degrees, which
# brackets every gauge this catalog covers and which a swapped pair falls outside.
COOPS     = "coops"
KEY       = "station"
LATITUDE  = (43.0, 47.5)
LISTED    = {"source": "The ERDDAP and CO-OPS"}
LONGITUDE = (-71.1, -66.9)
NERACOOS  = "neracoos"
SUPPLIED  = {"source": "The previous table", "supplied": True}


class QartodFlag(IntEnum):
    """
    The flag each of the QARTOD quality tests sets beside a gauge's
    water surface elevation, one member per code, named and numbered as
    the `flag_meanings` and `flag_values` attributes the NERACOOS ERDDAP
    publishes on the QARTOD columns of the low-cost gauges.

    Those columns carry the results of the gross range, rate of change,
    spike, and flat line tests beside the aggregate flag the server names
    `qartod_qc_rollup`, and all five carry the same codes.
    """

    FAIL    = 4
    GOOD    = 1
    MISSING = 9
    SUSPECT = 3
    UNKNOWN = 2


def catalog_key() -> Any:
    """
    Declares the column naming the gauge a row is about by the key the
    station catalog files it under, which every table about one gauge
    carries.
    """
    return Field(description="The key the station catalog files the gauge under")


def flagged(test: str) -> Any:
    """
    Declares a column holding the code one QARTOD test set on each reading,
    which stays empty for a gauge whose dataset publishes no such column.

    Args:
        test: What the test checks, in the words its description opens on.
    """
    return optional(
        description = f"The QARTOD flag the {test} test set on the reading",
        isin        = list(QartodFlag)
    )


def keyed_columns(model: type[DataFrameModel], *leading: str) -> list[str]:
    """
    Lists the columns a table writes, the `station` key first wherever the
    table carries it, then the columns `leading` names, then the rest in the
    order the schema declares them.
    """
    declared = list(model.to_schema().columns)

    return list(
        dict.fromkeys(
            [*(name for name in (KEY, *leading) if name in declared), *declared]
        )
    )


def optional(**given: Any) -> Any:
    """
    Declares a column that stays empty until something fills it, coerced to
    its own type, with `given` naming the rest of what the column declares.
    """
    return Field(coerce=True, default=None, nullable=True, **given)


class SeriesSchema(DataFrameModel):
    """
    One gauge's water level series, one row per reading, with the water
    surface elevation and each QARTOD flag named as the NERACOOS ERDDAP
    names them on the gauge's own dataset.

    A flag column stays empty for a gauge whose dataset publishes no such
    column, which is every USGS gauge and the Hohonu gauge at Scarborough,
    so every series carries the same columns whatever its source. The
    elevation stays empty where the server wrote its fill value in place
    of a reading, and each flag stays as the code the test set, so a later
    stage decides which readings to keep.
    """

    navd88_meters: float = Field(
        description =
            "The water surface elevation the network publishes, in meters above "
            "NAVD 88",
        nullable = True
    )
    navd88_meters_qartod_flat_line_test      : int = flagged("flat line")
    navd88_meters_qartod_gross_range_test    : int = flagged("gross range")
    navd88_meters_qartod_rate_of_change_test : int = flagged("rate of change")
    navd88_meters_qartod_spike_test          : int = flagged("spike")
    qartod_qc_rollup: int = optional(
        description = (
            "The aggregate QARTOD flag, which summarizes the four tests' flags on "
            "the reading"
        ),
        isin = list(QartodFlag)
    )
    station : str      = catalog_key()
    time    : DateTime = Field(
        coerce       = True,
        description  = "The instant the reading was taken, in UTC",
        dtype_kwargs = {"time_unit": "us", "time_zone": "UTC"}
    )

    class Config:
        """
        Sets the options the schema applies to the series as a whole,
        filling a flag column the gauge's dataset never published so every
        series carries the same columns, and refusing a column the schema
        never declared.
        """

        add_missing_columns = True
        strict              = True

    @classmethod
    def columns(cls) -> list[str]:
        """
        Orders the columns a series carries, the `station` key and the
        instant leading the elevation and the flags read at that instant.

        Returns:
            Those columns, the elevation and the flags in the order the schema
            declares them.
        """
        return keyed_columns(cls, "time")


class StationSchema(DataFrameModel):
    """
    The station table, one field per column, keyed by each gauge's NERACOOS
    ERDDAP dataset id or its NOAA CO-OPS station id, which the `station`
    column holds.

    Every field names the service that fills it as `source` in its metadata,
    which the page documenting the table prints beside the column. A field
    no service publishes carries `supplied` there as well, and a rebuild
    reads each of those columns out of the table it is about to replace.
    Coercion sits on each column that needs it rather than on the schema, so
    a column of text in `anchor` raises instead of reading every non-empty
    cell as `True`.
    """

    anchor: bool = Field(
        description = (
            "Whether an agency has already established this gauge's vertical "
            "reference"
        ),
        metadata = {"source": "The operator"}
    )
    coops_id: str = optional(
        description =
            "The NOAA station id, which stays empty on a gauge NOAA does not operate",
        metadata    = {"source": "CO-OPS"},
        str_matches = r"^\d+$"
    )
    datum: str = optional(
        description = (
            "The vertical datum this gauge's water levels are measured from, meaning "
            "the surface that counts as zero height"
        ),
        metadata = {"source": "The ERDDAP"}
    )
    hohonu: str = optional(
        description = (
            "The Hohonu dashboard station the sensor type is read from, which stays "
            "empty where a gauge has none"
        ),
        metadata = SUPPLIED
    )
    latitude: float = Field(
        coerce      = True,
        description = "Where the gauge sits in degrees north, inside Maine's extent",
        ge          = LATITUDE[0],
        le          = LATITUDE[1],
        metadata    = LISTED
    )
    longitude: float = Field(
        coerce      = True,
        description = "Where the gauge sits in degrees east, inside Maine's extent",
        ge          = LONGITUDE[0],
        le          = LONGITUDE[1],
        metadata    = LISTED
    )
    name: str = Field(
        coerce      = True,
        description = "The place the gauge sits",
        metadata    = LISTED
    )
    operator: str = Field(
        coerce      = True,
        description = "Who runs the gauge",
        metadata    = LISTED
    )
    retired: str = optional(
        description =
            "The date NOAA removed the station, which stays empty while it operates",
        metadata = {"source": "CO-OPS"}
    )
    sensor: str = optional(
        description = (
            "How the gauge measures the distance to the water, by ultrasound or by "
            "radar, which stays empty where the Hohonu dashboard names no sensor"
        ),
        isin     = ["radar", "ultrasonic"],
        metadata = {"source": "The Hohonu dashboard"}
    )
    sensor_navd88_m: float = optional(
        description = (
            "The surveyed elevation of the sensor in meters above NAVD 88, empty "
            "where the table carries no survey"
        ),
        metadata = SUPPLIED
    )
    source: str = Field(
        coerce      = True,
        description = (
            "Which service supplied the row, either the NERACOOS ERDDAP or NOAA "
            "CO-OPS"
        ),
        isin     = [COOPS, NERACOOS],
        metadata = LISTED
    )
    station: str = Field(
        description = "The key every stage reads a gauge by",
        metadata    = LISTED,
        unique      = True
    )
    survey_date: str = optional(
        description =
            "The date the survey ran, empty where the table carries no survey",
        metadata = SUPPLIED
    )
    survey_frame: str = optional(
        description = (
            "The reference frame the survey worked in, empty where the table "
            "carries no survey"
        ),
        metadata = SUPPLIED
    )
    survey_geoid: str = optional(
        description = (
            "The geoid model the survey read its height above sea level from, empty "
            "where the table carries no survey"
        ),
        metadata = SUPPLIED
    )
    survey_method: str = optional(
        description = (
            "How the survey established the elevation, empty where the table "
            "carries no survey"
        ),
        metadata = SUPPLIED
    )
    survey_uncertainty_m: float = optional(
        description = (
            "The vertical uncertainty the survey reports in meters, empty where the "
            "table carries no survey"
        ),
        metadata = SUPPLIED
    )
    vendor: str = optional(
        description = (
            "The maker of a low-cost gauge or the operator of a gauge from another "
            "network, read from the dataset id's prefix"
        ),
        isin     = ["greenstream", "hohonu", "usgs"],
        metadata = {"source": "The ERDDAP"}
    )

    class Config:
        """
        Sets the options the schema applies to the frame as a whole, filling
        a column the file no longer carries so every later stage reads the
        same columns, and refusing a column the schema never declared.
        """

        add_missing_columns = True
        strict              = True

    @dataframe_check
    def a_noaa_row_carries_its_station_id(cls, stations: Any) -> LazyFrame:
        """
        Checks that every row the CO-OPS metadata API supplied reads as an
        anchor and names the station id NOAA operates it under.
        """
        return stations.lazyframe.select(
            (col("source") != COOPS) | cls.anchored() & col("coops_id").is_not_null()
        )

    @classmethod
    def anchored(cls) -> Expr:
        """
        Matches a gauge whose vertical reference an agency has already
        established, which the comparison holds fixed rather than
        estimating.
        """
        return col("anchor")

    @classmethod
    def columns(cls) -> list[str]:
        """
        Lists the columns `stations.parquet` holds, the `station` key
        leading the columns it keys and the rest in the order the schema
        declares them.
        """
        return keyed_columns(cls)

    @classmethod
    def supplied(cls) -> list[str]:
        """
        Separates out the columns no service publishes.

        Returns:
            The columns a rebuild reads out of the table it is about to
            replace, since nothing it fetches supplies them.
        """
        return [
            name
            for name, column in cls.to_schema().columns.items()
            if column.metadata.get("supplied")
        ]

    @classmethod
    def surveyed(cls) -> Expr:
        """
        Matches a gauge whose sensor elevation a survey has established,
        which is what an estimate for that gauge is judged against.
        """
        return col("sensor_navd88_m").is_not_null()


SeriesFrame  = DataFrame[SeriesSchema]
StationFrame = DataFrame[StationSchema]
