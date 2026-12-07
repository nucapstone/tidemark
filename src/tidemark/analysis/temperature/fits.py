"""
Holds `Warming`, the difference between a low-cost gauge's readings and a
reference reading the same water beside a NOAA station's air temperature,
with the fit of that difference against the air temperature, the hour of
day, and the season, its size across every reading and at the passes, and
the correction recomputing the speed of sound from the air temperature, for
the steps in `tidemark.analysis.temperature.steps` to read.
"""

from collections.abc import Iterable, Mapping
from datetime        import datetime, timedelta
from functools       import cached_property
from numpy           import array, column_stack, cos, ndarray, ones_like, pi, sin, sqrt
from numpy.linalg    import lstsq
from polars          import DataFrame, Float64, Int64, Series, String, all_horizontal, col, concat, date_range, lit
from polars          import when
from pydantic        import BaseModel, InstanceOf
from scipy.stats     import bootstrap
from typing          import Any, ClassVar, Self

from tidemark.analysis.geodesy.sphere     import Position
from tidemark.analysis.matchup.changes    import Change, Changes
from tidemark.analysis.pipeline.config    import PipelineConfig, Reduction, Span
from tidemark.analysis.temperature.frames import CorrectionSchema, TERMS
from tidemark.analysis.tides.fits         import Tide, bed_level
from tidemark.sources.gauges.frames       import AirFrame, KEY, SeriesFrame, SeriesSchema
from tidemark.sources.gauges.schemas      import CoopsStretch
from tidemark.sources.gauges.series       import GaugeSeries
from tidemark.sources.swot.schemas        import Reach


class Warming(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One low-cost gauge's readings less a reference's at each six-minute
    instant both keep, beside the air temperature a NOAA station read at
    that instant.

    The reference is a radar sensor at the same site or a NOAA station,
    whose water level sensor the station catalog names as acoustic or
    microwave, and its tide and the gauge's come out of the difference, so
    the difference carries the gauge's own error less any the reference's
    sensor carries, plus whatever the two disagree on for other reasons,
    which the intercept, the trend, and a step at each sensor change absorb.
    """

    air_station: str
    """
    The NOAA station whose air temperature the difference is read beside.
    """

    paired: InstanceOf[DataFrame]
    """
    One row per six-minute instant both series keep and the screen passes,
    holding `time`, `difference` in meters, `air_celsius`, the
    gauge's `navd88_meters`, and `sensor_navd88`, the elevation in meters
    above NAVD 88 of the gauge's sensor in place at that instant, empty
    where the gauge reports no level with no distance, read
    from the gauge's published series rather than a survey.
    """

    reference: str
    """
    The gauge or NOAA station the gauge is differenced against.
    """

    screened: int
    """
    The paired instants the screen dropped.
    """

    station: str
    """
    The low-cost gauge, as the station catalog files it.
    """

    changes: tuple[Change, ...] = ()
    """
    The sensor changes at either gauge, each fit as a step in the
    difference from the day after its last day.
    """

    shortest: ClassVar[timedelta] = timedelta(days=365.2422)
    """
    The shortest span of paired readings `between` fits, one tropical year,
    the period of the annual harmonic in `design`, which the Rayleigh
    criterion of 1 takes to separate that harmonic from the trend.
    """

    @cached_property
    def air(self) -> ndarray:
        """
        Reads the air temperature at each paired instant, in degrees
        Celsius.
        """
        return self.paired["air_celsius"].to_numpy()

    @cached_property
    def coefficients(self) -> ndarray:
        """
        Fits the difference on every column of `design` by least squares
        across every paired reading.
        """
        return lstsq(self.design, self.difference)[0]

    @cached_property
    def daily(self) -> ndarray:
        """
        Works out the daily part of the error in meters at each paired
        reading, the part of the difference the whole fit gives the hour of
        day and the air temperature less that part's mean over every paired
        reading that day.
        """
        return self.terms.select(
            col("hour") + col("air") - (col("hour") + col("air")).mean().over(
                col("time").dt.date()
            )
        ).to_series().to_numpy()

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
        intercept, followed by a column for each of `changes` that reads 1
        after the change's last day and 0 before it.
        """
        time = self.paired["time"]
        # Seconds in a day, and mean solar days in a tropical year.
        years  = (time.dt.epoch("s") / 86_400 / 365.2422).to_numpy()
        day    = 2 * pi * (time.dt.hour() + time.dt.minute() / 60).to_numpy() / 24
        season = 2 * pi * years

        # (n_readings, 7 + n_changes)
        return column_stack(
            [
                ones_like(self.air),
                self.air - self.air.mean(),
                cos(day),
                sin(day),
                cos(season),
                sin(season),
                years - years.mean(),
                *(
                    (time.dt.date() > change.days.end).cast(Float64).to_numpy()
                    for change in self.changes
                )
            ]
        )

    @cached_property
    def difference(self) -> ndarray:
        """
        Reads the gauge's level less the reference's at each paired instant,
        in meters.
        """
        return self.paired["difference"].to_numpy()

    @cached_property
    def distances(self) -> ndarray:
        """
        Works out the distance in meters from the sensor down to the water
        at each paired instant, the elevation of the sensor in place then
        less the level.
        """
        return (self.paired["sensor_navd88"] - self.paired["navd88_meters"]).to_numpy()

    @cached_property
    def physics(self) -> ndarray:
        """
        Works out the error in meters a sensor timing the echo at the mean
        air temperature's speed of sound would read into each level, the
        distance down to the water times the ratio of the speed `sound`
        gives at the air temperature to the speed at the mean less one, so a
        warmer day reads the water higher.
        """
        return self.distances * (self.sound(self.air) / self.sound(self.air.mean()) - 1)

    @cached_property
    def seasonal(self) -> ndarray:
        """
        Works out the seasonal part of the error in meters at each paired
        reading, the part of the difference the whole fit gives the annual
        harmonic plus the mean over every paired reading that month of the
        part it gives the air temperature.
        """
        return self.terms.select(
            col("season") + col("air").mean().over(col("time").dt.truncate("1mo"))
        ).to_series().to_numpy()

    @cached_property
    def stepped(self) -> ndarray:
        """
        Takes the step the whole fit gives each of `changes` out of the
        difference, in meters, so a sensor change moves no size.
        """
        steps = len(TERMS) + 1

        return self.difference - self.design[:, steps:] @ self.coefficients[steps:]

    @cached_property
    def terms(self) -> DataFrame:
        """
        Splits the part of the difference in meters the whole fit gives the
        air temperature, the hour of day, and the annual harmonic at each
        paired reading into `air`, `hour`, and `season`, beside `time`.
        """
        start = TERMS.index("air") + 1
        hour  = slice(TERMS.index("hour_cosine") + 1, TERMS.index("hour_sine") + 2)
        year  = slice(TERMS.index("season_cosine") + 1, TERMS.index("season_sine") + 2)

        return DataFrame(
            {
                "air"    : self.design[:, start] * self.coefficients[start],
                "hour"   : self.design[:, hour] @ self.coefficients[hour],
                "season" : self.design[:, year] @ self.coefficients[year],
                "time"   : self.paired["time"]
            }
        )

    @classmethod
    def between(
        cls,
        config : PipelineConfig,
        held   : Mapping[str, GaugeSeries],
        pair   : Mapping[str, Any]
    ) -> Self | None:
        """
        Reads the gauge and the reference `pair` names over the days the
        gauge's series holds and pairs them as `paired_from` does, beside
        the air temperature at the station `pair` names under `air_station`.

        Where the reference is that same station, the difference takes
        out both fitted tides, each fit as `Tide.solved` fits it from the
        series' kept readings over those days, and a gauge `dry_beds` names
        leaves out each reading at or below `bed_level` before both the fit
        and the pairing.

        Args:
            config: The settings naming the gauges reading a dry bed and the
                    screen's width.
            held: Each gauge's series, by its key.
            pair: One row of `nearest` or `located`, holding `station`,
                  `reference`, `air_station`, and both latitudes.

        Returns:
            The paired readings, or `None` where either tide spans less than
            `Tide.shortest` or the paired readings span less than `shortest`.
        """
        key, reference = pair[KEY], pair["reference"]
        extent         = held[key].ranges.extent
        span           = Span(extent.first.date(), extent.last.date())
        gauge          = held[key].frame(span)
        theirs         = held[reference].frame(span)
        tides          = None

        if key in config.dry_beds:
            gauge = gauge.filter(
                col("navd88_meters") > bed_level(gauge.filter(SeriesSchema.kept()))
            )
        if reference == pair["air_station"]:
            tides = tuple(
                Tide.solved(
                    latitude = latitude,
                    readings = frame.filter(SeriesSchema.kept()),
                    station  = station
                )
                for frame, latitude, station in (
                    (gauge, pair["latitude"], key),
                    (theirs, pair["reference_latitude"], reference)
                )
            )

            if None in tides:
                return None

        warmed = cls.paired_from(
            air       = held[pair["air_station"]].air.frame(),
            changes   = Changes.shipped().touching(key, reference),
            config    = config,
            gauge     = gauge,
            reference = theirs,
            tides     = tides
        )
        times = warmed.paired["time"]

        return warmed if times.max() - times.min() >= cls.shortest else None

    def correction(self, config: PipelineConfig) -> DataFrame:
        """
        Measures the share of the full correction the difference carries,
        as the slope of the difference on it beside an intercept, a trend,
        and a step at each of `changes`, and again beside every column of
        `design`, and the spread of the difference with those steps taken
        out, before and after the full correction. Where the sensor's
        elevation is unknown at any paired instant, the distance and so the
        correction are unknown, and the table holds no row.

        Args:
            config: The settings naming the resamples and the seed.
        """
        if self.paired["sensor_navd88"].has_nulls():
            return CorrectionSchema.empty()

        mean = self.air.mean()
        whole, whole_low, whole_high = self.fitted(
            config,
            column_stack([self.design, self.physics])
        )
        design = column_stack(
            [
                self.design[:, 0],
                self.physics,
                self.design[:, TERMS.index("trend") + 1 :]
            ]
        )
        share, low, high = self.fitted(config, design)

        return DataFrame(
            {
                "fitted_share"      : whole[-1],
                "corrected_rmsd"    : (self.stepped - self.physics).std(),
                "distance_m"        : self.distances.mean(),
                "fitted_share_high" : whole_high[-1],
                "fitted_share_low"  : whole_low[-1],
                "mean_air_celsius"  : mean,
                "reference"         : self.reference,
                "rmsd"              : self.stepped.std(),
                "share"             : share[1],
                "share_high"        : high[1],
                "share_low"         : low[1],
                KEY                 : self.station,
                "slope_m_per_celsius": self.distances.mean() * (
                    self.sound(mean + 1) / self.sound(mean) - 1
                )
            }
        )

    def fitted(
        self,
        config : PipelineConfig,
        design : ndarray
    ) -> tuple[ndarray, ndarray, ndarray]:
        """
        Fits the difference on the columns of `design` by least squares
        and resamples whole days with replacement for the 95% percentile
        interval of each coefficient, the draws seeded with the run's seed
        and the gauge's key. Each day's products of `design` with itself and
        with the difference are summed once, and each resample solves the
        sums of the days it draws.

        Returns:
            The coefficients, and the low and the high end of each one's
            interval.
        """
        squares  = array([design[rows].T @ design[rows] for rows in self.days])
        products = array([design[rows].T @ self.difference[rows] for rows in self.days])

        def solved(days: ndarray) -> ndarray:
            return lstsq(squares[days].sum(axis=0), products[days].sum(axis=0))[0]

        resampled = bootstrap(
            (range(len(self.days)),),
            solved,
            method      = "percentile",
            n_resamples = config.resamples,
            rng         = config.drawn(station=self.station),
            vectorized  = False
        ).confidence_interval

        return lstsq(design, self.difference)[0], resampled.low, resampled.high

    @classmethod
    def paired_from(
        cls,
        air       : AirFrame,
        config    : PipelineConfig,
        gauge     : SeriesFrame,
        reference : SeriesFrame,
        *,
        changes   : Iterable[Change]         = (),
        tides     : tuple[Tide, Tide] | None = None
    ) -> Self:
        """
        Pairs the six-minute mean of each series' kept readings at each
        instant both hold with the air temperature read at that instant,
        keeping only an air temperature none of NOAA's three range and
        rate checks flagged, leaves out every reading on a day `changes`
        spans before rounding its instant, takes the gauge's tide less the
        reference's out of each difference where `tides` holds both, each
        predicted without `Tide.radiational`, then drops each instant whose
        difference sits further from the median than the standard deviations
        `screen_deviations` names, each read as `Reduction.deviation` reads
        one.

        The sensor's elevation is the level the gauge reports where its
        sensor measures no distance, as `SeriesSchema.no_distance` finds
        it, read apart between each of the gauge's own changes, and a sensor
        raised or replaced sets a new elevation for each reading after
        it. Between two changes where the gauge reports no such level, the
        elevation stays empty.

        Args:
            config: The settings naming the screen's width.
            changes: The sensor changes at either gauge.
            tides: The gauge's fitted tide and the reference's.

        Raises:
            ValueError: When the two series share no instant beside an air
                        temperature.
        """
        changes = tuple(changes)
        station = gauge[KEY][0]
        spanned = [
            day
            for change in changes
            for day in date_range(change.days.start, change.days.end, eager=True)
        ]
        # Counts the gauge's own changes each reading falls after.
        era = sum(
            (
                (col("time").dt.date() > change.days.end).cast(Int64)
                for change in changes
                if station in change.stations
            ),
            lit(0, Int64)
        ).alias("era")
        sensors = DataFrame(
            [
                {
                    "era"           : era_of,
                    "sensor_navd88" : part.filter(SeriesSchema.no_distance())[
                        "navd88_meters"
                    ].max()
                }
                for (era_of,), part in (
                    gauge.filter(~col("time").dt.date().is_in(spanned))
                         .with_columns(era)
                         .partition_by("era", as_dict=True)
                         .items()
                )
            ],
            schema = {"era": Int64, "sensor_navd88": Float64}
        )

        mine, theirs = (
            (
                frame.filter(
                    SeriesSchema.kept(),
                    ~col("time").dt.date().is_in(spanned)
                )
                     .group_by(col("time").dt.round(CoopsStretch.step))
                     .agg(col("navd88_meters").mean())
            )
            for frame in (gauge, reference)
        )
        joined = (
            mine.join(theirs, on="time", suffix="_reference")
                .join(
                    air.drop_nulls("air_celsius")
                       .filter(
                           all_horizontal(
                               col(
                                   "coops_maximum",
                                   "coops_minimum",
                                   "coops_rate_of_change"
                               )
                               == 0
                           )
                       )
                       .select("time", "air_celsius"),
                    on = "time"
                )
                .with_columns(
                    era,
                    difference = col("navd88_meters") - col("navd88_meters_reference")
                )
                .join(sensors, how="left", on="era")
                .sort("time")
        )

        if joined.is_empty():
            raise ValueError(
                f"{station} and {reference[KEY][0]} share no instant beside an "
                f"air temperature {air[KEY][0]} read"
            )
        if tides is not None:
            gauge_tide, reference_tide = (
                tide.predicted(joined["time"], leaving=Tide.radiational)
                for tide in tides
            )
            joined = joined.with_columns(
                col("difference") - (gauge_tide - reference_tide)
            )

        median = joined["difference"].median()
        spread = Reduction.deviation(joined["difference"].to_numpy())
        kept   = joined.filter(
            (col("difference") - median).abs() <= config.screen_deviations * spread
        )

        return cls(
            air_station = air[KEY][0],
            changes     = changes,
            paired      = kept.select(
                "time",
                "difference",
                "air_celsius",
                "navd88_meters",
                "sensor_navd88"
            ),
            reference = reference[KEY][0],
            screened  = joined.height - kept.height,
            station   = station
        )

    def sensitivity(self, config: PipelineConfig) -> DataFrame:
        """
        Fits the difference against every column of `design` and reports
        each term `TERMS` names beside the variance the whole fit explains
        and the spread it leaves.

        Args:
            config: The settings naming the resamples and the seed.
        """
        coefficients, low, high = self.fitted(config, self.design)
        residuals               = self.difference - self.design @ coefficients
        shown = slice(1, len(TERMS) + 1)

        return DataFrame(
            {
                "air_station"      : self.air_station,
                "coefficient"      : coefficients[shown],
                "coefficient_high" : high[shown],
                "coefficient_low"  : low[shown],
                "reference"        : self.reference,
                "explained"        : 1 - residuals.var() / self.stepped.var(),
                "term"             : TERMS,
                "residual_rmsd"    : sqrt((residuals**2).mean()),
                KEY                : self.station
            }
        )

    def sizes(self, passes: Iterable[datetime]) -> DataFrame:
        """
        Measures the error's size across every paired reading and at the
        reading nearest each pass, the instant rounded to six minutes, and
        leaves out the passes' row where no pass falls on a paired reading.
        The offset and the spread read the difference with the step at
        each of `changes` taken out, the daily size reads `daily`, and
        the seasonal size reads the monthly means of `seasonal` at these
        instants.

        Args:
            passes: The instants SWOT crossed the gauge.
        """
        dated = self.paired.with_columns(
            daily      = Series(self.daily),
            difference = Series(self.stepped),
            seasonal   = Series(self.seasonal)
        )
        mean    = dated["difference"].mean()
        crossed = dated.join(
            (
                DataFrame({"time": list(passes)}, schema={"time": dated.schema["time"]})
                .select(col("time").dt.round(CoopsStretch.step))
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
                   .agg(col("seasonal").mean())
                   .group_by("sampled")
                   .agg(
                       seasonal = when(col("seasonal").count() > 1).then(
                           col("seasonal").max() - col("seasonal").min()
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
                   .sort("sampled")
        )

    @staticmethod
    def sound(celsius: ndarray | float) -> ndarray | float:
        """
        Works out the speed of sound in air in meters per second
        at `celsius`, rising 0.6 m/s for each degree, the rate the
        HRXL-MaxSonar-WR datasheet gives, from 331.3 m/s at 0 degrees.
        """
        return 331.3 + 0.6 * celsius


def located(pairs: DataFrame, stations: DataFrame) -> DataFrame:
    """
    Places each pair of `pairs`, a gauge's `station` key beside the
    `reference` it is differenced against, from the positions `stations`
    holds, the great-circle distance taken on the sphere `Reach` measures a
    reach on.

    Returns:
        The pairs beside the `latitude` of the gauge and of the reference,
        `reference_distance_m`, and the gauge's catalog `sensor`.
    """
    return (
        pairs.join(stations.select(KEY, "sensor", "latitude", "longitude"), on=KEY)
             .join(
                 stations.select(
                     col(KEY, "latitude", "longitude").name.prefix("reference_")
                 ),
                 left_on  = "reference",
                 right_on = "reference_station"
             )
             .with_columns(
                 reference_distance_m = Reach.RADIUS * Position(
                     col("latitude"),
                     col("longitude")
                 ).separation(
                     Position(col("reference_latitude"), col("reference_longitude"))
                 )
             )
             .drop("longitude", "reference_longitude")
    )


def nearest(
    aired    : Iterable[str],
    gauges   : Iterable[str],
    stations : DataFrame
) -> DataFrame:
    """
    Pairs each low-cost gauge of `gauges`, a gauge `stations` marks as no
    anchor, with the nearest NOAA station of `aired`, ties going to the
    station key that sorts first.

    Args:
        aired: The NOAA stations whose air temperature the fetch holds.
        gauges: The gauges the fetch holds and the lab keeps.
        stations: Every gauge the catalog holds, its position, whether it is
                  an anchor, and its sensor.

    Returns:
        One row per gauge, as `located` places it.
    """
    return (
        located(
            pairs = stations.filter(~col("anchor"), col(KEY).is_in(list(gauges)))
                            .select(KEY)
                            .join(
                                DataFrame(
                                    {"reference": list(aired)},
                                    schema = {"reference": String}
                                ),
                                how = "cross"
                            ),
            stations = stations
        )
        .sort(KEY, "reference_distance_m", "reference")
        .group_by(KEY, maintain_order=True)
        .first()
    )
