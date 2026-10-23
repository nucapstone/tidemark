"""
Declares `MidasTable`, the vertical rate the Nevada Geodetic Laboratory's
MIDAS estimator measures at each GNSS station in the IGS20 frame, which
moves a pass's height on NAVD 88 at its instant back to the epoch GEOID18
is defined for, by the rate of the station chosen for each gauge. `tidemark
fetch gnss`, which the `data:fetch:gnss` task runs, seeds the table from the
newest release carrying it or downloads it into `data/gnss/`.
"""

from datetime         import date
lazy from email.utils import parsedate_to_datetime
lazy from pathlib     import Path
lazy from polars      import DataFrame, Float64, col, read_lines, when
from typing           import ClassVar

lazy from tidemark.gauges.schemas       import Fetched
lazy from tidemark.geodesy.geoid        import GeoidGrid
lazy from tidemark.geodesy.realizations import FrameChange, decimal_year
lazy from tidemark.geodesy.sphere       import Position
lazy from tidemark.identity.terminal    import Item, Sheet
lazy from tidemark.pipeline.config      import PipelineConfig
from tidemark.storage.releases          import Credit, Pack
from tidemark.storage.store             import Download, Source, Store
lazy from tidemark.swot.schemas         import Reach


class MidasTable(Download):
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
        citation = (
            "Blewitt, G., W. C. Hammond, and C. Kreemer (2018), Harnessing the GPS "
            "data explosion for interdisciplinary science, Eos, 99. "
            "<https://doi.org/10.1029/2018EO104623>"
        ),
        cut = (
            "This tar holds NGL's table of MIDAS velocities in the IGS20 frame, "
            "unmodified, as `tidemark fetch gnss` downloaded it from NGL's server, "
            "beside the `manifest.json` recording the day NGL wrote it."
        ),
        producer = (
            "The table is produced by the Nevada Geodetic Laboratory (NGL) at the "
            "University of Nevada, Reno, from the GNSS stations whose data it "
            "processes."
        ),
        quoted = (
            "Henceforth please use the following for citation of our data products: "
            "Blewitt, G., W. C. Hammond, and C. Kreemer (2018), Harnessing the GPS "
            "data explosion for interdisciplinary science, Eos, 99, "
            "https://doi.org/10.1029/2018EO104623.",
            "Please also note that many stations have an original data citation "
            "that should also be referenced."
        ),
        source = "the Nevada Geodetic Laboratory",
        terms  = "https://geodesy.unr.edu/"
    )
    """
    The citation NGL's home page requests for its data products, with the DOI
    as the DOI resolver gives it.
    """

    holds                = "NGL's table"
    pack: ClassVar[Pack] = Pack.GNSS
    source               = Source.GNSS

    address: str = "https://geodesy.unr.edu/gps_timeseries/IGS20/midas/midas.IGS.txt"
    """
    Where NGL serves the table, which it rewrites every week.
    """

    published: date | None = None
    """
    The day NGL last wrote the table this directory holds, read from the
    `Last-Modified` header its server sends.
    """

    @property
    def ledger(self) -> Sheet:
        """
        Lists the table as the one row of the ledger `tidemark fetch gnss`
        closes on, counting its stations beside the day NGL wrote it.
        """
        recorded = MidasTable.recorded(self.directory)

        return Sheet.tables(
            [
                Item(
                    count = self.read().height,
                    label = self.path.name,
                    link  = self.path,
                    rest  = ("station", f"written by NGL on {recorded.published}")
                )
            ]
        )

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
            config    : The settings naming the distance and the span.
            positions : One row for each position, with its `latitude` and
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

    def takes(self, directory: Path) -> bool:
        """
        Reads whether the `manifest.json` of `directory` records a table
        from the same address, whatever day NGL wrote it.
        """
        return (
            (recorded := MidasTable.recorded(directory)) is not None
            and recorded.address == self.address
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

        Args:
            config : The settings `chosen` reads.
            frame  : One row for each pass at each gauge, with the
                     `longitude` and `latitude` of the gauge in degrees,
                     the UTC `time` the pass crossed it at, and its
                     `height_navd88` in meters.

        Returns:
            The frame beside the columns `chosen` adds, `rate_up_nad83`, the
            land's rate in meters a year in NAD83(2011), `land_shift`, the
            meters the motion adds, and `height_navd88_2010`, the height in
            meters on NAVD 88 at `GeoidGrid.EPOCH`.
        """
        stations = self.chosen(
            config,
            frame.select("latitude", "longitude").unique(maintain_order=True)
        )
        drifts = FrameChange(source="EPSG:9989").drift(
            latitude  = stations["latitude"].to_numpy(),
            longitude = stations["longitude"].to_numpy()
        )

        return (
            frame.join(
                stations.with_columns(rate_up_nad83=col("rate_up") + drifts),
                how            = "left",
                maintain_order = "left",
                on             = ["latitude", "longitude"]
            )
            .with_columns(
                land_shift = -col("rate_up_nad83") * (
                    decimal_year(col("time")) - GeoidGrid.EPOCH
                )
            )
            .with_columns(height_navd88_2010=col("height_navd88") + col("land_shift"))
        )
