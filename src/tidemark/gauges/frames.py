"""
Describes the station table the package ships as `stations.csv`, so every
read and write of that table is checked against one declaration of its
columns, the type each one holds, and the values each one accepts. `Catalog`
holds a frame this schema validated, and `tidemark catalog` writes one.
"""

from pandera.pandas import DataFrameModel, Field, dataframe_check
from pandera.typing import DataFrame, Index, Series

# Maine's extent in decimal degrees, which brackets every gauge this catalog
# covers and which a swapped latitude and longitude pair falls outside.
LATITUDE  = (43.0, 47.5)
LONGITUDE = (-71.1, -66.9)


class StationSchema(DataFrameModel):
    """
    The station table, one field per column in the order the file writes
    them, indexed by each gauge's NERACOOS ERDDAP dataset id or its NOAA
    CO-OPS station id.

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
    coops_id: str = Field(
        coerce      = True,
        default     = None,
        description =
            "The NOAA station id, which stays empty on a gauge NOAA does not operate",
        metadata    = {"source": "CO-OPS"},
        nullable    = True,
        str_matches = r"^\d+$"
    )
    datum: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "The vertical datum this gauge's water levels are measured from, meaning "
            "the surface that counts as zero height"
        ),
        metadata = {"source": "The ERDDAP"},
        nullable = True
    )
    hohonu: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "The Hohonu dashboard station the sensor type is read from, which stays "
            "empty where a gauge has none"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    latitude: float = Field(
        coerce      = True,
        description = "Where the gauge sits in degrees north, inside Maine's extent",
        ge          = LATITUDE[0],
        le          = LATITUDE[1],
        metadata    = {"source": "The ERDDAP and CO-OPS"}
    )
    longitude: float = Field(
        coerce      = True,
        description = (
            "Where the gauge sits in degrees east and negative west of Greenwich, "
            "inside Maine's extent"
        ),
        ge       = LONGITUDE[0],
        le       = LONGITUDE[1],
        metadata = {"source": "The ERDDAP and CO-OPS"}
    )
    name: str = Field(
        coerce      = True,
        description = "The place the gauge sits",
        metadata    = {"source": "The ERDDAP and CO-OPS"}
    )
    operator: str = Field(
        coerce      = True,
        description = "Who runs the gauge",
        metadata    = {"source": "The ERDDAP and CO-OPS"}
    )
    retired: str = Field(
        coerce      = True,
        default     = None,
        description =
            "The date NOAA removed the station, which stays empty while it operates",
        metadata = {"source": "CO-OPS"},
        nullable = True
    )
    sensor: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "How the gauge measures the distance to the water, by ultrasound or by "
            "radar, which stays empty where the Hohonu dashboard names no sensor"
        ),
        isin     = ["radar", "ultrasonic"],
        metadata = {"source": "The Hohonu dashboard"},
        nullable = True
    )
    sensor_navd88_m: float = Field(
        coerce      = True,
        default     = None,
        description = (
            "The surveyed elevation of the sensor in meters above NAVD 88, which "
            "stays empty until a survey establishes it"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    source: str = Field(
        coerce      = True,
        description = (
            "Which service supplied the row, either the NERACOOS ERDDAP or NOAA "
            "CO-OPS"
        ),
        isin     = ["coops", "neracoos"],
        metadata = {"source": "The ERDDAP and CO-OPS"}
    )
    station: Index[str] = Field(
        check_name  = True,
        description = "The key every later stage reads a gauge by",
        metadata    = {"source": "The ERDDAP and CO-OPS"},
        unique      = True
    )
    survey_date: str = Field(
        coerce      = True,
        default     = None,
        description =
            "The date the survey ran, which stays empty until one has run",
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    survey_frame: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "The reference frame the survey worked in, which stays empty until a "
            "survey has run"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    survey_geoid: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "The geoid model the survey read its height above sea level from, which "
            "stays empty until a survey has run"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    survey_method: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "How the survey established the elevation, which stays empty until one "
            "has run"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    survey_uncertainty_m: float = Field(
        coerce      = True,
        default     = None,
        description = (
            "The vertical uncertainty the survey reports in meters, which stays empty "
            "until a survey has run"
        ),
        metadata = {"source": "The previous table", "supplied": True},
        nullable = True
    )
    vendor: str = Field(
        coerce      = True,
        default     = None,
        description = (
            "The maker of a low-cost gauge or the operator of a gauge from another "
            "network, read from the dataset id's prefix"
        ),
        isin     = ["greenstream", "hohonu", "usgs"],
        metadata = {"source": "The ERDDAP"},
        nullable = True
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
    def a_noaa_row_carries_its_station_id(cls, stations: DataFrame) -> Series[bool]:
        """
        Checks that every row the CO-OPS metadata API supplied reads as an
        anchor and names the station id NOAA operates it under.
        """
        return (stations.source != "coops") | (
            stations.anchor & stations.coops_id.notna()
        )

    @classmethod
    def columns(cls) -> list[str]:
        """
        Reads the write order off the schema's own declaration.

        Returns:
            The columns `stations.csv` writes, in the order it writes them,
            which leaves out the `station` index the file opens on.
        """
        return list(cls.to_schema().columns)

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
            if column.metadata and column.metadata.get("supplied")
        ]


StationFrame = DataFrame[StationSchema]
