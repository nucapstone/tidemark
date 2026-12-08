"""
Writes the geoid grid and the table of GNSS velocities the conversion to
NAVD 88 reads, as small synthetic files under whichever data root the store
points at, and builds the frame of one point `FrameChange.to_nad83` reads.
The tests of `FrameChange`, of `GeoidGrid`, and of the steps that convert
each pass's height share them, as does the run `RecordedRun` records. Every
value is made up.
"""

from common.granules import BAR_HARBOR
from common.midas    import line, written
from datetime        import datetime
from numpy           import array
from numpy.typing    import ArrayLike
from polars          import DataFrame
from pytest          import MonkeyPatch

from tidemark.analysis.geodesy.geoid import GeoidGrid
from tidemark.sources.swot           import steps


def converting(patch: MonkeyPatch, rise: float = 0.0):
    """
    Writes a grid holding a geoid height of -28 m at its southern row of
    nodes, rising `rise` meters with each row north, from 43 to 46 degrees
    north and 71 to 66 degrees west, and a table holding one GNSS station
    at Bar Harbor rising 2 mm a year over 10 years, then points the steps at
    that grid in place of GEOID18.
    """
    grid = gtx(
        heights = [[-28.0 + rise * row] * 11 for row in range(7)],
        south   = 43.0,
        step    = 0.5,
        west    = -71.0
    )
    written(
        line(
            latitude  = float(BAR_HARBOR.latitude),
            longitude = float(BAR_HARBOR.longitude),
            sigma     = 0.0005,
            span      = 10.0,
            station   = "BARH",
            up        = 0.002
        )
    )
    patch.setattr(steps, "GeoidGrid", lambda: grid)


def ground(latitude: float, longitude: float, *instants: datetime) -> DataFrame:
    """
    Places a height of zero above the ITRF2014 ellipsoid at `latitude` and
    `longitude` at each of `instants`, the frame `FrameChange.to_nad83`
    reads.

    Returns:
        One row for each instant.
    """
    return DataFrame(
        {
            "height_itrf2014" : [0.0] * len(instants),
            "latitude"        : [latitude] * len(instants),
            "longitude"       : [longitude] * len(instants),
            "time"            : list(instants)
        }
    )


def gtx(
    *,
    heights : ArrayLike,
    south   : float,
    step    : float,
    west    : float
) -> GeoidGrid:
    """
    Writes `heights` under `data/geoid/` as a grid in NOAA's GTX format,
    which `vgridshift` reads, its rows running from `south` northward and
    its columns from `west` eastward, `step` degrees apart in each.

    Returns:
        The request naming that grid as its file.
    """
    grid  = GeoidGrid(address="https://cdn.test/coast.gtx")
    nodes = array(heights, dtype=">f4")

    grid.directory.mkdir(parents=True)
    # The header holds the south-west node, latitude then longitude east of
    # Greenwich, the step in each, and the row and column counts, with the
    # rows following from south to north, all big-endian.
    grid.path.write_bytes(
        array([south, west % 360, step, step], dtype=">f8").tobytes()
        + array(nodes.shape, dtype=">i4").tobytes()
        + nodes.tobytes()
    )

    return grid
