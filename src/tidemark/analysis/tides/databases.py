"""
Declares `TidalDatabase`, the EC2015 tidal database Szpilka and colleagues
computed with ADCIRC over the western North Atlantic, cut to the box
around every gauge's reach, beside `Mesh`, the cut read back, which
interpolates the database's constants at any point. `tidemark fetch
tides`, which the `data:fetch:tides` task runs, downloads and cuts it
into `data/gauges/ec2015/`, and `Heads` reads it to carry a gauge's fitted
constants to each pixel of a pass.
"""

from functools      import cached_property
from gzip           import open as unzipped
from hashlib        import file_digest
from io             import TextIOWrapper
from itertools      import islice
from math           import cos, radians
from more_itertools import consume
from numpy          import arange, atleast_1d, column_stack, deg2rad, exp, flatnonzero, full, int64, loadtxt, ndarray
from numpy          import repeat, tile, zeros
from numpy.linalg   import norm
from pathlib        import Path
from polars         import DataFrame, Float64, Int64, String, col, read_parquet
from pydantic       import BaseModel, InstanceOf
from requests       import Response
from scipy.spatial  import KDTree
from tarfile        import open as untarred
from tempfile       import TemporaryFile
from typing         import ClassVar, IO, Self

from tidemark.analysis.geodesy.exceptions import Unverified
from tidemark.analysis.pipeline.config    import Box, PipelineConfig
from tidemark.site.identity.terminal      import Item
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.services.schemas    import Fetched
from tidemark.sources.storage.store       import Download, Source, Store
from tidemark.sources.swot.schemas        import Reach

ALIASES = {"2MK3": "MO3", "LAMBDA2": "LDA2", "M1": "NO1"}
"""
The name UTide gives each constituent EC2015 names otherwise, once its
parentheses are dropped and it is set in capitals.
"""

CANDIDATES = 16
"""
The elements whose centers lie nearest a point that `Mesh.at` searches
for the one holding it, enough on a mesh whose elements near a point share
its size.
"""

TOLERANCE = 1e-9
"""
How far below zero a point's share of an element's corner may fall for the
element to hold it, so a point on an edge sits in either element beside it.
"""


class Mesh(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The nodes and the elements of the cut, beside each node's complex
    constant for each constituent, its amplitude times the exponential of
    its Greenwich phase lag.
    """

    constants: InstanceOf[ndarray]
    """
    Each node's complex constants in meters, one row per node and one
    column per constituent.
    """

    corners: InstanceOf[ndarray]
    """
    The rows of `points` each element's three nodes sit at, one row per
    element.
    """

    names: tuple[str, ...]
    """
    The name UTide gives each constituent, in the order of the columns of
    `constants`.
    """

    points: InstanceOf[ndarray]
    """
    Each node's longitude and latitude in degrees, the longitude scaled by
    `scale`, one row per node.
    """

    scale: float
    """
    The cosine of the latitude at the middle of the box, which turns a
    degree of longitude into the length of a degree of latitude there.
    """

    @cached_property
    def centers(self) -> KDTree:
        """
        Indexes the center of each element.
        """
        return KDTree(self.points[self.corners].mean(axis=1))

    @cached_property
    def nearest(self) -> KDTree:
        """
        Indexes each node.
        """
        return KDTree(self.points)

    @cached_property
    def radius(self) -> float:
        """
        Bound the distance from any point of an element to its center.
        """
        return norm(
            self.points[self.corners] - self.centers.data[:, None],
            axis = 2
        ).max() * (1 + 4 * TOLERANCE)

    def at(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Interpolates the complex constants linearly in the element holding
        each point, among the `CANDIDATES` elements whose centers lie
        nearest it first, then all possible elements. Take the nearest node
        where none holds it, as for a point on land or past the mesh's edge.

        Args:
            latitude: Degrees north of each point, or of the one point.
            longitude: Degrees east of each point, or of the one point.

        Returns:
            The complex constants in meters, one row per point and one
            column per constituent of `names`.
        """
        wanted = column_stack(
            [atleast_1d(longitude) * self.scale, atleast_1d(latitude)]
        )
        weights = zeros((len(wanted), 3))
        nodes   = zeros((len(wanted), 3), dtype=int64)
        found   = zeros(len(wanted), dtype=bool)
        def consider(left: ndarray, rank: ndarray):
            """
            Ignore collapsed elements before dividing by signed area.
            """
            corner               = self.corners[rank]
            first, second, third = self.points[corner].transpose(1, 0, 2)
            area                 = turned(second - first, third - first)
            valid                = area != 0
            point                = wanted[left]
            shares               = column_stack(
                [
                    turned(second - point, third - point),
                    turned(third - point, first - point),
                    turned(first - point, second - point)
                ]
            )[valid] / area[valid, None]
            holds = (shares >= -TOLERANCE).all(axis=1)
            rows  = left[valid][holds]
            nodes[rows], weights[rows] = corner[valid][holds], shares[holds]
            found[rows]                = True

        if len(self.corners) and len(wanted):
            count    = min(CANDIDATES, len(self.corners))
            _, ranks = self.centers.query(wanted, k=count)
            for rank in ranks.reshape(len(wanted), count).T:
                left = flatnonzero(~found)
                if not len(left):
                    break
                consider(left, rank[left])

            # A ball reaching the farthest vertex covers the entire triangle.
            if count < len(self.corners):
                left       = flatnonzero(~found)
                candidates = self.centers.query_ball_point(wanted[left], self.radius)
                for row, indices in zip(left, candidates, strict=True):
                    if indices:
                        consider(full(len(indices), row), indices)

        _, closest       = self.nearest.query(wanted[~found])
        nodes[~found, 0] = closest
        weights[~found]  = (1, 0, 0)

        return (self.constants[nodes] * weights[:, :, None]).sum(axis=1)


class TidalDatabase(Download):
    """
    The address of the EC2015 tidal database's elevation constants, the
    SHA-256 digest of its tar, and the box a fetch cuts it to, which
    `Store.prepare` records as the `manifest.json` of `data/gauges/ec2015/`.

    Szpilka and colleagues (2016) computed EC2015 with ADCIRC on a mesh
    of about two million nodes over the western North Atlantic, the Gulf
    of Mexico, and the Caribbean, and give each node's amplitude and
    Greenwich phase lag for 37 constituents. The tar holds the mesh,
    `ec2012_v3d_chk.grd.gz`, in ADCIRC's `fort.14` form, and the constants,
    `ec2012_v3d_otis3_fort.53.gz`, in its `fort.53` form.
    """

    holds = "the EC2015 tidal database"
    members: ClassVar[tuple[str, str]] = (
        "ec2015_tidaldb/ec2012_v3d_chk.grd.gz",
        "ec2015_tidaldb/ec2012_v3d_otis3_fort.53.gz"
    )

    box: Box
    """
    The box a node has to fall in for the fetch to keep it, and each of an
    element's three nodes for the fetch to keep the element.
    """

    address: str = (
        "https://www.dropbox.com/s/27l7yof46bvhl7s/ec2015_tidaldb_elev-only.tar?dl=1"
    )
    """
    Where ADCIRC's page for its tidal databases,
    https://adcirc.org/products/adcirc-tidal-databases/, links the tar of
    EC2015's elevation constants.
    """

    digest: str = "256e97a8da11995def24356811d5bd14e48d4c7a59ae47eec80632f0ab4b0797"
    """
    The SHA-256 digest of the tar's bytes as the address served them.
    """

    source = Source.GAUGES
    """
    The tar's mesh and its constants.
    """

    @property
    def constants(self) -> Path:
        """
        Names the file holding each kept node's constants.
        """
        return self.directory / "constants.parquet"

    @cached_property
    def directory(self) -> Path:
        """
        Places the cut under `data/gauges/ec2015/`.
        """
        return Store().directory(self.source) / "ec2015"

    @property
    def elements(self) -> Path:
        """
        Names the file holding each element the cut keeps.
        """
        return self.directory / "elements.parquet"

    @property
    def files(self) -> list[Path]:
        """
        Locates the files `Store.records` names and the cut's three files,
        each where a fetch has written it.
        """
        return [
            *Store.records(self.directory),
            *filter(Path.is_file, [self.constants, self.elements, self.path])
        ]

    @property
    def item(self) -> Item:
        """
        Lists the cut as a row of the ledger `tidemark fetch tides` closes
        on, naming its file of nodes beside the nodes it holds.
        """
        return Item(
            count = read_parquet(self.path, columns=["longitude"]).height,
            label = self.path.name,
            link  = self.path,
            rest  = ("node", "of EC2015 within the box around every gauge's reach")
        )

    @cached_property
    def mesh(self) -> Mesh:
        """
        Reads the cut the directory holds.

        Raises:
            FileNotFoundError: When `data/gauges/ec2015/` does not hold the
                               cut, naming the task that fetches it.
        """
        nodes     = read_parquet(self.held())
        constants = read_parquet(self.constants).sort("node", "order")
        names     = constants.filter(col("node") == 0).sort("order")["constituent"]
        scale     = cos(radians((self.box.south + self.box.north) / 2))

        return Mesh(
            constants = (
                constants["amplitude"].to_numpy()
                * exp(1j * deg2rad(constants["phase"].to_numpy()))
            ).reshape(nodes.height, names.len()),
            corners = read_parquet(self.elements).to_numpy(),
            names   = tuple(map(named, names)),
            points  = column_stack(
                [nodes["longitude"].to_numpy() * scale, nodes["latitude"].to_numpy()]
            ),
            scale = scale
        )

    @property
    def path(self) -> Path:
        """
        Names the file holding each node the cut keeps.
        """
        return self.directory / "nodes.parquet"

    def cut(self, constants: IO[str], mesh: IO[str]) -> tuple[DataFrame, ...]:
        """
        Reads the nodes of `mesh` inside `box`, each element whose
        three nodes all fall inside, and each kept node's constants from
        `constants`.

        `mesh` opens on a title line and a line counting its elements and
        then its nodes, then holds one line per node, its number, longitude,
        latitude, and depth, and one per element, its number, the count of
        its nodes, and the three nodes. `constants` opens on the count of
        its constituents and one line for each, its frequency, nodal factor,
        equilibrium argument, and name, then the count of its nodes and, for
        each node, a line holding its number and one line per constituent
        holding the amplitude in meters and the Greenwich phase lag in
        degrees.

        Returns:
            The kept nodes, each one's `longitude` and `latitude`, the kept
            elements under `first`, `second`, and `third`, each the row of
            its node among the kept nodes, and each kept node's constants,
            the node's row under `node` beside each constituent's `order`
            in `constants`, its name, its `amplitude`, and its `phase`.
        """
        mesh.readline()
        counted, total = map(int, mesh.readline().split())
        points         = loadtxt(islice(mesh, total), ndmin=2, usecols=(1, 2))
        corners        = loadtxt(
            islice(mesh, counted),
            dtype   = int64,
            ndmin   = 2,
            usecols = (2, 3, 4)
        )

        inside = (
            (points[:, 0] >= self.box.west)
            & (points[:, 0] <= self.box.east)
            & (points[:, 1] >= self.box.south)
            & (points[:, 1] <= self.box.north)
        )
        # `row` reads a node's number, counted from 1, as its row among the kept nodes.
        row = full(total + 1, -1, dtype=int64)
        row[flatnonzero(inside) + 1] = arange(inside.sum())
        kept   = row[corners]
        listed = int(constants.readline())
        names  = [constants.readline().split()[3] for _ in range(listed)]
        held   = zeros((int(inside.sum()), listed, 2))

        constants.readline()

        for _ in range(total):
            number = int(constants.readline())
            block  = islice(constants, listed)

            if row[number] >= 0:
                held[row[number]] = loadtxt(block, ndmin=2)
            else:
                consume(block)

        return (
            DataFrame({"latitude": points[inside, 1], "longitude": points[inside, 0]}),
            DataFrame(
                kept[(kept >= 0).all(axis=1)],
                orient = "row",
                schema = {"first": Int64, "second": Int64, "third": Int64}
            ),
            DataFrame(
                {
                    "amplitude"   : held[:, :, 0].ravel(),
                    "constituent" : tile(names, len(held)),
                    "node"        : repeat(arange(len(held)), listed),
                    "order"       : tile(arange(listed), len(held)),
                    "phase"       : held[:, :, 1].ravel()
                },
                schema = {
                    "amplitude"   : Float64,
                    "constituent" : String,
                    "node"        : Int64,
                    "order"       : Int64,
                    "phase"       : Float64
                }
            )
        )

    def fetch(self, *, refresh: bool = False) -> bool:
        """
        Downloads the tar and writes its cut into `data/gauges/ec2015/`
        where that directory does not hold one yet for the same request, as
        `kept` reads it, or under `refresh` in any case. The tar is streamed
        into a temporary file, checked against `digest`, and read from
        there, and nothing of it but the cut is kept.

        Returns:
            Whether this fetch downloaded the tar, rather than keeping the
            cut the directory held.

        Raises:
            HTTPError: When the server refuses the request, as
                       `Fetched.answered` sets out.
            Unverified: When the tar's bytes differ from `digest`, before
                        anything is written.
        """
        if not refresh and self.kept:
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
            download.seek(0)

            if (found := file_digest(download, "sha256").hexdigest()) != self.digest:
                raise Unverified(
                    f"{self.address} answered with bytes whose SHA-256 digest is "
                    f"{found} rather than {self.digest}"
                )

            download.seek(0)

            with untarred(fileobj=download) as archive:
                mesh, constants = (
                    TextIOWrapper(
                        unzipped(archive.extractfile(member)),
                        encoding = "ascii"
                    )
                    for member in self.members
                )
                nodes, elements, values = self.cut(constants, mesh)

        with Store.refresh(self.directory, self) as staged:
            for frame, path in (
                (values, self.constants),
                (elements, self.elements),
                (nodes, self.path)
            ):
                frame.write_parquet(staged / path.name)

        return True

    def held(self) -> Path:
        """
        Locates the file of nodes a fetch wrote.

        Raises:
            FileNotFoundError: When `data/gauges/ec2015/` does not hold the
                               cut, naming the task that fetches it.
        """
        if not self.path.is_file():
            raise FileNotFoundError(
                f"{self.path} does not hold {self.holds}, which "
                "`mise run data:fetch:tides` fetches"
            )

        return self.path

    @classmethod
    def over(cls, catalog: Catalog | None = None, config: PipelineConfig | None = None) -> Self:
        """
        Builds the request for the database around every gauge `catalog`
        holds, within the wider of the reaches `config` names for the two
        grids, which holds every sample a fetch keeps.
        """
        settings = config or PipelineConfig()

        return cls(
            box = Reach.around(
                max(settings.reach_m, settings.unsmoothed_reach_m),
                catalog
            ).box
        )


def named(name: str) -> str:
    """
    Spells the name UTide gives the constituent EC2015 names `name`.
    """
    plain = (
        name.replace("(", "")
            .replace(")", "")
            .upper()
    )

    return ALIASES.get(plain, plain)


def turned(first: ndarray, second: ndarray) -> ndarray:
    """
    Takes the cross product of each row of `first` and `second`, both
    vectors in the plane, which is twice the signed area of the triangle the
    two span, positive where `second` turns counterclockwise from `first`.
    """
    return first[:, 0] * second[:, 1] - first[:, 1] * second[:, 0]
