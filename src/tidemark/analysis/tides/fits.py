"""
Holds `Tide`, the harmonic fit of one gauge's water levels that UTide solves
from the six-minute mean of its screened readings at each hour, beside the
tide the fit predicts at any instants, the readings left once that tide is
out, and each instant's time from the nearest predicted high water, for the
steps in `tidemark.analysis.tides.steps` to read.
"""

from collections.abc import Collection, Iterable
from datetime        import timedelta
from numpy           import (
    arange, concatenate, diff, flatnonzero, full, greater_equal, nan, ndarray, setdiff1d,
    union1d, where
)
from polars          import DataFrame, Series, col, datetime_ranges, duration, lit
from pydantic        import BaseModel, InstanceOf
from scipy.signal    import argrelextrema
from typing          import ClassVar, Self
from utide           import reconstruct, solve, ut_constants
from utide.utilities import Bunch

from tidemark.sources.gauges.frames import Instant


class Tide(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge's tide, as UTide's robust fit of its six-minute means at each
    hour sets it out in the constituents the record's length resolves.

    UTide implements the harmonic analysis Codiga (2011) describes for
    a series with gaps at irregular times, solving it by iteratively
    reweighted least squares so a spike the screens missed weighs less, with
    the nodal corrections the station's latitude sets and Greenwich phase
    lags. Under `constit="auto"` it keeps each constituent the conventional
    Rayleigh criterion of 1 separates from a neighbor of larger equilibrium
    amplitude over the record's length, the decision tree of Foreman (1977)
    the report sets out in its section II.D.1.a.
    """

    coefficients: InstanceOf[Bunch]
    """
    The solution `utide.solve` returns, holding each constituent's name,
    amplitude, Greenwich phase, and their confidence intervals beside the
    mean and the trend.
    """

    station: str
    """
    The key the station catalog files the gauge under.
    """

    radiational: ClassVar[tuple[str, ...]] = ("S1", "SA", "SSA")
    """
    The constituents whose periods match the day and the year of the
    weather, the solar daily S1, the annual SA, and the semiannual SSA,
    which the NOAA Tide and Current Glossary counts among the radiational
    tides and says mostly reflect yearly meteorological variations
    influencing sea level.
    """

    shortest: ClassVar[timedelta] = timedelta(hours=354.37)
    """
    The shortest span a fit reads, the 14.77 days the conventional Rayleigh
    criterion of 1 takes to separate M2 from S2, one over the difference of
    their frequencies of 1/12.4206 and 1/12 cycles an hour.
    """

    step: ClassVar[int] = 10
    """
    The minutes between the samples `coarse` predicts first.
    """

    bracketed: ClassVar[int] = 4
    """
    The fewest `step`s in the period of the fastest constituent a fit
    holds for `coarse` to sample it, where ST35, the fastest in UTide's
    table, holds 12 at its period of 2.05 hours.
    """

    slice: ClassVar[int] = 20_000
    """
    The most instants one call to `utide.reconstruct` predicts, about a
    quarter of a gigabyte, since its memory grows by about 9 kB with each
    instant.
    """

    @property
    def constituents(self) -> DataFrame:
        """
        Sets out each constituent the fit keeps.

        Returns:
            One row per constituent beside the gauge's key, holding its
            name, its amplitude and the half width of the amplitude's 95%
            confidence interval in meters, and its Greenwich phase lag and
            that half width in degrees.
        """
        fit = self.coefficients

        return DataFrame(
            {
                "amplitude"    : fit.A,
                "amplitude_ci" : fit.A_ci,
                "constituent"  : fit.name.astype(str),
                "phase"        : fit.g,
                "phase_ci"     : fit.g_ci
            }
        ).with_columns(station=lit(self.station))

    @property
    def long_period(self) -> ndarray:
        """
        Marks each constituent the fit keeps that is long-period, its first
        Doodson number, the species counting its cycles in a lunar day, zero
        in the table of constituents UTide reads from Foreman (1977), which
        covers SA, SSA, MSM, MM, MSF, and MF beside Z0, the mean, which
        `constit="auto"` never picks.

        Returns:
            One flag per constituent, in the order of `coefficients`.
        """
        return ut_constants.const.doodson[self.coefficients.aux.lind, 0] == 0

    def phased(self, times: Series) -> Series:
        """
        Measures how far each of `times` sits from the nearest high water
        the fit predicts, each high water the highest of the predicted tide
        on a grid of one minute over the twenty-six hours around each time.

        Returns:
            The minutes from that high water, negative before it and
            positive after it.
        """
        instants = DataFrame({"time": times.cast(Instant)})
        minute   = col("time").dt.truncate("1m")
        grid     = (
            instants.select(
                datetime_ranges(
                    minute - timedelta(hours=13),
                    minute + timedelta(hours=13),
                    interval = "1m"
                ).explode().unique().sort()
            )
            .to_series()
        )
        highs = (
            DataFrame({"high": grid, "tide": self.coarse(grid)})
            .filter(col("tide").peak_max())
            .select("high")
        )

        return (
            instants.with_row_index()
                    .sort("time")
                    .join_asof(
                        highs,
                        left_on  = "time",
                        right_on = "high",
                        strategy = "nearest"
                    )
                    .sort("index")
                    .select(
                        (col("time") - col("high")).dt.total_minutes(fractional=True)
                    )
                    .to_series()
                    .alias("high_water_minutes")
        )

    def coarse(self, grid: Series) -> Series:
        """
        Predicts the tide on `grid` where `phased` reads its highs, at every
        `step`-th minute of `grid` and at the ends of each run of whole
        minutes, then at every minute between the samples either side of
        each sampled maximum, a sample at least as high as both neighbors,
        and beside each end, leaving every other minute empty, which
        `peak_max` never keeps. A fit whose fastest constituent has a
        period under `bracketed` steps reads every minute, since a high
        may then fall between samples no sampled maximum brackets.

        Returns:
            The tide on `grid`, empty at each minute it skips.
        """
        if 60 / self.coefficients.aux.frq.max() < self.bracketed * self.step:
            return self.predicted(grid)

        minutes = grid.dt.epoch("s").to_numpy() // 60
        breaks  = flatnonzero(diff(minutes) != 1)
        ends    = union1d([0, grid.len() - 1], concatenate([breaks, breaks + 1]))
        first   = union1d(arange(0, grid.len(), self.step), ends)
        tides   = full(grid.len(), nan)

        tides[first] = self.predicted(grid.gather(first)).to_numpy()
        tops         = argrelextrema(tides[first], greater_equal)[0]
        beside       = concatenate([ends - 1, ends, ends + 1]).clip(0, grid.len() - 1)
        second       = setdiff1d(
            concatenate(
                [
                    beside,
                    *(
                        arange(low, high + 1)
                        for low, high in zip(
                            first[(tops - 1).clip(0)],
                            first[(tops + 1).clip(max=first.size - 1)],
                            strict = True
                        )
                    )
                ]
            ),
            first
        )
        tides[second] = self.predicted(grid.gather(second)).to_numpy()

        return Series("tide", tides, nan_to_null=True)

    def predicted(self, times: Series, *, leaving: Collection[str] = ()) -> Series:
        """
        Predicts the gauge's tide at each of `times` through
        `utide.reconstruct`, adding the fit's mean and trend to every
        constituent whose signal-to-noise ratio reaches 2, the function's
        own default, as `utide.solve` reports that ratio, over at most
        `slice` instants at a time.

        Args:
            times: The instants to predict at.
            leaving: The constituents left out of the prediction, by name.

        Returns:
            The tide in meters above the datum the fit's readings sit on.
        """
        fit      = self.coefficients
        instants = times.cast(Instant).to_numpy()
        kept     = [
            name
            for name, ratio in zip(fit.name, fit.SNR, strict=True)
            if ratio >= 2 and name not in leaving
        ]

        return Series(
            "tide",
            concatenate(
                [
                    reconstruct(
                        instants[start : start + self.slice],
                        fit,
                        constit = kept,
                        verbose = False
                    ).h
                    for start in range(0, instants.size, self.slice)
                ]
            )
        )

    def residual(self, readings: DataFrame) -> DataFrame:
        """
        Takes the predicted tide out of each of `readings`, which hold
        `time` and `navd88_meters`.

        Returns:
            The readings beside `tide` and, under `residual`, the non-tidal
            level, the reading less the tide, which holds the surge and the
            weather.
        """
        return readings.with_columns(
            tide = self.predicted(readings["time"])
        ).with_columns(
            residual = col("navd88_meters") - col("tide")
        )

    @classmethod
    def solved(cls, latitude: float, readings: DataFrame, station: str) -> Self | None:
        """
        Fits the tide of `readings` through `utide.solve`, from the hourly
        values `hourly_means` takes of them set on every hour between the
        first and the last, an hour holding none left empty.

        Under times spaced evenly, `utide.solve` fits the values an hour
        holds and estimates the noise behind each constituent's confidence
        interval from the FFT of the residuals interpolated across the empty
        hours.

        Args:
            latitude: The gauge's latitude in degrees north, which sets the
                      nodal corrections.
            readings: The gauge's screened readings, `time` beside
                      `navd88_meters`.
            station: The key the station catalog files the gauge under.

        Returns:
            The fit, or `None` where the hourly values span less than
            `shortest`.
        """
        values = hourly_means(readings)

        if not cls.spans(values):
            return None

        values = values.upsample("time", every="1h")

        return cls(
            coefficients = solve(
                values["time"].to_numpy(),
                values["navd88_meters"].to_numpy(),
                conf_int = "linear",
                constit  = "auto",
                lat      = latitude,
                method   = "robust",
                verbose  = False
            ),
            station = station
        )

    @classmethod
    def spans(cls, values: DataFrame) -> bool:
        """
        Reads whether the hourly `values` span at least `shortest`.
        """
        times = values["time"]

        return not times.is_empty() and times.max() - times.min() >= cls.shortest

    def tidal(self, times: Series) -> Series:
        """
        Predicts the gauge's short-period tide at each of `times` as
        `predicted` does, with the fit's mean and trend held at zero, so
        the tide reads about the level the gauge's water sits at, as a tide
        model's does, and the amplitude of each `long_period` constituent
        held at zero, so the tide holds the diurnal and faster constituents
        alone.

        Returns:
            The tide in meters about the fit's mean.
        """
        fit = self.coefficients

        return self.model_copy(
            update = {
                "coefficients": Bunch(
                    fit,
                    A     = where(self.long_period, 0.0, fit.A),
                    mean  = 0.0,
                    slope = 0.0
                )
            }
        ).predicted(times)


def bed_level(readings: DataFrame) -> float:
    """
    Reads the level a dry bed sets on a gauge from its `readings`, the 95th
    percentile of its lowest reading on each day.
    """
    return readings.group_by(col("time").dt.date()).agg(
        col("navd88_meters").min()
    )["navd88_meters"].quantile(0.95)


def hourly_means(readings: DataFrame) -> DataFrame:
    """
    Takes one value per hour from `readings`, each the mean of the readings
    within three minutes of the hour and set at the hour, the center of
    those six minutes, leaving out an hour holding none.

    A mean over six minutes keeps 99.99% of the amplitude of the 12.42-hour
    M2 tide, as the gain of a running mean, the sine of pi times the window
    over the period divided by that same product, gives it, whereas a mean
    over the whole hour keeps 98.9%.

    Returns:
        The values, `time` beside `navd88_meters`.
    """
    return (
        readings.sort("time")
                .group_by_dynamic("time", every="1h", offset="-3m", period="6m")
                .agg(col("navd88_meters").mean())
                .with_columns(col("time") + duration(minutes=3))
    )


def spanned(readings: DataFrame, years: Iterable[int]) -> list[DataFrame]:
    """
    Cuts `readings` into each calendar year of `years`, in UTC, leaving out
    a year holding none, in the order the readings run.
    """
    return (
        readings.with_columns(year=col("time").dt.year())
                .filter(col("year").is_in(list(years)))
                .partition_by("year", include_key=False, maintain_order=True)
    )
