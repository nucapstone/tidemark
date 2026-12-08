"""
Holds `Heads`, which reads the head of each pass at each gauge
`PipelineConfig.heads` names, how far the water the pass's pixels see stands
above the water at the gauge at the pass's instant, from the source the
setting names, for the `heads` step in `tidemark.analysis.tides.steps` to
return and `Pairing.leveled` to add to the gauge's level, and `Waters`,
the water a transfer sets at each pixel and at the gauge, which the sweep
`tidemark run sweep` computes reads under each transfer of its grid.
"""

from numpy           import deg2rad, exp, ndarray
from polars          import DataFrame, Float64, LazyFrame, Series, col, duration, lit
from pydantic        import BaseModel, InstanceOf
from typing          import Literal
from utide           import solve
from utide.harmonics import ut_E
from utide.utilities import Bunch

from tidemark.analysis.pipeline.config   import Days, Head, HeadSource, PipelineConfig, Span
from tidemark.analysis.tides.databases   import TidalDatabase
from tidemark.analysis.tides.fits        import Tide
from tidemark.analysis.tides.frames      import HeadFrame, HeadSchema
from tidemark.sources.gauges.frames      import Instant, KEY, SeriesSchema, StationFrame
from tidemark.sources.gauges.nowcasts    import GomofsNowcasts
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.series      import GaugeSeries
from tidemark.sources.swot.heights       import Gathered

PASS_KEYS = ["cycle_number", "pass_number"]
"""
The columns naming one pass over a gauge.
"""

GREGORIAN = 719_163
"""
The days UTide counts from the first day of year 1, as day 1, to the Unix
epoch, which it adds to the days since the epoch to read an instant.
"""


class Waters(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The passes over each gauge and what a transfer reads of the water at the
    gauge and at each pixel of each pass, the tide fitted to the gauge's own
    readings and GoMOFS's water level.
    """

    config: PipelineConfig
    """
    The settings naming each gauge's head and the farthest GoMOFS's nearest
    wet cell may sit from a gauge.
    """

    nowcasts: frozendict[str, GomofsNowcasts]
    """
    GoMOFS's water level around each gauge, by its key in the station
    catalog, which a head or a transfer read from `GOMOFS` reads.
    """

    nowcasts: frozendict[str, GomofsNowcasts]
    """
    GoMOFS's water level around each gauge, by its key in the station
    catalog, which a head read from `GOMOFS` reads.
    """

    passes: InstanceOf[DataFrame]
    """
    Each pass at each gauge, its keys beside its instant.
    """

    series: frozendict[str, GaugeSeries]
    """
    Each gauge's series, by its key in the station catalog, which a head
    read from `EC2015` or `FES` fits.
    """

    stations: InstanceOf[DataFrame]
    """
    The gauges whose water is read, as the station catalog places them.
    """

    def cell(self, station: str) -> tuple[int, float]:
        """
        Finds the wet cell of GoMOFS's grid nearest the gauge `station`
        names, by its row in the file of cells, and how far it lies in
        meters.

        Raises:
            FileNotFoundError: When the directory holds no GoMOFS cells
                               around the gauge.
        """
        place                = self.stations.filter(col(KEY) == station)
        (cell,), (distance,) = self.nowcasts[station].nearest(
            latitude  = place["latitude"].to_numpy(),
            longitude = place["longitude"].to_numpy()
        )

        return cell, distance

    def gauged(
        self,
        source  : Literal[HeadSource.FES, HeadSource.GOMOFS],
        station : str
    ) -> DataFrame:
        """
        Reads the water `source` sets at the gauge `station` names at the
        instant of each pass over it, under `FES` the tide `tide` fits
        there, about the fit's mean, as `Tide.tidal` predicts it, and under
        `GOMOFS` the water level GoMOFS nowcasts at the gauge's nearest wet
        cell, interpolated linearly in time between the hourly fields on
        either side, NaN at a pass whose fields the directory lacks, as one
        NCEI's archive does not hold.

        Returns:
            Each pass's keys beside `gauge`, in meters.

        Raises:
            FileNotFoundError: When the directory holds no GoMOFS cells
                               around the gauge.
            ValueError: When the gauge's readings are too short to fit, or
                        GoMOFS refuses the gauge, as `refused` reads it.
        """
        passes = self.over(station)

        match source:
            case HeadSource.FES:
                return passes.with_columns(
                    gauge = self.tide(station).tidal(passes["time"])
                )
            case HeadSource.GOMOFS:
                if refusal := self.refused(station):
                    raise ValueError(refusal)

                return passes.with_columns(
                    gauge = self.nowcasts[station].levels(passes["time"])[
                        :, self.cell(station)[0]
                    ]
                )

    def over(self, station: str) -> DataFrame:
        """
        Narrows `passes` to the passes over `station`.
        """
        return self.passes.filter(col(KEY) == station).select(
            *PASS_KEYS,
            col("time").cast(Instant)
        )

    def reaches(self, station: str) -> bool:
        """
        Tells whether GoMOFS reaches the gauge `station` names, as `refused`
        reads it.

        Raises:
            FileNotFoundError: When the directory holds no GoMOFS cells
                               around the gauge.
        """
        return self.refused(station) is None

    def refused(self, station: str) -> str | None:
        """
        States why GoMOFS refuses the gauge `station` names, where its
        nearest wet cell lies farther from it than `max_cell_distance_m`, so
        its water is one the grid leaves dry.

        Returns:
            The reason, or none where GoMOFS reaches the gauge.

        Raises:
            FileNotFoundError: When the directory holds no GoMOFS cells
                               around the gauge.
        """
        _, distance = self.cell(station)

        if distance > (farthest := self.config.max_cell_distance_m):
            return (
                f"{station} sits {distance:,.0f} m from GoMOFS's nearest wet cell, "
                f"farther than the {farthest:,} m `max_cell_distance_m` allows"
            )

        return None

    def tide(self, station: str) -> Tide:
        """
        Fits the tide of `station` as `Tide.solved` fits a gauge's tide for
        the pairings, from the readings of its series the screens keep over
        the days its passes span.

        Raises:
            ValueError: When those readings span less than `Tide.shortest`.
        """
        times = self.over(station)["time"]
        place = self.stations.filter(col(KEY) == station).row(0, named=True)
        tide  = Tide.solved(
            latitude = place["latitude"],
            readings = (
                self.series[station]
                .frame(Span(times.min().date(), times.max().date()))
                .filter(SeriesSchema.kept())
                .select("time", "navd88_meters")
            ),
            station = station
        )

        if tide is None:
            raise ValueError(
                f"{station}'s readings over the days its passes span are too short "
                f"to fit its tide, which takes at least {Tide.shortest}"
            )

        return tide

    def watered(
        self,
        pixels  : DataFrame,
        source  : Literal[HeadSource.FES, HeadSource.GOMOFS],
        station : str
    ) -> DataFrame:
        """
        Reads the water `source` sets at each of `pixels`, the samples of
        the passes over the gauge `station` names, at the instant of the
        pass each belongs to, under `FES` its FES2022 ocean tide less its
        load tide, `tide_fes`, and under `GOMOFS` the water level GoMOFS
        nowcasts at its nearest wet cell, interpolated linearly in time
        between the hourly fields on either side, NaN at a pass whose fields
        the directory lacks.

        Args:
            pixels: The samples, each one's keys beside `tide_fes` under
                    `FES` and its position under `GOMOFS`.
            source: The source the water is read from.
            station: The gauge's key in the station catalog.

        Returns:
            The pixels in their order beside `water`, in meters.

        Raises:
            FileNotFoundError: When the directory holds no GoMOFS cells
                               around the gauge.
        """
        match source:
            case HeadSource.FES: return pixels.with_columns(water=col("tide_fes"))
            case HeadSource.GOMOFS:
                passes   = self.over(station)
                nowcasts = self.nowcasts[station]
                cells, _ = nowcasts.nearest(
                    latitude  = pixels["latitude"].to_numpy(),
                    longitude = pixels["longitude"].to_numpy()
                )
                rows = pixels.join(
                    passes.with_row_index("row"),
                    how            = "left",
                    maintain_order = "left",
                    on             = PASS_KEYS
                )["row"].to_numpy()

                return pixels.with_columns(
                    water = nowcasts.levels(passes["time"])[rows, cells]
                )


class Heads(Waters):
    """
    The passes over each gauge `PipelineConfig.heads` names and what each
    head's source reads.
    """

    database: TidalDatabase
    """
    The EC2015 tidal database, which a head read from `EC2015` reads.
    """

    pixels: InstanceOf[LazyFrame]
    """
    The samples each pass at each gauge reduces to its height, in the order
    the height reads them, each one's keys beside its instant, its position,
    its distance from the gauge and its parts east and north, its random
    error, its height on the reference the settings name, and its FES2022
    ocean tide, which a head read from `EC2015`, `FES`, or `GOMOFS` reads.
    """

    predictions: frozendict[str, CoopsPredictions]
    """
    The predicted tide at each harmonic station, by its CO-OPS identifier,
    which a head read from `NOAA` reads.
    """

    @property
    def frame(self) -> HeadFrame:
        """
        Reads the head of each pass at each gauge `PipelineConfig.heads`
        names, from the source each names.

        Returns:
            One row per pass at each such gauge, ordered by gauge and pass.
        """
        read = {
            HeadSource.EC2015 : self.ec2015,
            HeadSource.FES    : self.fes,
            HeadSource.GOMOFS : self.gomofs,
            HeadSource.NOAA   : self.noaa
        }

        return HeadSchema.stacked(
            read[head.source](head, station).with_columns(
                source  = lit(str(head.source)),
                station = lit(station)
            )
            for station, head in self.config.heads.items()
            if not self.over(station).is_empty()
        ).sort(KEY, *PASS_KEYS)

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
        pixels    = self.sampled(station, "time", "latitude", "longitude")
        gauge     = mesh.at(latitude=place["latitude"], longitude=place["longitude"])
        there     = mesh.at(
            latitude  = pixels["latitude"].to_numpy(),
            longitude = pixels["longitude"].to_numpy()
        )

        return (
            pixels.with_columns(
                water = synthesized(
                    constants = ours * there[:, columns] / gauge[:, columns],
                    fit       = fit,
                    names     = shared,
                    times     = pixels["time"]
                )
            )
            .group_by(PASS_KEYS)
            .agg(col("water").median())
            .join(
                passes.with_columns(
                    gauge = synthesized(
                        constants = ours,
                        fit       = fit,
                        names     = shared,
                        times     = passes["time"]
                    )
                ),
                on = PASS_KEYS
            )
            .select(*PASS_KEYS, head=col("water") - col("gauge"))
        )

    def fes(self, head: Head, station: str) -> DataFrame:
        """
        Reads each pass's head at `station` from FES2022, as `transferred`
        reads it under `FES`.

        Returns:
            Each pass's keys beside its head in meters.

        Raises:
            ValueError: When the gauge's readings over the days its passes
                        span are too short to fit.
        """
        return self.transferred(HeadSource.FES, station, "tide_fes")

    def gomofs(self, head: Head, station: str) -> DataFrame:
        """
        Reads each pass's head at `station` from GoMOFS, as `transferred`
        reads it under `GOMOFS`.

        GoMOFS names no surface its water level is measured from, the
        new-form standard name reading only a height above a geopotential
        datum, so the head reads only the difference of two cells of one
        field, in which the model's zero cancels while any mean slope the
        model carries between them stays.

        Returns:
            Each pass's keys beside its head in meters.

        Raises:
            FileNotFoundError: When the directory holds no cells around
                               the gauge.
            ValueError: When the gauge's nearest wet cell lies farther from
                        it than `max_cell_distance_m`.
        """
        return self.transferred(HeadSource.GOMOFS, station, "latitude", "longitude")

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
            *PASS_KEYS,
            head =
                self.predictions[head.station].at(times)
                - self.predictions[gauge].at(times)
        )

    def sampled(self, station: str, *columns: str) -> DataFrame:
        """
        Narrows `pixels` to the samples of the passes over `station`, each
        one's keys beside `columns`.
        """
        return (
            self.pixels.filter(col(KEY) == station)
                .select(*PASS_KEYS, *columns)
                .collect(engine="streaming")
        )

    def transferred(
        self,
        source   : Literal[HeadSource.FES, HeadSource.GOMOFS],
        station  : str,
        *columns : str
    ) -> DataFrame:
        """
        Reads each pass's head at `station` as the water `watered` sets at
        each of its pixels under `source`, reduced over the pixels the clip
        keeps through the reduction `config` names, as the pass's height
        reduces, less the water `gauged` sets at the gauge. A pass whose
        kept pixels holding the water give the reduction no value, as where
        none holds it or where they leave the gauge outside them under
        `LINEAR`, or whose gauge `gauged` sets no water at, is left out.

        The clip keeps the pixels the height keeps, since it reads their
        heights on the reference, so the head reads the water where the
        height was read. Where every kept pixel holds the water, the head
        equals taking each pixel's own water off its height before reducing,
        for every reduction but the median, which is not linear.

        Args:
            source: The source the water is read from.
            station: The gauge's key in the station catalog.
            columns: The columns of `pixels` `watered` reads under `source`.

        Returns:
            Each pass's keys beside its head in meters.
        """
        keys, stack = Gathered.stacked(
            self.watered(
                self.sampled(
                    station,
                    "distance",
                    "east",
                    "north",
                    "sample_uncertainty",
                    "time",
                    self.config.reference.column,
                    *columns
                ),
                source,
                station
            ),
            PASS_KEYS,
            self.config.reference,
            "water"
        )

        return (
            keys.with_columns(
                water = (
                    stack.clipped(self.config)
                         .beside("water")
                         .center(self.config)
                )
            )
            .join(self.gauged(source, station), on=PASS_KEYS)
            .select(*PASS_KEYS, head=col("water") - col("gauge"))
            .filter(col("head").is_not_nan())
        )

    def sampled(self, station: str, *columns: str) -> DataFrame:
        """
        Narrows `pixels` to the samples of the passes over `station`, each
        one's keys beside `columns`.
        """
        return (
            self.pixels.filter(col(KEY) == station)
                .select("cycle_number", "pass_number", *columns)
                .collect(engine="streaming")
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
    noaa = config.headed(HeadSource.NOAA)
    return sorted(
        {config.heads[station].station for station in noaa}
        | set(stations.filter(col(KEY).is_in(noaa))["coops_id"].drop_nulls())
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
