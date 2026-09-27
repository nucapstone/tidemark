"""
Holds `Granule`, `Listing`, `Reach`, `Subset`, and `Tally`, the records a
SWOT fetch reads and keeps, beside `Position`, the latitude and longitude at
either end of an angle or a bearing `Reach` measures. `tidemark fetch swot`,
which the `data:swot` task runs, lists the passes through `Listing`, fetches
the ones not yet present through `Subset`, and writes the table of their
samples beside them, whereas the pass schedule reads the nadir track of each
pass back through `Subset` and measures each gauge from it through `Reach`.
"""

from collections.abc    import Callable, Iterable, Iterator, Sequence
from concurrent.futures import Executor, FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime           import datetime
from earthaccess        import download, search_data
from h5netcdf           import File
from numpy              import arcsin, arctan2, array, cos, degrees, ndarray, radians, sin, sqrt, zeros
from operator           import attrgetter
from pathlib            import Path
from polars             import DataFrame, Expr, Series, String, col, concat
from pydantic           import AliasPath, BaseModel, Field, RootModel, computed_field, field_validator
from shutil             import rmtree
from typing             import ClassVar, NamedTuple, Self
from xarray             import Dataset, decode_cf, open_dataset

from tidemark.gauges.catalog  import Catalog
from tidemark.pipeline.config import Box, Identifier, Latitude, Longitude, Meters, PipelineConfig, Quality, Variant
from tidemark.storage.cache   import Request, Source, Store
from tidemark.swot.frames     import Held, PartSchema, SampleFrame, SampleSchema, TrackFrame, TrackSchema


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
    The repeat cycle the pass belongs to.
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
    The pass within its repeat cycle.
    """

    size: int = Field(
        validation_alias = AliasPath(
            "umm",
            "DataGranule",
            "ArchiveAndDistributionInformation"
        )
    )
    """
    The size in bytes of the pass's whole file, which a fetch downloads
    before keeping the part of it within reach of a gauge.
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

    @field_validator("size", mode="before")
    @classmethod
    def sized(cls, entries: list[dict[str, object]]) -> int | None:
        """
        Picks the size of a pass's NetCDF file out of the list of files
        a granule's UMM record carries, which also names the log and the
        metadata files the archive keeps beside it.

        Returns:
            The size in bytes, or `None` where the list names no NetCDF file,
            which the field then refuses.
        """
        return next(
            (
                entry["SizeInBytes"]
                for entry in entries
                if str(entry["Name"]).endswith(".nc")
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


class Position(NamedTuple):
    """
    A latitude and a longitude in decimal degrees, each an array or a polars
    column, naming one end of an angle or a bearing `Reach` measures.
    """

    latitude  : ndarray | Expr
    longitude : ndarray | Expr


class Reach(Request):
    """
    The gauges a SWOT fetch keeps samples around and the distance it keeps
    them within, which decide the box a search sends, the lines a fetch
    keeps of each pass, and the samples the table reads off those lines.

    A record of a fetch dumps the box and the distance rather than each
    gauge's position, so a gauge the catalog gains inside the box leaves
    that record as it was. Every distance is the great-circle distance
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
        retired ones included, so a gauge retiring never changes the record
        of what a fetch keeps.

        Returns:
            The reach, naming each gauge by its position.
        """
        return cls(
            gauges = tuple(catalog.written.select("latitude", "longitude").rows()),
            meters = meters
        )

    @staticmethod
    def bearing(first: Position, second: Position) -> ndarray | Expr:
        """
        Measures the direction from each position in `first` toward the one
        in `second`, clockwise from true north.

        Returns:
            The initial bearing in radians, from -π to π.
        """
        (phi, lam), (psi, mu) = map(radians, first), map(radians, second)

        return arctan2(
            sin(mu - lam) * cos(psi),
            cos(phi) * sin(psi) - sin(phi) * cos(psi) * cos(mu - lam)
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
        edges = (longitudes.min() - across, south, longitudes.max() + across, north)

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

    def near(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Marks each position within `meters` of a gauge, reading the
        longitude and a position filled with nothing as `covers` does.

        The distance is measured only for a position `covers` marks, since
        no position outside the box can sit within reach of a gauge, and it
        is the angle `separation` gives, taken on the sphere's radius.

        Args:
            latitude  : Latitudes in decimal degrees, in any shape.
            longitude : Longitudes in decimal degrees, in the same shape.

        Returns:
            One boolean per position, in the shape of `latitude`.
        """
        inside = self.covers(latitude, longitude)
        near   = zeros(latitude.shape, dtype=bool)
        apart  = self.separation(
            Position(
                latitude[inside][:, None],
                self.centered(longitude)[inside][:, None]
            ),
            Position(*array(self.gauges).T)
        )

        near[inside] = (self.RADIUS * apart).min(axis=1) <= self.meters

        return near

    @staticmethod
    def separation(first: Position, second: Position) -> ndarray | Expr:
        """
        Measures the angle between each position in `first` and the one
        in `second`, through the haversine formula, which reads the angle
        between two positions from the haversines of their differences in
        latitude and longitude.

        A `Position` may hold arrays or polars columns, since numpy's
        functions return a polars expression when handed one.

        Returns:
            The angle in radians, which the sphere's radius turns into a
            distance in meters.
        """
        (phi, lam), (psi, mu) = map(radians, first), map(radians, second)
        haversine             = (
            sin((psi - phi) / 2) ** 2 + cos(phi) * cos(psi) * sin((mu - lam) / 2) ** 2
        )

        return 2 * arcsin(sqrt(haversine))


class Subset(Request):
    """
    The record of what a SWOT fetch keeps, written as the `manifest.json` of
    the directory it fills beside one part per pass and the table of their
    samples.

    Each part holds every variable on the lines of a pass that cross the
    box around the gauges, cut from the whole pass PO.DAAC's archive serves.
    A reach of another distance, or a gauge past the box, empties the
    directory, and the next fetch downloads and cuts every pass again.
    """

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
            Each listed pass whose part is missing, which is what a fetch
            still has to download.
        """
        return [
            granule
            for granule in listing
            if not (self.directory / granule.name).is_file()
        ]

    def cut(self, granule: Granule, whole: Path) -> Path:
        """
        Writes the part of the whole pass at `whole` that lies within reach
        of a gauge beside it, and removes the whole pass.

        The part keeps every variable, stored as the product stores it, on
        each line of the two swaths that crosses the box around the gauges,
        compressed as the product's own files are, with deflate at level 4
        and the byte shuffle. A pass with no such line is written holding
        none, so a later fetch counts it as present.

        Args:
            granule : The pass `whole` holds.
            whole   : The whole pass, as `whole` downloaded it.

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
            covered   = self.reach.covers(
                positions["latitude"].values,
                positions["longitude"].values
            )
            kept = stored.isel(num_lines=covered.any(axis=1).nonzero()[0]).load()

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

    def fetched(
        self,
        cores    : Executor,
        granules : Sequence[Granule],
        threads  : int
    ) -> Iterator[tuple[Granule, BaseException | None]]:
        """
        Fetches each of `granules`, downloading `threads` of them at once
        into a `.partial` directory inside the fetch's own, cutting each on
        `cores` as it lands, and moving each part into place through `keep`.

        Cuts run on processes, because h5py holds one lock per process
        across every HDF5 call and would run cuts on threads one at a time.
        The `.partial` directory is emptied before the first download and
        removed after the last, and stopping partway cancels every pass not
        yet started.

        Args:
            cores    : The pool the cuts run on.
            granules : The passes to fetch, none of them present yet.
            threads  : How many passes download at once.

        Yields:
            Each pass once its part sits in the fetch's directory, beside `None`, or
            once its download or its cut fails, beside the error that stopped it.
        """
        scratch = self.directory / ".partial"
        rmtree(scratch, ignore_errors=True)
        scratch.mkdir()
        downloads   = ThreadPoolExecutor(threads)
        downloading = {
            downloads.submit(self.whole, granule, scratch): granule
            for granule in granules
        }
        cutting = {}

        try:
            while downloading or cutting:
                done, _ = wait([*downloading, *cutting], return_when=FIRST_COMPLETED)

                for future in done:
                    if future in downloading:
                        granule = downloading.pop(future)

                        if future.exception() is None:
                            cutting[cores.submit(
                                self.cut,
                                granule,
                                future.result()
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

            rmtree(scratch, ignore_errors=True)

    def gathered(
        self,
        cores  : Executor,
        read   : Callable[[Path], DataFrame],
        schema : type[PartSchema]
    ) -> DataFrame:
        """
        Reads every part the directory holds through `read`, reading the
        parts on `cores` at once, into one table checked against `schema`.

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
        Moves the part `cut` wrote into the fetch's directory, under the
        name the archive gives the pass's file.

        Returns:
            The part, once it sits in the fetch's directory.
        """
        return part.move(self.directory / granule.name)

    @classmethod
    def over(cls, catalog: Catalog, config: PipelineConfig) -> Self:
        """
        Builds the record of a fetch of the collection and the file `config`
        names, keeping each pass within the reach `config` names of every
        gauge `catalog` holds.

        Returns:
            The record.
        """
        return cls(
            reach      = Reach.around(catalog, config.reach_m),
            short_name = config.collection_short_name,
            variant    = config.collection_variant,
            version    = config.collection_version
        )

    def prepare(self):
        """
        Readies the fetch's directory for this record, emptying it first
        where its `manifest.json` records another.
        """
        Store().prepare(self.directory, self)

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
        Samples beyond reach, positions the product filled with nothing, and
        lines carrying no instant are left out, and longitude is read from 0
        to 360 degrees as -180 to 180.

        Args:
            path: A part `cut` wrote.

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
            *SampleSchema.stamped(decoded.attrs),
            *(
                Quality.banded(flag).alias(band)
                for band, flag in SampleSchema.bands().items()
            ),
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

    def track(self, path: Path) -> DataFrame:
        """
        Reads the nadir track out of one part the fetch kept, one row per
        line, naming where the point beneath the satellite sat, which way it
        flew, and when the line was measured.

        A line carrying no instant is left out, and longitude is read from 0
        to 360 degrees as -180 to 180.

        Args:
            path: A part `cut` wrote.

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
            *TrackSchema.stamped(decoded.attrs),
            longitude_nadir = Reach.centered(col("longitude_nadir")),
            time            = col("time").dt.replace_time_zone("UTC")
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


class Tally(BaseModel, frozen=True, use_attribute_docstrings=True):
    """
    What one fetch did, counted pass by pass, which `tidemark fetch swot`
    prints as its last line.
    """

    downloaded: int
    """
    The passes the fetch downloaded and cut.
    """

    empty: int
    """
    The passes present afterward that hold no sample within reach.
    """

    failed: int
    """
    The passes whose download or cut failed, which the next fetch downloads
    again.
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
            f"Listed {self.listed:,} passes {self.reach.over}, downloading "
            f"{self.downloaded:,} and keeping {self.kept:,} from an earlier fetch, "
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
            f"{self.failed:,} of the passes listed failed to download, and the next "
            "fetch downloads them again"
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
            downloaded = len(absent) - len(failed),
            empty      = len(listing) - len(failed) - passes,
            failed     = len(failed),
            kept       = len(listing) - len(absent),
            listed     = len(listing),
            reach      = subset.reach,
            samples    = samples.height,
            table      = subset.table
        )
