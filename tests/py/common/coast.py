"""
Builds the archive osmdata serves its coastline in, holding small synthetic
lines, and writes the cut a fetch keeps of it, so a fetch, a measurement,
and the staging of a part all read real files offline. Every point is made
up, so no value of OpenStreetMap's coastline enters the repository.
"""

from collections.abc import Sequence
from common.granules import BAR_HARBOR
from common.services import reply
from http            import HTTPStatus
from io              import BytesIO
from requests        import Response
from shapefile       import POLYLINE, Writer
from zipfile         import ZipFile

from tidemark.analysis.geodesy.coast import Coastline

type Line = Sequence[tuple[float, float]]
"""
One line of a coastline, each point as its longitude and latitude in
degrees, in the order the line runs.
"""

WEST = float(BAR_HARBOR.longitude) - 0.01
"""
The longitude in degrees of the straight shore `SHORE` draws, about 800 m
west of the Bar Harbor gauge.
"""

SHORE: Line = ((WEST, 45.0), (WEST, 44.0))
"""
A straight shore along `WEST` from 45 to 44 degrees north, running south,
so its land lies to the west as osmdata draws a coast.
"""


def archived(*lines: Line, stated: str = "2026-10-31T00:00:00Z") -> bytes:
    """
    Packs `lines` into the archive osmdata serves, the shapefile of its
    lines and the index beside it under the archive's own folder, beside
    a README stating `stated` as the day of the OpenStreetMap data it was
    derived from.
    """
    shapes, offsets, records, packed = BytesIO(), BytesIO(), BytesIO(), BytesIO()

    with Writer(
        dbf       = records,
        shapeType = POLYLINE,
        shp       = shapes,
        shx       = offsets
    ) as written:
        written.field("FID", "N")

        for number, line in enumerate(lines):
            written.line([list(line)])
            written.record(number)

    with ZipFile(packed, "w") as archive:
        for name, body in {
            "README.txt" : f"Date of the data used is {stated}\n".encode(),
            "lines.shp"  : shapes.getvalue(),
            "lines.shx"  : offsets.getvalue()
        }.items():
            archive.writestr(f"coastlines-split-4326/{name}", body)

    return packed.getvalue()


def coasted(*lines: Line) -> Coastline:
    """
    Writes the cut of `lines`, or of `SHORE` where none is given, into
    whichever data root the store points at, as `Coastline.fetch` writes the
    cut of what osmdata answers with.

    Returns:
        The request the cut was written under, recording its day.
    """
    with ZipFile(BytesIO(archived(*lines or [SHORE]))) as archive:
        held, cut = Coastline.over().cut(archive)

    held.save(cut)

    return held


def ranged(packed: bytes, start: int = 0) -> Response:
    """
    Answers a range request the way osmdata's mirror does, with the bytes of
    `packed` from `start` to its end, the whole of an archive smaller than
    the range asked for unless a case names a later `start`.
    """
    return reply(
        content = packed[start:],
        headers = {"Content-Range": f"bytes {start}-{len(packed) - 1}/{len(packed)}"},
        status_code = HTTPStatus.PARTIAL_CONTENT
    )
