"""
Declares the tables the air temperature fit computes, which `tidemark run`
writes under `data/runs/` and `tidemark compare` ships. `SensitivitySchema`
holds each term of the fit of a low-cost gauge's error against the air
temperature, the hour of day, and the season, `SizeSchema` the daily and the
seasonal size of that error across every reading and at the instants SWOT
passes, and `CorrectionSchema` the share of a correction recomputing the
speed of sound from the air temperature that error carries.
"""

from pandera.polars        import Field
from pandera.typing.polars import DataFrame
from typing                import TypedDict

from tidemark.sources.gauges.frames import KEY, TableSchema, catalog_key

SAMPLED = ["passes", "readings"]
"""
The instants a size is measured at, every paired reading or the readings
nearest each pass.
"""

TERMS = ["air", "hour_cosine", "hour_sine", "season_cosine", "season_sine", "trend"]
"""
The terms the fit reports beside its intercept, the air temperature's
slope, the two halves of the daily and the annual harmonic, and the trend.
"""


def reference_key() -> object:
    """
    Declares the column naming the gauge or the NOAA station whose readings
    a low-cost gauge's readings are differenced against.
    """
    return Field(
        description = (
            "The gauge or NOAA station read beside the low-cost gauge, named "
            "as the station catalog files it"
        )
    )


class SensitivitySchema(TableSchema):
    """
    The sensitivity table, one row for each term at each low-cost gauge and
    reference, fitting the gauge's readings less the reference's against
    the air temperature at a NOAA station, the hour of day, the season, and
    a step at each sensor change by least squares, with an interval from
    resampling whole days.
    """

    air_station: str = Field(
        description = (
            "The NOAA station whose air temperature the fit reads, named as the "
            "station catalog files it"
        )
    )
    coefficient: float = Field(
        description = (
            "The term's coefficient, in meters per degree Celsius for the air "
            "temperature, meters per year for the trend, and meters for each "
            "half of a harmonic"
        )
    )
    coefficient_high: float = Field(
        description = (
            "The high end of the 95% interval of the coefficient that "
            "resampling whole days gives, in the coefficient's unit"
        )
    )
    coefficient_low: float = Field(
        description = (
            "The low end of the 95% interval of the coefficient that "
            "resampling whole days gives, in the coefficient's unit"
        )
    )
    explained: float = Field(
        description = (
            "The share of the variance of the difference, with the step at each "
            "sensor change taken out, that the whole fit explains"
        ),
        in_range = {"max_value": 1, "min_value": 0}
    )
    reference            : str   = reference_key()
    reference_distance_m : float = Field(
        description = (
            "The great-circle distance in meters between the gauge and the "
            "reference, from the positions the station catalog holds"
        ),
        ge = 0
    )
    residual_rmsd: float = Field(
        description = "The root-mean-square difference in meters the whole fit leaves",
        ge          = 0
    )
    sensor: str = Field(
        description = (
            "The gauge's sensor type where the station catalog holds one, "
            "empty where no source states it"
        ),
        nullable = True
    )
    station : str = catalog_key()
    term    : str = Field(description="The term the row reports", isin=TERMS)

    class Config:
        """
        Refuses a second row for one term at one gauge and reference.
        """

        unique = [KEY, "reference", "term"]


class SizeSchema(TableSchema):
    """
    The sizes table, one row for each low-cost gauge, reference, and the
    instants its error is measured at, every paired reading or the readings
    nearest each pass, so the share of the error that averaging over passes
    removes is read off the two rows. The offset and the spread read the
    difference with the step at each sensor change taken out, the daily size
    the part of it the fit gives the hour and the air temperature within
    each day, and the seasonal size the part it gives the annual harmonic
    and each day's mean of the air temperature's part.
    """

    daily: float = Field(
        description = (
            "The root-mean-square in meters, at these instants, of the part of "
            "the difference the fit gives the hour of day and the air "
            "temperature, less that part's mean over every paired reading that "
            "day"
        ),
        ge = 0
    )
    offset: float = Field(
        description = (
            "The mean in meters of the difference at these instants less its "
            "mean across every paired reading, the share of the error an "
            "average over these instants keeps"
        )
    )
    readings: int = Field(
        description = "The paired readings these instants hold, after the screen",
        ge          = 0
    )
    reference : str   = reference_key()
    rmsd      : float = Field(
        description = (
            "The root-mean-square departure in meters of the difference from "
            "its mean across every paired reading"
        ),
        ge = 0
    )
    sampled  : str = Field(description="The instants the row measures", isin=SAMPLED)
    screened : int = Field(
        description = (
            "The paired readings the screen dropped as further from the median "
            "difference than the scaled median absolute deviations "
            "`screen_deviations` names"
        ),
        ge = 0
    )
    seasonal: float = Field(
        description = (
            "The highest monthly mean less the lowest, in meters, over the "
            "months these instants reach, of the part of the difference the fit "
            "gives the annual harmonic plus the day's mean of the part it gives "
            "the air temperature, empty where they reach one month alone"
        ),
        ge       = 0,
        nullable = True
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one set of instants at one gauge and
        reference.
        """

        unique = [KEY, "reference", "sampled"]


class CorrectionSchema(TableSchema):
    """
    The correction table, one row for each low-cost gauge and reference
    whose sensor elevation is known, setting the error a sensor measuring
    the distance at the mean air temperature's speed of sound would carry
    against the difference the gauge's readings show, and the spread left
    once that error is taken out.
    """

    corrected_rmsd: float = Field(
        description = (
            "The root-mean-square departure in meters of the difference from "
            "its mean once the step at each sensor change and the full "
            "correction are taken out"
        ),
        ge = 0
    )
    distance_m: float = Field(
        description = (
            "The mean distance in meters from the sensor down to the water, "
            "the elevation of the sensor in place at each reading less its "
            "level, that elevation being the level the gauge reports where its "
            "sensor measures no distance, read between each of its sensor "
            "changes from its published series rather than a survey"
        ),
        ge = 0
    )
    fitted_share: float = Field(
        description = (
            "The least-squares slope of the difference on the full correction "
            "beside the air temperature, the hour, the season, the trend, and "
            "a step at each sensor change, which reads the share from how the "
            "difference grows with the distance down to the water rather than "
            "from its slope on the air temperature alone"
        )
    )
    fitted_share_high: float = Field(
        description = (
            "The high end of the 95% interval of the fitted share that "
            "resampling whole days gives"
        )
    )
    fitted_share_low: float = Field(
        description = (
            "The low end of the 95% interval of the fitted share that "
            "resampling whole days gives"
        )
    )
    mean_air_celsius: float = Field(
        description = (
            "The mean air temperature over the paired readings, in degrees "
            "Celsius"
        )
    )
    reference : str   = reference_key()
    rmsd      : float = Field(
        description = (
            "The root-mean-square departure in meters of the difference from "
            "its mean once the step at each sensor change is taken out, before "
            "the correction"
        ),
        ge = 0
    )
    share: float = Field(
        description = (
            "The least-squares slope of the difference on the full correction, "
            "the share of the uncorrected speed of sound's error the gauge's "
            "readings carry, which reads 0 where the sensor's own correction "
            "removes the whole effect, 1 where it removes none, and below 0 "
            "where it overcorrects"
        )
    )
    share_high: float = Field(
        description = (
            "The high end of the 95% interval of the share that resampling "
            "whole days gives"
        )
    )
    share_low: float = Field(
        description = (
            "The low end of the 95% interval of the share that resampling "
            "whole days gives"
        )
    )
    slope_m_per_celsius: float = Field(
        description = (
            "The full correction's change in meters for each degree Celsius, at "
            "the mean distance and the mean air temperature"
        )
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge and reference.
        """

        unique = [KEY, "reference"]


CorrectionFrame  = DataFrame[CorrectionSchema]
SensitivityFrame = DataFrame[SensitivitySchema]
SizeFrame        = DataFrame[SizeSchema]


class Warmed(TypedDict):
    """
    The sensitivity, the sizes, and the correction one read of each pair's
    series give, which the analysis graph splits into a step apiece.
    """

    correction: CorrectionFrame
    """
    The share of the full speed of sound correction the error carries.
    """

    sensitivity: SensitivityFrame
    """
    Each term of the fit against the air temperature, the hour, and the
    season.
    """

    sizes: SizeFrame
    """
    The daily and the seasonal size of the error across every reading and at
    the passes.
    """
