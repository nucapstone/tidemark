"""
Holds `AvisoPass` and `AvisoSubset`, the records a fetch of AVISO's SWOT
Level 3 Unsmoothed product reads and keeps. `tidemark fetch swot l3`, which
`mise run data:fetch:swot l3` runs, lists every pass on a track whose swath
covers a gauge from AVISO's THREDDS catalog, requests the lines of each that
cross the box around every gauge's reach through the server's DAP2 service,
and writes the table of their samples beside them.

The DUACS Level 3 handbook (SALP-MU-P-EA-23629-CLS, Issue 3.2) names the
product's variables, its quality flag, and the `forward` and `reproc`
directories it is served from, and §3.2 of the AVISO License forbids sharing
the original files through a platform meant for onward distribution, such
as a web portal, a public API, or a cloud store, which is why the parts this
fetch keeps live under `data/` alone.
"""

from collections.abc       import Iterable, Iterator
from concurrent.futures    import Executor, ThreadPoolExecutor, as_completed
from functools             import cache
from numpy                 import asarray, flatnonzero, ndarray
from pathlib               import Path
from polars                import DataFrame, Series, String, col, concat
from pydap.client          import open_url
from pydap.model           import BaseType, DatasetType
from requests              import Session
from requests.adapters     import HTTPAdapter
from requests.utils        import get_netrc_auth
from typing                import ClassVar, Literal, Self
from xarray                import Dataset, Variable
from xml.etree.ElementTree import fromstring

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.schemas  import Fetched
from tidemark.pipeline.config import Identifier, PipelineConfig
from tidemark.storage.store   import Request, Source, Store
from tidemark.swot.frames     import AvisoSampleFrame, AvisoSampleSchema, Held, Orbit
from tidemark.swot.schedule   import Schedule
from tidemark.swot.schemas    import Reach, Subset

THREDDS = "{http://www.unidata.ucar.edu/namespaces/thredds/InvCatalog/v1.0}"
XLINK   = "{http://www.w3.org/1999/xlink}href"


class AvisoPass(Fetched):
    """
    One pass of the Level 3 Unsmoothed product as AVISO's THREDDS catalog
    lists it, under one of the two directories the handbook names, `reproc`
    for the files calibrated from the delayed-time nadir products and
    `forward` for those calibrated from the near-real-time ones (§5.8).

    Every request carries the `tds-odatis.aviso.altimetry.fr` entry
    in `~/.netrc`, which `tidemark login aviso` saves, read through
    `requests.utils.get_netrc_auth`, the lookup `requests` itself runs.
    """

    folder: ClassVar[str] = (
        "dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/Unsmoothed"
    )

    cycle_number: int
    """
    The cycle the pass belongs to.
    """

    pass_number: int
    """
    The pass within its cycle.
    """

    path: str
    """
    The path the catalog gives the pass's file, which follows the server's
    `fileServer` and `dodsC` services alike.
    """

    stream: Literal["forward", "reproc"]
    """
    The directory the catalog lists the file under.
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
            element.get(XLINK) or element.get("urlPath")
            for element in root.iter()
            if element.tag in (f"{THREDDS}catalogRef", f"{THREDDS}dataset")
            and (element.get(XLINK) or element.get("urlPath"))
        ]

    @staticmethod
    def copied(lines: slice, variable: BaseType) -> Variable:
        """
        Copies `variable` on `lines` as the product stores it, its packed
        integers beside the scale and the fill value that decode them, with
        a variable lacking the `num_lines` dimension copied whole.
        """
        dimensions = tuple(variable.dims)
        attributes = dict(variable.attributes)
        fill       = attributes.pop("_FillValue", None)
        values     = variable[
            tuple(lines if name == "num_lines" else slice(None) for name in dimensions)
        ]

        return Variable(
            dimensions,
            asarray(values.data),
            attributes,
            encoding = {} if fill is None else {"_FillValue": fill}
        )

    @staticmethod
    def crossing(reach: Reach, remote: DatasetType) -> slice:
        """
        Finds the run of lines of `remote` whose edge or middle pixels sit
        within half a degree of `reach`'s box, a margin covering a slanted
        swath whose pixels between those columns reach the box first.

        Returns:
            The run, empty where no line comes near the box.
        """
        box    = reach.box
        width  = remote["latitude"].shape[1]
        margin = 0.5
        near   = [
            (latitude >= box.south - margin)
            & (latitude <= box.north + margin)
            & (longitude >= box.west - margin)
            & (longitude <= box.east + margin)
            for column in (0, width // 2, width - 1)
            for latitude, longitude in ((
                AvisoPass.decoded(column=column, variable=remote["latitude"]),
                Reach.centered(
                    AvisoPass.decoded(column=column, variable=remote["longitude"])
                )
            ),)
        ]
        crossed = flatnonzero(near[0] | near[1] | near[2])

        return slice(int(crossed[0]), int(crossed[-1]) + 1) if crossed.size else slice(
            0,
            0
        )

    @staticmethod
    def decoded(column: int, variable: BaseType) -> ndarray:
        """
        Reads one column of `variable` and applies the scale it declares.
        """
        scale = variable.attributes.get("scale_factor", 1)

        return asarray(variable[:, column].data).ravel() * scale

    @classmethod
    def listed(cls, tracks: Iterable[int]) -> list[Self]:
        """
        Lists every pass on `tracks` the catalog holds, taking the `reproc`
        file of a pass wherever the catalog lists one beside its `forward`
        file, since the delayed-time nadir products calibrate it.

        Returns:
            One pass per cycle and pass number, in the order of their cycle
            and then their pass.
        """
        kept   = set(tracks)
        passes = {}

        for stream in ("forward", "reproc"):
            for cycle in cls.catalogued(f"{cls.folder}/{stream}"):
                if not cycle.startswith("cycle_"):
                    continue

                for path in cls.catalogued(
                    f"{cls.folder}/{stream}/{cycle.split('/')[0]}"
                ):
                    if not path.endswith(".nc"):
                        continue

                    found = cls.named(path, stream)

                    if found.pass_number in kept and found.orbit is Orbit.NOMINAL:
                        passes[found.cycle_number, found.pass_number] = found

        return [passes[key] for key in sorted(passes)]

    @classmethod
    def named(cls, path: str, stream: str) -> Self:
        """
        Reads the cycle and the pass out of a
        file named as the handbook spells it,
        `SWOT_L3_LR_SSH_Unsmoothed_<CCC>_<PPP>_<start>_<end>_v<version>.nc`
        (§3.3).
        """
        cycle, number = path.rsplit("/", 1)[-1].split("_")[5:7]

        return cls(
            cycle_number = int(cycle),
            pass_number  = int(number),
            path         = path,
            stream       = stream
        )

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, held open for
        every request that thread sends, carrying the saved AVISO+ login and
        retrying as `retries` declares.

        Args:
            thread: The number `threading.get_ident` gives the thread.
        """
        session      = Session()
        session.auth = get_netrc_auth(AvisoPass.service)
        session.mount("https://", HTTPAdapter(max_retries=AvisoPass.retries))

        return session

    def subset(self, names: Iterable[str], path: Path, reach: Reach) -> Path:
        """
        Writes the lines of the pass that cross `reach`'s box, holding each
        variable in `names` as the product stores it, to `path`, beside the
        cycle, the pass, and the product version as global attributes.

        The lines are found from three columns of pixels, the two swath
        edges and the middle, widened by the margin `Reach.lines` leaves
        none of, so every line holding a pixel inside the box is kept.

        Returns:
            `path`, once the part is written, holding no line where the pass
            crosses none of the box.
        """
        remote = open_url(
            f"{self.service}/dodsC/{self.path}",
            protocol = "dap2",
            session  = self.connection()
        )
        lines  = self.crossing(reach=reach, remote=remote)
        stored = Dataset(
            {name: self.copied(lines=lines, variable=remote[name]) for name in names},
            attrs = {
                "cycle_number"    : self.cycle_number,
                "pass_number"     : self.pass_number,
                "product_version" : str(
                    remote.attributes["product_version"]
                )
            }
        )

        stored.to_netcdf(path, engine="h5netcdf")

        return path


class AvisoSubset(Request):
    """
    What a fetch of the Level 3 Unsmoothed product keeps, written as the
    `manifest.json` of the directory it fills beside one part per pass and
    the table of their samples.
    """

    reach: Reach
    """
    The gauges each pass is kept around and the distance it is kept within.
    """

    kind: ClassVar[str] = "Level 3 Unsmoothed"

    pace: ClassVar[tuple[float, float]] = (22, 121)
    """
    The megabytes one pass's part takes beside the seconds one request
    spends fetching it, measured on cycle 52, pass 270 within the default
    reach of 10 km.
    """

    threads: ClassVar[int] = 4

    version: Identifier = "3.0"
    """
    The version of the product the catalog serves, which the handbook
    describes in Issue 3.2.
    """

    @property
    def directory(self) -> Path:
        """
        Places the fetch under the SWOT directory in `data/`, beneath a
        directory named for the product and one for its file.
        """
        return Store().directory(Source.SWOT) / "SWOT_L3_LR_SSH" / "Unsmoothed"

    @property
    def passes(self) -> list[Path]:
        """
        Lists every pass the directory holds a part of, in the order of
        their names, which runs by cycle and then by pass.
        """
        return sorted(self.directory.glob("*.nc"))

    @property
    def table(self) -> Path:
        """
        Locates the samples table beside the parts it is read from.
        """
        return self.directory / "samples.parquet"

    def absent(self, listing: Iterable[AvisoPass]) -> list[AvisoPass]:
        """
        Separates out the passes of `listing` the directory holds no part
        of.
        """
        return [
            found for found in listing if not (self.directory / found.name).is_file()
        ]

    def fetched(
        self,
        passes  : Iterable[AvisoPass],
        threads : int
    ) -> Iterator[tuple[AvisoPass, BaseException | None]]:
        """
        Fetches each of `passes` into the directory, `threads` requests
        at once, writing each under a `.partial` name and moving it into
        place once it is whole, so a failed request leaves nothing under the
        pass's own name.

        Yields:
            Each pass beside `None` once its part sits in the directory, or
            beside the error that stopped it.
        """
        names = [
            *AvisoSampleSchema.held(Held.COORDINATE),
            *AvisoSampleSchema.held(Held.VARIABLE)
        ]

        with ThreadPoolExecutor(threads) as workers:
            pending = {
                workers.submit(
                    found.subset,
                    names,
                    self.directory / f"{found.name}.partial",
                    self.reach
                ): found
                for found in passes
            }

            for future in as_completed(pending):
                found = pending[future]

                if future.exception() is None:
                    future.result().move(self.directory / found.name)

                yield found, future.exception()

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
                catalog or Catalog.shipped(),
                (config or PipelineConfig()).unsmoothed_reach_m
            )
        )

    def prepare(self):
        """
        Readies the fetch's directory for this manifest, emptying it first
        where its `manifest.json` records another.
        """
        Store().prepare(self.directory, self)

    def read(self, path: Path) -> DataFrame:
        """
        Reads the samples within reach of a gauge out of one part the fetch
        kept, one row per sample, each column named as the handbook names
        the variable it holds, with `quality_flag` read as the name its
        `flag_meanings` gives its value and longitude from -180 to 180.

        Returns:
            The samples in the columns `AvisoSampleSchema` declares.
        """
        names = [
            *AvisoSampleSchema.held(Held.COORDINATE),
            *AvisoSampleSchema.held(Held.VARIABLE)
        ]
        decoded = Subset.decoded(names, path)
        flags   = decoded["quality_flag"].attrs
        stacked = decoded.broadcast_like(decoded["latitude"]).stack(
            create_index = False,
            sample       = ("num_lines", "num_pixels")
        )
        samples = DataFrame(
            {name: stacked[name].values for name in names},
            nan_to_null = True
        )
        within = self.reach.near(
            samples["latitude"].to_numpy(),
            samples["longitude"].to_numpy()
        )

        return samples.filter(Series(within), col("time").is_not_null()).with_columns(
            *AvisoSampleSchema.attributed(decoded.attrs),
            longitude    = Reach.centered(col("longitude")),
            quality_flag = col("quality_flag").replace_strict(
                [int(value) for value in flags["flag_values"]],
                flags["flag_meanings"].split(),
                return_dtype = String
            ),
            time = col("time").dt.cast_time_unit("us").dt.replace_time_zone("UTC")
        ).select(AvisoSampleSchema.columns())

    def write(self, cores: Executor) -> AvisoSampleFrame:
        """
        Reads every part the directory holds into one table on `cores` and
        writes it to `table`.

        Returns:
            One row per sample within reach of a gauge across every pass,
            checked against `AvisoSampleSchema`.
        """
        samples = AvisoSampleSchema.validate(
            concat(
                [AvisoSampleSchema.empty(), *cores.map(self.read, self.passes)],
                how = "vertical_relaxed"
            )
        )
        samples.write_parquet(self.table)

        return samples


def tracks() -> list[int]:
    """
    Lists each pass number whose swath covers a gauge, as the pass schedule
    the package ships names them.
    """
    return sorted(Schedule.shipped().covering.to_list())
