"""
Declares `Coastline`, the OpenStreetMap coastline osmdata.openstreetmap.de
derives from every way OpenStreetMap's contributors tag `natural=coastline`,
cut to the box around every gauge a SWOT fetch keeps samples near, beside
`Segments`, the pieces of it each distance is measured to. `tidemark fetch
coast`, which the `data:fetch:coast` task runs, seeds the cut from the
newest release carrying it or downloads and cuts it into `data/coast/`, and
`Coastline.measured` gives each sample of the samples table its distance
from that coastline as the table is written.
"""

from collections.abc import Buffer
from datetime        import datetime
from functools       import cached_property
from http            import HTTPStatus
from io              import RawIOBase, SEEK_SET, UnsupportedOperation
from itertools       import chain
from numpy           import add, arange, arcsin, ceil, column_stack, cross, fromiter, maximum, minimum, ndarray, repeat
from numpy           import vecdot, where
from numpy.linalg    import norm
from pathlib         import Path, PurePosixPath
from polars          import Array, DataFrame, Float64, List, col, read_parquet
from pydantic        import BaseModel, InstanceOf
from re              import search
from requests        import Response
from scipy.spatial   import KDTree
from shapefile       import Reader
from tempfile        import TemporaryFile
from typing          import ClassVar, Self
from urllib.parse    import urlsplit
from zipfile         import BadZipFile, ZipFile

from tidemark.gauges.catalog   import Catalog
from tidemark.geodesy.sphere   import Position
from tidemark.pipeline.config  import Box, PipelineConfig
from tidemark.services.schemas import Fetched
from tidemark.storage.releases import Credit, Pack
from tidemark.storage.store    import Dated, Source, Store
from tidemark.swot.schemas     import Reach


class Ranged(RawIOBase):
    """
    A view of the file at `address` that a `ZipFile` seeks through, reading
    each span it reaches with one range request of at least `SPAN` bytes and
    holding the span read last, the first being the end of the file, whose
    `Content-Range` gives the file's size.
    """

    SPAN: ClassVar[int] = 1 << 16

    def __init__(self, address: str):
        """
        Opens the view, reading the last `SPAN` bytes of the file.

        Raises:
            UnsupportedOperation: When the server answers with the whole
                                  file rather than the range.
        """
        super().__init__()
        self.address  = address
        self.position = 0
        self.start, self.span, self.size = self.ranged(f"-{self.SPAN}")

    def ranged(self, spanned: str) -> tuple[int, bytes, int]:
        """
        Requests the bytes `spanned` names of the file, as a `Range` header
        writes them, through `Fetched.answered`, streaming the answer so a
        server answering with the whole file sends no more than its headers
        before the view stops.

        Returns:
            Where the bytes start in the file, the bytes, and the file's size.

        Raises:
            UnsupportedOperation: When the server answers with the whole
                                  file rather than the range.
        """

        def partial(response: Response) -> tuple[int, bytes, int]:
            """
            Reads the range `response` answers with.
            """
            if response.status_code != HTTPStatus.PARTIAL_CONTENT:
                raise UnsupportedOperation(f"{self.address} answers no range")

            stated = search(r"(\d+)-\d+/(\d+)", response.headers["Content-Range"])

            return int(stated[1]), response.content, int(stated[2])

        return Fetched.answered(
            self.address,
            headers = {"Range": f"bytes={spanned}"},
            read    = partial,
            stream  = True
        )

    def readinto(self, buffer: Buffer) -> int:
        """
        Reads into `buffer` from the span held, first reading the span from
        `position` where the one held does not cover the read.

        Returns:
            How many bytes it read, which is none at the end of the file.
        """
        wanted = max(0, min(len(buffer), self.size - self.position))
        held   = range(self.start, self.start + len(self.span) + 1)

        if self.position not in held or self.position + wanted not in held:
            self.start, self.span, _ = self.ranged(
                f"{self.position}-{self.position + max(wanted, self.SPAN) - 1}"
            )

        offset          = self.position - self.start
        buffer[:wanted] = self.span[offset:offset + wanted]
        self.position  += wanted

        return wanted

    def seek(self, offset: int, whence: int = SEEK_SET) -> int:
        """
        Moves the view to `offset` from the start, the current position, or
        the end, as `whence` names them.

        Returns:
            The position moved to.
        """
        self.position = (0, self.position, self.size)[whence] + offset

        return self.position

    def seekable(self) -> bool:
        """
        Reads whether the view takes seeks, which it always does.
        """
        return True


class Segments(BaseModel, extra="forbid", frozen=True):
    """
    The coastline as great-circle pieces no longer than `LONGEST` meters,
    each held by the unit vectors of its two ends beside the normal of the
    plane through both ends and the sphere's center.

    The midpoint of each piece is projected orthographically onto the plane
    touching the sphere at the center of the coastline's box, a projection
    that never places two points further apart than the sphere does, and a
    k-d tree over those projections finds every piece a distance can come
    from.
    """

    # 100 m splits the segments of the Maine cut longer than its 15 m median.
    LONGEST: ClassVar[float] = 100.0

    ends: InstanceOf[ndarray]
    """
    The unit vector of each piece's far end, one row per piece.
    """

    half: float
    """
    Half the angle in radians the longest piece spans, the furthest any
    point of a piece lies from its midpoint.
    """

    midpoints: InstanceOf[ndarray]
    """
    The unit vector of each piece's midpoint, one row per piece.
    """

    normals: InstanceOf[ndarray]
    """
    The unit normal of each piece, pointing to its left as its line runs.
    """

    plane: InstanceOf[ndarray]
    """
    The unit vectors pointing east and north at the box's center, as two
    columns, which project a unit vector onto the plane touching it there.
    """

    starts: InstanceOf[ndarray]
    """
    The unit vector of each piece's near end, one row per piece.
    """

    tree: InstanceOf[KDTree]
    """
    The k-d tree over the projection of each piece's midpoint.
    """

    def distances(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Measures each position's distance to the nearest point of the
        coastline on the sphere `Reach` measures a reach on, negative where
        the position lies on the land side of the piece nearest it.

        The pieces searched for each position are those whose projected
        midpoint lies within the distance to the midpoint projected nearest
        it, widened by `half`, which holds the piece the nearest point lies
        on, since that point is no further than the midpoint nearest in
        the plane and no point of a piece lies further than `half` from its
        midpoint. The distance to each piece is the cross-track distance to
        its great circle where the foot of the perpendicular falls between
        its ends, and the distance to its nearer end otherwise.

        osmdata draws each line along a ring of its land polygons, which
        osmcoastline writes clockwise around land, leaving the land on the
        right of each line, whereas OpenStreetMap asks each way to keep the
        land on its left. A position lies on the land side where it lies to
        the right of the piece nearest it, judged where two pieces meet at
        their shared end by the sum of their two normals.

        Args:
            latitude  : Degrees north of each position.
            longitude : Degrees east of each position.

        Returns:
            The distance in meters of each position, one for each.
        """
        points     = Position(latitude, longitude).vectors
        flat       = points @ self.plane
        _, nearest = self.tree.query(flat)
        found      = self.tree.query_ball_point(
            flat,
            angle(points - self.midpoints[nearest]) + self.half,
            return_sorted = False
        )
        counts  = fromiter(map(len, found), int, len(found))
        piece   = fromiter(chain.from_iterable(found), int, counts.sum())
        point   = points[repeat(arange(len(points)), counts)]
        normal  = self.normals[piece]
        sine    = vecdot(point, normal)
        foot    = point - sine[:, None] * normal
        between = (vecdot(cross(self.starts[piece], foot), normal) >= 0) & (
            vecdot(cross(foot, self.ends[piece]), normal) >= 0
        )
        apart = where(
            between,
            arcsin(minimum(abs(sine), 1)),
            minimum(angle(point - self.starts[piece]), angle(point - self.ends[piece]))
        )
        first = counts.cumsum() - counts
        least = minimum.reduceat(apart, first)
        # 1e-12 radians, about 6 micrometers, holds both pieces meeting at an end.
        nearest_side = where(apart <= repeat(least, counts) + 1e-12, sine, 0)
        side         = add.reduceat(nearest_side, first)

        return where(side > 0, 1, -1) * least * Reach.RADIUS

    @classmethod
    def from_lines(cls, box: Box, lines: DataFrame) -> Self:
        """
        Splits each segment of `lines` into equal pieces no longer than
        `LONGEST`, placing each piece's ends on the great circle through the
        segment's own by normalizing points spaced evenly along its chord.

        Args:
            box   : The box whose center the plane touches.
            lines : One row for each vertex beside the `line` it belongs to,
                    in the order each line runs.
        """
        vectors   = Position(lines["latitude"], lines["longitude"]).vectors
        line      = lines["line"].to_numpy()
        joined    = line[1:] == line[:-1]
        near, far = vectors[:-1][joined], vectors[1:][joined]
        counts    = maximum(
            ceil(Reach.RADIUS * angle(far - near) / cls.LONGEST),
            1
        ).astype(int)
        segment = repeat(arange(len(counts)), counts)
        share   = (arange(counts.sum()) - repeat(
            counts.cumsum() - counts,
            counts
        )) / counts[segment]
        span   = (far - near)[segment]
        starts = unit(near[segment] + span * share[:, None])
        ends   = unit(near[segment] + span * (share + 1 / counts[segment])[:, None])
        center = Position(
            (box.south + box.north) / 2,
            (box.west + box.east) / 2
        ).vectors[0]
        east      = unit(cross([0.0, 0.0, 1.0], center))
        plane     = column_stack([east, cross(center, east)])
        midpoints = unit(starts + ends)

        return cls(
            ends      = ends,
            half      = float(angle(ends - starts).max(initial=0) / 2),
            midpoints = midpoints,
            normals   = unit(cross(starts, ends)),
            plane     = plane,
            starts    = starts,
            # Unbalanced and uncompacted, the tree measured 1.7 times faster.
            tree = KDTree(
                midpoints @ plane,
                balanced_tree = False,
                compact_nodes = False
            )
        )


class Coastline(Dated):
    """
    The address of osmdata's coastline, the box a fetch cuts it to, and
    the day of the OpenStreetMap data the coastline was derived from, which
    `Store.prepare` records as the `manifest.json` of `data/coast/`.

    osmdata.openstreetmap.de builds, as
    https://osmdata.openstreetmap.de/data/coastlines.html describes,
    every way tagged `natural=coastline` as lines in WGS 84 of no more
    than 100 points each, repaired where osmcoastline can repair them and
    rebuilt every day, and its mirror at www.osmdata.org serves the same
    file, which a fetch downloads. OpenStreetMap's wiki defines the tag at
    https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline as the line
    between the sea and the land at mean high water springs. AVISO builds
    the Level 3 land-sea mask from OpenStreetMap polygons (DUACS Level
    3 handbook, §4.6.1.3), so a distance measured from this coastline is
    measured from the source the Level 3 editing read.
    """

    DECIMALS: ClassVar[int] = 3
    """
    The decimal places of a meter each distance `measured` gives is rounded
    to, which is a millimeter.
    """

    credit: ClassVar[Credit] = Credit(
        cited = ("osm2026",),
        cut   = (
            "This tar holds every line of the OpenStreetMap coastline osmdata "
            "serves in `coastlines-split-4326.zip` crossing the box around every "
            "gauge's reach widened by that reach again, as `tidemark fetch coast` cut "
            "them, one row for each point beside the line it belongs to, with the "
            "`manifest.json` recording the day of the OpenStreetMap data osmdata "
            "derived them from. It is offered under the Open Database License, as "
            "the license asks of a database adapted from OpenStreetMap."
        ),
        producer = (
            "The coastline is derived by osmdata.openstreetmap.de, through "
            "osmcoastline, from the ways OpenStreetMap's contributors tag "
            "`natural=coastline`."
        ),
        quoted = (
            "OpenStreetMap is open data, licensed under the Open Data Commons Open "
            "Database License (ODbL) by the OpenStreetMap Foundation (OSMF).",
            "You are free to copy, distribute, transmit and adapt our data, as long "
            "as you credit OpenStreetMap and its contributors. If you alter or build "
            "upon our data, you may distribute the result only under the same "
            "license."
        ),
        source = "the OpenStreetMap coastline",
        terms  = "https://www.openstreetmap.org/copyright"
    )
    """
    The summary of the Open Database License OpenStreetMap's copyright page
    gives, beside osmdata as the source.
    """

    each                 = "point"
    holds                = "the OpenStreetMap coastline"
    pack: ClassVar[Pack] = Pack.COAST
    source               = Source.COAST
    written              = "from OpenStreetMap on"

    box: Box
    """
    The box a line has to cross for the fetch to keep it.
    """

    address: str = "https://www.osmdata.org/download/coastlines-split-4326.zip"
    """
    Where osmdata's mirror at www.osmdata.org serves the coastline in WGS
    84, split into lines, as osmdata.openstreetmap.de builds it.
    """

    @property
    def folder(self) -> str:
        """
        Names the folder the archive holds its files under, after the last
        part of `address`.
        """
        return PurePosixPath(urlsplit(self.address).path).stem

    @property
    def path(self) -> Path:
        """
        Names the file the cut is written to.

        Returns:
            `coastline.parquet` under `directory`, whether or not a fetch has
            written it yet.
        """
        return self.directory / "coastline.parquet"

    @cached_property
    def segments(self) -> Segments:
        """
        Splits the coastline the directory holds into the pieces each
        distance is measured to, once for each record.

        Raises:
            FileNotFoundError: When `data/coast/` does not hold the
                               coastline, naming the task that fetches it.
        """
        return Segments.from_lines(self.box, self.read())

    @property
    def unchanged(self) -> bool:
        """
        Reads whether the README of the archive at `address`, read through
        `Ranged` without downloading the archive, states the day the
        `manifest.json` of `data/coast/` records for this request, which it
        does not where the server answers with the whole archive rather than
        a range or the archive holds no README the cut reads.
        """
        try:
            with Ranged(self.address) as view, ZipFile(view) as archive:
                return Store.matches(self.directory, self.dated(archive))
        except (BadZipFile, KeyError, UnsupportedOperation):
            return False

    def cut(self, archive: ZipFile) -> tuple[Self, DataFrame]:
        """
        Reads every line of the coastline in `archive` crossing `box`, as
        `pyshp` reads the bounding box each line's record opens on, and the
        day of the OpenStreetMap data the README beside them states.

        Returns:
            This request recording that day, beside one row for each point of
            each line kept, naming the `line`, numbered from zero in the order
            the archive holds them, and its `latitude` and `longitude` in
            degrees.
        """
        with (
            archive.open(f"{self.folder}/lines.shp") as shapes,
            archive.open(f"{self.folder}/lines.shx") as offsets
        ):
            points = [
                shape.points
                for shape in Reader(shp=shapes, shx=offsets).iterShapes(bbox=self.box)
            ]

        lines = (
            DataFrame({"point": points}, schema={"point": List(Array(Float64, 2))})
            .with_row_index("line")
            .explode("point")
            .select(
                "line",
                latitude  = col("point").arr.get(1),
                longitude = col("point").arr.get(0)
            )
        )
        return self.dated(archive), lines

    def dated(self, archive: ZipFile) -> Self:
        """
        Reads the day of the OpenStreetMap data the README of `archive`
        states.

        Returns:
            This request recording that day.
        """
        stated = search(
            r"Date of the data used is (\S+)",
            archive.read(f"{self.folder}/README.txt").decode()
        )

        return self.model_copy(
            update = {"published": datetime.fromisoformat(stated[1]).date()}
        )

    def fetch(self, *, refresh: bool = False) -> bool:
        """
        Downloads the coastline and writes its cut into `data/coast/` where
        that directory does not hold one yet for the same address and box,
        as `kept` reads it, or under `refresh` where the day the archive's
        README states, as `unchanged` reads it, differs from the day the cut
        records, keeping nothing of the archive but the cut. The archive is
        streamed into a temporary file, which the cut reads from and which
        is removed once it is read.

        Args:
            refresh: Whether to download the coastline again, replacing the
                     cut the directory holds, unless osmdata's data has not
                     changed since.

        Returns:
            Whether this fetch downloaded the coastline, rather than keeping
            the cut the directory held.

        Raises:
            HTTPError: When osmdata's mirror refuses the request, as
                       `Fetched.answered` sets out.
        """
        if self.kept and (not refresh or self.unchanged):
            return False

        with TemporaryFile() as download:

            def written(response: Response):
                """
                Writes the body of `response` into `download` in pieces of a
                mebibyte, over whatever an attempt before it wrote.
                """
                download.seek(0)
                download.truncate()
                download.writelines(response.iter_content(1 << 20))

            Fetched.answered(self.address, read=written, stream=True)

            with ZipFile(download) as archive:
                held, lines = self.cut(archive)

        held.save(lines)

        return True

    def measured(self, samples: DataFrame) -> DataFrame:
        """
        Gives each of `samples` its `coastline_distance`, as
        `Segments.distances` measures it from the sample's `latitude` and
        `longitude`, one slice of `samples` at a time, as `iter_slices` cuts
        them, so the arrays each measure holds stay the size of one slice.

        Each distance is rounded to `DECIMALS` places, half to even as
        `numpy.round` rounds, which drops the digits below a millimeter
        where one machine's floating-point arithmetic differs from another's
        and keeps the sign, leaving a land-side distance within half a
        millimeter of the coastline at `-0.0`.
        """
        return samples.with_columns(
            coastline_distance = fromiter(
                chain.from_iterable(
                    self.segments.distances(
                        rows["latitude"].to_numpy(),
                        rows["longitude"].to_numpy()
                    )
                    for rows in samples.iter_slices()
                ),
                float,
                samples.height
            ).round(self.DECIMALS)
        )

    @classmethod
    def over(
        cls,
        catalog : Catalog | None        = None,
        config  : PipelineConfig | None = None
    ) -> Self:
        """
        Builds the request for the coastline around every gauge `catalog`
        holds, within twice the wider of the reaches `config` names for the
        two grids. Every sample a fetch keeps lies within that reach of a
        gauge, and every gauge sits on the coast, so the nearest point of
        the coastline to any sample lies within the reach of it, and so
        within the box twice the reach draws.
        """
        settings = config or PipelineConfig()
        meters   = 2 * max(settings.reach_m, settings.unsmoothed_reach_m)

        return cls(box=Reach.around(meters, catalog).box)

    def read(self) -> DataFrame:
        """
        Reads the cut the directory holds, one row for each point of each
        line beside the `line` it belongs to.

        Raises:
            FileNotFoundError: When `data/coast/` does not hold the cut,
                               naming the task that fetches it.
        """
        return read_parquet(self.held())

    def save(self, lines: DataFrame):
        """
        Readies `data/coast/` for this request and writes `lines` as its
        cut, as `Store.replacing` sets out.
        """
        Store().prepare(self.directory, self)

        with Store.replacing(self.path) as partial:
            lines.write_parquet(partial)


def angle(chords: ndarray) -> ndarray:
    """
    Measures the angle each chord between two unit vectors subtends at the
    sphere's center, from the difference of the two vectors.

    Returns:
        The angle in radians, one for each row of `chords`.
    """
    return 2 * arcsin(minimum(norm(chords, axis=-1) / 2, 1))


def unit(vectors: ndarray) -> ndarray:
    """
    Scales each row of `vectors` to a length of one.
    """
    return vectors / norm(vectors, axis=-1, keepdims=True)
