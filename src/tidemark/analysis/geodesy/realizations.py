"""
Declares `FrameChange`, the time-dependent transformation PROJ reads from
the EPSG registry between two realizations of a terrestrial reference
frame, which takes a SWOT height above the ellipsoid in ITRF2014 to one in
NAD83(2011), the frame GEOID18 is defined against.
"""

from functools import cached_property
from numpy     import ndarray, zeros_like
from polars    import DataFrame, Expr, col
from pydantic  import BaseModel
from pyproj    import Transformer


class FrameChange(BaseModel, extra="forbid", frozen=True):
    """
    The EPSG codes of the geographic 3D frame a height is read in and the
    one it is moved to.

    JPL D-56407, the SWOT Level 2 low rate sea surface height product
    description, gives every position relative to the International
    Terrestrial Reference Frame without naming a realization. The default
    reads ITRF2014, the realization Fan et al. 2026 moved their East Coast
    gauges into to compare them with SWOT, and PROJ's route from ITRF2020
    moves a height at Portland by under 1 mm more between 2023.5 and 2025.5.
    The product measures its heights above the WGS 84 ellipsoid, whereas
    both frames here take GRS80, whose flattening differs from WGS 84's by
    enough to move a height at Maine's latitude by under 0.1 mm.
    """

    source: str = "EPSG:7912"
    """
    The frame a height is read in, ITRF2014 by default.
    """

    target: str = "EPSG:6319"
    """
    The frame a height is moved to, NAD83(2011) by default.
    """

    @cached_property
    def transformer(self) -> Transformer:
        """
        Builds the transformation PROJ ranks best between the two frames,
        refusing any route that needs a grid this machine lacks and any
        ballpark route that drops the frame's offsets.

        Between the defaults that is EPSG:8970, ITRF2014 to NAD83(2011) (1),
        a 14-parameter Helmert transformation at epoch 2010.0 whose EPSG
        record names NGS as its source, and which gives the heights NGS's
        HTDP 3.6.0 gives at Portland, 8418150, and Eastport, 8410140, to the
        millimeter, HTDP being the tool Fan et al. 2026 moved their gauges
        through in a version they leave unnamed.

        Returns:
            The transformer taking a longitude, a latitude, an ellipsoidal
            height, and a decimal year in the source frame to the same point
            in the target frame.
        """
        return Transformer.from_crs(
            self.source,
            self.target,
            allow_ballpark = False,
            always_xy      = True,
            only_best      = True
        )

    def drift(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Measures how fast a point held still in the source frame moves up
        through the target frame, from the rates the transformation carries
        for each of its parameters.

        PROJ's heights can differ by a few nanometers across machines.
        Round their difference once to the micrometer a year that NGL's
        MIDAS table reports, keeping both heights at full precision until
        the subtraction.

        Args:
            latitude: Degrees north of each position.
            longitude: Degrees east of each position.

        Returns:
            The vertical rate in meters a year, which a rate measured in the
            source frame adds to reach the same rate in the target frame.
        """
        ground = zeros_like(latitude)

        change = self.heights(
            epoch     = ground + 2011.0,
            height    = ground,
            latitude  = latitude,
            longitude = longitude
        ) - self.heights(
            epoch     = ground + 2010.0,
            height    = ground,
            latitude  = latitude,
            longitude = longitude
        )

        return change.round(6)

    def heights(
        self,
        epoch     : ndarray,
        height    : ndarray,
        latitude  : ndarray,
        longitude : ndarray
    ) -> ndarray:
        """
        Moves each height from the source frame to the target frame at the
        instant it was measured.

        Args:
            epoch: The decimal year each height was measured in.
            height: Meters above the source frame's ellipsoid.
            latitude: Degrees north of each position.
            longitude: Degrees east of each position.

        Returns:
            Meters above the target frame's ellipsoid at the same instant.
        """
        _, _, moved, _ = self.transformer.transform(
            longitude,
            latitude,
            height,
            epoch,
            errcheck = True
        )

        return moved

    def to_nad83(self, frame: DataFrame) -> DataFrame:
        """
        Adds each row's height in NAD83(2011) and how far the frame change
        moved it.

        A row is one SWOT sample, read before a pass's samples reduce to one
        height at a gauge, since the shift changes across a gauge's reach,
        between Portland, 8418150, and a point to its southeast in the
        middle of 2024, by 1.2 mm at the 5,000 meters `radius_m` reads by
        default and by 12 mm at the 50,000 meters of `reach_m`.

        Args:
            frame: One row for each height, with the `longitude` and
                   `latitude` of the position it was measured at in
                   degrees, the UTC `time` it was measured at, and its
                   `height_itrf2014` in meters.

        Returns:
            The frame beside `frame_shift`, the meters the change added, and
            `height_nad83`, the height in meters above the NAD83(2011)
            ellipsoid.
        """
        return frame.with_columns(
            height_nad83 = self.heights(
                epoch = (
                    frame.select(decimal_year(col("time")))
                         .to_series()
                         .to_numpy()
                ),
                height    = frame["height_itrf2014"].to_numpy(),
                latitude  = frame["latitude"].to_numpy(),
                longitude = frame["longitude"].to_numpy()
            )
        ).with_columns(frame_shift=col("height_nad83") - col("height_itrf2014"))


def decimal_year(instant: Expr) -> Expr:
    """
    Expresses each instant as its year plus the share of that year elapsed,
    the epoch PROJ reads a time-dependent transformation at.

    Returns:
        The decimal year, such as 2024.5 at the start of 2 July 2024, a leap
        year.
    """
    start = instant.dt.truncate("1y")

    return instant.dt.year() + (instant - start).dt.total_microseconds() / (
        start.dt.offset_by("1y") - start
    ).dt.total_microseconds()
