"""
Holds `Granule`, `Listing`, `OpendapPass`, `Parts`, `Reach`, `Subset`, and
`Tally`, the records a SWOT fetch reads and keeps, where `Parts` holds what
a fetch of either level keeps in common and reads each part into the samples
table. `tidemark fetch swot`, which the `data:fetch:swot` task runs, lists
the passes through `Listing` and fetches the ones not yet present through
`Subset` from PO.DAAC's OPeNDAP service, which `OpendapPass` requests,
whereas the pass schedule reads the nadir track of each pass back through
`Subset` and measures each gauge from it on the sphere `Reach` declares.
"""

from abc                import abstractmethod
from collections.abc    import Callable, Collection, Iterable, Iterator, Mapping, Sequence, Sized
from concurrent.futures import Executor, Future
from contextlib         import contextmanager, suppress
from datetime           import UTC, datetime
from earthaccess        import __auth__, download, search_data
from functools          import cache, cached_property
from importlib          import import_module
from json               import loads
from more_itertools     import map_reduce
from netCDF4            import Dataset as File
from numpy              import arcsin, array, cos, cumsum, degrees, flatnonzero, full, nan, ndarray, radians, split
from numpy              import zeros
from operator           import attrgetter
from pathlib            import Path
from polars             import DataFrame, Expr, Series, String, col, concat, lit
from pydantic           import AliasPath, BaseModel, Field, PrivateAttr, RootModel, computed_field, field_validator
from requests           import HTTPError, Response, Session
from scipy.spatial      import KDTree
from tempfile           import TemporaryDirectory
from threading          import RLock
from typing             import ClassVar, NamedTuple, Protocol, Self
from xarray             import DataTree, Dataset, concat as combined, decode_cf, open_datatree
from xml.etree.ElementTree import Element, fromstring

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.geodesy.sphere    import Position
from tidemark.analysis.pipeline.config   import Box, Identifier, Latitude, Level, Longitude, Meters, PipelineConfig
from tidemark.analysis.pipeline.config   import Quality, Variant
from tidemark.site.identity.terminal     import Item, Sheet
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.services.schemas   import Fetched, Retrieved
from tidemark.sources.storage.atomic     import inventory, mutation, refreshing
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import SnapshotManifest
from tidemark.sources.storage.releases   import Credit, Pack, Release, Seeded, ago
from tidemark.sources.storage.store      import Evidence, Fingerprint, Replacement, Replacements, Request, Source, Store
from tidemark.sources.swot.exceptions    import Unattributed, Unserved
from tidemark.sources.swot.frames        import Held, Orbit, PartSchema, SampleSchema, Temporality, TrackFrame
from tidemark.sources.swot.frames        import TrackSchema

# Only this import registers xarray's `netcdf4` engine, which a lazy import never runs.
import_module("xarray.backends.netCDF4_")

type PassRevision = tuple[Path, str]
type Track        = tuple[Orbit, int]


class Filed(Protocol):
    """
    A pass's file, by the name it and the part a fetch keeps of it both
    take, beside what shows it revises a part kept of the same pass.
    """

    @property
    def name(self) -> str:
        """
        Reads the name of the pass's file.
        """

    def revises(self, part: Path) -> Evidence | None:
        """
        Reads what shows the pass's file revises the part a fetch kept of
        the same pass at `part`, or `None` where nothing does.
        """


class Granule(Retrieved):
    """
    One pass as the listing NASA Earthdata returns describes it, read from
    the UMM record `earthaccess.search_data` hands back for each granule.
    """

    counter: int = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The product counter, which rises each time the archive makes the pass's
    file again under the same CRID, and which the UMM record names
    `ProductCounter` among its `Identifiers`.
    """

    crid: str = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The composite release identifier naming the processing software and
    inputs that produced the pass, which the UMM record lists among its
    `Identifiers` under the type `CRID`.
    """

    cycle_number: int = Field(
        validation_alias = AliasPath(
            "umm",
            "SpatialExtent",
            "HorizontalSpatialDomain",
            "Track",
            "Cycle"
        )
    )
    """
    The cycle the pass belongs to, which the UMM record spells `Cycle`
    under its `Track`.
    """

    end: datetime = Field(
        validation_alias = AliasPath(
            "umm",
            "TemporalExtent",
            "RangeDateTime",
            "EndingDateTime"
        )
    )
    """
    The last instant the pass covers, in UTC, which the UMM record spells
    `EndingDateTime`.
    """

    opendap: str | None = Field(
        validation_alias = AliasPath("umm", "RelatedUrls")
    )
    """
    The pass's address on PO.DAAC's OPeNDAP service, the `USE SERVICE API`
    entry of subtype `OPENDAP DATA` among the UMM record's `RelatedUrls`,
    and empty where the record lists none.
    """

    pass_number: int = Field(
        validation_alias = AliasPath(
            "umm",
            "SpatialExtent",
            "HorizontalSpatialDomain",
            "Track",
            "Passes",
            0,
            "Pass"
        )
    )
    """
    The pass within its cycle, which the UMM record spells `Pass` in the
    first of the `Passes` under its `Track`.
    """

    start: datetime = Field(
        validation_alias = AliasPath(
            "umm",
            "TemporalExtent",
            "RangeDateTime",
            "BeginningDateTime"
        )
    )
    """
    The first instant the pass covers, in UTC, which the UMM record spells
    `BeginningDateTime`.
    """

    url: str = Field(
        validation_alias = AliasPath("umm", "RelatedUrls")
    )
    """
    The address the pass's file downloads from in PO.DAAC's archive, which
    the UMM record lists among its `RelatedUrls` as the `GET DATA` entry
    served over HTTPS.
    """

    @field_validator("counter", mode="before")
    @classmethod
    def counted(cls, entries: list[dict[str, str]]) -> str | None:
        """
        Picks the product counter out of the `Identifiers` list a granule's
        UMM record carries, where it sits under a name of its own.

        Returns:
            The counter, or `None` where the list carries none, which the
            field then refuses.
        """
        return cls.identifier(entries, "IdentifierName", "ProductCounter")

    @field_validator("crid", mode="before")
    @classmethod
    def identified(cls, entries: list[dict[str, str]]) -> str | None:
        """
        Picks the CRID out of the `Identifiers` list a granule's UMM record
        carries, where it sits under a type of its own.

        Returns:
            The CRID, or `None` where the list carries none, which the field
            then refuses.
        """
        return cls.identifier(entries, "IdentifierType", "CRID")

    @staticmethod
    def identifier(entries: list[dict[str, str]], key: str, value: str) -> str | None:
        """
        Picks the identifier out of `entries` whose `key` holds `value`.

        Returns:
            That identifier, or `None` where no entry matches.
        """
        return next(
            (entry["Identifier"] for entry in entries if entry.get(key) == value),
            None
        )

    @field_validator("url", mode="before")
    @classmethod
    def linked(cls, entries: list[dict[str, str]]) -> str | None:
        """
        Picks the address a pass's file downloads from out of the
        `RelatedUrls` list a granule's UMM record carries, which is the
        `GET DATA` link served over HTTPS rather than the one reaching the
        archive's storage directly.

        Returns:
            That address, or `None` where the list carries none, which the
            field then refuses.
        """
        return next(
            (
                entry["URL"]
                for entry in entries
                if entry["Type"] == "GET DATA" and entry["URL"].startswith("https://")
            ),
            None
        )

    @field_validator("opendap", mode="before")
    @classmethod
    def served(cls, entries: list[dict[str, str]]) -> str | None:
        """
        Picks the address PO.DAAC's OPeNDAP service answers for a pass at
        out of the `RelatedUrls` list a granule's UMM record carries, which
        is the entry typed `USE SERVICE API` with the subtype `OPENDAP
        DATA`.

        Returns:
            That address, or `None` where the list carries no such entry.
        """
        return next(
            (
                entry["URL"]
                for entry in entries
                if (entry["Type"], entry.get("Subtype"))
                == ("USE SERVICE API", "OPENDAP DATA")
            ),
            None
        )

    @property
    def name(self) -> str:
        """
        Reads the name of the pass's file off the end of `url`, which is
        the name a download writes and the name the part a fetch keeps takes
        as well.
        """
        return self.url.rsplit("/", 1)[-1]

    @property
    def rank(self) -> tuple[str, bool, str, int]:
        """
        Orders the files Earthdata lists for one pass so that the file to
        read sorts last.

        JPL's `SWOT Science Data Products User Handbook`, JPL D-109532,
        spells a CRID as a major version in its third character, the `G`
        of reprocessing or the `I` of forward processing in its second,
        and a minor version in its fourth, and gives the highest product
        counter as the file to use. The release note for Version D prefers
        a reprocessed file over a forward one and a Version D file over
        a Version C one, so the order reads the major version, then
        reprocessing, then the minor version, and then the counter.
        """
        return self.priority(self.counter, self.crid)

    @staticmethod
    def priority(counter: int, crid: str) -> tuple[str, bool, str, int]:
        """
        Order a listed or stored product by the same revision fields.
        """
        return crid[2], crid[1] == "G", crid[3], counter

    def revises(self, part: Path) -> Evidence | None:
        """
        Reads what shows this file revises the part a fetch kept of the
        same pass at `part`, from the CRID the part's name carries in the
        field before its last, where §5.4 of JPL D-109532 places it, which
        is `Evidence.CRID` where that CRID differs from this file's and
        `Evidence.COUNTER` where the name differs under the same CRID, as a
        newer product counter makes it.

        Returns:
            That evidence, or `None` where the part was made of this file.
        """
        if part.name == self.name:
            return None

        return (
            Evidence.CRID if part.stem.split("_")[-2] != self.crid else Evidence.COUNTER
        )

    @property
    def track(self) -> Track:
        """
        Names the track the pass was flown along, meaning its orbit and
        its pass number together, since each orbit numbers its passes on a
        scheme of its own.
        """
        return Orbit.flown(self.cycle_number), self.pass_number


class Packed(BaseModel, frozen=True):
    """
    A part a release's tar holds, read off the tar with no listing behind
    it, under the name its pass's file takes.
    """

    name: str

    def revises(self, part: Path) -> Evidence | None:
        """
        Reads no evidence of a revision, since only a listing shows one.
        """
        return None


class Named(Filed, Protocol):
    """
    A pass a listing names, a `Filed` beside its cycle, its pass, and the
    instant it begins.
    """

    @property
    def cycle_number(self) -> int:
        """
        Reads the cycle the pass belongs to.
        """

    @property
    def pass_number(self) -> int:
        """
        Reads the pass within its cycle.
        """

    @property
    def start(self) -> datetime:
        """
        Reads the first instant the pass covers, in UTC.
        """


class Listing(RootModel[list[Granule]]):
    """
    The file to read for every pass a search lists over the box of a
    `Subset`, in the order the passes were measured.
    """

    def __iter__(self) -> Iterator[Granule]:
        """
        Yields each listed pass in the order the passes were measured.
        """
        return iter(self.root)

    def __len__(self) -> int:
        """
        Counts the listed passes.
        """
        return len(self.root)

    @classmethod
    def searched(cls, subset: Subset) -> Self:
        """
        Lists every pass of the collection and the file `subset` names whose
        footprint overlaps its box, from the first pass the collection holds
        to the newest.

        Earthdata keeps listing a file after a newer one replaces it, so of
        the files it lists for one cycle and pass, the listing keeps only
        the one `Granule.rank` sorts last.

        Returns:
            The listing, one `Granule` per pass.
        """
        found  = cls.model_validate(search_data(**subset.search))
        newest = {
            (granule.cycle_number, granule.pass_number): granule
            for granule in sorted(found, key=attrgetter("rank"))
        }

        return cls(sorted(newest.values(), key=attrgetter("start")))


class OpendapPass(Fetched):
    """
    One pass as PO.DAAC's OPeNDAP service describes it in its DAP4 metadata
    response, its DMR, which names every dimension and every variable the
    pass holds, at the root or within a group.

    Every request goes through the session the calling thread holds, as
    every record's does, and a request the service answers with a 404 raises
    `Unserved` in place of `HTTPError`. A refusal is sent again as every
    record's is, apart from a 500, which the service answers a refused login
    with in place of a 401.
    """

    refusals: ClassVar[frozenset[int]] = Fetched.refusals - {500}

    sizes: frozendict[str, int]
    """
    The size of every dimension the DMR names, under the dimension's path,
    such as `/num_lines` at the root or `/left/num_lines` within a group.
    """

    url: str
    """
    The address the service answers for the pass at, which the pass's UMM
    record names.
    """

    variables: tuple[str, ...]
    """
    The path of every variable the DMR names, in the order it names them.
    """

    @classmethod
    def answered(cls, url: str, **params: str) -> Response:
        """
        Requests `url` through the calling thread's session, with `params`
        as the query.

        Returns:
            The response the service answered with.

        Raises:
            HTTPError: When the service answers with another error status,
                       as `Fetched.answered` sets out.
            Unserved: When the service answers with a 404, as it does for a
                      pass it does not serve.
        """
        try:
            return super().answered(url, **params)
        except HTTPError as error:
            if error.response.status_code == 404:
                raise Unserved(
                    f"PO.DAAC's OPeNDAP service does not serve {url}"
                ) from error

            raise

    def constraint(self, names: Collection[str], window: Window) -> str:
        """
        Writes the DAP4 constraint naming each variable the DMR names whose
        own name `names` lists, on the lines and the pixels of `window`.

        It slices the `num_lines` and the `num_pixels` dimension of each
        group once, every slice ahead of the first variable, as DAP4 sets
        out for a shared dimension and as the service refuses otherwise, so
        a variable without pixels, such as `time`, takes its lines alone.
        """
        return ";".join(
            [
                *(
                    f"{group}/{dimension}=[{run.start}:{run[-1]}]"
                    for group, pixels in window.pixels.items()
                    for dimension, run in (
                        ("num_lines", window.lines),
                        ("num_pixels", pixels)
                    )
                ),
                *(path for path in self.variables if path.rpartition("/")[2] in names)
            ]
        )

    @classmethod
    def declared(cls, element: Element, group: str = "") -> Iterator[tuple[str, Element]]:
        """
        Walks the elements beneath `element` of a DMR, descending into each
        group it holds, where `group` is the path of `element` itself.

        Yields:
            The path of each element other than a group, beside the element.
        """
        for child in element:
            path = f"{group}/{child.get('name')}"

            if child.tag.rpartition("}")[2] == "Group":
                yield from cls.declared(child, path)
            else:
                yield path, child

    @classmethod
    def described(cls, url: str) -> Self:
        """
        Reads the DMR the service answers for the pass at `url`, whose
        variables are every element beneath the dataset and its groups other
        than the dimensions and the attributes.

        Returns:
            The pass, naming each dimension and each variable its DMR names.
        """
        declared = [
            (path, element.tag.rpartition("}")[2], element)
            for path, element in cls.declared(
                fromstring(cls.answered(f"{url}.dmr").content)
            )
        ]

        return cls(
            sizes = {
                path: int(element.get("size"))
                for path, tag, element in declared
                if tag == "Dimension"
            },
            url       = url,
            variables = tuple(
                path
                for path, tag, _ in declared
                if tag not in ("Attribute", "Dimension")
            )
        )

    def located(self, lines: range, pixels: Mapping[str, range], *, path: Path) -> Path:
        """
        Writes the service's NetCDF-4 response holding the latitude and the
        longitude of `lines` and of the `pixels` of each group, under the
        group's path, to `path`.

        Returns:
            `path`, once the response is written.
        """
        return self.written(
            ";".join(
                f"{group}/{name}{bracketed(lines)}{bracketed(run)}"
                for group, run in pixels.items()
                for name in ("latitude", "longitude")
            ),
            path,
            self.url
        )

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, held open for
        every request that thread sends, which keeps the cookies the service
        sets once it has checked the token.

        `Auth.get_session` in `earthaccess` builds it from the login
        `tidemark login earthdata` saved, sending its token as a bearer
        token that `requests` strips from any request redirected to another
        host.

        Args:
            thread: The number `threading.get_ident` gives the thread.

        Returns:
            That session, built once for each thread identity.
        """
        return __auth__.get_session()

    def subset(self, names: Collection[str], path: Path, window: Window) -> Path:
        """
        Writes the service's NetCDF-4 response holding each variable `names`
        lists on `window` to `path`, as `constraint` names them.

        Returns:
            `path`, once the response is written.
        """
        return self.written(self.constraint(names, window), path, self.url)

    @classmethod
    def written(cls, constraint: str, path: Path, url: str) -> Path:
        """
        Writes the service's NetCDF-4 response holding what `constraint`
        names of the pass at `url` to `path`.

        Returns:
            `path`, once the response is written.
        """
        response = cls.answered(f"{url}.dap.nc4", **{"dap4.ce": constraint})
        path.write_bytes(response.content)

        return path


class Reach(Request):
    """
    The gauges a SWOT fetch keeps samples around and the distance it keeps
    them within, which decide the box a search sends, the lines a fetch
    keeps of each pass, and the samples the table reads off those lines.

    The manifest of a fetch dumps the box and the distance rather than each
    gauge's position, so a gauge the catalog gains inside the box leaves
    that manifest as it was. Every distance is the great-circle distance
    on a sphere of 6,371,008.8 meters, the mean radius R1 of the Geodetic
    Reference System 1980, which stays within half a percent of the WGS 84
    ellipsoid over the tens of kilometers a reach spans.
    """

    RADIUS    : ClassVar[float] = 6_371_008.8
    TOLERANCE : ClassVar[float] = 1e-6
    """
    The relative margin around `meters` within which `near` measures a
    position again through `distances`, far wider than the float64
    rounding of the chord and of `Position.separation` at the distances a
    reach spans.
    """

    WIDEST: ClassVar[int] = 75_000
    """
    The largest `cross_track_distance` in meters JPL D-56407 (Tables 11 and
    14) and the Level 3 file each declare valid, the farthest a sample of
    a line lies from the track.
    """

    meters: Meters
    """
    The distance in meters from a gauge within which a sample is kept.
    """

    gauges: tuple[tuple[Latitude, Longitude], ...] = Field(exclude=True)
    """
    The latitude and the longitude in decimal degrees of every gauge, in the
    order the station catalog lists them.
    """

    @property
    def over(self) -> str:
        """
        Names the box the way a line `tidemark fetch swot` prints does, such
        as `over the box around every gauge's 50 km reach`.
        """
        return f"over the box around every gauge's {self.meters / 1000:g} km reach"

    @cached_property
    def tree(self) -> KDTree:
        """
        Indexes the unit vectors of the gauges for the nearest-chord query
        `near` makes.
        """
        return KDTree(Position(*array(self.gauges).T).vectors)

    @classmethod
    def around(cls, meters: int, catalog: Catalog | None = None) -> Self:
        """
        Builds the reach of `meters` around every gauge `catalog` holds, or
        the catalog the package ships where none is given, retired gauges
        included, so a gauge retiring never changes the manifest of a fetch.

        Returns:
            The reach, naming each gauge by its position.
        """
        return cls(
            gauges = tuple(
                (
                    (catalog or Catalog.shipped())
                    .written.select("latitude", "longitude")
                    .rows()
                )
            ),
            meters = meters
        )

    @computed_field
    @property
    def box(self) -> Box:
        """
        Draws a box holding every point within `meters` of a gauge, which is
        the box a search sends and the box each line a fetch keeps crosses,
        each edge lying as far from the gauges as `spans` measures.

        Returns:
            The box, in decimal degrees.
        """
        latitudes, longitudes  = array(self.gauges).T
        north_south, east_west = self.spans(latitudes, self.meters)
        edges = (
            longitudes.min() - east_west,
            latitudes.min() - north_south,
            longitudes.max() + east_west,
            latitudes.max() + north_south
        )

        return Box(*map(float, edges))

    @staticmethod
    def centered(longitude: ndarray | Expr) -> ndarray | Expr:
        """
        Reads each longitude in `longitude`, an array or a polars column,
        written from 0 to 360 degrees, as the product writes it, as the
        -180 to 180 a gauge's takes, leaving one already written that way as
        it was.
        """
        return (longitude + 180) % 360 - 180

    def covers(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Marks each position inside `box`, its edges included, reading a
        longitude written either from -180 to 180 degrees, as a gauge's is,
        or from 0 to 360, as the product writes it. A position the product
        filled with nothing is marked as outside.

        Args:
            latitude: Latitudes in decimal degrees, in any shape.
            longitude: Longitudes in decimal degrees, in the same shape.

        Returns:
            One boolean per position, in the shape of `latitude`.
        """
        east = self.centered(longitude)
        box  = self.box

        return (
            (latitude >= box.south)
            & (latitude <= box.north)
            & (east >= box.west)
            & (east <= box.east)
        )

    def distances(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Measures how far each position lies from the nearest gauge, reading
        the longitude and a position filled with nothing as `covers` does.

        The distance is measured only for a position `covers` marks, since
        no position outside the box can sit within reach of a gauge, and
        it is the angle `Position.separation` gives, taken on the sphere's
        radius.

        Args:
            latitude: Latitudes in decimal degrees, in any shape.
            longitude: Longitudes in decimal degrees, in the same shape.

        Returns:
            One distance in meters per position, in the shape of `latitude`,
            NaN outside the box.
        """
        inside   = self.covers(latitude, longitude)
        measured = full(latitude.shape, nan)
        apart    = Position(
            latitude[inside][:, None],
            self.centered(longitude)[inside][:, None]
        ).separation(Position(*array(self.gauges).T))

        measured[inside] = (self.RADIUS * apart).min(axis=1)

        return measured

    def near(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Marks each position within `meters` of a gauge, as `distances`
        measures it.

        The nearest gauge of each position inside the box is the one at
        the shortest chord between unit vectors, which a k-d tree finds in
        one query, and the chord `c` gives the angle `2 * arcsin(c / 2)`.
        A position whose distance lies within a relative `TOLERANCE` of
        `meters` is measured again through `distances`, since the chord's
        distance and the one `distances` measures can fall on opposite sides
        of `meters` there.

        Args:
            latitude: Latitudes in decimal degrees, in any shape.
            longitude: Longitudes in decimal degrees, in the same shape.

        Returns:
            One boolean per position, in the shape of `latitude`.
        """
        inside   = self.covers(latitude, longitude)
        marked   = zeros(latitude.shape, dtype=bool)
        chord, _ = self.tree.query(
            Position(latitude[inside], self.centered(longitude)[inside]).vectors
        )
        measured = self.RADIUS * 2 * arcsin((chord / 2).clip(-1, 1))
        within   = measured <= self.meters
        edge     = abs(measured - self.meters) <= self.TOLERANCE * self.meters

        if edge.any():
            at           = inside.copy()
            at[inside]   = edge
            within[edge] = self.distances(latitude[at], longitude[at]) <= self.meters

        marked[inside] = within

        return marked

    @staticmethod
    def run(marked: ndarray) -> range:
        """
        Finds the run from the first position `marked` holds to the last.

        Returns:
            The run, holding none where `marked` holds no position.
        """
        found = flatnonzero(marked)

        return range(found[0], found[-1] + 1) if found.size else range(0)

    def scanned(
        self,
        read   : Callable[[range, Mapping[str, range]], tuple[ndarray, ndarray]],
        *,
        lines  : int,
        stride : int,
        widths : Mapping[str, int],
        boxed  : bool = False
    ) -> Window:
        """
        Finds the window of a pass holding every sample within reach of
        a gauge from two reads of its positions through `read`, the first
        along one column of each group and the second on the run of lines
        that column finds alone.

        The first read takes the middle pixel of each group on every
        `stride`th line, and a line counts where that pixel sits within the
        reach widened by `WIDEST` and by the `Variant.SPACING` `windowed`
        widens it by, or inside the box of that reach under `boxed`.
        `WIDEST` lies past the 70 km either side of the reference track
        the 2 km grid spans (§3.4.2) and the roughly 64 km from nadir an
        Unsmoothed half swath reaches (§3.4.3), so no sample of a line lies
        farther from the pixel read on it. The second takes every `stride`th
        pixel of each group on every `stride`th line from the first that
        counts to the last, which `windowed` reads into the window, so the
        window is the one the positions of every `stride`th pixel on every
        `stride`th line of the whole pass give.

        Args:
            read: Reads the latitudes and the longitudes of the lines and
                  the pixels of each group it is given, under the group's
                  path, one row per line with the pixels of each group laid
                  side by side.
            lines: The lines the full grid holds.
            stride: The lines and the pixels of the full grid one position
                    read stands for.
            widths: The pixels each group holds on the full grid, under
                    the group's path, in the order the groups are laid side
                    by side.
            boxed: Whether the lines are those crossing `box`.

        Returns:
            The window on the full grid, holding no line and no pixel where
            no line counts.
        """
        every     = range(0, lines, stride)
        across    = self.widened(self.WIDEST + Variant.SPACING)
        positions = read(
            every,
            {
                group: range(width // 2, width // 2 + 1)
                for group, width in widths.items()
            }
        )
        counted = across.covers(*positions) if boxed else across.near(*positions)

        if not (found := self.run(counted.any(axis=1))):
            return Window(range(0), dict.fromkeys(widths, range(0)))

        rows   = every[found.start:found.stop]
        pixels = {group: range(0, width, stride) for group, width in widths.items()}

        return self.windowed(
            *read(rows, pixels),
            boxed  = boxed,
            lines  = range(rows.start, lines, stride),
            pixels = pixels
        )

    @classmethod
    def spans(cls, latitudes: Iterable[float], meters: float) -> tuple[float, float]:
        """
        Measures the degrees of latitude and of longitude that `meters`
        spans around gauges at `latitudes`.

        A degree of latitude spans the same distance everywhere on a
        sphere, whereas a degree of longitude shrinks with the cosine of the
        latitude, so the span east to west is widened for the latitude the
        reach attains poleward of the gauge farthest from the equator.

        Returns:
            The span north to south and the span east to west, in decimal
            degrees.
        """
        north_south = degrees(meters / cls.RADIUS)
        farthest    = max(map(abs, latitudes), default=0)

        return north_south, north_south / cos(radians(farthest + north_south))

    @staticmethod
    def spread(found: range, read: range) -> range:
        """
        Reads a run `found` of the positions read back onto the full grid,
        where `read` names the line or the pixel of the full grid each
        position read stands for, `read.step` apart up to the grid's last.
        The run reaches one step before its first and one past its last,
        held inside the grid, so a line or a pixel between two positions
        read is kept.

        Returns:
            The run on the full grid, empty where `found` is.
        """
        if not found:
            return found

        return range(
            max(read[found.start] - read.step + 1, 0),
            min(read[found[-1]] + read.step, read.stop)
        )

    def widened(self, meters: float) -> Self:
        """
        Builds the reach around the same gauges extended by `meters`.
        """
        return self.model_copy(update={"meters": self.meters + meters})

    def windowed(
        self,
        latitude  : ndarray,
        longitude : ndarray,
        *,
        lines     : range,
        pixels    : Mapping[str, range],
        boxed     : bool = False
    ) -> Window:
        """
        Finds the window of a pass holding every sample within reach of a
        gauge, from the positions read on `lines` and on the `pixels` of
        each group, with the pixels of each group laid side by side.

        A position counts where it sits within the reach widened by
        `Variant.SPACING`, which keeps a sample of the 250 meter grid
        lying between two positions read and the 2 km pixel a sample at the
        reach's edge takes its corrections from. Under `boxed`, the lines
        run instead from the first holding a position inside `box` to the
        last, as `covers` marks them. Each run reaches one step past its
        first and its last position, as `spread` reads it. A response from
        PO.DAAC's OPeNDAP service can hold one run alone on each dimension,
        since the service refuses the disjoint runs DAP4 allows.

        Args:
            latitude: Latitudes in decimal degrees, one row per line read.
            longitude: Longitudes in decimal degrees, in the same shape.
            lines: The line of the full grid each row stands for, from the
                   first row on, up to the grid's last line.
            pixels: The pixel of the full grid each column of each group
                    stands for, under the group's path, in the order the
                    groups are laid side by side, up to the group's last
                    pixel.
            boxed: Whether the lines are those crossing `box`.

        Returns:
            The window on the full grid.
        """
        near  = self.widened(Variant.SPACING).near(latitude, longitude)
        lined = self.covers(latitude, longitude) if boxed else near

        return Window(
            self.spread(self.run(lined.any(axis=1)), lines),
            {
                group: self.spread(self.run(columns), read)
                for (group, read), columns in zip(
                    pixels.items(),
                    split(near.any(axis=0), cumsum([*map(len, pixels.values())])[:-1]),
                    strict = True
                )
            }
        )


class Window(NamedTuple):
    """
    The lines of a pass and the pixels of each of its groups holding every
    sample within reach of a gauge, as `Reach.windowed` finds them.
    """

    lines: range
    """
    The run of lines, which every group shares.
    """

    pixels: Mapping[str, range]
    """
    The run of pixels of each group, under the group's path, which is empty
    for the root.
    """

    @property
    def asked(self) -> Self:
        """
        Gives the window a request names, holding the first line or pixel
        in place of each run holding none, since a DAP slice names one at
        least.
        """
        return Window(
            self.lines or range(1),
            {group: run or range(1) for group, run in self.pixels.items()}
        )

    def sliced(self, group: str) -> dict[str, slice]:
        """
        Gives the lines and the pixels of the group at `group` as the slices
        `Dataset.isel` reads, every pixel where the window names none of
        that group, as at the root of a file holding its pixels in groups.
        """
        pixels = self.pixels.get(group)

        return {
            "num_lines"  : slice(self.lines.start, self.lines.stop),
            "num_pixels" : slice(None) if pixels is None else slice(
                pixels.start,
                pixels.stop
            )
        }


class Parts(Request):
    """
    What a fetch keeping one part per pass holds in common, meaning the
    reach each pass is kept within, the requests each pass's part is made
    from and the settling of each part, the directory of the parts, named
    for the fetch's `level` and its file, `variant`, and the reading of each
    group of a part into the samples table.
    """

    level: ClassVar[Level]
    """
    The level of SWOT product the fetch keeps.
    """

    lock: ClassVar[RLock] = RLock()
    """
    The lock every read and write of a NetCDF file in the process holds,
    and which the thread holding it takes again freely, since netCDF-C is
    not thread-safe and `netCDF4` releases the GIL around each call into
    it, whereas `xarray` locks only the opening of a file and each array it
    reads or writes.
    """

    variant: ClassVar[Variant]
    """
    The file of its level the fetch keeps, spelled as the file's own name
    spells it.
    """

    reach: Reach
    """
    The gauges each pass is kept around and the distance it is kept within.
    """

    _root: Path | None = PrivateAttr(default=None)

    @property
    def directory(self) -> Path:
        """
        Places the fetch under the SWOT directory in `data/`, beneath
        a directory named for its level and one for its file, such as
        `l2/expert`.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return (self._root or Store().directory(
            Source.SWOT
        )) / self.level / self.variant.lower()

    @property
    def files(self) -> list[Path]:
        """
        Locates the files `Store.records` names in the fetch's directory,
        each where a fetch has written it, and every part, which `tidemark
        pack` packs.
        """
        return [*Store.records(self.directory), *self.passes]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.directory, self.files)

    @property
    def groups(self) -> tuple[str, ...]:
        """
        Names the path of each group a part holds its variables in, which is
        the root alone, whose path is empty.
        """
        return ("",)

    @property
    def holding(self) -> dict[tuple[int, int], Path]:
        """
        Maps the cycle and the pass of each part the directory holds under
        this manifest to the part, as `numbered` reads them from its name.

        Returns:
            Each part, and none where the directory's `manifest.json`
            records another fetch, since `prepare` then empties it.
        """
        if not Store.matches(self.directory, self):
            return {}

        held = {}
        for path in self.passes:
            cycle, number = self.numbered(path)
            key           = int(cycle), int(number)
            if key not in held or self.newer(path, held[key]):
                held[key] = path
        return held

    @property
    @abstractmethod
    def kind(self) -> str:
        """
        Names the file the fetch keeps the way a line `tidemark fetch swot`
        prints does.
        """

    @property
    @abstractmethod
    def pace(self) -> tuple[float, float]:
        """
        Estimates the megabytes one pass's request downloads beside the
        seconds it spends fetching them.
        """

    @property
    @abstractmethod
    def pack(self) -> Pack | None:
        """
        Names the tar a release carries the fetch's files in, or none for a
        file no tar carries.
        """

    @property
    def passes(self) -> list[Path]:
        """
        Lists every pass the directory holds a part of.

        Returns:
            The parts in the order of their names, which runs by cycle and
            then by pass.
        """
        return sorted(self.directory.glob("*.nc"))

    @property
    def revisions(self) -> frozenset[PassRevision]:
        """
        Record pass digests before listing. Preparation clears files
        belonging to a different request.
        """
        if not self.directory.exists():
            return frozenset()
        with mutation(self.directory):
            if not Store.matches(self.directory, self):
                return frozenset()
            return self._revisions(self.passes)

    @property
    def rows(self) -> Expr:
        """
        Matches the rows of the samples table read from the fetch's parts,
        which name its level and its file, as `read` writes them.
        """
        return (col("level") == self.level) & (col("file") == self.variant)

    @property
    def stamps(self) -> dict[Path, dict[str, str]]:
        """
        Names the digests the samples file of each part records once it is
        staged, which is the SHA-256 of the part under `part`, as `files`
        fingerprints them.

        Returns:
            The digests under each part the directory holds.
        """
        digests = self.fingerprint.digests

        return {path: {"part": digests[path.name]} for path in self.passes}

    @property
    def stored(self) -> list[str]:
        """
        Names the variables a read decodes out of each part, as
        `SampleSchema.stored` lists them for the fetch's level, among them,
        for the Expert file, each term it holds that the other files take
        from it.
        """
        return SampleSchema.stored(
            self.level,
            *(Held.EXPERT,) if self.variant is Variant.EXPERT else ()
        )

    @staticmethod
    def _revisions(paths: Iterable[Path]) -> frozenset[PassRevision]:
        """
        Read the digests of regular passes in one live directory, reusing
        each digest whose stamp still matches the file.
        """
        files = [path for path in paths if path.is_file(follow_symlinks=False)]
        if not files:
            return frozenset()
        digests = Fingerprint.read(files[0].parent, files).digests
        return frozenset((path, digests[path.name]) for path in files)

    def absent[T: Filed](
        self,
        listing : Iterable[T],
        *,
        refresh : bool = False
    ) -> list[T]:
        """
        Select missing or revised passes. A refresh requests matching files
        unless the stored product is newer. A different request needs every
        pass since `prepare` clears it.

        Returns:
            Each listed pass whose part is missing or revised, which is what
            the fetch still requests.
        """
        if not Store.matches(self.directory, self):
            return list(listing)

        holding = self.holding
        return [
            found for found in listing
            if self.preferred(found, holding) == found.name
            and not self.keeps(self.directory, found, refresh=refresh)
        ]

    def carried(self, path: Path, samples: DataFrame) -> DataFrame:
        """
        Joins to `samples`, read out of the part at `path`, the columns its
        file leaves out, which a part holding every column itself leaves as
        it was.
        """
        return samples

    @classmethod
    def decoded(cls, names: Iterable[str], path: Path, group: str = "") -> Dataset:
        """
        Reads the variables `names` lists out of the group at `group` of
        one part a fetch kept, the root by default, beside the part's own
        global attributes, through `opened`, and decodes each one through
        `xarray.decode_cf` as the product describes it, so a fill value
        reads as missing and a packed integer as the value it stands for.
        """
        with cls.opened(path) as part:
            stored = Dataset(
                {
                    name: (
                        (variable := part[f"{group}/{name}"]).dimensions,
                        variable[...],
                        vars(variable)
                    )
                    for name in names
                },
                attrs = vars(part)
            )

        return decode_cf(stored)

    @staticmethod
    def encoded(kind: str) -> dict[str, object]:
        """
        Gives the encoding a variable whose values are of the NumPy kind
        `kind` is written with, compressed where it holds numbers as the
        product's own files are, with deflate at level 4 and the byte
        shuffle, and none otherwise.
        """
        return (
            {"complevel": 4, "compression": "zlib", "shuffle": True}
            if kind in "fiu"
            else {}
        )

    def gathered(
        self,
        cores  : Executor,
        parts  : Iterable[Path],
        read   : Callable[[Path], DataFrame],
        schema : type[PartSchema]
    ) -> DataFrame:
        """
        Reads each of `parts` through `read`, reading the parts on `cores`
        at once, and joins them into one table checked against `schema`,
        widening a type a part holds narrower than `schema` declares, such
        as a 16-bit cycle number.

        Returns:
            The table, holding no row where `parts` names no part.
        """
        return schema.validate(
            concat(
                [schema.empty(), *cores.map(read, parts, chunksize=16)],
                how = "vertical_relaxed"
            )
        )

    def keep(self, found: Filed, part: Path) -> Path:
        """
        Moves the part made of the pass `found` into the fetch's directory,
        under the name its file takes.

        Returns:
            The part, once it sits in the fetch's directory.
        """
        return part.move(self.directory / found.name)

    @staticmethod
    def keeps(directory: Path, found: Filed, *, refresh: bool = False) -> bool:
        """
        Keep matching parts unless revised or explicitly refreshed. Even a
        refresh must preserve a reprocessed part under a shared filename.
        """
        from tidemark.sources.swot.aviso import AvisoPass

        part = directory / found.name
        if not part.is_file():
            return False
        if not refresh:
            return not found.revises(part)
        if isinstance(found, AvisoPass) and found.stream is Temporality.FORWARD:
            with suppress(OSError, ValueError), Parts.opened(part) as held:
                return vars(held).get("temporality") == Temporality.REPROC
        return False

    def matches_part(self, archived: Path) -> bool:
        """
        Level 2 filenames identify revisions. Level 3 passes can share a
        name across streams, so compare their contents too.
        """
        held = self.directory / archived.name
        return held.is_file() and (
            self.level is not Level.L3
            or Fingerprint.digest(held) == Fingerprint.digest(archived)
        )

    @staticmethod
    def newer(first: Path, second: Path) -> bool:
        """
        Compare revisions of one pass using the Level 3 version or the Level
        2 processing priority and product counter.
        """
        left, right = first.stem.split("_"), second.stem.split("_")
        if left[1] == "L3":
            return tuple(map(int, left[-1].removeprefix("v").split("."))) > tuple(
                map(int, right[-1].removeprefix("v").split("."))
            )
        return Granule.priority(int(left[-1]), left[-2]) > Granule.priority(
            int(right[-1]),
            right[-2]
        )

    @staticmethod
    def numbered(path: Path) -> tuple[str, str]:
        """
        Reads the cycle and the pass the name of a file of either level
        carries, each as the three digits the product spells it with.
        """
        cycle, number = path.name.split("_")[5:7]

        return cycle, number

    @classmethod
    @contextmanager
    def opened(cls, path: Path) -> Iterator[File]:
        """
        Opens the NetCDF file at `path` through `netCDF4` for the block it
        opens, holding `lock` until the block ends, with masking and scaling
        turned off in every group, so each variable reads as the numbers the
        file stores and each attribute as the file holds it.

        Yields:
            The file, open for reading.
        """
        with cls.lock, File(path) as part:
            part.set_auto_maskandscale(False)

            yield part

    @contextmanager
    def partial(self) -> Iterator[Path]:
        """
        Empties the `.partial` directory inside the fetch's own for the
        block it opens, and removes it once the block ends, however it ends.
        A fetch opens it on its calling thread, before any thread of its
        pool starts.

        Yields:
            The emptied directory.
        """
        # netCDF-C turns HDF5's error report off only on the thread that
        # imports `netCDF4`, so it loads here, ahead of any thread a fetch
        # opens that reads a file through it.
        import_module("netCDF4")

        with TemporaryDirectory(dir=self.directory, prefix=".partial-") as scratch:
            yield Path(scratch)

    @classmethod
    def preferred(cls, found: Filed, holding: Mapping[tuple[int, int], Path]) -> str:
        """
        Keep a later revision of the same cycle and pass if a refresh
        overtook the listing while its download was in flight.
        """
        listed        = Path(found.name)
        cycle, number = cls.numbered(listed)
        held          = holding.get((int(cycle), int(number)))
        if held is None or held.name == found.name:
            return found.name

        return held.name if cls.newer(held, listed) else found.name

    def prepare(self):
        """
        Readies the fetch's directory for this manifest, emptying it first
        where its `manifest.json` records another.
        """
        Store.prepare(self.directory, self)

    def prune(
        self,
        listing : Iterable[Named],
        *,
        before  : frozenset[PassRevision] = frozenset()
    ) -> int:
        """
        Remove superseded revisions of listed passes. Retire unlisted files
        only if they have not changed since listing began.

        Returns:
            How many parts it removed.
        """
        with mutation(self.directory):
            if not Store.matches(self.directory, self):
                return 0
            holding = self.holding
            named   = {
                self.numbered(Path(found.name)): self.preferred(found, holding)
                for found in listing
            }
            # Seeding and staging can both copy passes. Compare the live
            # bytes with the pre-listing digest under the mutation lock.
            originals = {path.name: path for path, _ in before}
            unlisted  = []
            stale     = []
            for path in self.passes:
                preferred = named.get(self.numbered(path))
                if preferred is None:
                    if path.name in originals:
                        unlisted.append(originals[path.name])
                elif preferred != path.name:
                    stale.append(path)

            unchanged = before & self._revisions(unlisted)
            stale.extend(self.directory / live.name for live, _ in unchanged)
            for path in stale:
                path.unlink()

        return len(stale)

    def read(self, path: Path) -> DataFrame:
        """
        Reads the samples within reach of a gauge out of one part the fetch
        kept, one row per sample across every group `groups` names, with
        each column named as the product names what it holds.

        Each group is read as `sampled` reads it, the samples then take
        through `carried` any column the part's file leaves out, and each
        row names the fetch's level and file.

        Args:
            path: A part the fetch kept.

        Returns:
            The samples in every column `SampleSchema` declares, each column
            the part's level holds nothing for empty.

        Raises:
            Unattributed: When the part carries no global attribute the
                          table reads, naming how long ago the part was
                          written and the fetch that keeps it again.
        """
        names = self.stored

        try:
            samples = concat(
                [self.sampled(
                    self.decoded(names, path, group),
                    names
                ) for group in self.groups]
            )
        except Unattributed as unattributed:
            (missing,) = unattributed.args
            written    = datetime.fromtimestamp(path.stat().st_mtime, UTC)

            raise Unattributed(
                f"{path.parent} was written {ago(written)}, before its parts "
                f"carried {', '.join(missing)}, which `mise run data:fetch:swot -- "
                f"{self.level} --refresh` fetches again"
            ) from None

        return self.carried(path, samples).with_columns(
            *SampleSchema.unmasked(self.level, names),
            file  = lit(self.variant),
            level = lit(self.level)
        ).match_to_schema(
            SampleSchema.empty().schema,
            extra_columns   = "ignore",
            float_cast      = "upcast",
            integer_cast    = "upcast",
            missing_columns = "insert"
        )

    @contextmanager
    def requesting(
        self,
        passes   : Sequence[Named],
        requests : int
    ) -> Iterator[dict[Future, Named]]:
        """
        Submits the request of each of `passes` through `submitted` to
        a pool `Fetched.pool` opens holding `requests` requests at once,
        inside the `.partial` directory `partial` empties, for the block
        it opens. Once the block ends, however it ends, it cancels every
        request not yet started and waits for the rest before removing that
        directory.

        Yields:
            Each pass's request beside the pass.
        """
        with self.partial() as scratch:
            downloads = Fetched.pool(requests)

            try:
                yield self.submitted(downloads, passes, scratch)
            finally:
                downloads.shutdown(cancel_futures=True)

    def restored(
        self,
        release: Release | tuple[str, SnapshotManifest]
    ) -> Seeded | None:
        """
        Restore the requested revisions without listing passes. Preserve a
        concurrent update and report any revision it left unrestored.

        Returns:
            What `Pack.seed` returns, or `None` where no tar carries the
            fetch's file.
        """
        if self.pack is None:
            return None

        self.directory.parent.mkdir(exist_ok=True, parents=True)
        with mutation(self.directory):
            before = inventory(self.directory)

        def restore(chosen: list[Parts], staged: Path) -> int:

            requested = list(staged.rglob("*.nc"))
            with mutation(self.directory):
                changed = before != inventory(self.directory)
                if changed:
                    taken = 0
                else:
                    taken = self.taken(staged)
                missing = {
                    path.name for path in requested
                    if not (self.directory / path.name).is_file()
                    or (path.is_file() and not self.matches_part(path))
                }
                if changed and (missing or not Store.matches(self.directory, self)):
                    raise Unseeded(f"{self.kind} changed during restoration")
                if missing:
                    raise Unseeded(f"{self.kind} did not restore {min(missing)}")
                return taken

        return self.pack.seed(
            lagging = lambda instant: [self],
            release = release,
            take    = restore
        )

    def revised[T: Named](self, absent: Iterable[T]) -> dict[str, Replacement]:
        """
        Records as replaced now each pass of `absent` whose file revises the
        part the directory holds of the same pass, as `holding` maps them
        and `Named.revises` reads it, which a fetch reads before it replaces
        any part.

        Returns:
            Each such replacement, under the name of the pass's file.
        """
        holding = self.holding
        fetched = datetime.now(UTC)
        revised = {}
        for found in absent:
            part = holding.get((found.cycle_number, found.pass_number))
            if part is None:
                continue
            try:
                evidence = found.revises(part)
            except (OSError, ValueError):
                # A damaged file supplies no evidence of a change of stream.
                continue
            if evidence is None:
                continue
            revised[found.name] = Replacement(
                evidence = evidence,
                fetched  = fetched,
                replaced = None if part.name == found.name else part.name,
                revised  = found.name
            )
        return revised

    def sampled(self, decoded: Dataset, names: Sequence[str]) -> DataFrame:
        """
        Reads the samples within reach of a gauge out of the variables
        `names` lists of one group of a part, as `decoded` reads them.

        Samples beyond reach, positions the product filled with nothing,
        and lines carrying no instant are left out, longitude is read from
        0 to 360 degrees as -180 to 180, each distance the product gives
        in kilometers, as the Level 3 product gives `cross_track_distance`,
        is read in meters, and each instant is held to the microsecond the
        table declares. Each flag's values are read as integers, since a
        part AVISO's DAP2 service wrote carries them as text.

        Returns:
            One row per sample, beside the global attributes the samples
            table reads of the pass, such as its cycle and its pass, and the
            quality band each bit mask falls in.
        """
        stacked = decoded.stack(create_index=False, sample=("num_lines", "num_pixels"))
        samples = DataFrame(
            {name: stacked[name].values for name in names},
            nan_to_null = True
        )
        flags = {
            name: decoded[name].attrs
            for name in names
            if "flag_values" in decoded[name].attrs
        }
        within = self.reach.near(
            samples["latitude"].to_numpy(),
            samples["longitude"].to_numpy()
        )

        return samples.filter(Series(within), col("time").is_not_null()).with_columns(
            *SampleSchema.attributed(decoded.attrs, self.level),
            *(
                Quality.banded(flag).alias(band)
                for band, flag in SampleSchema.bands(self.level).items()
            ),
            *(
                col(name).replace_strict(
                    [int(value) for value in attrs["flag_values"]],
                    attrs["flag_meanings"].split(),
                    return_dtype = String
                )
                for name, attrs in flags.items()
            ),
            *(
                col(name) * 1000
                for name in names
                if decoded[name].attrs.get("units") == "km"
            ),
            longitude = Reach.centered(col("longitude")),
            time      = col("time").dt.cast_time_unit("us").dt.replace_time_zone("UTC")
        )

    def seed(
        self,
        absent    : Iterable[Filed],
        staged    : Path,
        *,
        restoring : bool = False
    ) -> int:
        """
        Moves into the fetch's directory, through `keep`, the part of each
        pass in `absent` that the release unpacked under `staged` holds,
        unless the pass's file revises that part too, as `Filed.revises`
        reads it, where the release's `manifest.json` records this manifest,
        once `prepare` has readied the directory, and then records each of
        the release's `Replacements` the directory does not record yet.

        The parts are read from the directory `unpacked` finds beneath
        `staged`.

        Args:
            absent: The passes the fetch's directory holds no part of yet,
                    as `absent` lists them.
            staged: The directory a release's tar of the passes was unpacked
                    in, holding each file under its path below `data/`.
            restoring: Restore exact revisions, including older passes,
                       after checking the directory has not changed.

        Returns:
            How many parts it moved, none where the tar holds no
            `manifest.json` or one recording another fetch.
        """
        unpacked = self.unpacked(staged)

        if not Store.matches(unpacked, self):
            return 0

        self.directory.parent.mkdir(exist_ok=True, parents=True)
        with mutation(self.directory):
            if (
                not restoring
                and self.directory.exists()
                and not Store.matches(self.directory, self)
            ):
                return 0
            if restoring:
                matching = Store.matches(self.directory, self)
                missing  = [
                    found for found in absent
                    if not matching or not self.matches_part(unpacked / found.name)
                ]
            else:
                missing = self.absent(absent)
            taken = [found for found in missing if self.keeps(unpacked, found)]
            if taken:
                with Store.refresh(self.directory, self) as staged:
                    for found in taken:
                        (unpacked / found.name).replace(staged / found.name)
                    Replacements.record(staged, Replacements.read(unpacked))

        return len(taken)

    def seeded(self, listing: Iterable[Named]) -> Seeded | None:
        """
        Seeds the passes of `listing` the fetch's directory lacks from the
        layers of `pack` the pinned OCI snapshot holds, handing `seed` each
        that began before the snapshot's cutoff, as `Pack.seed` sets out,
        wherever the directory does not exist yet or holds a `manifest.json`
        recording this fetch, so the seed empties no directory.

        Returns:
            What `Pack.seed` returns, or `None` where no tar carries the
            fetch's file, the directory records another manifest, or it
            lacks no pass of `listing`.
        """
        if (
            self.pack is None
            or (self.directory.exists() and not Store.matches(self.directory, self))
            or not (absent := self.absent(listing))
        ):
            return None

        return self.pack.seed(
            lagging = lambda instant: [
                found for found in absent if found.start < instant
            ],
            take = self.seed
        )

    @abstractmethod
    def settled(self, found: Named, *landed: object) -> Path:
        """
        Makes the part of the pass `found` out of what its request `landed`,
        on one of the worker processes a fetch settles parts on.

        Returns:
            The part, inside the `.partial` directory.
        """

    def staged(
        self,
        coastline : Coastline,
        path      : Path,
        stamp     : Mapping[str, str],
        table     : Path
    ) -> int:
        """
        Reads the samples of the part at `path` through `read`, measures
        each one's distance to `coastline` through `Coastline.measured`,
        checks them against `SampleSchema`, and writes them to `table`,
        recording `stamp` in the file's Parquet metadata.

        Returns:
            How many samples the part holds.
        """
        samples = SampleSchema.validate(coastline.measured(self.read(path)))
        # Level 5 packs the samples 12% smaller than zstd's default of 3.
        samples.write_parquet(table, compression_level=5, metadata=dict(stamp))

        return samples.height

    @staticmethod
    def started(path: Path) -> datetime:
        """
        Reads the first instant the pass covers, in UTC, out of the name of
        a file of either level.
        """
        return datetime.strptime(path.name.split("_")[7], "%Y%m%dT%H%M%S").replace(
            tzinfo = UTC
        )

    @abstractmethod
    def submitted(
        self,
        downloads : Executor,
        passes    : Sequence[Named],
        scratch   : Path
    ) -> dict[Future, Named]:
        """
        Submits the request of each of `passes` to `downloads`, each landing
        what `settled` makes its part from, inside `scratch`.

        Returns:
            Each pass's request beside the pass.
        """

    def taken(self, staged: Path) -> int:
        """
        Moves in the parts a release's tar unpacked under `staged` holds.
        Where the tar's `manifest.json` records this manifest, each part of
        a pass the directory lacks moves in as `seed` sets out, emptying a
        directory recording another first. Where it records another, as the
        tar of an earlier release does, its whole directory takes the place
        of the fetch's, under that manifest, at the path this code reads.

        Returns:
            How many parts it moved.
        """
        unpacked = self.unpacked(staged)

        if Store.matches(unpacked, self) or not Store.manifest(unpacked).is_file():
            return self.seed(
                (Packed(name=path.name) for path in sorted(unpacked.glob("*.nc"))),
                staged,
                restoring = True
            )

        # Earlier releases used different request schemas. Keep the recorded
        # object verbatim, but never replace usable parts with an empty pack.
        recorded = loads(Store.manifest(unpacked).read_bytes())
        if (
            not isinstance(recorded, dict)
            or not recorded
            or not any(unpacked.glob("*.nc"))
        ):
            return 0
        with refreshing(self.directory, keep=False) as staged:
            for path in unpacked.iterdir():
                path.replace(staged / path.name)

        return len([*self.directory.glob("*.nc")])

    @staticmethod
    def unpacked(staged: Path) -> Path:
        """
        Finds the directory beneath `staged` holding the tar's
        `manifest.json`, since a tar of a SWOT file holds that file's one
        directory, under whatever name the release packed it.

        Returns:
            That directory, or `staged` itself where it holds no manifest.
        """
        return next(
            (found.parent for found in staged.rglob(Store.manifest(staged).name)),
            staged
        )

    @computed_field
    @property
    def variables(self) -> list[str]:
        """
        Names every variable a part keeps, the ones a read decodes, which
        the manifest records, so a table reading another variable empties
        the directory and the next fetch requests every pass again.
        """
        return sorted(self.stored)

    @classmethod
    def written(cls, part: Dataset | DataTree, path: Path) -> Path:
        """
        Writes `part` to `path` through `netCDF4`, holding `lock`, on the
        thread that calls it. A fetch calls it on the thread that imported
        `netCDF4`, because netCDF-C turns HDF5's error report off only
        on the thread importing it, so a file created on any other thread
        prints HDF5's report of a failed check that netCDF-C then handles
        itself.

        Returns:
            `path`, once the part is written.
        """
        with cls.lock:
            part.to_netcdf(path, engine="netcdf4")

        return path


class Subset(Parts):
    """
    What a SWOT fetch keeps, written as the `manifest.json` of the directory
    it fills beside one part per pass.

    Each part holds the variables `variables` names on the window of a
    pass holding every sample within reach of a gauge, as PO.DAAC's OPeNDAP
    service writes it, or cut from the whole pass PO.DAAC's archive serves
    wherever the service does not serve the pass. A reach of another
    distance, a gauge past the box, or a table reading another variable
    empties the directory, and the next fetch fetches every pass again.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds the part Tidemark's fetch kept of each pass of one file "
            "of the product, the lines and the pixels within reach of a gauge of the "
            "variables Tidemark's tables read, as `tidemark fetch swot` requested "
            "them from PO.DAAC's OPeNDAP service or cut them from the whole pass "
            "PO.DAAC's archive serves."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    level: ClassVar[Level] = Level.L2

    packs: ClassVar[dict[Variant, Pack]] = {
        Variant.EXPERT     : Pack.SWOT_EXPERT,
        Variant.UNSMOOTHED : Pack.SWOT_UNSMOOTHED
    }
    """
    The tar a release carries for each file the fetch keeps by default.
    """

    unread: ClassVar[dict[Variant, tuple[str, ...]]] = {
        Variant.EXPERT     : (
            "dynamic_ice_flag", "internal_tide_hret", "ocean_tide_non_eq", "rain_flag"
        ),
        Variant.UNSMOOTHED : ("ssha_karin_2", "ssha_karin_2_qual")
    }
    """
    The variables a part of each file keeps that the samples table leaves
    out, which `variables` records beside the ones a read decodes.
    """

    short_name: Identifier
    """
    The Earthdata name of the collection every pass is taken from.
    """

    variant: Variant
    """
    The file each pass is read from, among the four the collection holds.
    """

    version: Identifier
    """
    The version of the collection Earthdata publishes.
    """

    @property
    def boxed(self) -> bool:
        """
        Tells whether a part keeps every line crossing the box, as a part
        of a file on the 2 km grid does, since the pass schedule reads the
        nadir track off that file across the whole box.
        """
        return self.variant.stride == 1

    @property
    def expert(self) -> Self:
        """
        Builds the manifest of the fetch of the Expert file whose parts
        `carried` reads, within this fetch's reach widened by one 2 km
        pixel, so a sample at the reach's edge still finds the pixel holding
        it.
        """
        return self.beside(Variant.EXPERT).model_copy(
            update = {"reach": self.reach.widened(Variant.SPACING)}
        )

    @property
    def experts(self) -> dict[tuple[str, str], Path]:
        """
        Finds the Expert part of each pass `expert`'s directory holds, under
        the cycle and the pass its name carries, as `numbered` reads them,
        the last of the names one pass takes, which is the newest file.
        """
        return {self.numbered(path): path for path in self.expert.passes}

    @property
    def groups(self) -> tuple[str, ...]:
        """
        Names the path of each group a part holds its variables in, as
        `Variant.groups` names them for the fetch's file.
        """
        return self.variant.groups

    @property
    def kind(self) -> str:
        """
        Names the file the fetch keeps the way a line `tidemark fetch swot`
        prints does, such as `Level 2 Expert`.
        """
        return f"Level 2 {self.variant}"

    @property
    def pace(self) -> tuple[float, float]:
        """
        Estimates what one pass's request costs within a reach of 50 km
        for both files, timed on cycle 52, pass 7 on one connection at 18
        seconds for the Expert file and 27 for the Unsmoothed file. Its size
        is the mean across every pass, 0.3 MB for the Expert file and 3.0 MB
        for the Unsmoothed, from the window of each Expert part fetched and
        the bytes a sample of each file's response takes.

        Returns:
            The megabytes the request downloads beside the seconds it spends
            fetching them.
        """
        return (3.7, 27) if self.variant is Variant.UNSMOOTHED else (0.2, 18)

    @property
    def pack(self) -> Pack | None:
        """
        Names the tar a release carries the fetch's files in, as `packs`
        declares, and none for a file it names no tar for.
        """
        return self.packs.get(self.variant)

    @property
    def search(self) -> dict[str, object]:
        """
        Gathers the arguments a search sends.

        Returns:
            Each argument under the keyword `earthaccess.search_data` reads
            it by, where the granule name matches only the files of
            `variant`, since the collection holds all four for every pass.
        """
        return {
            "bounding_box" : self.reach.box,
            "granule_name" : self.variant.granules,
            "short_name"   : self.short_name,
            "version"      : self.version
        }

    @property
    def stamps(self) -> dict[Path, dict[str, str]]:
        """
        Names the digests the samples file of each part records once it is
        staged, as `Parts.stamps` names them, beside, for any file but the
        Expert one, the SHA-256 of the Expert part `joined` finds under
        `expert`, as `expert.files` fingerprints them, and nothing there
        where it finds none.

        Returns:
            The digests under each part the directory holds.
        """
        stamps = super().stamps

        if self.variant is Variant.EXPERT:
            return stamps

        digests = self.expert.fingerprint.digests
        experts = self.experts

        return {
            path: stamp | {
                "expert": digests[joined.name]
                if (joined := experts.get(self.numbered(path)))
                else ""
            }
            for path, stamp in stamps.items()
        }

    def beside(self, variant: Variant) -> Self:
        """
        Builds the manifest of a fetch of the file `variant` names for every
        pass this one lists, within the same reach.
        """
        return self.model_copy(update={"variant": variant})

    def carried(self, path: Path, samples: DataFrame) -> DataFrame:
        """
        Joins to each of `samples`, read out of the Unsmoothed part at
        `path`, every column `SampleSchema` holds of the Expert file of the
        same pass, as the Expert sample nearest it gives them.

        The nearest Expert sample is the one on the Expert line measured
        nearest in time to the sample's own line, and along that line the
        one nearest it across the track, so each sample takes the terms of
        the 2 km pixel holding it. The Expert part `joined` finds is read
        through `expert`, and where it finds none, every such column stays
        empty.

        Returns:
            `samples`, beside those columns, in the order of their lines and
            across the track along each line, or `samples` as they were for
            a part of the Expert file, which holds them itself.
        """
        if self.variant is Variant.EXPERT:
            return samples

        joined  = self.joined(path)
        nearest = (self.expert.read(joined) if joined else SampleSchema.empty()).select(
            "cross_track_distance",
            *SampleSchema.held(Held.EXPERT, self.level),
            line = col("time")
        )

        return samples.sort("time").join_asof(
            (
                nearest.select("line")
                       .unique()
                       .sort("line")
            ),
            coalesce = False,
            left_on  = "time",
            right_on = "line",
            strategy = "nearest"
        ).sort("cross_track_distance").join_asof(
            nearest.sort("cross_track_distance"),
            by               = "line",
            check_sortedness = False,
            on               = "cross_track_distance",
            strategy         = "nearest"
        ).drop("line").sort("time", "cross_track_distance", maintain_order=True)

    def crossing(
        self,
        scratch : Path,
        served  : Sequence[Granule]
    ) -> tuple[OpendapPass, Window]:
        """
        Finds the window holding every sample within reach of a gauge that
        every pass in `served` shares, as `lookup` groups them, from the
        positions the service answers with for the first of them it serves.

        The positions are read as `Reach.scanned` reads them, first along
        the middle pixel of each group and then on the lines that pixel
        finds alone, 2 km apart as `Variant.stride` sets for the file.

        Args:
            scratch: The directory the positions are written into.
            served: Passes sharing one lookup, each naming an address on
                    the service.

        Returns:
            The pass the window was found on, as its DMR describes it,
            beside the window.

        Raises:
            OSError: The last failure where a pass the service serves
                     answers with positions that fail to arrive or to open,
                     and no other pass answers with any.
            Unserved: When the service serves none of the passes.
        """
        failure = None
        groups  = self.variant.groups

        for granule in served:
            try:
                described = OpendapPass.described(granule.opendap)
                window    = self.reach.scanned(
                    lambda lines, pixels: self.positions(
                        described.located(
                            lines,
                            pixels,
                            path = scratch / f"positions-{granule.name}"
                        )
                    ),
                    boxed  = self.boxed,
                    lines  = described.sizes[f"{groups[0]}/num_lines"],
                    stride = self.variant.stride,
                    widths = {
                        group: described.sizes[f"{group}/num_pixels"]
                        for group in groups
                    }
                )
            except Unserved:
                continue
            except OSError as error:
                failure = error
            else:
                return described, window

        raise failure or Unserved(
            f"PO.DAAC's OPeNDAP service serves no pass on the track of {served[0].name}"
        )

    def cut(self, granule: Granule, whole: Path) -> Path:
        """
        Writes the part of the pass at `whole` that lies within reach of a
        gauge beside it, and removes the file it was cut from.

        The part keeps each variable `variables` names in every group,
        stored as the product stores it, on the window `Reach.windowed`
        finds from every position the pass holds, as `boxed` marks its
        lines, with the encoding `encoded` gives each. A pass with no such
        line is written holding none, so a later fetch counts it as present.

        Args:
            granule: The pass `whole` holds.
            whole: The whole pass, or the first line of one whose track
                   crosses none of the box, as `downloaded` wrote it.

        Returns:
            The part, named for the pass's file after `part-`, in the
            directory the whole pass sat in.
        """
        latitude, longitude = self.positions(whole)

        with (
            self.lock,
            open_datatree(
                whole,
                decode_times   = False,
                engine         = "netcdf4",
                mask_and_scale = False
            ) as stored
        ):
            window = self.reach.windowed(
                latitude,
                longitude,
                boxed  = self.boxed,
                lines  = range(latitude.shape[0]),
                pixels = {
                    group: range(stored[group or "/"].sizes["num_pixels"])
                    for group in self.variant.groups
                }
            )
            kept = DataTree.from_dict(
                {
                    node.path: (dataset := node.to_dataset(inherit=False)).drop_vars(
                        set(dataset.variables).difference(self.variables)
                    ).isel(window.sliced(node.path.rstrip("/")), missing_dims="ignore")
                    for node in stored.subtree
                }
            ).load()

        for variable in (*node.variables.values() for node in kept.subtree):
            variable.encoding = self.encoded(variable.dtype.kind)

        whole.unlink()

        return self.written(kept, whole.with_name(f"part-{granule.name}"))

    def downloaded(
        self,
        crossing : Future[tuple[OpendapPass, Window]] | None,
        granule  : Granule,
        scratch  : Path
    ) -> tuple[Path, Window]:
        """
        Fetches one pass into `scratch` through PO.DAAC's OPeNDAP service
        wherever the pass's UMM record names an address there, and whole
        from PO.DAAC's archive otherwise.

        The service's response holds each variable `variables` names on the
        window `crossing` finds for the pass, as `Window.asked` names it,
        naming each variable by its path in the pass's DMR. The pass the
        window was found on takes the DMR `crossing` read, and every other
        pass reads its own once. A pass the service answers with a 404, or
        one whose lookup the service serves no pass of, downloads whole.

        Args:
            crossing: The lookup `Subset.crossing` runs for the window the
                      pass waits on, as `lookup` names it, or `None` where
                      no pass sharing it names an address.
            granule: The pass to fetch, none of it present yet.
            scratch: The directory the pass is written into.

        Returns:
            The file, beside the window it holds as the part keeps it, which
            holds no line where `cut` makes the part out of the file.
        """
        if granule.opendap is not None:
            with suppress(Unserved):
                described, window = crossing.result()

                if described.url != granule.opendap:
                    described = OpendapPass.described(granule.opendap)

                return described.subset(
                    self.variables,
                    scratch / granule.name,
                    window.asked
                ), window

        return self.whole(granule, scratch), Window(range(0), {})

    def joined(self, path: Path) -> Path | None:
        """
        Finds the Expert part of the pass the part at `path` holds, which
        `carried` takes columns from, as `experts` finds it.

        Returns:
            That part, or `None` where `expert`'s directory holds no part of
            the pass.
        """
        return self.experts.get(self.numbered(path))

    @classmethod
    def kept(
        cls,
        config  : PipelineConfig | None = None,
        variant : Variant | None        = None
    ) -> list[Self]:
        """
        Builds the manifest of each fetch `tidemark fetch swot l2` runs, the
        one file `variant` names, or where it names none, the file `config`
        names and then the Unsmoothed file, whose samples take their
        corrections from the Expert parts.
        """
        settings = config or PipelineConfig()
        variants = [variant] if variant else dict.fromkeys(
            [settings.collection_variant, Variant.UNSMOOTHED]
        )

        return [cls.over(config=settings, variant=each) for each in variants]

    def lookup(self, granule: Granule) -> Track | str:
        """
        Names the lookup of the window that `granule` waits on, which is
        its track on a file whose grid `Variant.fixed` holds in place, since
        every pass on one track then crosses the box on the same lines, and
        the pass itself on any other file.
        """
        return granule.track if self.variant.fixed else granule.name

    @classmethod
    def over(
        cls,
        catalog : Catalog | None        = None,
        config  : PipelineConfig | None = None,
        variant : Variant | None        = None
    ) -> Self:
        """
        Builds the manifest of a fetch of the collection `config` names
        and of the file `variant` names, keeping each pass within the reach
        `config` names for that file of every gauge `catalog` holds, which
        is `unsmoothed_reach_m` for the Unsmoothed file and `reach_m` for
        every other.

        Args:
            catalog: The gauges, or nothing to take the catalog the package
                     ships.
            config: The settings, or nothing to take the default each
                    setting declares.
            variant: The file, or nothing to take the one `config` names.

        Returns:
            The manifest.
        """
        settings = config or PipelineConfig()
        chosen   = variant or settings.collection_variant
        meters   = (
            settings.unsmoothed_reach_m
            if chosen is Variant.UNSMOOTHED
            else settings.reach_m
        )

        return cls(
            reach      = Reach.around(meters, catalog),
            short_name = settings.collection_short_name,
            variant    = chosen,
            version    = settings.collection_version
        )

    @classmethod
    def packed(cls, catalog: Catalog | None = None) -> list[Self]:
        """
        Builds the manifest of the fetch of each file `packs` names a tar
        for, within the reach the settings name for that file, around every
        gauge `catalog` holds.
        """
        return [cls.over(catalog, variant=variant) for variant in cls.packs]

    def positions(self, path: Path) -> tuple[ndarray, ndarray]:
        """
        Reads the latitude and the longitude of every pixel `path` holds,
        laying the groups `Variant.groups` names for the file side by side,
        so each row holds every pixel of one line across both half swaths of
        an Unsmoothed file.

        Returns:
            The latitudes and the longitudes in decimal degrees, one row per
            line.
        """
        sides = combined(
            [
                self.decoded(("latitude", "longitude"), path, group)
                for group in self.variant.groups
            ],
            dim = "num_pixels"
        )

        return sides["latitude"].values, sides["longitude"].values

    def settled(self, granule: Granule, path: Path, window: Window) -> Path:
        """
        Makes the part of `granule` out of the file `downloaded` wrote at
        `path`, keeping a response of the service as it stands once it opens
        holding as many lines as `window` in every group, and cutting the
        file where `window` holds no line.

        Returns:
            The part, in the directory `path` sat in.

        Raises:
            OSError: When the file does not open, as a response cut short
                     does not.
            ValueError: When a group of the response holds another number
                        of lines.
        """
        if not window.lines:
            return self.cut(granule, path)

        with self.opened(path) as response:
            held = [response[f"{group}/time"].shape[0] for group in self.variant.groups]

        if mismatched := [count for count in held if count != len(window.lines)]:
            raise ValueError(
                f"The response for {granule.name} holds {mismatched[0]:,} lines where "
                f"{len(window.lines):,} were requested"
            )

        return path

    def submitted(
        self,
        downloads : Executor,
        granules  : Sequence[Granule],
        scratch   : Path
    ) -> dict[Future, Granule]:
        """
        Submits each lookup of the window within reach that the passes in
        `granules` the service serves wait on to `downloads`, one for each
        key `lookup` names, keeping the order of `granules` within each, and
        then every pass, so each lookup starts ahead of the passes waiting
        on it.

        Returns:
            Each pass's request beside the pass.
        """
        crossings = {
            key: downloads.submit(self.crossing, scratch, passes)
            for key, passes in map_reduce(
                (granule for granule in granules if granule.opendap is not None),
                self.lookup
            ).items()
        }

        return {
            downloads.submit(
                self.downloaded,
                crossings.get(self.lookup(granule)),
                granule,
                scratch
            ): granule
            for granule in granules
        }

    def track(self, path: Path) -> DataFrame:
        """
        Reads the nadir track out of one part the fetch kept, one row per
        line, naming where the point beneath the satellite sat, which way it
        flew, and when the line was measured.

        A line carrying no instant is left out, longitude is read from 0 to
        360 degrees as -180 to 180, and the instant the pass began is read
        from the text the granule gives it as an instant in UTC.

        Args:
            path: A part the fetch kept.

        Returns:
            The lines in the columns `TrackSchema` declares, beside the pass's
            cycle and pass, each read from the file's own global attributes.
        """
        names   = TrackSchema.held(Held.VARIABLE, self.level)
        decoded = self.decoded(names, path)

        return DataFrame(
            {name: decoded[name].values for name in names},
            nan_to_null = True
        ).filter(col("time").is_not_null()).with_columns(
            *TrackSchema.attributed(decoded.attrs, self.level),
            longitude_nadir = Reach.centered(col("longitude_nadir")),
            time            = col("time").dt.replace_time_zone("UTC")
        ).with_columns(
            time_coverage_start = col("time_coverage_start").str.to_datetime(
                time_zone = "UTC"
            )
        ).select(TrackSchema.columns())

    def tracks(self, cores: Executor, parts: Iterable[Path]) -> TrackFrame:
        """
        Reads the nadir track of each of `parts`, such as `passes` or the
        parts a `Snapshot` of the fetch lists, into one table, reading the
        parts on `cores` at once.

        Returns:
            One row per line of every pass, checked against `TrackSchema`,
            and a table holding no line where `parts` names no part.
        """
        return self.gathered(cores, parts, self.track, TrackSchema)

    @computed_field
    @property
    def variables(self) -> list[str]:
        """
        Names every variable a part keeps, the ones a read decodes beside
        the ones `TrackSchema` reads off the nadir track and the ones
        `unread` names for the fetch's file, which the manifest records.
        """
        return sorted(
            {
                *self.stored,
                *TrackSchema.held(Held.VARIABLE, self.level),
                *self.unread.get(self.variant, ())
            }
        )

    def whole(self, granule: Granule, scratch: Path) -> Path:
        """
        Downloads the whole of one pass from PO.DAAC's archive into
        `scratch`, which `earthaccess` writes under a temporary name before
        renaming it, so an interrupted download never leaves a partial file
        under the pass's own name.

        Returns:
            The whole pass, under the name the archive gives its file.
        """
        (path,) = download(
            granules      = [granule.url],
            local_path    = scratch,
            show_progress = False,
            threads       = 1
        )

        return Path(path)


class Tally(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one fetch did, counted pass by pass, which `tidemark fetch swot`
    closes on.
    """

    empty: int
    """
    The passes present afterward that hold no sample within reach.
    """

    failed: int
    """
    The passes whose request, download, or part failed, which the next fetch
    requests again.
    """

    fetched: int
    """
    The passes this fetch kept a part of that the directory held no part
    of, through the OPeNDAP service, a whole download, or AVISO's DAP2
    service.
    """

    folder: Path
    """
    The samples folder the fetch brought up to date.
    """

    kept: int
    """
    The passes an earlier fetch had already kept.
    """

    listed: int
    """
    The passes the search listed.
    """

    reach: Reach
    """
    The reach the passes were listed within.
    """

    refreshed: int
    """
    The passes this fetch kept a part of again with nothing showing their
    source revised them, as a fetch under `--refresh` does.
    """

    replaced: int
    """
    The passes this fetch kept a part of in place of the part the directory
    held once their source revised them.
    """

    samples: int
    """
    The samples the folder holds.
    """

    @property
    def ledger(self) -> Sheet:
        """
        Lists the counts as the ledger `tidemark fetch swot` closes on, the
        passes it listed, fetched new, replaced once their source revised
        them, fetched again where any were, kept from an earlier fetch,
        found holding no sample within reach, and, where any did, failed to
        fetch, then the samples its samples folder holds.
        """
        return Sheet.counts(
            [
                Item(
                    count = self.listed,
                    label = "listed",
                    rest  = ("pass", f"over {self.reach.meters / 1000:g} km reaches")
                ),
                Item(count=self.fetched, label="fetched", rest=("pass", "new")),
                Item(
                    count = self.replaced,
                    label = "replaced",
                    rest  = ("pass", "revised at the source")
                ),
                *([Item(
                    count = self.refreshed,
                    label = "refreshed",
                    rest  = ("pass", "fetched again")
                )] if self.refreshed else []),
                Item(
                    count = self.kept,
                    label = "kept",
                    rest  = ("pass", "from an earlier fetch")
                ),
                Item(
                    count = self.empty,
                    label = "empty",
                    rest  = ("pass", "no sample in reach")
                ),
                *([Item(
                    count = self.failed,
                    label = "failed",
                    rest  = ("pass",)
                )] if self.failed else []),
                Item(
                    count = self.samples,
                    label = self.folder.name,
                    link  = self.folder,
                    rest  = ("sample",)
                )
            ]
        )

    @classmethod
    def counted(
        cls,
        *,
        absent   : Sized,
        failed   : Sized,
        fetched  : Sized,
        folder   : Path,
        listing  : Sized,
        replaced : Sized,
        rows     : Mapping[Path, int],
        subset   : Parts
    ) -> Self:
        """
        Counts what a fetch of `subset` did, from the passes `listing`
        named, the ones it found `absent`, the ones that `failed`, the ones
        it `fetched` new and `replaced` once their source revised them, and
        the samples the file in `folder` of each part the fetch's directory
        holds counts, which `rows` gives under the part's path.

        Returns:
            The tally, where a listed pass that failed counts toward neither
            the empty passes nor the kept ones, and an absent pass that
            landed counts as refreshed where it is neither new nor replaced.
        """
        samples = [rows[path] for path in subset.passes]

        return cls(
            empty     = samples.count(0),
            failed    = len(failed),
            fetched   = len(fetched),
            folder    = folder,
            kept      = len(listing) - len(absent),
            listed    = len(listing),
            reach     = subset.reach,
            refreshed = len(absent) - len(failed) - len(fetched) - len(replaced),
            replaced  = len(replaced),
            samples   = sum(samples)
        )


def bracketed(run: range) -> str:
    """
    Writes `run` as the slice a DAP2 or a DAP4 constraint gives one
    dimension, `[start:stride:last]`, which names the run's last index
    rather than the index it stops before.
    """
    return f"[{run.start}:{run.step}:{run[-1]}]"
