"""
Holds `Warming`, the difference between an ultrasonic gauge's readings and
a reference reading the same water beside a NOAA station's air temperature,
with the fit of that difference against the air temperature, the hour of
day, and the season, its size across every reading and at the passes, and
the correction recomputing the speed of sound from the air temperature, for
the steps in `tidemark.analysis.temperature.steps` to read.
"""

from collections.abc import Iterable
from datetime        import datetime
from functools       import cached_property
from numpy           import column_stack, concatenate, cos, ndarray, ones_like, pi, sin, sqrt
from numpy.linalg    import lstsq
from numpy.random    import default_rng
from polars          import DataFrame, Int64, col, concat, lit, when
from pydantic        import BaseModel, InstanceOf
from scipy.stats     import bootstrap, median_abs_deviation
from typing          import Self

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.temperature.frames import TERMS
from tidemark.sources.gauges.frames       import AirFrame, KEY, SeriesFrame, SeriesSchema


class Warming(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One ultrasonic gauge's readings less a reference's at each six-minute
    instant both keep, beside the air temperature a NOAA station read at
    that instant.

    The reference reads the water without sound, a radar sensor at the
    same site or a NOAA station's residual, so the difference carries the
    ultrasonic sensor's own error plus whatever the two disagree on for
    other reasons, which the intercept and the trend absorb.
    """

    air_station: str
    """
    The NOAA station whose air temperature the difference is read beside.
    """

    paired: InstanceOf[DataFrame]
    """
    One row per six-minute instant both series keep and the screen passes,
    holding `time`, `difference` in meters, `air_celsius`, and the
    ultrasonic gauge's `navd88_meters`.
    """

    reference: str
    """
    The gauge or NOAA station the ultrasonic gauge is differenced against.
    """

    screened: int
    """
    The paired instants the screen dropped.
    """

    sensor_navd88: float
    """
    The ultrasonic sensor's elevation in meters above NAVD 88.
    """

    station: str
    """
    The ultrasonic gauge, as the station catalog files it.
    """

    @cached_property
    def days(self) -> list[ndarray]:
        """
        Groups the paired rows by UTC day, each day's row positions in one
        array, which the bootstrap resamples whole so the readings of one
        day, which share its weather, stay together.
        """
        return [
            positions.to_numpy()
            for positions in (
                self.paired.with_row_index()
                    .group_by(col("time").dt.date(), maintain_order=True)
                    .agg("index")
            )["index"]
        ]

    @cached_property
    def design(self) -> ndarray:
        """
        Builds the least-squares design matrix, an intercept, the air
        temperature less its mean, the cosine and the sine of the hour of
        day, the cosine and the sine of the tropical year, and the years
        from the record's middle, in the order `TERMS` names after the
        intercept.
        """
        time   = self.paired["time"]
        years  = (time.dt.epoch("s") / 86_400 / 365.2422).to_numpy()
        air    = self.paired["air_celsius"].to_numpy()
        day    = 2 * pi * (time.dt.hour() + time.dt.minute() / 60).to_numpy() / 24
        season = 2 * pi * years

        # (n_readings, 7)
        return column_stack(
            [
                ones_like(air),
                air - air.mean(),
                cos(day),
                sin(day),
                cos(season),
                sin(season),
                years - years.mean()
            ]
        )

    @cached_property
    def distances(self) -> ndarray:
        """
        Works out the distance in meters from the sensor down to the water
        at each paired instant, the sensor's elevation less the level.
        """
        return self.sensor_navd88 - self.paired["navd88_meters"].to_numpy()

    @cached_property
    def physics(self) -> ndarray:
        """
        Works out the error in meters a sensor timing the echo at the mean
        air temperature's speed of sound would read into each level, the
        distance down to the water times the ratio of the speed at the air
        temperature to the speed at the mean less one, with the speed rising
        0.6 m/s for each degree Celsius from 331.3 m/s at 0 degrees, so a
        warmer day reads the water higher.
        """
        air = self.paired["air_celsius"].to_numpy()

        return self.distances * (self.sound(air) / self.sound(air.mean()) - 1)

    def correction(self, config: PipelineConfig) -> DataFrame:
        """
        Measures the share of the full correction the difference carries, as
        the slope of the difference on it beside an intercept and a trend,
        and the spread left once the full correction is taken out.

        Args:
            config: The settings naming the resamples and the seed.
        """
        difference = self.paired["difference"].to_numpy()
        air        = self.paired["air_celsius"].to_numpy()
        design     = column_stack([self.design[:, 0], self.physics, self.design[:, -1]])
        share, half = self.fitted(config, design)

        return DataFrame(
            {
                "reference"        : self.reference,
                "corrected_rmsd"   : (difference - self.physics).std(),
                "distance_m"       : self.distances.mean(),
                "mean_air_celsius" : air.mean(),
                "sensor_navd88"    : self.sensor_navd88,
                "rmsd"             : difference.std(),
                "share"            : share[1],
                "share_ci"         : half[1],
                KEY                : self.station,
                "slope_m_per_celsius": self.distances.mean() * 0.6 / self.sound(
                    air.mean()
                )
            }
        )

    def fitted(
        self,
        config : PipelineConfig,
        design : ndarray
    ) -> tuple[ndarray, ndarray]:
        """
        Fits the difference on the columns of `design` by least squares
        and resamples whole days with replacement for the 95% percentile
        interval of each coefficient, the draws seeded with the run's seed
        and the gauge's key.

        Returns:
            The coefficients, and the half width of each one's interval.
        """
        difference = self.paired["difference"].to_numpy()

        def solved(days: ndarray) -> ndarray:
            rows = concatenate([self.days[day] for day in days])
            return lstsq(design[rows], difference[rows])[0]

        resampled = bootstrap(
            (range(len(self.days)),),
            solved,
            method      = "percentile",
            n_resamples = config.resamples,
            rng         = default_rng([config.seed, *self.station.encode()]),
            vectorized  = False
        ).confidence_interval

        return (
            lstsq(design, difference)[0],
            (resampled.high - resampled.low) / 2
        )

    @classmethod
    def paired_from(
        cls,
        air        : AirFrame,
        reference  : SeriesFrame,
        ultrasonic : SeriesFrame
    ) -> Self:
        """
        Pairs the six-minute mean of each series' kept readings at each
        instant both hold with the air temperature read at that instant,
        keeping only an air temperature none of NOAA's three range and
        rate checks flagged, then drops each instant whose difference sits
        further from the median than ten median absolute deviations scaled
        to a normal standard deviation, a screen wide enough to keep any
        error the air temperature could drive and to drop a reading one
        sensor took off a passing boat or a wave.

        The sensor's elevation is the level the ultrasonic gauge reports
        where its sensor measures no distance, as `SeriesSchema.no_distance`
        finds it.

        Raises:
            ValueError: When the ultrasonic series never reports the level
                        of a reading that measured no distance.
        """
        sensor = ultrasonic.filter(SeriesSchema.no_distance())["navd88_meters"].max()

        if sensor is None:
            raise ValueError(
                f"{ultrasonic[KEY][0]} reports no level for a reading with no "
                f"distance, so the sensor's elevation is unknown"
            )

        binned = [
            (
                frame.filter(SeriesSchema.kept())
                     .group_by(col("time").dt.round("6m"))
                     .agg(col("navd88_meters").mean())
            )
            for frame in (ultrasonic, reference)
        ]
        joined = (
            binned[0].join(binned[1], on="time", suffix="_reference")
                     .join(
                         air.filter(
                             col("air_celsius").is_not_null()
                             & (col("coops_maximum") == 0)
                             & (col("coops_minimum") == 0)
                             & (col("coops_rate_of_change") == 0)
                         ).select("time", "air_celsius"),
                         on = "time"
                     )
                     .with_columns(
                         difference = col("navd88_meters") - col(
                             "navd88_meters_reference"
                         )
                     )
                     .sort("time")
        )
        median = joined["difference"].median()
        spread = median_abs_deviation(joined["difference"].to_numpy(), scale="normal")
        kept   = joined.filter((col("difference") - median).abs() <= 10 * spread)

        return cls(
            air_station = air[KEY][0],
            paired = kept.select("time", "difference", "air_celsius", "navd88_meters"),
            reference     = reference[KEY][0],
            screened      = joined.height - kept.height,
            sensor_navd88 = sensor,
            station       = ultrasonic[KEY][0]
        )

    def sensitivity(self, config: PipelineConfig) -> DataFrame:
        """
        Fits the difference against every column of `design` and reports
        each term `TERMS` names beside the variance the whole fit explains
        and the spread it leaves.

        Args:
            config: The settings naming the resamples and the seed.
        """
        difference         = self.paired["difference"].to_numpy()
        coefficients, half = self.fitted(config, self.design)
        residuals          = difference - self.design @ coefficients

        return DataFrame(
            {
                "air_station"    : self.air_station,
                "coefficient"    : coefficients[1:],
                "coefficient_ci" : half[1:],
                "reference"      : self.reference,
                "explained"      : 1 - residuals.var() / difference.var(),
                "term"           : TERMS,
                "residual_rmsd"  : sqrt((residuals**2).mean()),
                KEY              : self.station
            }
        )

    def sizes(self, passes: Iterable[datetime]) -> DataFrame:
        """
        Measures the error's size across every paired reading and at the
        reading nearest each pass, the instant rounded to six minutes, each
        reading's daily part read as its departure from the mean of every
        paired reading that day, and leaves out the passes' row where no
        pass falls on a paired reading.

        Args:
            passes: The instants SWOT crossed the gauge.
        """
        mean  = self.paired["difference"].mean()
        dated = self.paired.with_columns(
            daily = col("difference") - (
                col("difference")
                .mean()
                .over(col("time").dt.date())
            )
        )
        crossed = dated.join(
            (
                DataFrame({"time": list(passes)}, schema={"time": dated.schema["time"]})
                .select(col("time").dt.round("6m"))
                .unique()
            ),
            on = "time"
        )
        stacked = concat(
            [
                crossed.with_columns(sampled=lit("passes")),
                dated.with_columns(sampled=lit("readings"))
            ]
        )
        monthly = (
            stacked.group_by("sampled", col("time").dt.truncate("1mo"))
                   .agg(col("difference").mean())
                   .group_by("sampled")
                   .agg(
                       seasonal = when(col("difference").count() > 1).then(
                           col("difference").max() - col("difference").min()
                       )
                   )
        )

        return (
            stacked.group_by("sampled")
                   .agg(
                       daily    = (col("daily")**2).mean().sqrt(),
                       offset   = col("difference").mean() - mean,
                       readings = col("difference").count().cast(Int64),
                       rmsd     = ((col("difference") - mean)**2).mean().sqrt()
                   )
                   .join(monthly, on="sampled")
                   .with_columns(
                       lit(self.station).alias(KEY),
                       reference = lit(self.reference),
                       screened  = lit(self.screened, Int64)
                   )
        )

    @staticmethod
    def sound(celsius: ndarray | float) -> ndarray | float:
        """
        Works out the speed of sound in air in meters per second at
        `celsius`, rising 0.6 m/s for each degree from 331.3 m/s at 0
        degrees.
        """
        return 331.3 + 0.6 * celsius
