"""
Holds `ReferenceCheck`, the check of the tide fit at one NOAA station
against the harmonic constants NOAA publishes for it, fitting each calendar
year NOAA's own analysis averages and, again, stretches of the station's
readings as long as each low-cost gauge's record, for the `checks` step in
`tidemark.analysis.tides.steps` to gather across the stations.
"""

from collections.abc import Mapping
from datetime        import date, timedelta
from functools       import cached_property
from os              import cpu_count
from polars          import DataFrame, Expr, Int64, arctan2, col, concat, lit
from pydantic        import BaseModel, InstanceOf
from threading       import Lock
from typing          import ClassVar

from tidemark.analysis.geodesy.sphere   import wrapped
from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.pipeline.config  import Span
from tidemark.analysis.tides.fits       import Tide, hourly_means, spanned
from tidemark.analysis.tides.frames     import CHECKED, ReferenceSchema, ShortenedSchema
from tidemark.site.identity.logs        import pool
from tidemark.sources.gauges.frames     import SeriesSchema
from tidemark.sources.gauges.series     import GaugeSeries

PARALLEL = 4
"""
The fewest tide fits at which `fit_all` dispatches cuts across a process
pool rather than solving inline.
"""

POOL_LOCK = Lock()
"""
Serializes process-pool creation across concurrent station threads so only
one pool of worker processes runs at a time.
"""


class ReferenceCheck(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One NOAA station's series beside the constants NOAA publishes for it and
    the calendar years NOAA's analysis spans.
    """

    constants: InstanceOf[DataFrame]
    """
    NOAA's amplitude and Greenwich phase lag of each constituent `CHECKED`
    names at the station, under `constituent`, `amplitude`, and `phase`.
    """

    latitude: float
    """
    The station's latitude in degrees north, which sets the nodal
    corrections.
    """

    series: GaugeSeries
    """
    The station's series.
    """

    years: list[int]
    """
    Each calendar year NOAA's analysis spans, both ends included.
    """

    differences: ClassVar[dict[str, Expr]] = {
        "amplitude_difference" : col("amplitude") - col("noaa_amplitude"),
        "phase_difference"     : wrapped(col("phase") - col("noaa_phase"))
    }
    """
    How far a fit's amplitude, in meters, and its Greenwich phase lag, in
    degrees wrapped to the half turn either side of zero, depart from NOAA's.
    """

    @cached_property
    def hourly(self) -> DataFrame:
        """
        Reads the hourly six-minute means of `readings` once, so each year
        and each shortened stretch slices them instead of re-averaging the
        six-minute series.
        """
        return hourly_means(self.readings)

    @cached_property
    def noaa(self) -> DataFrame:
        """
        Reads NOAA's constants under `constituent`, `noaa_amplitude`, and
        `noaa_phase`.
        """
        return self.constants.select(
            "constituent",
            noaa_amplitude = "amplitude",
            noaa_phase     = "phase"
        )

    @cached_property
    def readings(self) -> DataFrame:
        """
        Reads the station's series over `years`, leaving out each reading
        with no level, each a QARTOD test failed, and each at the level
        a sensor reports when it measures no distance, `time` beside
        `navd88_meters`.
        """
        return (
            self.series.frame(
                Span(date(self.years[0], 1, 1), date(self.years[-1], 12, 31))
            )
            .filter(SeriesSchema.kept())
            .select("time", "navd88_meters")
        )

    @property
    def references(self) -> DataFrame:
        """
        Sets the vector average of one fit for each of `years` against
        NOAA's constants, as NOAA's comment on each constant names its own
        analysis a vector average of yearly ones.

        Returns:
            One row for each constituent `CHECKED` names that a fit kept,
            the averaged amplitude and phase lag beside NOAA's and the
            difference of each, and how many years were fit, and none where
            no year holds enough readings to fit.
        """
        fits = fit_all(
            cuts     = spanned(self.hourly, self.years),
            latitude = self.latitude,
            station  = self.series.station
        )

        if not fits:
            return ReferenceSchema.empty()

        return (
            self.averaged(concat(fits))
            .join(self.noaa, on="constituent")
            .with_columns(
                **self.differences,
                station = lit(self.series.station),
                years   = lit(len(fits), Int64)
            )
            .select(ReferenceSchema.columns())
        )

    @staticmethod
    def averaged(constituents: DataFrame) -> DataFrame:
        """
        Averages each constituent `CHECKED` names across fits as vectors,
        each fit's amplitude at its phase lag, so the averaged amplitude is
        the length of the mean vector and the averaged lag its direction.

        Returns:
            One row for each such constituent, under `constituent`,
            `amplitude`, and `phase`.
        """
        lag = col("phase").radians()

        return (
            constituents.filter(col("constituent").is_in(CHECKED))
            .group_by("constituent")
            .agg(
                cosine = (col("amplitude") * lag.cos()).mean(),
                sine   = (col("amplitude") * lag.sin()).mean()
            )
            .select(
                "constituent",
                amplitude = (col("cosine").pow(2) + col("sine").pow(2)).sqrt(),
                phase     = arctan2("sine", "cosine").degrees() % 360
            )
            .sort("constituent")
        )

    def cuts(self, days: int) -> list[DataFrame]:
        """
        Partitions `hourly` into consecutive whole stretches of `days`
        starting at the first reading of `readings`, leaving out any
        trailing partial stretch.
        """
        if self.readings.is_empty() or self.hourly.is_empty():
            return []

        first, last = self.readings["time"].min(), self.readings["time"].max()
        stretch     = timedelta(days=days)

        return (
            self.hourly.with_columns(
                stretch = (col("time") - first).dt.total_seconds()
                // stretch.total_seconds()
            )
            .filter(col("stretch") >= 0, col("stretch") < (last - first) // stretch)
            .partition_by("stretch", include_key=False, maintain_order=True)
        )

    def fitted(self, readings: DataFrame) -> Tide | None:
        """
        Fits the station's tide from `readings`, or none where their hourly
        values span less than `Tide.shortest`.
        """
        return Tide.solved(
            latitude = self.latitude,
            readings = readings,
            station  = self.series.station
        )

    def shortened(self, lengths: Mapping[str, int]) -> DataFrame:
        """
        Sets the stretches `stretched` fits as long as each record `lengths`
        names against NOAA's constants, once for each gauge whose record is
        that long.

        Args:
            lengths: The days each low-cost gauge's record spans, under the
                     gauge's key.

        Returns:
            One row for each gauge and constituent `CHECKED` names, as
            `ShortenedSchema` lays them out, and none for a gauge whose
            record no stretch of the readings fits.
        """
        unique_days = sorted(set(lengths.values()))
        grouped     = [(days, self.cuts(days)) for days in unique_days]
        fitted      = fit_all(
            cuts      = [cut for _, cuts in grouped for cut in cuts],
            keep_none = True,
            latitude  = self.latitude,
            station   = self.series.station
        )
        by_days = {}
        offset  = 0

        for days, cuts in grouped:
            span       = len(cuts)
            group_fits = [
                fit
                for fit in fitted[offset : offset + span]
                if fit is not None
            ]
            offset += span

            if (checked := self.summarized(days, group_fits)) is not None:
                by_days[days] = checked

        return ShortenedSchema.stacked(
            by_days[days].with_columns(gauge=lit(gauge))
            for days in unique_days
            if days in by_days
            for gauge, spans in lengths.items()
            if spans == days
        )

    def stretched(self, days: int) -> DataFrame | None:
        """
        Fits the station's readings over `years` in consecutive stretches
        of `days`, from the first reading on and leaving out a last stretch
        shorter than the rest, and sets each constituent `CHECKED` names
        that the stretches keep against NOAA's constants.

        Returns:
            One row for each such constituent, the root-mean-square
            difference of the stretches' amplitudes and phase lags from
            NOAA's, beside how many stretches were fit and how many kept the
            constituent, or `None` where no stretch holds enough readings
            to fit.
        """
        return self.summarized(
            days,
            fit_all(self.cuts(days), self.latitude, self.series.station)
        )

    def summarized(self, days: int, fits: list[DataFrame]) -> DataFrame | None:
        """
        Summarizes the constituent tables `fits` of consecutive stretches of
        `days` against NOAA's constants, or `None` where `fits` is empty.
        """
        if not fits:
            return None

        kept = (
            concat(fits)
            .filter(col("constituent").is_in(CHECKED))
            .join(self.noaa, on="constituent")
            .with_columns(**self.differences)
            .group_by("constituent")
            .agg(
                amplitude_rmsd = rms(col("amplitude_difference")),
                phase_rmsd     = rms(col("phase_difference")),
                resolved       = col("constituent").len().cast(Int64)
            )
        )

        return (
            DataFrame({"constituent": CHECKED})
            .join(kept, how="left", on="constituent")
            .with_columns(
                col("resolved").fill_null(0),
                days      = lit(days, Int64),
                station   = lit(self.series.station),
                stretches = lit(len(fits), Int64)
            )
        )


def fit_all(
    cuts      : list[DataFrame],
    latitude  : float,
    station   : str,
    *,
    keep_none : bool = False
) -> list[DataFrame | None]:
    """
    Fits the tide on each hourly slice in `cuts`, dispatching across a
    process pool once `cuts` reaches `PARALLEL`.
    """
    tasks = [(latitude, cut, station) for cut in cuts]

    if len(tasks) >= PARALLEL and (cpu_count() or 1) > 1:
        with POOL_LOCK, pool() as cores:
            results = list(cores.map(fit_cut, tasks))
    else:
        results = [fit_cut(task) for task in tasks]

    if keep_none:
        return results

    return [fit for fit in results if fit is not None]


def fit_cut(task: tuple[float, DataFrame, str]) -> DataFrame | None:
    """
    Fits one hourly slice and returns its constituent table, or `None` where
    the slice spans less than `Tide.shortest`.
    """
    fit = Tide.solved(
        latitude = task[0],
        readings = task[1],
        station  = task[2]
    )

    return None if fit is None else fit.constituents
