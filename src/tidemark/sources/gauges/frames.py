"""
Describes the station table the package ships as `stations.parquet`, the
water level series each gauge publishes, and the verified monthly means
a NOAA station's fetch records beside its air temperature, so every read
and write of each table is checked against one declaration of its columns,
the type each one holds, and the values each one accepts. `Catalog` holds
a station table this schema validated, and `tidemark catalog` writes one,
whereas `load_series` returns a series and `tidemark fetch gauges` writes
the means.

`QartodFlag` names the codes the QARTOD tests write beside the water surface
elevation of each low-cost gauge that runs them, which every QARTOD column
of a series accepts, each beside the name and the definition the manual on
QARTOD's flags gives it.
"""

from collections.abc import Iterable
from enum            import IntEnum
from importlib       import import_module
from pandera.polars  import DataFrameModel, Field, PolarsData, dataframe_check
from pandera.typing.polars import DataFrame
from polars                import Datetime, Expr, LazyFrame, List, String, col, concat, struct
from re     import search
from typing import Any, Literal, NamedTuple, Self

from tidemark.analysis.geodesy.datums  import Datum
from tidemark.analysis.geodesy.offsets import Route
from tidemark.sources.gauges.vendors   import Vendor

# Only this import registers pandera's built-in checks, which a lazy import never runs.
import_module("pandera.backends.base.builtin_checks")

# `Instant` is the type every table holds an instant in, to the microsecond in
# UTC. `LATITUDE` and `LONGITUDE` hold Maine's extent in decimal degrees, which
# brackets every gauge this catalog covers and which a swapped pair falls outside.
# `COOPS_SENSORS` holds the word `sensor` keeps for each water level instrument the
# CO-OPS sensor listing names, which leaves out `Tsunami WL`, a name stating what the
# channel serves rather than how it measures.
COOPS         = "coops"
COOPS_SENSORS = frozendict({"Acoustic WL": "acoustic", "Microwave WL": "microwave"})
Instant       = Datetime("us", "UTC")
type Grading  = Literal["graded", "missing", "ungraded"]
KEY           = "station"
LATITUDE      = (43.0, 47.5)
LISTED        = {"source": "The ERDDAP and CO-OPS"}
LONGITUDE     = (-71.1, -66.9)
NERACOOS      = "neracoos"
NGS           = {"source": "NGS"}
NOAA          = {"source": "CO-OPS"}
OFFSET        = {"source": "CO-OPS, NGS, VDatum, and USGS"}
SENSED        = {"source": "The previous table and CO-OPS", "supplied": True}
SUPPLIED      = {"source": "The previous table", "supplied": True}
VDATUM        = {"source": "VDatum"}


class Placement(NamedTuple):
    """
    Whether a gauge is an anchor and the latitude it sits at.
    """

    anchor: bool
    """
    Whether an agency has already established the gauge's vertical
    reference.
    """

    latitude: float
    """
    The gauge's latitude in degrees north.
    """

    @classmethod
    def placed(cls, stations: DataFrame) -> dict[str, Self]:
        """
        Looks up the placement of each of `stations`, the station table's
        rows.

        Returns:
            Each gauge's placement, under its key.
        """
        return {
            station: cls(anchor=anchor, latitude=latitude)
            for station, anchor, latitude in stations.select(
                KEY,
                "anchor",
                "latitude"
            ).iter_rows()
        }


def catalog_key() -> Any:
    """
    Declares the column naming the gauge a row is about by the key the
    station catalog files it under, which every table about one gauge
    carries.
    """
    return Field(
        description =
            "Which gauge a row is about, named as the station catalog files it"
    )


def exceeded(limit: str) -> Any:
    """
    Declares a column holding one of the flags NOAA's CO-OPS Data API sets
    on a NOAA station's reading, 1 where the reading exceeded `limit` and 0
    otherwise, as the API's response help page defines the flag, which stays
    empty on every other gauge.
    """
    return optional(
        description = f"The NOAA flag set to 1 where the reading exceeded the {limit}",
        isin        = [0, 1]
    )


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


def optional(**given: Any) -> Any:
    """
    Declares a nullable column, empty by default and coerced to its own
    type, with `given` naming the rest of what the column declares.
    """
    return Field(coerce=True, default=None, nullable=True, **given)


def survey(holds: str) -> Any:
    """
    Declares a column a survey fills, which no service publishes and which
    stays empty where the table carries no survey, with `holds` naming what
    the column holds.
    """
    return optional(
        description = f"{holds}, empty where the table carries no survey",
        metadata    = SUPPLIED
    )


class QartodFlag(IntEnum):
    """
    The flag each of the QARTOD quality tests sets beside a gauge's
    water surface elevation, one member per code, named and numbered as
    the `flag_meanings` and `flag_values` attributes the NERACOOS ERDDAP
    publishes on the QARTOD columns of the low-cost gauges.

    Those columns carry the results of the gross range, rate of change,
    spike, and flat line tests beside the aggregate flag the server names
    `qartod_qc_rollup`, and all five carry the same codes. Each member also
    carries the name and the definition Table 2 of the U.S. IOOS Manual for
    Real-Time Oceanographic Data Quality Control Flags, version 1.2 (2020,
    https://doi.org/10.25923/w8y6-d298), gives its code.
    """

    manual: str
    """
    The name the manual gives the code.
    """

    says: str
    """
    The manual's definition of the code, quoted from its Table 2.
    """

    def __new__(cls, code: int, manual: str, says: str) -> Self:
        """
        Builds the member numbered `code`, setting the manual's name for it
        and the manual's definition of it as its attributes.
        """
        flag         = int.__new__(cls, code)
        flag._value_ = code
        flag.manual  = manual
        flag.says    = says
        return flag

    FAIL = (
        4,
        "Fail",
        "Data are considered to have failed one or more critical real-time QC "
        "checks. If they are disseminated at all, it should be readily apparent "
        "that they are not of acceptable quality."
    )

    GOOD = (
        1,
        "Pass",
        "Data have passed critical real-time quality control tests and are deemed "
        "adequate for use as preliminary data."
    )

    MISSING = 9, "Missing data", "Data are missing; used as a placeholder."

    SUSPECT = (
        3,
        "Suspect or Of High Interest",
        "Data are considered to be either suspect or of high interest to data "
        "providers and users. They are flagged suspect to draw further attention "
        "to them by operators."
    )

    UNKNOWN = (
        2,
        "Not evaluated",
        "Data have not been QC-tested, or the information on quality is not "
        "available."
    )

    @property
    def grading(self) -> Grading:
        """
        Names what the code says of the reading it sits beside, meaning that
        a test graded the reading, that no test graded it, or that there is
        no reading, whose place `MISSING` holds.
        """
        match self:
            case QartodFlag.MISSING : return "missing"
            case QartodFlag.UNKNOWN : return "ungraded"
            case _: return "graded"

    @property
    def meaning(self) -> str:
        """
        Writes the word the NERACOOS ERDDAP names the code by, as a page
        sets it.
        """
        return self.name.capitalize()


class TableSchema(DataFrameModel):
    """
    The options every table the package checks shares and the order its
    columns are written in, the `station` key first wherever the table
    carries it.
    """

    class Config:
        """
        Sets the options the schema applies to the frame as a whole,
        refusing a column the schema never declared and a column whose type
        differs from the one its field declares.
        """

        strict = True

    @classmethod
    def columns(cls, *leading: str) -> list[str]:
        """
        Lists the columns the table writes.

        Returns:
            Every column, the `station` key first wherever the table carries
            it, then the columns `leading` names, then the rest in the order
            the schema declares them.
        """
        declared = cls.to_schema().columns

        return list(
            dict.fromkeys(
                [*(name for name in (KEY, *leading) if name in declared), *declared]
            )
        )

    @classmethod
    def row(cls) -> str:
        """
        Reads what one row of the table is from the schema's docstring, the
        words after `one row per` or `one row for each` up to the next comma
        or period.
        """
        return search(
            r"one row (?:per|for each) ([^,.]+)",
            " ".join(cls.__doc__.split())
        )[1]

    @classmethod
    def stacked(cls, frames: Iterable[DataFrame]) -> DataFrame:
        """
        Stacks `frames` beneath an empty frame of the table.

        Returns:
            One frame carrying every column the table declares, in the
            order `columns` gives and typed as declared, whether or not any
            of `frames` holds a row.
        """
        return concat([cls.empty(), *frames], how="diagonal_relaxed").select(
            cls.columns()
        )


class HarmonicSchema(TableSchema):
    """
    The harmonics table, one row for each harmonic constituent the CO-OPS
    metadata API publishes for each NOAA station, beside the calendar years
    the analysis behind it spans.
    """

    amplitude: float = Field(
        description = "The constituent's amplitude NOAA publishes, in meters",
        ge          = 0
    )
    constituent : str = Field(description="The constituent's standard name, such as M2")
    first_year  : int = optional(
        description = (
            "The first calendar year the analysis behind the constants spans, as "
            "NOAA's comment on M2 names it, empty where the comment names none"
        )
    )
    last_year: int = optional(
        description = (
            "The last calendar year the analysis behind the constants spans, empty "
            "where the comment names none"
        )
    )
    phase: float = Field(
        description = "The Greenwich phase lag NOAA publishes, in degrees",
        in_range    = {"max_value": 360, "min_value": 0}
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one constituent at one station.
        """

        unique = [KEY, "constituent"]


class SeriesSchema(TableSchema):
    """
    One gauge's water level series, one row per reading, with the water
    surface elevation and each QARTOD flag named as the NERACOOS ERDDAP
    names them on the gauge's own dataset, beside the columns NOAA's CO-OPS
    Data API adds for a NOAA station.

    A column stays empty for a gauge whose source publishes no such column,
    so every series carries the same columns whatever its source. A QARTOD
    column stays empty on every USGS gauge, the Hohonu gauge at Scarborough,
    and every NOAA station, as the flat line test's does at the Brown
    University gauge on Lindsey Brook. A NOAA column stays empty on every
    other gauge, and so does a USGS column. A USGS gauge's elevation above
    NAVD 88 is its gage height plus the altitude of its gage datum above
    NAVD 88, in meters, and at Camp Ellis, whose gage datum no survey set,
    its gage height in meters plus the NAVD 88 offset the catalog measures.
    A NOAA station's elevation above NAVD 88, or above mean lower low
    water at Bar Harbor, which has no NAVD 88 tie, is its elevation above
    its station datum less that datum's height above the station datum in
    the station catalog, and Bar Harbor's elevation above NAVD 88 is its
    elevation above mean lower low water plus the NAVD 88 offset the catalog
    measures. The elevation stays empty where the ERDDAP wrote its fill
    value in place of a reading, and each flag stays as the code its source
    set.
    """

    coops_flat_tolerance : int = exceeded("flat tolerance limit")
    coops_height_limit   : int = exceeded(
        limit = "maximum or the minimum water level height expected at the station"
    )
    coops_outliers_or_inferred: int = optional(
        description = (
            "How many of the one-second samples behind a preliminary NOAA reading "
            "fall outside three standard deviations of their mean, or on a verified "
            "one, 1 where NOAA inferred the value"
        ),
        ge = 0
    )
    coops_rate_of_change : int   = exceeded("rate of change tolerance limit")
    gage_feet            : float = optional(
        description = (
            "The gage height a USGS gauge publishes, in feet above the gage datum, "
            "the altitude its monitoring location records"
        )
    )
    mllw_meters: float = optional(
        description = (
            "The water surface elevation of a NOAA station without a NAVD 88 tie, in "
            "meters above mean lower low water, worked out from its elevation above "
            "the station datum"
        ),
        metadata = {"datum": Datum.MLLW}
    )
    navd88_meters: float = Field(
        description = (
            "The water surface elevation in meters above NAVD 88, as the network "
            "publishes it, at a NOAA station as worked out from its elevation "
            "above the station datum, or at a USGS gauge as its gage height plus "
            "the altitude of its gage datum, and at a gauge without a surveyed NAVD "
            "88 tie as its elevation above its datum plus the NAVD 88 offset the "
            "station catalog measures"
        ),
        metadata = {"datum": Datum.NAVD},
        nullable = True
    )
    navd88_meters_qartod_flat_line_test      : int = flagged("flat line")
    navd88_meters_qartod_gross_range_test    : int = flagged("gross range")
    navd88_meters_qartod_rate_of_change_test : int = flagged("rate of change")
    navd88_meters_qartod_spike_test          : int = flagged("spike")
    qartod_qc_rollup: int = optional(
        description = (
            "The aggregate QARTOD flag, which summarizes the flags the tests set "
            "on the reading"
        ),
        isin = list(QartodFlag)
    )
    sigma_meters: float = optional(
        description = (
            "The standard deviation of the one-second samples behind a NOAA "
            "reading, in meters"
        )
    )
    station     : str   = catalog_key()
    stnd_meters : float = optional(
        description = (
            "The water surface elevation a NOAA station publishes, in meters above "
            "its station datum"
        ),
        metadata = {"datum": Datum.STND}
    )
    time: Instant = Field(
        coerce      = True,
        description = "The instant the reading was taken, in UTC"
    )
    usgs_qualifiers: List(String) = optional(
        description = (
            "The codes USGS qualifies a reading with, such as FORCEINTERPOLATION, "
            "which stays empty where USGS gives none"
        )
    )
    verified: bool = optional(
        description = (
            "Whether the agency has verified the reading, which stays empty where "
            "the gauge's source publishes no such status"
        )
    )

    class Config:
        """
        Fills each nullable column the series lacks, so every series carries
        the same columns whichever flags its dataset publishes.
        """

        add_missing_columns = True

    @classmethod
    def columns(cls, *leading: str) -> list[str]:
        """
        Orders the columns a series carries, the `station` key, the instant,
        and the elevation above each datum `elevations` pairs leading the
        flags and the rest read at that instant.

        Returns:
            Those columns, the elevation above NAVD 88 before the ones above
            every other datum, and the rest in the order the schema declares
            them.
        """
        elevations = cls.elevations()

        return super().columns(
            "time",
            elevations[Datum.NAVD],
            *elevations.values(),
            *leading
        )

    @classmethod
    def elevations(cls) -> dict[Datum, str]:
        """
        Pairs each datum a column holds the water surface elevation above
        with that column, as the column's metadata names it.
        """
        return {
            column.metadata["datum"]: name
            for name, column in cls.to_schema().columns.items()
            if column.metadata and "datum" in column.metadata
        }

    @classmethod
    def failed(cls) -> Expr:
        """
        Matches a reading a QARTOD test failed, which the aggregate flag
        `qartod_qc_rollup` records.
        """
        return col("qartod_qc_rollup").eq_missing(QartodFlag.FAIL)

    @classmethod
    def flags(cls) -> list[str]:
        """
        Names each column holding a QARTOD code, meaning each column the
        schema allows the members of `QartodFlag` in and nothing else.
        """
        return [
            name
            for name, column in cls.to_schema().columns.items()
            for check in column.checks
            if set(check.statistics.get("allowed_values", ())) == set(QartodFlag)
        ]

    @classmethod
    def kept(cls) -> Expr:
        """
        Matches a reading holding a level that no QARTOD test failed and
        that is not the level a sensor reports when it measures no distance.
        """
        return col("navd88_meters").is_not_null() & ~cls.failed() & ~cls.no_distance()

    @classmethod
    def no_distance(cls) -> Expr:
        """
        Matches a reading at the level a gauge reports when its sensor
        measures no distance, which sits at the sensor's own elevation above
        every water level. Reads the highest level above NAVD 88 the series
        reports where readings on more than one day share it, and where that
        highest level appears on one day only, falls back to the most-read
        level when readings on more than one day share it, more readings
        sit below it than above it, and no higher level appears on more than
        one day.
        """
        level = col("navd88_meters")
        day   = col("time").dt.date()
        top   = level.eq(level.max()).fill_null(False)
        found = day.filter(top).n_unique() > 1
        mode  = (
            level.drop_nulls()
                 .mode()
                 .max()
        )
        above = level > mode
        modal = (
            level.eq(mode).fill_null(False)
            & (day.filter(level == mode).n_unique() > 1)
            & ((level < mode).sum() > above.sum())
            & (
                struct(level, day).filter(above).n_unique()
                == level.filter(above).n_unique()
            )
        )

        return top & found | ~found & modal


class StationSchema(TableSchema):
    """
    The station table, one row per gauge, keyed by each gauge's NERACOOS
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
        metadata = {"source": "The vendor and CO-OPS"}
    )
    coops_id: str = optional(
        description =
            "The NOAA station id, which stays empty on a gauge NOAA does not operate",
        metadata    = NOAA,
        str_matches = r"^\d+$"
    )
    datum: str = optional(
        description = (
            "The vertical datum this gauge's water levels are read on, meaning the "
            "surface that counts as zero height"
        ),
        isin     = list(Datum),
        metadata = LISTED
    )
    datum_accepted: str = optional(
        description = (
            "The date CO-OPS accepted the NOAA station's datum heights, which stays "
            "empty on a gauge NOAA does not operate"
        ),
        metadata = NOAA
    )
    datum_epoch: str = optional(
        description = (
            "The years the NOAA station's tidal datums average over, which stays "
            "empty on a gauge NOAA does not operate"
        ),
        metadata = NOAA
    )
    latitude: float = Field(
        description = "Where the gauge sits in degrees north, inside Maine's extent",
        in_range    = LATITUDE,
        metadata    = LISTED
    )
    longitude: float = Field(
        description = "Where the gauge sits in degrees east, inside Maine's extent",
        in_range    = LONGITUDE,
        metadata    = LISTED
    )
    mllw_stnd_m: float = optional(
        description = (
            "The height of mean lower low water in meters above the NOAA station's "
            "station datum"
        ),
        metadata = NOAA
    )
    name: str = Field(description="The place the gauge sits", metadata=LISTED)
    navd88_offset_m: float = optional(
        description = (
            "The height in meters above NAVD 88 of the datum a gauge without a "
            "surveyed NAVD 88 tie publishes on, which a height on that datum adds "
            "to reach NAVD 88, and which stays empty on every other gauge"
        ),
        metadata = OFFSET
    )
    navd88_offset_mark: str = optional(
        description = (
            "The NGS PID of the bench mark that offset is measured from, which "
            "stays empty on every other route"
        ),
        metadata = NGS
    )
    navd88_offset_route: str = optional(
        description = (
            "The route that offset reaches NAVD 88 by, from a bench mark NGS levels "
            "on it as `mark`, through NOAA's VDatum as `vdatum`, or as the gauge's "
            "agency records it as `agency`"
        ),
        isin     = list(Route),
        metadata = OFFSET
    )
    navd88_offset_uncertainty_m: float = optional(
        description = "The uncertainty of that offset in meters, a standard deviation",
        metadata    = OFFSET
    )
    navd88_stnd_m: float = optional(
        description = (
            "The height of NAVD 88 in meters above the NOAA station's station datum, "
            "which stays empty where the station has no NAVD 88 tie"
        ),
        metadata = NOAA
    )
    operator : str = Field(description="Who runs the gauge", metadata=LISTED)
    retired  : str = optional(
        description =
            "The date NOAA removed the station, which stays empty while it operates",
        metadata = NOAA
    )
    sensor: str = optional(
        description = (
            "The instrument the gauge measures the water with, in the word its "
            "source uses, which stays empty where no source states it"
        ),
        isin     = [*COOPS_SENSORS.values(), "radar", "ultrasonic"],
        metadata = SENSED
    )
    sensor_navd88_m: float = survey(
        holds = "The surveyed elevation of the sensor in meters above NAVD 88"
    )
    source: str = Field(
        description = (
            "Which service supplied the row, either the NERACOOS ERDDAP or NOAA "
            "CO-OPS"
        ),
        isin     = [COOPS, NERACOOS],
        metadata = LISTED
    )
    station: str = Field(
        description = "The key every step reads a gauge by",
        metadata    = LISTED
    )
    survey_date  : str = survey("The date the survey ran")
    survey_frame : str = survey("The reference frame the survey worked in")
    survey_geoid : str = survey(
        holds = "The geoid model the survey read its height above sea level from"
    )
    survey_method        : str   = survey("How the survey established the elevation")
    survey_uncertainty_m : float = survey(
        holds = "The vertical uncertainty the survey reports in meters"
    )
    usgs_id: str = optional(
        description = (
            "The USGS monitoring location a USGS gauge's series is read from, "
            "which stays empty on every other gauge"
        ),
        metadata = {"source": "The USGS Water Data API"}
    )
    vdatum_offset_m: float = optional(
        description = (
            "The NAVD 88 offset NOAA's VDatum gives at a NOAA station without a "
            "NAVD 88 tie, in meters, which stays empty where its grids do not "
            "reach the station"
        ),
        metadata = VDATUM
    )
    vdatum_uncertainty_m: float = optional(
        description = "The vertical uncertainty VDatum gives that offset in meters",
        metadata    = VDATUM
    )
    vendor: str = optional(
        description = (
            "The gauge's maker or the network running it, read from the dataset "
            "id's prefix"
        ),
        isin     = list(Vendor.known()),
        metadata = {"source": "The ERDDAP"}
    )

    class Config:
        """
        Fills a column the file no longer carries so every later step reads
        the same columns, and refuses a second row for one gauge.
        """

        add_missing_columns = True
        unique              = [KEY]

    @dataframe_check
    def a_noaa_row_carries_its_station_id(cls, stations: PolarsData) -> LazyFrame:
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
        established.
        """
        return col("anchor")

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
        Matches a gauge whose sensor elevation a survey has established.
        """
        return col("sensor_navd88_m").is_not_null()


class MeansSchema(TableSchema):
    """
    The verified monthly mean water levels NOAA's CO-OPS Data API gives
    for one NOAA station, one row per month, which `means.parquet` in the
    station's directory records.
    """

    msl: float = Field(
        description = "The month's mean sea level, in meters above the station datum"
    )
    time: Instant = Field(description="The month's first instant, in UTC")


class AirSchema(TableSchema):
    """
    The air temperature one NOAA station records, one row per reading, as
    NOAA's CO-OPS Data API gives its six-minute `air_temperature` product,
    which the `air` directory beside the station's water levels holds, the
    value staying empty where the API writes none.
    """

    air_celsius: float = Field(
        description = "The air temperature at the station, in degrees Celsius",
        nullable    = True
    )
    coops_maximum        : int     = exceeded("maximum expected air temperature")
    coops_minimum        : int     = exceeded("minimum expected air temperature")
    coops_rate_of_change : int     = exceeded("rate of change tolerance limit")
    station              : str     = catalog_key()
    time                 : Instant = Field(
        coerce      = True,
        description = "The instant the reading was taken, in UTC"
    )

    class Config:
        """
        Fills the `station` key a file the fetch writes leaves out, so each
        read of the readings carries the same columns.
        """

        add_missing_columns = True


AirFrame      = DataFrame[AirSchema]
HarmonicFrame = DataFrame[HarmonicSchema]
SeriesFrame   = DataFrame[SeriesSchema]
StationFrame  = DataFrame[StationSchema]
