"""
Holds `Granule`, `Listing`, `OpendapPass`, `Reach`, `Subset`, and `Tally`,
the records a SWOT fetch reads and keeps. `tidemark fetch swot`, which the
`data:fetch:swot` task runs, lists the passes through `Listing`, fetches the
ones not yet present through `Subset` from PO.DAAC's OPeNDAP service, which
`OpendapPass` requests, and writes the table of their samples beside them,
whereas the pass schedule reads the nadir track of each pass back through
`Subset` and measures each gauge from it on the sphere `Reach` declares.
"""

from collections.abc       import Callable, Iterable, Iterator, Sequence
from concurrent.futures    import Executor, FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from contextlib            import contextmanager, suppress
from datetime              import datetime
from earthaccess           import __auth__, download, search_data
from functools             import cache
from h5netcdf              import File
from more_itertools        import map_reduce
from numpy                 import array, cos, degrees, flatnonzero, ndarray, radians, zeros
from operator              import attrgetter
from pathlib               import Path
from polars                import DataFrame, Expr, Int64, Series, String, col, concat
from pydantic              import AliasPath, BaseModel, Field, RootModel, computed_field, field_validator
from requests              import HTTPError, Response, Session
from requests.adapters     import HTTPAdapter, Retry
from resource              import RLIMIT_NOFILE, getrlimit, setrlimit
from shutil                import rmtree
from typing                import ClassVar, Self
from xarray                import Dataset, decode_cf, open_dataset
from xml.etree.ElementTree import fromstring

from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.schemas   import Fetched
from tidemark.geodesy.sphere   import Position
from tidemark.pipeline.config  import Box, Identifier, Latitude, Longitude, Meters, PipelineConfig, Quality, Variant
from tidemark.storage.releases import Pack
from tidemark.storage.store    import Request, Source, Store
from tidemark.swot.exceptions  import Unserved
from tidemark.swot.frames      import Held, Orbit, PartSchema, SampleFrame, SampleSchema, TrackFrame, TrackSchema

type Track = tuple[Orbit, int]


class Granule(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    One pass as the listing NASA Earthdata returns describes it, read from
    the UMM record `earthaccess.search_data` hands back for each granule.
    """

    counter: int = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The product counter, which rises each time the archive makes the pass's
    file again under the same CRID.
    """

    crid: str = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The composite release identifier naming the processing software and
    inputs that produced the pass.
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
    The cycle the pass belongs to.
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
    The last instant the pass covers, in UTC.
    """

    opendap: str | None = Field(
        validation_alias = AliasPath("umm", "RelatedUrls")
    )
    """
    The address PO.DAAC's OPeNDAP service answers for the pass at, or
    `None` where the pass's UMM record names none.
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
    The pass within its cycle.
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
    The first instant the pass covers, in UTC.
    """

    url: str = Field(
        validation_alias = AliasPath("umm", "RelatedUrls")
    )
    """
    The address the pass's file downloads from in PO.DAAC's archive.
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
        return (self.crid[2], self.crid[1] == "G", self.crid[3], self.counter)

    @property
    def track(self) -> Track:
        """
        Names the track the pass was flown along, meaning its orbit and
        its pass number together, since each orbit numbers its passes on a
        scheme of its own.
        """
        return Orbit.flown(self.cycle_number), self.pass_number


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

    @property
    def served(self) -> dict[Track, list[Granule]]:
        """
        Groups the listed passes whose UMM record names an address on
        PO.DAAC's OPeNDAP service by the track each was flown along, keeping
        the order of the listing within each track.
        """
        return map_reduce(
            (granule for granule in self if granule.opendap is not None),
            attrgetter("track")
        )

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
    response, its DMR, which names every variable the pass holds.

    Every request goes through the session the calling thread holds, as
    every record's does, and a request the service answers with a 404 raises
    `Unserved` in place of `HTTPError`. `retries` retries as the gauge
    fetch's sessions do, apart from a 500, which the service answers a
    refused login with in place of a 401.
    """

    retries: ClassVar[Retry] = Fetched.retries.new(
        status_forcelist = set(Fetched.retries.status_forcelist) - {500}
    )

    url: str
    """
    The address the service answers for the pass at, which the pass's UMM
    record names.
    """

    variables: tuple[str, ...]
    """
    Every variable the DMR names, in the order it names them.
    """

    @classmethod
    def answered(cls, url: str, **params: str) -> Response:
        """
        Requests `url` through the calling thread's session, with `params`
        as the query.

        Returns:
            The response the service answered with.

        Raises:
            HTTPError  : When the service answers with another error status
                         its session does not retry.
            RetryError : When the service still answers a status the session
                         retries once its last retry has run.
            Unserved   : When the service answers with a 404, as it does for
                         a pass it does not serve.
        """
        try:
            return super().answered(url, **params)
        except HTTPError as error:
            if error.response.status_code == 404:
                raise Unserved(
                    f"PO.DAAC's OPeNDAP service does not serve {url}"
                ) from error

            raise

    def constraint(self, lines: range) -> str:
        """
        Writes the DAP4 constraint naming every variable the DMR names on
        `lines`, which slices the shared `num_lines` dimension once, as DAP4
        sets out for a shared dimension, and then names each variable, since
        the service refuses a constraint naming none.
        """
        return ";".join(
            [
                f"/num_lines=[{lines.start}:{lines[-1]}]",
                *(f"/{name}" for name in self.variables)
            ]
        )

    @classmethod
    def described(cls, url: str) -> Self:
        """
        Reads the DMR the service answers for the pass at `url`, whose
        variables are every element beneath the dataset other than the
        dimensions and the global attributes.

        Returns:
            The pass, naming each variable its DMR names.
        """
        return cls(
            url       = url,
            variables = tuple(
                element.get("name")
                for element in fromstring(cls.answered(f"{url}.dmr").content)
                if element.tag.rpartition("}")[2] not in ("Attribute", "Dimension")
            )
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
        host, and every request is retried as `retries` declares.

        Args:
            thread: The number `threading.get_ident` gives the thread.

        Returns:
            That session, built once for each thread identity.
        """
        session = __auth__.get_session()
        session.mount("https://", HTTPAdapter(max_retries=OpendapPass.retries))

        return session

    def subset(self, lines: range, path: Path) -> Path:
        """
        Writes the service's NetCDF-4 response holding every variable the
        DMR names on `lines` to `path`.

        Returns:
            `path`, once the response is written.
        """
        return self.written(self.constraint(lines), path, self.url)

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

    RADIUS: ClassVar[float] = 6_371_008.8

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

    @classmethod
    def around(cls, catalog: Catalog, meters: int) -> Self:
        """
        Builds the reach of `meters` around every gauge `catalog` holds,
        retired ones included, so a gauge retiring never changes the
        manifest of a fetch.

        Returns:
            The reach, naming each gauge by its position.
        """
        return cls(
            gauges = tuple(catalog.written.select("latitude", "longitude").rows()),
            meters = meters
        )

    @computed_field
    @property
    def box(self) -> Box:
        """
        Draws a box holding every point within `meters` of a gauge, which is
        the box a search sends and the box each line a fetch keeps crosses.

        A degree of latitude spans the same distance everywhere on a
        sphere, whereas a degree of longitude shrinks with the cosine of the
        latitude, so the west and the east edges are widened by the reach at
        whichever of the box's own edges lies further from the equator.

        Returns:
            The box, in decimal degrees.
        """
        latitudes, longitudes = array(self.gauges).T
        widened               = degrees(self.meters / self.RADIUS)
        south                 = latitudes.min() - widened
        north                 = latitudes.max() + widened
        across                = widened / cos(radians(max(abs(south), abs(north))))
        edges                 = (
            longitudes.min() - across,
            south,
            longitudes.max() + across,
            north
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
            latitude  : Latitudes in decimal degrees, in any shape.
            longitude : Longitudes in decimal degrees, in the same shape.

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

    def lines(self, latitude: ndarray, longitude: ndarray) -> range:
        """
        Finds the run of lines of a pass that crosses `box`, from the first
        line holding a pixel `covers` marks to the last. A response from
        PO.DAAC's OPeNDAP service can hold one run alone, since the service
        refuses the disjoint runs DAP4 allows.

        Args:
            latitude  : Latitudes in decimal degrees, one row per line.
            longitude : Longitudes in decimal degrees, in the same shape.

        Returns:
            The run, holding no line where no pixel sits inside the box.
        """
        crossing = flatnonzero(self.covers(latitude, longitude).any(axis=1))

        return range(crossing[0], crossing[-1] + 1) if crossing.size else range(0)

    def near(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Marks each position within `meters` of a gauge, reading the
        longitude and a position filled with nothing as `covers` does.

        The distance is measured only for a position `covers` marks, since
        no position outside the box can sit within reach of a gauge, and
        it is the angle `Position.separation` gives, taken on the sphere's
        radius.

        Args:
            latitude  : Latitudes in decimal degrees, in any shape.
            longitude : Longitudes in decimal degrees, in the same shape.

        Returns:
            One boolean per position, in the shape of `latitude`.
        """
        inside = self.covers(latitude, longitude)
        near   = zeros(latitude.shape, dtype=bool)
        apart  = Position(
            latitude[inside][:, None],
            self.centered(longitude)[inside][:, None]
        ).separation(Position(*array(self.gauges).T))

        near[inside] = (self.RADIUS * apart).min(axis=1) <= self.meters

        return near


class Subset(Request):
    """
    What a SWOT fetch keeps, written as the `manifest.json` of the directory
    it fills beside one part per pass and the table of their samples.

    Each part holds every variable on the run of lines of a pass that
    crosses the box around the gauges, as PO.DAAC's OPeNDAP service writes
    it, or cut from the whole pass PO.DAAC's archive serves wherever the
    service does not serve the pass. A reach of another distance, or a gauge
    past the box, empties the directory, and the next fetch fetches every
    pass again.
    """

    pack: ClassVar[Pack] = Pack.SWOT

    reach: Reach
    """
    The gauges each pass is kept around and the distance it is kept within.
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
    def directory(self) -> Path:
        """
        Places the fetch under the SWOT directory in `data/`, beneath the
        collection's own directory and named for the file each pass is read
        from.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(Source.SWOT) / self.short_name / self.variant

    @property
    def files(self) -> list[Path]:
        """
        Locates every file the fetch's directory keeps, its `manifest.json`
        and its table where a fetch has written them and every part, which
        `tidemark pack` packs.
        """
        return [
            *filter(Path.is_file, [Store.manifest(self.directory), self.table]),
            *self.passes
        ]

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
    def table(self) -> Path:
        """
        Locates the samples table beside the parts it is read from.

        Returns:
            `samples.parquet` in the fetch's directory.
        """
        return self.directory / "samples.parquet"

    def absent(self, listing: Listing) -> list[Granule]:
        """
        Separates out the passes of `listing` the fetch's directory does not
        hold a part of yet.

        Returns:
            Each listed pass whose part is missing, which is what the fetch
            still requests.
        """
        return [
            granule
            for granule in listing
            if not (self.directory / granule.name).is_file()
        ]

    def crossing(self, scratch: Path, served: Sequence[Granule]) -> range:
        """
        Finds the run of lines crossing the box on the track every pass
        in `served` was flown along, from every pixel of every line of the
        first of them whose positions the service answers with, since every
        pass on one track crosses the box on the same lines.

        Args:
            scratch : The directory the positions are written into.
            served  : Passes on one track, each naming an address on the
                      service.

        Returns:
            The run, as `Reach.lines` finds it.

        Raises:
            OSError  : The last failure where a pass the service serves
                       answers with positions that fail to arrive or to
                       open, and no other pass answers with any.
            Unserved : When the service serves none of the passes.
        """
        failure = None

        for granule in served:
            try:
                positions = self.decoded(
                    ("latitude", "longitude"),
                    OpendapPass.written(
                        "/latitude;/longitude",
                        scratch / f"positions-{granule.name}",
                        granule.opendap
                    )
                )
            except Unserved:
                continue
            except OSError as error:
                failure = error
            else:
                return self.reach.lines(
                    positions["latitude"].values,
                    positions["longitude"].values
                )

        raise failure or Unserved(
            f"PO.DAAC's OPeNDAP service serves no pass on the track of {served[0].name}"
        )

    def cut(self, granule: Granule, whole: Path) -> Path:
        """
        Writes the part of the pass at `whole` that lies within reach of a
        gauge beside it, and removes the file it was cut from.

        The part keeps every variable, stored as the product stores it, on
        the run of lines `Reach.lines` finds crossing the box around the
        gauges, compressed as the product's own files are, with deflate at
        level 4 and the byte shuffle. A pass with no such line is written
        holding none, so a later fetch counts it as present.

        Args:
            granule : The pass `whole` holds.
            whole   : The whole pass, or the first line of one whose track
                      crosses none of the box, as `downloaded` wrote it.

        Returns:
            The part, named for the pass's file after `part-`, in the directory the
            whole pass sat in.
        """
        part       = whole.with_name(f"part-{granule.name}")
        compressed = {"compression": "gzip", "compression_opts": 4, "shuffle": True}

        with open_dataset(
            whole,
            decode_times   = False,
            engine         = "h5netcdf",
            mask_and_scale = False
        ) as stored:
            positions = decode_cf(stored[["latitude", "longitude"]])
            kept      = stored.isel(
                num_lines = self.reach.lines(
                    positions["latitude"].values,
                    positions["longitude"].values
                )
            ).load()

        for variable in kept.variables.values():
            variable.encoding = (
                compressed if variable.size and variable.dtype.kind in "fiu" else {}
            )

        kept.to_netcdf(part, engine="h5netcdf")
        whole.unlink()

        return part

    @staticmethod
    def decoded(names: Iterable[str], path: Path) -> Dataset:
        """
        Reads the variables `names` lists out of one part a fetch kept,
        beside the part's own global attributes, through `h5netcdf`, and
        decodes each one through `xarray.decode_cf` as the product describes
        it, so a fill value reads as missing and a packed integer as the
        value it stands for.
        """
        with File(path, "r") as part:
            stored = Dataset(
                {
                    name: (
                        part.variables[name].dimensions,
                        part.variables[name][...],
                        dict(part.variables[name].attrs)
                    )
                    for name in names
                },
                attrs = dict(part.attrs)
            )

        return decode_cf(stored)

    def downloaded(
        self,
        crossing : Future[range] | None,
        granule  : Granule,
        scratch  : Path
    ) -> tuple[range, Path]:
        """
        Fetches one pass into `scratch` through PO.DAAC's OPeNDAP service
        wherever the pass's UMM record names an address there, and whole
        from PO.DAAC's archive otherwise.

        The service's response holds every variable the pass's DMR names
        on the run of lines `crossing` finds on its track, or on the pass's
        first line where the track crosses none of the box. A pass the
        service answers with a 404, or one on a track the service serves no
        pass of, downloads whole.

        Args:
            crossing : The lookup `Subset.crossing` runs for the lines
                       crossing the box on the pass's track, or `None` where
                       no pass on it names an address.
            granule  : The pass to fetch, none of it present yet.
            scratch  : The directory the pass is written into.

        Returns:
            The run of lines the file holds as the part keeps them, which holds
            none where `cut` makes the part out of the file, beside the file.
        """
        if granule.opendap is not None:
            with suppress(Unserved):
                lines = crossing.result()

                return lines, OpendapPass.described(granule.opendap).subset(
                    lines or range(1),
                    scratch / granule.name
                )

        return range(0), self.whole(granule, scratch)

    def fetched(
        self,
        cores    : Executor,
        granules : Sequence[Granule],
        threads  : int
    ) -> Iterator[tuple[Granule, BaseException | None]]:
        """
        Fetches each of `granules` through `downloaded` into a `.partial`
        directory inside the fetch's own, `threads` requests at once,
        settles each on `cores` as it lands, and moves each part into place
        through `keep`.

        The run of lines crossing the box is found once for each track the
        passes were flown along before any pass on it is requested. Parts
        are settled on processes, because h5py holds one lock per process
        across every HDF5 call and would run cuts on threads one at a time.
        The `.partial` directory is emptied before the first request and
        removed after the last, and stopping partway cancels every pass not
        yet started.

        Args:
            cores    : The pool the parts are settled on.
            granules : The passes to fetch, none of them present yet.
            threads  : How many requests are in flight at once.

        Yields:
            Each pass once its part sits in the fetch's directory, beside `None`, or
            once its request or its part fails, beside the error that stopped it.
        """
        self.permit(threads)

        with self.partial() as scratch:
            downloads   = ThreadPoolExecutor(threads)
            downloading = self.submitted(downloads, granules, scratch)
            cutting     = {}

            try:
                while downloading or cutting:
                    done, _ = wait(
                        [*downloading, *cutting],
                        return_when = FIRST_COMPLETED
                    )

                    for future in done:
                        if future in downloading:
                            granule = downloading.pop(future)

                            if future.exception() is None:
                                cutting[cores.submit(
                                    self.settled,
                                    granule,
                                    *future.result()
                                )] = granule
                                continue
                        else:
                            granule = cutting.pop(future)

                            if future.exception() is None:
                                self.keep(granule, future.result())

                        yield granule, future.exception()
            finally:
                downloads.shutdown(cancel_futures=True)

                for future in cutting:
                    future.cancel()

    def gathered(
        self,
        cores  : Executor,
        read   : Callable[[Path], DataFrame],
        schema : type[PartSchema]
    ) -> DataFrame:
        """
        Reads every part the directory holds through `read`, reading the
        parts on `cores` at once, and joins them into one table checked
        against `schema`, widening a type a part holds narrower than
        `schema` declares, such as a 16-bit cycle number.

        Returns:
            The table, holding no row where the directory holds no part.
        """
        return schema.validate(
            concat(
                [schema.empty(), *cores.map(read, self.passes, chunksize=16)],
                how = "vertical_relaxed"
            )
        )

    def keep(self, granule: Granule, part: Path) -> Path:
        """
        Moves the part `settled` made into the fetch's directory, under the
        name the archive gives the pass's file.

        Returns:
            The part, once it sits in the fetch's directory.
        """
        return part.move(self.directory / granule.name)

    @classmethod
    def over(
        cls,
        catalog : Catalog | None        = None,
        config  : PipelineConfig | None = None
    ) -> Self:
        """
        Builds the manifest of a fetch of the collection and the file
        `config` names, keeping each pass within the reach `config` names of
        every gauge `catalog` holds.

        Args:
            catalog : The gauges, or nothing to take the catalog the package
                      ships.
            config  : The settings, or nothing to take the default each
                      setting declares.

        Returns:
            The manifest.
        """
        settings = config or PipelineConfig()

        return cls(
            reach      = Reach.around(catalog or Catalog.shipped(), settings.reach_m),
            short_name = settings.collection_short_name,
            variant    = settings.collection_variant,
            version    = settings.collection_version
        )

    @contextmanager
    def partial(self) -> Iterator[Path]:
        """
        Empties the `.partial` directory inside the fetch's own for the
        block it opens, and removes it once the block ends, however it ends.

        Yields:
            The emptied directory.
        """
        scratch = self.directory / ".partial"
        rmtree(scratch, ignore_errors=True)
        scratch.mkdir()

        try:
            yield scratch
        finally:
            rmtree(scratch, ignore_errors=True)

    @staticmethod
    def permit(threads: int):
        """
        Raises the process's soft limit on open files to two for each of
        `threads` requests in flight and 128 more, as far as the hard limit
        allows, leaving a limit already that high as it stands.

        A request in flight holds a socket and the file it writes, and the
        rest of the process holds fewer than 128, so 64 requests fit the 256
        files macOS allows a process by default.
        """
        soft, hard = getrlimit(RLIMIT_NOFILE)
        wanted     = 2 * threads + 128

        if soft < wanted:
            setrlimit(RLIMIT_NOFILE, (min(wanted, hard), hard))

    def prepare(self):
        """
        Readies the fetch's directory for this manifest, emptying it first
        where its `manifest.json` records another.
        """
        Store.prepare(self.directory, self)

    def prune(self, listing: Listing) -> int:
        """
        Removes each part whose file `listing` no longer names, which is
        the part of a pass the archive has since made a newer file of, so no
        pass is read twice.

        Returns:
            How many parts it removed.
        """
        named = {granule.name for granule in listing}
        stale = [path for path in self.passes if path.name not in named]

        for path in stale:
            path.unlink()

        return len(stale)

    def read(self, path: Path) -> DataFrame:
        """
        Reads the samples within reach of a gauge out of one part the fetch
        kept, one row per sample, with each column named as the product
        names what it holds.

        The part is read through `h5netcdf` and decoded through
        `xarray.decode_cf`, taking only the variables the table holds.
        Samples beyond reach, positions the product filled with nothing,
        and lines carrying no instant are left out, and longitude is read
        from 0 to 360 degrees as -180 to 180. Each quality mask is read back
        as an integer, because decoding turns a mask whose fill value the
        product declares into floating point, so a mask the product filled
        stays empty.

        Args:
            path: A part the fetch kept.

        Returns:
            The samples in the columns `SampleSchema` declares, beside the pass's cycle,
            pass, and CRID and the ellipsoid its heights are measured above, each read
            from the file's own global attributes.
        """
        names = [*SampleSchema.held(Held.COORDINATE), *SampleSchema.held(Held.VARIABLE)]
        decoded = self.decoded(names, path)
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
            *SampleSchema.attributed(decoded.attrs),
            *(
                Quality.banded(flag).alias(band)
                for band, flag in SampleSchema.bands().items()
            ),
            *(col(flag).cast(Int64) for flag in SampleSchema.bands().values()),
            *(
                col(name).replace_strict(
                    attrs["flag_values"],
                    attrs["flag_meanings"].split(),
                    return_dtype = String
                )
                for name, attrs in flags.items()
            ),
            longitude = Reach.centered(col("longitude")),
            time      = col("time").dt.replace_time_zone("UTC")
        ).select(SampleSchema.columns())

    def seed(self, absent: Iterable[Granule], staged: Path) -> int:
        """
        Moves into the fetch's directory, through `keep`, the part of each
        pass in `absent` that the release unpacked under `staged` holds,
        where the release's `manifest.json` records this manifest.

        Args:
            absent : The passes the fetch's directory holds no part of yet,
                     as `absent` lists them.
            staged : The directory a release's tar of the passes was
                     unpacked in, holding each file under its path below
                     `data/`.

        Returns:
            How many parts it moved.
        """
        unpacked = Store().staged(self.directory, staged)

        if not Store.matches(unpacked, self):
            return 0

        taken = [granule for granule in absent if (unpacked / granule.name).is_file()]

        for granule in taken:
            self.keep(granule, unpacked / granule.name)

        return len(taken)

    def settled(self, granule: Granule, lines: range, path: Path) -> Path:
        """
        Makes the part of `granule` out of the file `downloaded` wrote at
        `path`, keeping a response of the service as it stands once it opens
        holding as many lines as `lines`, and cutting the file where `lines`
        holds none.

        Returns:
            The part, in the directory `path` sat in.

        Raises:
            OSError    : When the file does not open, as a response cut
                         short does not.
            ValueError : When the response holds another number of lines.
        """
        if not lines:
            return self.cut(granule, path)

        with File(path, "r") as response:
            held = response.dimensions["num_lines"].size

        if held != len(lines):
            raise ValueError(
                f"The response for {granule.name} holds {held:,} lines where "
                f"{len(lines):,} were requested"
            )

        return path

    def submitted(
        self,
        downloads : Executor,
        granules  : Sequence[Granule],
        scratch   : Path
    ) -> dict[Future, Granule]:
        """
        Submits the lookup of the lines crossing the box on each track the
        served passes in `granules` were flown along to `downloads`, and
        then every pass, so each lookup starts ahead of the passes waiting
        on it.

        Returns:
            Each pass's request beside the pass.
        """
        crossings = {
            track: downloads.submit(self.crossing, scratch, passes)
            for track, passes in Listing(granules).served.items()
        }

        return {
            downloads.submit(
                self.downloaded,
                crossings.get(granule.track),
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
        names   = TrackSchema.held(Held.VARIABLE)
        decoded = self.decoded(names, path)

        return DataFrame(
            {name: decoded[name].values for name in names},
            nan_to_null = True
        ).filter(col("time").is_not_null()).with_columns(
            *TrackSchema.attributed(decoded.attrs),
            longitude_nadir = Reach.centered(col("longitude_nadir")),
            time            = col("time").dt.replace_time_zone("UTC")
        ).with_columns(
            time_coverage_start = col("time_coverage_start").str.to_datetime(
                time_zone = "UTC"
            )
        ).select(TrackSchema.columns())

    def tracks(self, cores: Executor) -> TrackFrame:
        """
        Reads the nadir track of every part the directory holds into one
        table, reading the parts on `cores` at once.

        Returns:
            One row per line of every pass, checked against `TrackSchema`,
            and a table holding no line where the directory holds no part.
        """
        return self.gathered(cores, self.track, TrackSchema)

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

    def write(self, cores: Executor) -> SampleFrame:
        """
        Reads every part the directory holds into one table, reading the
        parts on `cores` at once, and writes the table to `table`.

        Returns:
            One row per sample within reach of a gauge across every pass,
            checked against `SampleSchema`.
        """
        samples = self.gathered(cores, self.read, SampleSchema)
        samples.write_parquet(self.table)

        return samples


class Tally(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one fetch did, counted pass by pass, which `tidemark fetch swot`
    prints as its last line.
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
    The passes this fetch kept a part of, through the OPeNDAP service or a
    whole download.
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

    samples: int
    """
    The samples the table holds.
    """

    table: Path
    """
    Where the table was written.
    """

    @property
    def line(self) -> str:
        """
        Words the counts as the line `tidemark fetch swot` prints once it
        has written the table.
        """
        return (
            f"Listed {self.listed:,} passes {self.reach.over}, fetching "
            f"{self.fetched:,} and keeping {self.kept:,} from an earlier fetch, "
            f"where {self.empty:,} hold no sample within reach, and wrote "
            f"{self.samples:,} samples to {self.table}"
        )

    @property
    def shortfall(self) -> str:
        """
        Words the passes that failed as the message `tidemark fetch swot`
        prints beside `line` before it exits 1.
        """
        return (
            f"{self.failed:,} of the passes listed failed to fetch, and the next fetch "
            "requests them again"
        )

    @classmethod
    def counted(
        cls,
        *,
        absent  : Sequence[Granule],
        failed  : Sequence[Granule],
        listing : Listing,
        samples : SampleFrame,
        subset  : Subset
    ) -> Self:
        """
        Counts what a fetch of `subset` did, from the passes `listing`
        named, the ones it found `absent`, the ones that `failed`, and the
        `samples` it wrote.

        Returns:
            The tally, where a listed pass that failed counts toward neither
            the empty passes nor the kept ones.
        """
        passes = samples.select("cycle_number", "pass_number").n_unique()

        return cls(
            empty   = len(listing) - len(failed) - passes,
            failed  = len(failed),
            fetched = len(absent) - len(failed),
            kept    = len(listing) - len(absent),
            listed  = len(listing),
            reach   = subset.reach,
            samples = samples.height,
            table   = subset.table
        )
