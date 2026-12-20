"""
Holds `AvisoPass` and `AvisoSubset`, the records a fetch of AVISO's SWOT
Level 3 Unsmoothed product reads and keeps, and `Thredds`, the base of every
record a THREDDS Data Server answers with. `tidemark fetch swot l3`, which
`mise run data:fetch:swot l3` runs, lists every pass on a track whose swath
covers a gauge from AVISO's THREDDS catalog, requests the lines of each that
cross the box around every gauge's reach through the server's DAP2 service,
and keeps the part of each that `Parts.read` reads into the samples table.

The DUACS Level 3 handbook (SALP-MU-P-EA-23629-CLS, Issue 3.2) names the
product's variables, its quality flag, and the `forward` and `reproc`
directories it is served from. §3.2 of the AVISO License bars sharing
the original, unmodified files through a platform meant for onward mass
distribution, so the fetch adds to each part what `AvisoSubset.added` names,
as a Value-Added Product (§1c), credited as §3.1 asks, and `tidemark pack`
adds it only to a part lacking it or holding it from another coastline or
another wording of the notice before a release carries it, from which a
clone seeds it.
"""

from collections.abc    import Iterable, Mapping, Sequence
from compression.zstd   import ZstdFile
from concurrent.futures import Executor, Future
from contextlib         import suppress
from datetime           import datetime
from functools          import cache, cached_property, partial
from hashlib            import sha256
from io                 import BytesIO
from netCDF4            import Dataset as File
from numpy              import asarray, full_like, nan, ndarray
from os                 import stat_result
from pathlib            import Path
from polars             import DataFrame
from pydantic           import BaseModel, RootModel, ValidationError, computed_field
from pydap.handlers.dap import unpack_dap2_data
from pydap.lib          import StreamReader
from pydap.model        import BaseType, DatasetType
from pydap.parsers.das  import add_attributes, parse_das
from pydap.parsers.dds  import dds_to_dataset
from requests           import Response, Session
from tarfile            import open as opened
from tempfile           import TemporaryDirectory
from time               import time_ns
from typing             import ClassVar, Self
from xarray             import Dataset, Variable, open_dataset
from xml.etree.ElementTree import fromstring

from tidemark.analysis.geodesy.coast     import Coastline
from tidemark.analysis.pipeline.config   import Identifier, Level, PipelineConfig, Variant
from tidemark.site.citations.licenses    import DataSource, Licensing
from tidemark.sources.credentials.logins import AvisoLogin
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.storage.releases   import Credit, Pack
from tidemark.sources.storage.store      import Evidence, Fingerprint, Stamp, Stamps, Store
from tidemark.sources.swot.exceptions    import Truncated
from tidemark.sources.swot.frames        import Held, Orbit, SampleSchema, Temporality
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Parts, Reach, Window, bracketed

THREDDS = "{http://www.unidata.ucar.edu/namespaces/thredds/InvCatalog/v1.0}"
XLINK   = "{http://www.w3.org/1999/xlink}href"


class DerivedStamp(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Cached verification that one Level 3 NetCDF part already carries every
    derived variable for `coastline_digest` and `history`, keyed by `Stamp`
    stat metadata so unchanged files avoid re-opening HDF5 on every pack.
    """

    coastline_digest: str
    """
    SHA-256 digest of the coastline file the part was verified against.
    """

    history: str
    """
    Modification notice recorded in the part's `history` attribute.
    """

    stamp: Stamp
    """
    Stat fingerprint of the NetCDF file when verified.
    """

    def holds(
        self,
        stat             : stat_result,
        *,
        coastline_digest : str,
        history          : str
    ) -> bool:
        """
        Checks whether this cached verification still applies to `stat`,
        `coastline_digest`, and `history`.
        """
        return (
            self.coastline_digest == coastline_digest
            and self.history      == history
            and self.stamp.holds(stat)
        )


class Thredds(Fetched):
    """
    A record a THREDDS Data Server answers with for one file its catalog
    lists, an intermediate base giving each record the address its file
    answers at under the DAP2 service of the server a subclass names as
    `service`.

    Every such server is read the same way, so the catalog read beneath the
    server's `catalog` service lives here once, beside `unpacked`, which
    decodes a `.dods` answer through pydap in the attempt that sends it, so
    one the server cuts short is sent again as a refused request is.
    """

    path: str
    """
    The path the catalog gives the file as the `urlPath` of its `dataset`,
    which follows the server's `fileServer` and `dodsC` services alike.
    """

    @property
    def address(self) -> str:
        """
        Names the address the server's DAP2 service answers for the file at,
        under its `dodsC` service.
        """
        return f"{self.service}/dodsC/{self.path}"

    @classmethod
    def catalogued(cls, path: str) -> list[str]:
        """
        Reads the THREDDS catalog at `path` beneath the server's `catalog`
        service.

        Returns:
            The `href` of each catalog it refers to, beside the `urlPath`
            of each dataset it lists, in the order it lists them.
        """
        root = fromstring(
            cls.answered(f"{cls.service}/catalog/{path}/catalog.xml").content
        )

        return [
            reference
            for element in root.iter()
            if element.tag in (f"{THREDDS}catalogRef", f"{THREDDS}dataset")
            and (reference := element.get(XLINK) or element.get("urlPath"))
        ]

    @classmethod
    def refused(cls, error: BaseException) -> bool:
        """
        Reads whether `error` is a refusal a later attempt may pass, as
        every record does, or a `.dods` answer `unpacked` finds cut short.
        """
        return super().refused(error) or isinstance(error, Truncated)

    @staticmethod
    def unpacked(response: Response) -> DatasetType:
        """
        Decodes the `.dods` answer `response` carries through pydap, reading
        the DDS that opens it, which names each variable, and then the data
        the DAP2 service writes after its `Data:` line.

        Returns:
            The variables, holding the data the answer carries.

        Raises:
            Truncated: When the answer ends before the data its DDS names,
                       whether ahead of its `Data:` line or partway through
                       the data, where the `StreamReader` pydap reads it
                       through raises `StopIteration` once the bytes run
                       out.
        """
        description, marker, data = response.content.partition(b"\nData:\n")

        with suppress(StopIteration):
            if marker:
                answer      = dds_to_dataset(description.decode("ascii"))
                answer.data = unpack_dap2_data(StreamReader(BytesIO(data)), answer)

                return answer

        raise Truncated(
            f"{response.url} answered {len(response.content)} bytes, ending "
            "before the data its DDS names"
        )


class AvisoPass(Thredds):
    """
    One pass of the Level 3 Unsmoothed product as AVISO's THREDDS catalog
    lists it, under one of the two directories the handbook names, `reproc`
    for the files calibrated from the delayed-time nadir products and
    `forward` for those calibrated from the near-real-time ones (§5.8).

    Every request carries the `tds-odatis.aviso.altimetry.fr` entry in
    `~/.netrc`, which `tidemark login aviso` saves, as `AvisoLogin.saved`
    reads it, and goes through the calling thread's session over HTTPS
    alone, with pydap decoding each answer as `Thredds.unpacked` does.
    `pydap.client.open_url` is never called, because pydap sends a request
    through a session of its own, which takes only a bearer token from the
    one it is given and retries a failed connection over plain HTTP, where
    `requests` would send the login unencrypted.
    """

    folder: ClassVar[str] = (
        "dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/Unsmoothed"
    )

    cycle_number: int
    """
    The cycle the pass belongs to, which the file's name carries as the
    handbook spells it (§3.3).
    """

    pass_number: int
    """
    The pass within its cycle, which the file's name carries after its
    cycle.
    """

    stream: Temporality
    """
    The directory the catalog lists the file under, `forward` or `reproc`.
    """

    service: ClassVar[str] = "https://tds-odatis.aviso.altimetry.fr/thredds"

    @property
    def name(self) -> str:
        """
        Reads the name of the pass's file off the end of `path`, which is
        the name the part a fetch keeps takes as well.
        """
        return self.path.rsplit("/", 1)[-1]

    @property
    def orbit(self) -> Orbit:
        """
        Names the orbit the pass was flown on, since the daily orbit of
        SWOT's first months numbers its passes on a scheme of its own.
        """
        return Orbit.flown(self.cycle_number)

    @property
    def start(self) -> datetime:
        """
        Reads the first instant the pass covers, in UTC, out of the name of
        its file, as `named` reads the cycle and the pass.
        """
        return Parts.started(Path(self.name))

    def boxed(self, reach: Reach, remote: DatasetType) -> Window:
        """
        Finds the lines and the pixels of `remote` holding every sample
        within `reach` of a gauge, as `Reach.scanned` finds them from the
        positions `positioned` reads, `Variant.stride` apart for the 250
        meter grid.

        Returns:
            The window, whose pixels sit under the root's empty path.
        """
        return reach.scanned(
            partial(self.positioned, remote=remote),
            lines  = remote["latitude"].shape[0],
            stride = Variant.UNSMOOTHED.stride,
            widths = {"": remote["latitude"].shape[1]}
        )

    @staticmethod
    def copied(variable: BaseType) -> Variable:
        """
        Copies `variable` as the product stores it, its packed integers
        beside the scale and the fill value that decode them, written with
        the encoding `Parts.encoded` gives it.
        """
        attributes = dict(variable.attributes)
        fill       = attributes.pop("_FillValue", None)
        data       = asarray(variable.data)

        return Variable(
            tuple(variable.dims),
            data,
            attributes,
            encoding = ({} if fill is None else {"_FillValue": fill})
            | Parts.encoded(data.dtype.kind)
        )

    @staticmethod
    def decoded(variable: BaseType) -> ndarray:
        """
        Reads `variable` and applies the scale it declares.
        """
        return asarray(variable.data) * variable.attributes.get("scale_factor", 1)

    def described(self) -> DatasetType:
        """
        Reads the pass's DDS and DAS from the server's DAP2 service, which
        name the shape and the dimensions of every variable beside the
        attributes of each and of the file.

        Returns:
            The pass's variables, holding no data.
        """
        remote = dds_to_dataset(self.answered(f"{self.address}.dds").text)
        add_attributes(remote, parse_das(self.answered(f"{self.address}.das").text))

        return remote

    @classmethod
    def listed(cls, tracks: Iterable[int]) -> list[Self]:
        """
        Lists every pass on `tracks` the catalog holds, reading the catalog
        of both directories `Temporality` names at once and then the catalog
        of every cycle they list at once, each through `Fetched.sent`,
        and taking the `reproc` file of a pass wherever the catalog
        lists one beside its `forward` file, since the delayed-time nadir
        products calibrate it, which reading the directories in the order
        `Temporality` names them gives.

        Returns:
            One pass per cycle and pass number, in the order of their cycle
            and then their pass.
        """
        kept    = set(tracks)
        streams = [f"{cls.folder}/{stream}" for stream in Temporality]

        cycles = [
            f"{stream}/{cycle.split('/')[0]}"
            for stream, listed in zip(streams, Fetched.sent(streams, cls.catalogued))
            for cycle in listed
            if cycle.startswith("cycle_")
        ]
        passes = {
            (found.cycle_number, found.pass_number): found
            for listed in Fetched.sent(cycles, cls.catalogued)
            for found in (cls.named(path) for path in listed if path.endswith(".nc"))
            if found.pass_number in kept and found.orbit is Orbit.NOMINAL
        }

        return [passes[key] for key in sorted(passes)]

    @classmethod
    def named(cls, path: str) -> Self:
        """
        Reads the cycle and the pass out of a
        file named as the handbook spells it,
        `SWOT_L3_LR_SSH_Unsmoothed_<CCC>_<PPP>_<start>_<end>_v<version>.nc`
        (§3.3), and the directory the catalog lists it under out of the path
        it gives the file, `<stream>/cycle_<CCC>/<file>`.
        """
        _, stream, _, name = path.rsplit("/", 3)
        cycle, number      = Parts.numbered(Path(name))

        return cls(
            cycle_number = int(cycle),
            pass_number  = int(number),
            path         = path,
            stream       = Temporality(stream)
        )

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, held open
        for every request that thread sends, carrying the AVISO+ login
        `AvisoLogin.saved` reads.

        Args:
            thread: The number `threading.get_ident` gives the thread.
        """
        session      = Session()
        session.auth = AvisoLogin.saved()

        return session

    def positioned(
        self,
        lines  : range,
        pixels : Mapping[str, range],
        *,
        remote : DatasetType
    ) -> tuple[ndarray, ndarray]:
        """
        Reads the latitude and the longitude of `remote` on `lines` and
        on the pixels `pixels` names under the root's empty path, in one
        request, applying the scale each declares.

        Returns:
            The latitudes and the longitudes in decimal degrees, one row per
            line.
        """
        answer = self.requested(
            [
                f"{name}{bracketed(lines)}{bracketed(pixels[''])}"
                for name in ("latitude", "longitude")
            ],
            remote
        )

        return self.decoded(answer["latitude"]), self.decoded(answer["longitude"])

    def requested(self, clauses: Iterable[str], remote: DatasetType) -> DatasetType:
        """
        Reads the variables `clauses` name, each beside the slice it takes,
        in one request to the server's DAP2 service, decoding the `.dods`
        answer through `unpacked` in the attempt `Fetched.answered` sends
        it in, and giving each variable the attributes `remote` describes
        it with.

        The `.dods` answer is requested through the calling thread's session
        rather than through `pydap.client.open_dods_url`, which reads a
        `body` that a `requests` response does not carry.

        Returns:
            The variables, holding the data the slices name.

        Raises:
            Truncated: When the answer still ends short of its data once
                       `Fetched.patience` stops sending the request again.
        """
        answer = self.answered(
            f"{self.address}.dods?{','.join(clauses)}",
            read = self.unpacked
        )

        for name in answer.keys():
            answer[name].attributes = dict(remote[name].attributes)

        return answer

    def revises(self, part: Path) -> Evidence | None:
        """
        Reads what shows this file revises the part a fetch kept of the
        same pass at `part`, which is `Evidence.REPROC` where the catalog
        lists this file under `reproc` and the part reads `forward` as the
        `temporality` its file carried.

        Returns:
            That evidence, or `None` otherwise.
        """
        if self.stream is not Temporality.REPROC:
            return None

        with Parts.opened(part) as held:
            temporality = vars(held).get("temporality")

        return Evidence.REPROC if temporality == Temporality.FORWARD else None

    def subset(self, names: Iterable[str], reach: Reach) -> Dataset:
        """
        Builds in memory the part of the pass holding the lines and the
        pixels within `reach` of a gauge, as `boxed` finds them, with each
        variable in `names` as the product stores it, beside the cycle, the
        pass, the product version, and the `temporality` its file carries,
        `reproc` or `forward`, as global attributes.

        Every variable is read in one request on those lines and pixels, or
        on the first line and pixel where the pass comes within reach of no
        gauge, of which the part keeps no line, so a later fetch counts the
        pass as present.

        Returns:
            The part, which `Parts.written` writes to its path.
        """
        remote = self.described()
        found  = self.boxed(reach, remote)
        asked  = found.asked
        answer = self.requested(
            [
                name + "".join(
                    bracketed(
                        asked.lines if dimension == "num_lines" else asked.pixels[""]
                    )
                    for dimension in remote[name].dims
                )
                for name in names
            ],
            remote
        )

        return Dataset(
            {name: self.copied(answer[name]) for name in names},
            attrs = {
                "cycle_number"    : self.cycle_number,
                "pass_number"     : self.pass_number,
                "product_version" : str(remote.attributes["product_version"]),
                "temporality"     : str(remote.attributes["temporality"])
            }
        ).isel(num_lines=slice(None if found.lines else 0))


class DerivedStamps(RootModel[frozendict[str, DerivedStamp]]):
    """
    Per-directory stamp cache of verified Level 3 parts kept under
    `.cache/derived/`, outside `data/` and every packed archive.
    """

    def holds(
        self,
        path             : Path,
        stat             : stat_result,
        *,
        coastline_digest : str,
        history          : str
    ) -> bool:
        """
        Checks whether `path` is already stamped as derived for
        `coastline_digest` and `history`.
        """
        return (entry := self.root.get(path.name)) is not None and entry.holds(
            stat,
            coastline_digest = coastline_digest,
            history          = history
        )

    @staticmethod
    def path(directory: Path) -> Path:
        """
        Locates the stamp cache file for `directory` under
        `.cache/derived/`.
        """
        return Store.cache(
            "derived"
        ) / f"{sha256(str(directory.resolve()).encode()).hexdigest()}.json"

    @classmethod
    def read(cls, directory: Path) -> Self:
        """
        Reads cached derivation stamps for `directory`, or empty if absent
        or unreadable.
        """
        try:
            return cls.model_validate_json(cls.path(directory).read_bytes())
        except (FileNotFoundError, ValidationError):
            return cls(frozendict())

    def stamped(
        self,
        directory        : Path,
        verified         : Mapping[Path, stat_result],
        *,
        coastline_digest : str,
        history          : str
    ):
        """
        Persists derivation stamps for settled verified files in
        `directory`, dropping entries for removed files.
        """
        settled = time_ns() - Stamps.settling
        added   = {
            path.name: DerivedStamp(
                coastline_digest = coastline_digest,
                history          = history,
                stamp            = Stamp(
                    changed  = stat.st_ctime_ns,
                    digest   = coastline_digest,
                    inode    = stat.st_ino,
                    modified = stat.st_mtime_ns,
                    size     = stat.st_size
                )
            )
            for path, stat in verified.items()
            if stat.st_mtime_ns < settled
        }
        if not added:
            return

        kept = self.path(directory)
        kept.parent.mkdir(exist_ok=True, parents=True)
        held = {
            name: entry
            for name, entry in self.root.items()
            if (directory / name).is_file()
        }
        with Store.replacing(kept) as partial:
            partial.write_text(
                type(self)(held | added).model_dump_json(),
                encoding = "utf-8"
            )


class AvisoSubset(Parts):
    """
    What a fetch of the Level 3 Unsmoothed product keeps, written as the
    `manifest.json` of the directory it fills beside one part per pass,
    where a part reading `forward` is requested again once the catalog lists
    its pass under `reproc`, as `AvisoPass.revises` reads it.

    Each part the fetch keeps gains what `added` names from the fetch
    itself, and `tidemark pack` adds it only to a part lacking it or holding
    it from another coastline or another wording of the notice before the
    tar of `pack` carries it, leaving every variable the fetch kept as it
    stood and the manifest as the fetch wrote it, so a table reading the
    part, and a checkout of an earlier tag reading one, reads the samples
    the fetch kept.
    """

    added: ClassVar[dict[str, str]] = {
        "coastline_distance": (
            "distance to the OpenStreetMap coastline, negative on its land side, "
            "for each sample within reach of a gauge"
        )
    }
    """
    The variable each part gains from `tidemark fetch swot l3` beside the
    `long_name` it states, in meters.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "`tidemark fetch swot l3` cut each part through AVISO's DAP2 service, and "
            "added to it, as the notice below states."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    dropped: ClassVar[frozenset[str]] = frozenset(
        {"correction", "gauge_distance", "height"}
    )
    """
    The variables an earlier pack added that `derived` removes, since each
    is worked out again from the variables a part keeps.
    """

    kind: ClassVar[str] = "Level 3 Unsmoothed"

    level: ClassVar[Level] = Level.L3

    pace: ClassVar[tuple[float, float]] = (13, 115)
    """
    The megabytes one pass's request downloads beside the seconds it spends
    fetching them, measured on cycle 52, pass 270 within a reach of 50 km,
    which its part holds in about 5.2 MB once compressed.
    """

    pack: ClassVar[Pack] = Pack.SWOT_L3_UNSMOOTHED

    variant: ClassVar[Variant] = Variant.UNSMOOTHED

    version: Identifier = "3.0"
    """
    The version of the product the catalog serves, which the handbook
    describes in Issue 3.2.
    """

    @cached_property
    def declared(self) -> DataSource:
        """
        Reads the product's entry in `licenses.toml`, whose modifications,
        producer, and terms each part states.
        """
        return Licensing.shipped().sources["aviso2024"]

    def addition(self, coastline: Coastline, path: Path) -> Dataset:
        """
        Works out the variable `added` names from the part at `path`, as
        64-bit floats in meters, beside global attributes stating what
        `declared` holds of what changed, the producer, the license, and the
        digest of `coastline`. It carries no time, so the same part and the
        same coastline work out the same values.

        Returns:
            The variables, on the part's lines and pixels.
        """
        decoded             = self.decoded(["latitude", "longitude"], path)
        latitude, longitude = decoded["latitude"].values, decoded["longitude"].values

        gauges = self.reach.distances(latitude, longitude)
        within = gauges <= self.reach.meters
        coast  = full_like(gauges, nan)

        coast[within] = coastline.measured(
            DataFrame(
                {
                    "latitude"  : latitude[within],
                    "longitude" : Reach.centered(longitude[within])
                }
            )
        )["coastline_distance"].to_numpy()

        return Dataset(
            {
                "coastline_distance": (
                    decoded["latitude"].dims,
                    coast,
                    {"long_name": self.added["coastline_distance"], "units": "m"}
                )
            },
            attrs = {
                "coastline_digest" : Fingerprint.digest(coastline.held()),
                "history"          : self.declared.modified,
                "license"          : self.declared.terms,
                "source"           : self.declared.producer
            }
        )

    @computed_field
    @property
    def attributes(self) -> list[str]:
        """
        Names every global attribute a part keeps, the ones `SampleSchema`
        reads from a pass of the fetch's level, which the manifest records,
        so a table reading another attribute empties the directory and the
        next fetch requests every pass again.
        """
        return SampleSchema.held(Held.ATTRIBUTE, self.level)

    def derive(self, coastline: Coastline, cores: Executor, parts: Iterable[Path]):
        """
        Adds what `added` names to each of `parts` on `cores`, as `derived`
        adds it, and removes what `dropped` names.
        """
        list(cores.map(partial(self.derived, coastline), parts, chunksize=16))

    def derived(self, coastline: Coastline, path: Path) -> Path:
        """
        Adds to the part at `path` what `addition` works out, as 32-bit
        floats filled with NaN and compressed as `encoded` sets out,
        leaving every other variable as the part stores it, and removes
        each variable `dropped` names, which a part packed earlier holds. It
        writes a copy beside the part and then moves the copy over it, so a
        part never holds some of the change alone however the writing ends.

        Returns:
            `path`, once the part holds them.
        """
        addition = self.addition(coastline, path)

        with self.lock, TemporaryDirectory(
            dir    = path.parent,
            prefix = ".deriving-"
        ) as scratch:
            copy = self.trimmed(Path(scratch, path.name), path)

            addition.to_netcdf(
                copy,
                encoding = {
                    name: {"_FillValue": nan, "dtype": "f4"} | self.encoded("f")
                    for name in addition
                },
                engine = "netcdf4",
                mode   = "a"
            )
            copy.replace(path)

        return path

    def downloaded(self, found: AvisoPass, scratch: Path) -> tuple[Dataset, Path]:
        """
        Builds in memory the part of the pass `found` through
        `AvisoPass.subset`.

        Returns:
            The part, beside the path inside `scratch` that `settled` writes
            it to.
        """
        return found.subset(self.variables, self.reach), scratch / found.name

    @classmethod
    def over(
        cls,
        catalog : Catalog | None        = None,
        config  : PipelineConfig | None = None
    ) -> Self:
        """
        Builds the manifest of a fetch keeping each pass within the reach
        `config` names for the files on the 250 meter grid of every gauge
        `catalog` holds.
        """
        return cls(
            reach = Reach.around(
                (config or PipelineConfig()).unsmoothed_reach_m,
                catalog
            )
        )

    @classmethod
    def plain(cls, part: File) -> bool:
        """
        Reads whether the open `part` lacks a variable `added` names or
        holds one `dropped` names, as a part reads ahead of `derived`.
        """
        return not (
            cls.added.keys() <= part.variables.keys()
            and cls.dropped.isdisjoint(part.variables)
        )

    def settled(self, found: AvisoPass, part: Dataset, path: Path) -> Path:
        """
        Writes `part`, which `downloaded` built of the pass `found`, to
        `path` through `Parts.written`, on the one thread of the worker
        process settling it, which imports `netCDF4` there.

        Returns:
            `path`, once the part is written.
        """
        return self.written(part, path)

    def submitted(
        self,
        downloads : Executor,
        passes    : Sequence[AvisoPass],
        scratch   : Path
    ) -> dict[Future, AvisoPass]:
        """
        Submits each of `passes` to `downloads` through `downloaded`, each
        building its part in memory on a thread of that pool.

        Returns:
            Each pass's request beside the pass.
        """
        return {
            downloads.submit(self.downloaded, found, scratch): found for found in passes
        }

    def trimmed(self, copy: Path, path: Path) -> Path:
        """
        Writes the part at `path` to `copy` as it stands, less each variable
        `dropped` names, with every packed integer and fill value kept as
        stored, and the compression of each variable as it holds it. A part
        holding none of them is copied whole.

        Returns:
            `copy`, once it is written.
        """
        with open_dataset(
            path,
            decode_cf = False,
            engine    = "netcdf4"
        ) as part:
            if self.dropped.isdisjoint(part.variables):
                return path.copy(copy)

            part.drop_vars(self.dropped & part.variables.keys()).to_netcdf(
                copy,
                engine = "netcdf4"
            )

        return copy

    def underived(self, coastline: Coastline) -> list[Path]:
        """
        Lists each part the directory holds that `derived` has yet to add
        to from `coastline`, which lacks what `added` names, read another
        coastline, or states another wording of what `declared` modified.
        Verified parts are cached in `DerivedStamps` so unchanged NetCDF
        files are not reopened on subsequent packs.
        """
        digest   = Fingerprint.digest(coastline.held())
        history  = self.declared.modified
        stamps   = DerivedStamps.read(self.directory)
        lacking  = []
        verified = {}

        for path in self.passes:
            stat = path.stat()
            if stamps.holds(path, stat, coastline_digest=digest, history=history):
                continue

            with self.opened(path) as part:
                is_stale = (
                    self.plain(part)
                    or part.coastline_digest != digest
                    or part.history          != history
                )

            if is_stale:
                lacking.append(path)
            else:
                verified[path] = stat

        stamps.stamped(
            self.directory,
            verified,
            coastline_digest = digest,
            history          = history
        )

        return lacking

    @classmethod
    def unmodified(cls, tar: Path) -> list[str]:
        """
        Reads the Zstandard tar archive at `tar` for each part a release
        would carry as the fetch cut it, lacking what `added` names or
        holding what `dropped` names.

        Args:
            tar: Path to a single `.tar.zst` Level 3 archive.

        Returns:
            The name each such part holds in the tar.
        """
        lacking = []

        with tar.open("rb") as stream, ZstdFile(stream) as whole:
            with opened(fileobj=whole, mode="r|") as members:
                for member in members:
                    if member.name.endswith(".nc"):
                        held = members.extractfile(member).read()

                        with cls.lock, File(member.name, memory=held) as part:
                            if cls.plain(part):
                                lacking.append(member.name)

        return lacking

    @computed_field
    @property
    def variables(self) -> list[str]:
        """
        Names every variable a part keeps, the ones a read decodes beside
        `ssha_unedited`, which holds a pixel `quality_flag` marks as invalid
        where `ssha_unfiltered` holds none, so a comparison sweeping that
        flag from no flags at all runs from the part.
        """
        return sorted({*self.stored, "ssha_unedited"})


def tracks() -> list[int]:
    """
    Lists each pass number whose swath covers a gauge, as the pass schedule
    the package ships names them.
    """
    return sorted(Schedule.shipped().covering.to_list())
