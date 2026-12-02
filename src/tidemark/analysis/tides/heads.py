"""
Holds `Heads`, which reads the head of each pass at each gauge
`PipelineConfig.heads` names, how far the water the pass's pixels see stands
above the water at the gauge at the pass's instant, from the source the
setting names, for the `heads` step in `tidemark.analysis.tides.steps` to
return and `Pairing.leveled` to add to the gauge's level.
"""

from numpy           import deg2rad, exp, ndarray
from polars          import DataFrame, Float64, LazyFrame, Series, col, duration, lit
from pydantic        import BaseModel, InstanceOf
from utide           import solve
from utide.harmonics import ut_E
from utide.utilities import Bunch

from tidemark.analysis.pipeline.config   import Days, Head, HeadSource, PipelineConfig
from tidemark.analysis.tides.databases   import TidalDatabase
from tidemark.analysis.tides.frames      import HeadFrame, HeadSchema
from tidemark.sources.gauges.frames      import Instant, KEY, SeriesSchema, StationFrame
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.series      import GaugeSeries

GREGORIAN = 719_163
"""
The days UTide counts from the first day of year 1, as day 1, to the Unix
epoch, which it adds to the days since the epoch to read an instant.
"""


class Heads(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The passes over each gauge `PipelineConfig.heads` names and what each
    head's source reads.
    """

    config: PipelineConfig
    """
    The settings naming each gauge's head.
    """

    database: TidalDatabase
    """
    The EC2015 tidal database, which a head read from `EC2015` reads.
    """

    passes: InstanceOf[DataFrame]
    """
    Each pass at each gauge, its keys beside its instant.
    """

    pixels: InstanceOf[LazyFrame]
    """
    The samples each pass at each gauge reduces to its height, each one's
    keys beside its instant and its position, which a head read from
    `EC2015` reads.
    """

    predictions: frozendict[str, CoopsPredictions]
    """
    The predicted tide at each harmonic station, by its CO-OPS identifier,
    which a head read from `NOAA` reads.
    """

    series: frozendict[str, GaugeSeries]
    """
    Each gauge's series, by its key in the station catalog, which a head
    read from `EC2015` fits.
    """

    stations: InstanceOf[DataFrame]
    """
    Every gauge the catalog holds.
    """

    @property
    def frame(self) -> HeadFrame:
        """
        Reads the head of each pass at each gauge `PipelineConfig.heads`
        names, from the source each names.

        Returns:
            One row per pass at each such gauge, ordered by gauge and pass.
        """
        read = {HeadSource.EC2015: self.ec2015, HeadSource.NOAA: self.noaa}

        return HeadSchema.stacked(
            read[head.source](head, station).with_columns(
                source  = lit(str(head.source)),
                station = lit(station)
            )
            for station, head in self.config.heads.items()
            if not self.over(station).is_empty()
        ).sort(KEY, "cycle_number", "pass_number")

    def ec2015(self, head: Head, station: str) -> DataFrame:
        """
        Reads each pass's head at `station` from the EC2015 tidal database,
        as the median over the pass's pixels of the gauge's fitted tide
        carried to each pixel at the pixel's own instant, less the fitted
        tide at the gauge at the pass's instant.

        `fitted` fits the gauge's constants, and each constituent the fit
        and the database share is carried to a pixel by multiplying its
        complex constant by the ratio of the database's constants at the
        pixel and at the gauge, each interpolated linearly in the element of
        the database's mesh holding it.

        Returns:
            Each pass's keys beside its head in meters.

        Raises:
            ValueError: When a pass's instant falls inside the days the
                        head fits.
        """
        passes = self.over(station)
        days   = head.fitted

        if inside := passes.filter(
            col("time").is_between(*days.instants, closed="left")
        ).height:
            raise ValueError(
                f"{inside} passes over {station} fall inside the days "
                f"{days.start} to {days.end} its head fits"
            )

        place = self.stations.filter(col(KEY) == station).row(0, named=True)
        fit   = fitted(
            days     = days,
            latitude = place["latitude"],
            series   = self.series[station]
        )
        mesh      = self.database.mesh
        shared    = [name for name in fit.name if name in mesh.names]
        columns   = [mesh.names.index(name) for name in shared]
        constants = fit.A * exp(1j * deg2rad(fit.g))
        ours      = constants[[list(fit.name).index(name) for name in shared]]
        pixels    = (
            self.pixels.filter(col(KEY) == station)
                .select("cycle_number", "pass_number", "time", "latitude", "longitude")
                .collect(engine="streaming")
        )
        gauge = mesh.at(latitude=place["latitude"], longitude=place["longitude"])
        there = mesh.at(
            latitude  = pixels["latitude"].to_numpy(),
            longitude = pixels["longitude"].to_numpy()
        )

        return (
            pixels.with_columns(
                tide = synthesized(
                    constants = ours * there[:, columns] / gauge[:, columns],
                    fit       = fit,
                    names     = shared,
                    times     = pixels["time"]
                )
            )
            .group_by("cycle_number", "pass_number")
            .agg(col("tide").median())
            .join(
                passes.with_columns(
                    gauge = synthesized(
                        constants = ours,
                        fit       = fit,
                        names     = shared,
                        times     = passes["time"]
                    )
                ),
                on = ["cycle_number", "pass_number"]
            )
            .select("cycle_number", "pass_number", head=col("tide") - col("gauge"))
        )

    def noaa(self, head: Head, station: str) -> DataFrame:
        """
        Reads each pass's head at `station` as NOAA's predicted tide at the
        harmonic station `head` names less its predicted tide at the gauge,
        both on MSL at the pass's instant.

        Returns:
            Each pass's keys beside its head in meters.

        Raises:
            ValueError: When NOAA operates no station at the gauge.
        """
        passes = self.over(station)
        gauge  = self.stations.filter(col(KEY) == station)["coops_id"].item()

        if gauge is None:
            raise ValueError(
                f"{station} is no NOAA station, so NOAA predicts no tide there"
            )

        times = passes["time"]

        return passes.select(
            "cycle_number",
            "pass_number",
            head =
                self.predictions[head.station].at(times)
                - self.predictions[gauge].at(times)
        )

    def over(self, station: str) -> DataFrame:
        """
        Narrows `passes` to the passes over `station`.
        """
        return self.passes.filter(col(KEY) == station).select(
            "cycle_number",
            "pass_number",
            col("time").cast(Instant)
        )


def fitted(days: Days, latitude: float, series: GaugeSeries) -> Bunch:
    """
    Fits harmonic constants to the six-minute means of the readings of
    `series` the screens keep over `days` through `utide.solve`, by ordinary
    least squares over the constituents its decision tree keeps, each mean
    the mean of the readings within three minutes of the sixth minute it
    sits at.

    Args:
        days: The days to fit.
        latitude: The gauge's latitude in degrees north, which sets the
                  nodal corrections.
        series: The gauge's series.

    Returns:
        The solution `utide.solve` returns.
    """
    means = (
        series.frame(days)
              .filter(SeriesSchema.kept())
              .sort("time")
              .group_by_dynamic("time", every="6m", offset="-3m", period="6m")
              .agg(col("navd88_meters").mean())
              .with_columns(col("time") + duration(minutes=3))
    )

    return solve(
        means["time"].to_numpy(),
        means["navd88_meters"].to_numpy(),
        conf_int = "none",
        constit  = "auto",
        lat      = latitude,
        method   = "ols",
        trend    = False,
        verbose  = False
    )


def predicted(config: PipelineConfig, stations: StationFrame) -> list[str]:
    """
    Names each harmonic station a head read from NOAA reads the predicted
    tide of, the one each names and the gauge's own, by its CO-OPS
    identifier, leaving out a gauge NOAA does not operate.

    Returns:
        Each identifier once, in sorted order.
    """
    noaa = {
        station: head
        for station, head in config.heads.items()
        if head.source is HeadSource.NOAA
    }
    return sorted(
        {head.station for head in noaa.values()}
        | set(stations.filter(col(KEY).is_in(list(noaa)))["coops_id"].drop_nulls())
    )


def synthesized(
    constants : ndarray,
    fit       : Bunch,
    names     : list[str],
    times     : Series
) -> Series:
    """
    Sums the tide of the constituents `names` at each of `times`, each
    constituent's complex constant, its amplitude in meters times the
    exponential of its Greenwich phase lag, read from `constants`, one row
    per time or one row for every time, with the nodal corrections and the
    astronomical arguments UTide's `reconstruct` reads for `fit`.

    Returns:
        The tide in meters about the fit's mean, one per time.
    """
    index = [list(fit.name).index(name) for name in names]
    aux   = fit.aux
    basis = ut_E(
        (
            times.cast(Instant)
                 .dt.epoch("us")
                 .to_numpy()
        ) / 86_400e6 + GREGORIAN,
        aux.reftime,
        aux.frq[index],
        aux.lind[index],
        aux.lat,
        [aux.opt.nodsatlint, aux.opt.nodsatnone, aux.opt.gwchlint, aux.opt.gwchnone],
        aux.opt.prefilt
    )

    return Series(
        "tide",
        (basis * constants.conjugate()).sum(axis=1).real,
        dtype = Float64
    )
