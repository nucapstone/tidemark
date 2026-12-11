"""
Declares `MidasTable`, the vertical rate the Nevada Geodetic Laboratory's
MIDAS estimator measures at each GNSS station in the IGS20 frame, which
moves a pass's height on NAVD 88 at its instant back to the epoch GEOID18
is defined for, by the rate of the station chosen for each gauge. `tidemark
fetch gnss`, which the `data:fetch:gnss` task runs, seeds the table from
the newest release carrying it or downloads it into `data/gnss/`, and
`Velocity`, the rate of one station a shipped table read, which `Origins`
records so a check reads the rates a table was built from.
"""

from email.utils import parsedate_to_datetime
from polars      import DataFrame, Float64, String, col, read_lines, when
from pydantic    import BaseModel, Field
from typing      import ClassVar

from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange, decimal_year
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import PipelineConfig
from tidemark.sources.gauges.frames         import KEY
from tidemark.sources.services.schemas      import Fetched
from tidemark.sources.storage.releases      import Credit, Pack
from tidemark.sources.storage.store         import Dated, Source, Store
from tidemark.sources.swot.schemas          import Reach


class Velocity(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The up velocity of one GNSS station in IGS20, as NGL's table gave
    it when a table the package ships was built, beside each gauge that
    `MidasTable.chosen` chose the station for.
    """

    gauges: tuple[str, ...]
    """
    The key of each gauge reading its land motion from the station.
    """

    rate_up: float
    """
    The station's up velocity in meters a year in IGS20.
    """

    rate_up_sigma: float | None = None
    """
    The uncertainty of that velocity in meters a year, or `None` in a record
    written before a rebuild recorded one.
    """


class MidasTable(Dated):
    """
    The address of NGL's table of MIDAS velocities in the IGS20 frame
    and the day NGL last wrote it, which `Store.prepare` records as the
    `manifest.json` of `data/gnss/`.

    NGL's README at https://geodesy.unr.edu/velocities/midas.readme.txt
    gives the table's columns, meaning the station in the first, the
    span its series covers in years in the fifth, the up velocity and its
    uncertainty in meters a year in the eleventh and the fourteenth, and
    the station's latitude and longitude in degrees in the twenty-fifth
    and the twenty-sixth. Blewitt et al. 2016, doi:10.1002/2015JB012552,
    describe the estimator. IGS20 is the IGS's realization of ITRF2020, so
    a rate is moved into NAD83(2011) through the transformation PROJ reads
    from ITRF2020.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds NGL's table of MIDAS velocities in the IGS20 frame, "
            "unmodified, as `tidemark fetch gnss` downloaded it from NGL's server, "
            "beside the `manifest.json` recording the day NGL wrote it."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    each                 = "station"
    holds                = "NGL's table"
    pack: ClassVar[Pack] = Pack.GNSS
    source               = Source.GNSS
    written              = "written by NGL on"

    address: str = "https://geodesy.unr.edu/gps_timeseries/IGS20/midas/midas.IGS.txt"
    """
    Where NGL serves the table, which it rewrites every week.
    """

    velocities: frozendict[str, Velocity] | None = Field(default=None, exclude=True)
    """
    The velocity of each station a table the package ships read, under the
    station's name, which `to_reference` reads in place of the table where
    set, and which the directory's `manifest.json` leaves out.
    """

    def chosen(self, config: PipelineConfig, positions: DataFrame) -> DataFrame:
        """
        Chooses the GNSS station each position reads its land motion from,
        among the stations whose series spans `config.gnss_span_years`.

        A position takes the station with the smallest uncertainty in its
        up velocity within `config.gnss_radius_m`, the nearer of two equally
        uncertain, and where none lies inside that distance, the nearest
        station beyond it. Each distance is the great-circle distance on the
        sphere `Reach` measures a reach on.

        Args:
            config: The settings naming the distance and the span.
            positions: One row for each position, with its `latitude` and
                       `longitude` in degrees.

        Returns:
            One row for each position, beside `gnss_station`,
            `gnss_distance_m`, `span_years`, `rate_up`, and `rate_up_sigma`,
            the up velocity and its uncertainty in meters a year in IGS20.
        """
        inside = col("gnss_distance_m") <= config.gnss_radius_m

        return (
            positions.join(
                self.read().filter(col("span_years") >= config.gnss_span_years),
                how = "cross"
            )
            .with_columns(
                gnss_distance_m = Reach.RADIUS * Position(
                    col("latitude"),
                    col("longitude")
                ).separation(Position(col("gnss_latitude"), col("gnss_longitude")))
            )
            .sort(
                ~inside,
                (
                    when(inside).then(col("rate_up_sigma"))
                                .otherwise(col("gnss_distance_m"))
                ),
                "gnss_distance_m",
                "gnss_station"
            )
            .group_by("latitude", "longitude", maintain_order=True)
            .first()
            .select(
                "latitude",
                "longitude",
                "gnss_station",
                "gnss_distance_m",
                "span_years",
                "rate_up",
                "rate_up_sigma"
            )
        )

    def fetch(self, *, refresh: bool = False) -> bool:
        """
        Downloads the table into `data/gnss/` where that directory does not
        hold it yet from the same address, or under `refresh` in any case,
        recording the day NGL last wrote it.

        Args:
            refresh: Whether to download the table again, replacing the one
                     the directory holds.

        Returns:
            Whether this fetch downloaded the table, rather than keeping the
            one the directory held.

        Raises:
            HTTPError: When NGL's server refuses the request, as
                       `Fetched.answered` sets out.
        """
        if not refresh and self.kept:
            return False

        response = Fetched.answered(self.address)
        held     = self.model_copy(
            update = {
                "published": parsedate_to_datetime(
                    response.headers["Last-Modified"]
                ).date()
            }
        )

        Store().prepare(self.directory, held)
        held.write(response.content)

        return True

    def measured(
        self,
        config : PipelineConfig,
        gauges : DataFrame
    ) -> frozendict[str, Velocity]:
        """
        Records the velocity of the station `chosen` chooses for each gauge
        of `gauges`, which a rebuild writes beside the tables it built.

        Args:
            config: The settings `chosen` reads.
            gauges: One row for each gauge, with its key, its `latitude`,
                    and its `longitude` in degrees.

        Returns:
            The velocity of each station chosen, under the station's name,
            naming each gauge reading it in the order of their keys.
        """
        chosen = self.chosen(config, gauges.select("latitude", "longitude").unique())

        return frozendict(
            {
                row["gnss_station"]: Velocity(
                    gauges        = tuple(row[KEY]),
                    rate_up       = row["rate_up"],
                    rate_up_sigma = row["rate_up_sigma"]
                )
                for row in (
                    gauges.join(chosen, on=["latitude", "longitude"])
                          .group_by("gnss_station")
                          .agg(
                              col(KEY).sort(),
                              col("rate_up", "rate_up_sigma").first()
                          )
                          .sort("gnss_station")
                          .iter_rows(named=True)
                )
            }
        )

    def read(self) -> DataFrame:
        """
        Reads the station, the span, the up velocity, its uncertainty,
        and the position out of each line of the table, whose columns are
        separated by runs of spaces.

        The table writes each longitude as a negative number of degrees
        east, down to -360, which is read back between -180 and 180.

        Returns:
            One row for each station, beside `span_years`, `rate_up` and
            `rate_up_sigma` in meters a year, and `gnss_latitude` and
            `gnss_longitude` in degrees.

        Raises:
            FileNotFoundError: When `data/gnss/` does not hold the table,
                               naming the task that fetches it.
        """
        fields = col("line").str.extract_all(r"\S+").list

        return read_lines(self.held()).select(
            gnss_station   = fields.get(0),
            span_years     = fields.get(4).cast(Float64),
            rate_up        = fields.get(10).cast(Float64),
            rate_up_sigma  = fields.get(13).cast(Float64),
            gnss_latitude  = fields.get(24).cast(Float64),
            gnss_longitude = Reach.centered(fields.get(25).cast(Float64))
        )

    def recalled(self, frame: DataFrame) -> DataFrame:
        """
        Sets beside each gauge of `frame` the station `velocities` records
        for it and that station's up velocity beside its uncertainty, in
        place of the ones `chosen` reads out of the table.

        Args:
            frame: One row for each pass at each gauge, with the gauge's
                   key, `latitude`, and `longitude` in degrees.

        Returns:
            One row for each position, beside `gnss_station`, `rate_up`, and
            `rate_up_sigma`, however many gauges share it.
        """
        recorded = DataFrame(
            [
                {
                    "gnss_station"  : name,
                    "rate_up"       : velocity.rate_up,
                    "rate_up_sigma" : velocity.rate_up_sigma,
                    KEY             : gauge
                }
                for name, velocity in (self.velocities or {}).items()
                for gauge in velocity.gauges
            ],
            schema = {
                "gnss_station"  : String,
                "rate_up"       : Float64,
                "rate_up_sigma" : Float64,
                KEY             : String
            }
        )

        return (
            frame.select(KEY, "latitude", "longitude")
                 .unique(maintain_order=True)
                 .join(recorded, how="left", maintain_order="left", on=KEY)
                 .select(
                     "latitude",
                     "longitude",
                     "gnss_station",
                     "rate_up",
                     "rate_up_sigma"
                 )
                 .unique(maintain_order=True)
        )

    def to_reference(self, config: PipelineConfig, frame: DataFrame) -> DataFrame:
        """
        Moves each pass's height on NAVD 88 at the instant it was measured
        back to `GeoidGrid.EPOCH`, by the land's vertical motion at its
        gauge over the years between the two.

        A row is one pass at one gauge, after the samples
        `GeoidGrid.to_navd88` converted reduce to one height, since the
        motion is the land's beneath the gauge rather than the water's where
        a sample was measured, and reading each sample's own position would
        choose a station for each sample rather than one for the gauge.

        GEOID18 turns a height in NAD83(2011) at epoch 2010.00 into one on
        NAVD 88, as NGS states, so a gauge's NAVD 88 marks are read here as
        holding the land as it stood at that epoch, and land that has risen
        since lowers the gauge's reading of the same water by as much. The
        rate is the chosen station's up velocity in IGS20 beside the drift
        `FrameChange.drift` gives a point held still in ITRF2020 through
        NAD83(2011), which together give the land's rate in NAD83(2011).
        Where `velocities` is set, each gauge reads the station and the
        velocity recorded for it, as `recalled` sets them, in place of the
        ones `chosen` reads out of the table.

        Args:
            config: The settings `chosen` reads.
            frame: One row for each pass at each gauge, with the gauge's
                   key, the `longitude` and `latitude` of the gauge in
                   degrees, the UTC `time` the pass crossed it at, and its
                   `height_navd88` in meters.

        Returns:
            The frame beside the columns `chosen` or `recalled` adds,
            `rate_up_nad83`, the land's rate in meters a year in NAD83(2011),
            `land_shift`, the meters the motion adds, `land_shift_sigma`,
            its uncertainty, the rate's own over the same years, and
            `height_navd88_2010`, the height in meters on NAVD 88 at
            `GeoidGrid.EPOCH`.
        """
        stations = self.chosen(
            config,
            frame.select("latitude", "longitude").unique(maintain_order=True)
        ) if self.velocities is None else self.recalled(frame)
        drifts = FrameChange(source="EPSG:9989").drift(
            latitude  = stations["latitude"].to_numpy(),
            longitude = stations["longitude"].to_numpy()
        )
        years = decimal_year(col("time")) - GeoidGrid.EPOCH

        return (
            frame.join(
                stations.with_columns(rate_up_nad83=col("rate_up") + drifts),
                how            = "left",
                maintain_order = "left",
                on             = ["latitude", "longitude"]
            )
            .with_columns(
                land_shift       = -col("rate_up_nad83") * years,
                land_shift_sigma = col("rate_up_sigma") * years.abs()
            )
            .with_columns(height_navd88_2010=col("height_navd88") + col("land_shift"))
        )
