"""
Holds `AvisoPass` and `AvisoSubset`, the records a fetch of AVISO's SWOT
Level 3 Unsmoothed product reads and keeps. `tidemark fetch swot l3`, which
`mise run data:fetch:swot l3` runs, lists every pass on a track whose swath
covers a gauge from AVISO's THREDDS catalog, requests the lines of each that
cross the box around every gauge's reach through the server's DAP2 service,
and keeps the part of each that `Parts.read` reads into the samples table.

The DUACS Level 3 handbook (SALP-MU-P-EA-23629-CLS, Issue 3.2) names the
product's variables, its quality flag, and the `forward` and `reproc`
directories it is served from. §3.2 of the AVISO License restricts sharing
the original, unmodified files through a platform meant for onward mass
distribution, which the parts this fetch cuts are not, so a release carries
them, credited as §3.1 asks, and a clone seeds them from it.
"""

from collections.abc    import Iterable, Mapping, Sequence
from concurrent.futures import Executor, Future
from contextlib         import suppress
from datetime           import UTC, datetime
from functools          import cache, partial
from io                 import BytesIO
from numpy              import asarray, ndarray
from pathlib            import Path
from pydantic           import computed_field
from pydap.handlers.dap import unpack_dap2_data
from pydap.lib          import StreamReader
from pydap.model        import BaseType, DatasetType
from pydap.parsers.das  import add_attributes, parse_das
from pydap.parsers.dds  import dds_to_dataset
from requests           import Response, Session
from typing             import ClassVar, Self
from xarray             import Dataset, Variable
from xml.etree.ElementTree import fromstring

from tidemark.credentials.logins import AvisoLogin
from tidemark.gauges.catalog     import Catalog
from tidemark.gauges.schemas     import Fetched
from tidemark.pipeline.config    import Identifier, Level, PipelineConfig, Variant
from tidemark.storage.releases   import Credit, Pack
from tidemark.storage.store      import Evidence
from tidemark.swot.exceptions    import Truncated
from tidemark.swot.frames        import Held, Orbit, SampleSchema, Temporality
from tidemark.swot.schedule      import Schedule
from tidemark.swot.schemas       import Parts, Reach, Window, bracketed

THREDDS = "{http://www.unidata.ucar.edu/namespaces/thredds/InvCatalog/v1.0}"
XLINK   = "{http://www.w3.org/1999/xlink}href"


class AvisoPass(Fetched):
    """
    One pass of the Level 3 Unsmoothed product as AVISO's THREDDS catalog
    lists it, under one of the two directories the handbook names, `reproc`
    for the files calibrated from the delayed-time nadir products and
    `forward` for those calibrated from the near-real-time ones (§5.8).

    Every request carries the `tds-odatis.aviso.altimetry.fr` entry in
    `~/.netrc`, which `tidemark login aviso` saves, as `AvisoLogin.saved`
    reads it, and goes through the calling thread's session over HTTPS
    alone, with pydap decoding each answer, where `unpacked` decodes a
    `.dods` answer in the attempt that sends it, so one the server cuts
    short is sent again as a refused request is. `pydap.client.open_url`
    is never called, because pydap sends a request through a session of
    its own, which takes only a bearer token from the one it is given and
    retries a failed connection over plain HTTP, where `requests` would send
    the login unencrypted.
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

    path: str
    """
    The path the catalog gives the pass's file as the `urlPath` of its
    `dataset`, which follows the server's `fileServer` and `dodsC` services
    alike.
    """

    stream: Temporality
    """
    The directory the catalog lists the file under, `forward` or `reproc`.
    """

    service: ClassVar[str] = "https://tds-odatis.aviso.altimetry.fr/thredds"

    @property
    def address(self) -> str:
        """
        Names the address the server's DAP2 service answers for the pass at,
        under its `dodsC` service.
        """
        return f"{self.service}/dodsC/{self.path}"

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
        return datetime.strptime(self.name.split("_")[7], "%Y%m%dT%H%M%S").replace(
            tzinfo = UTC
        )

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
        of every cycle they list at once, each on a pool `Fetched.pool`
        opens, and taking the `reproc` file of a pass wherever the catalog
        lists one beside its `forward` file, since the delayed-time nadir
        products calibrate it, which reading the directories in the order
        `Temporality` names them gives.

        Returns:
            One pass per cycle and pass number, in the order of their cycle
            and then their pass.
        """
        kept    = set(tracks)
        streams = [f"{cls.folder}/{stream}" for stream in Temporality]

        with Fetched.pool(len(streams)) as workers:
            cycles = [
                f"{stream}/{cycle.split('/')[0]}"
                for stream, listed in zip(streams, workers.map(cls.catalogued, streams))
                for cycle in listed
                if cycle.startswith("cycle_")
            ]

        with Fetched.pool(len(cycles)) as workers:
            passes = {
                (found.cycle_number, found.pass_number): found
                for listed in workers.map(cls.catalogued, cycles)
                for found in (cls.named(path) for path in listed if path.endswith(
                    ".nc"
                ))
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

    @classmethod
    def refused(cls, error: BaseException) -> bool:
        """
        Reads whether `error` is a refusal a later attempt may pass, as
        every record does, or a `.dods` answer `unpacked` finds cut short.
        """
        return super().refused(error) or isinstance(error, Truncated)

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


class AvisoSubset(Parts):
    """
    What a fetch of the Level 3 Unsmoothed product keeps, written as the
    `manifest.json` of the directory it fills beside one part per pass,
    which a release carries in the tar of `pack`, where a part reading
    `forward` is requested again once the catalog lists its pass under
    `reproc`, as `AvisoPass.revises` reads it.
    """

    credit: ClassVar[Credit] = Credit(
        cited = ("aviso2024",),
        cut   = (
            "Tidemark modified the data this tar holds from the product. Each "
            "part holds only the lines and the pixels of one pass within reach of "
            "a gauge and the variables Tidemark's tables read, cut through AVISO's "
            "DAP2 service by `tidemark fetch swot l3`."
        ),
        producer = (
            "The product is produced by AVISO/DUACS and licensed by CNES under the "
            "AVISO License, and nothing here implies that CNES or AVISO endorses "
            "Tidemark."
        ),
        quoted = (
            "You must not Share the Licensed Material, in its original, unmodified "
            "form, through any operational platform intended for onward mass "
            "distribution — including but not limited to a web portal, public API, "
            "or cloud data infrastructure — without prior written authorization "
            "from CNES.",
        ),
        source = "SWOT Level 3 at AVISO",
        terms  =
            "https://www.aviso.altimetry.fr/fileadmin/documents/data/License_Aviso.pdf"
    )
    """
    The four items §3.1 of the AVISO License asks a share to carry, meaning
    the producer and CNES as the Licensor, the citation with its DOI, the
    license, and the statement that the data were modified, which the
    product's entry in `docs/references.bib` words, beside §3.2 quoted
    unmodified, the condition §2.5 asks a share of the original product to
    pass on.
    """

    kind: ClassVar[str] = "Level 3 Unsmoothed"

    level: ClassVar[Level] = Level.L3

    pace: ClassVar[tuple[float, float]] = (13, 115)
    """
    The megabytes one pass's request downloads beside the seconds it spends
    fetching them, measured on cycle 52, pass 270 within the default reach
    of 50 km, which its part holds in about 2.2 MB once compressed.
    """

    pack: ClassVar[Pack] = Pack.SWOT_L3_UNSMOOTHED

    variant: ClassVar[Variant] = Variant.UNSMOOTHED

    version: Identifier = "3.0"
    """
    The version of the product the catalog serves, which the handbook
    describes in Issue 3.2.
    """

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


def tracks() -> list[int]:
    """
    Lists each pass number whose swath covers a gauge, as the pass schedule
    the package ships names them.
    """
    return sorted(Schedule.shipped().covering.to_list())
