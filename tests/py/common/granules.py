"""
Builds the stand-ins the SWOT tests read, meaning `result`, a granule
as `earthaccess.search_data` returns it, `whole`, a pass written as
NetCDF the way PO.DAAC's archive serves one, `revisit`, one pass kept
in two cycles, and `Archive`, `Search`, and `Service`, which stand in
for `earthaccess.download`, `earthaccess.search_data`, and a session on
PO.DAAC's OPeNDAP service, so a test exercises the real listing, requesting,
cutting, and reading paths offline. It also writes `ledger`, the rows of
the ledger a fetch closes each file on, and `aviso_path`, the path AVISO's
catalog gives a Level 3 pass's file, fetches the passes one file lacks
through `fetched` as `tidemark fetch swot` fetches every file's from the
plan `plan_of` builds, keeps a pass through `parted` as a fetch does, and
writes a part again under its name holding other bytes through `rewritten`.
"""
from collections.abc    import Iterable, Iterator, Sequence
from common.services    import reply
from concurrent.futures import Executor
from datetime           import datetime, timedelta
from functools          import cache
from netCDF4            import Dataset as File
from numpy              import arange, array, full, int32, nan
from pathlib            import Path
from re                 import findall
from requests           import Response
from xarray             import DataArray, DataTree, Dataset, open_datatree

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, Variant
from tidemark.sources.swot.aviso       import AvisoPass
from tidemark.sources.swot.frames      import Held, SampleSchema, TrackSchema
from tidemark.sources.swot.schemas     import Granule, Named, Parts, Reach, Subset
from tidemark.tooling.cli.plans        import Planned

BAR_HARBOR = Position(44.392193, -68.20428)
FLAGS      = {
    "ancillary_surface_classification_flag": (
        "open_ocean land continental_water aquatic_vegetation continental_ice_snow "
        "floating_ice salted_basin"
    ),
    "dynamic_ice_flag"      : "no_ice probable_ice ice no_data",
    "height_cor_xover_qual" : "good suspect bad",
    "rain_flag"             : "no_rain probable_rain rain no_data"
}
LATITUDE  = [[41.0] * 5, [44.39] * 5, [44.43] * 5, [41.5] * 5]
LONGITUDE = [[291.8, 291.9, 291.7, 298.0, nan]] * 4
NADIR     = {
    "longitude_nadir"  : [291.5] * 4,
    "velocity_heading" : [17.0] * 4,
    "latitude_nadir"   : [44.3, 44.4, 44.5, 44.6]
}
OPENDAP = "https://opendap.earthdata.nasa.gov/collections/C3233945000-POCLOUD/granules"
PACKED  = {"_FillValue": 2147483647, "dtype": "int32"}
QUALITY = [
    [0, 0, 0, 0, 0],
    [0, 1, 2**30 - 1, 0, 0],
    [2**30, 2**31 - 1, 2**31, 0, 0],
    [0, 0, 0, 0, 0]
]
STARTED = datetime(2025, 3, 4, 1, 14)


class Archive:
    """
    Stands in for `earthaccess.download` over PO.DAAC's archive, writing a
    whole pass for the address it is given into the directory it is given,
    and recording the name of each file it was asked for.

    A file named in `failing` raises instead, as a download does once
    every retry `earthaccess` makes has failed. A file named in `broken` is
    written as bytes no NetCDF reader opens, as a download cut short would
    be, and a file named in `remote` is written far from every gauge, as a
    pass whose footprint only touches the box around them is.
    """

    def __call__(
        self,
        *,
        granules   : list[str],
        local_path : Path,
        **given    : object
    ) -> list[Path]:
        """
        Writes the whole pass the one address in `granules` names into
        `local_path`, under the name the address ends on.

        Raises:
            ConnectionError: When `failing` names the file.
        """
        (url,) = granules
        name   = url.rsplit("/", 1)[-1]
        self.asked.append(name)

        if name in self.failing:
            raise ConnectionError(f"the download of {name} failed")

        if name in self.broken:
            (Path(local_path) / name).write_bytes(b"not a NetCDF file")

            return [Path(local_path) / name]

        return [
            whole(
                Path(local_path) / name,
                **numbered(name),
                remote = name in self.remote
            )
        ]

    def __init__(self):
        """
        Starts with nothing asked for and every file served whole and
        near the gauge, until a case names files in `broken`, `failing`,
        or `remote`.
        """
        self.asked   = []
        self.broken  = set()
        self.failing = set()
        self.remote  = set()


class Search:
    """
    Stands in for `earthaccess.search_data`, answering every search with
    the results `found` holds and recording the arguments the latest search
    sent.
    """

    def __call__(self, **given: object) -> list[dict[str, object]]:
        """
        Records `given` as what the search sent and answers with `found`.
        """
        self.sent = given

        return list(self.found)

    def __init__(self):
        """
        Starts with nothing to answer and nothing sent.
        """
        self.found = []
        self.sent  = {}


class Service:
    """
    Stands in for the session a thread holds on PO.DAAC's OPeNDAP service,
    answering each pass's DMR, the positions of every pixel on it, and the
    lines and the variables a constraint names, all read out of the whole
    pass `packed` builds for that pass, and recording each request as the
    pass's stem beside the constraint it sent.

    A pass named in `missing` answers with a 404, as one the service does
    not serve does, and one named in `failing` raises `ConnectionError`, as
    a request does once every retry has failed. One named in `short` answers
    with bytes no NetCDF reader opens, as a response cut short does, one
    named in `clipped` answers one line fewer than the constraint names, and
    one named in `remote` is written far from every gauge.
    """

    def __init__(self):
        """
        Starts with nothing asked for and every pass served near the gauge.
        """
        self.asked   = []
        self.clipped = set()
        self.failing = set()
        self.missing = set()
        self.remote  = set()
        self.short   = set()

    def answer(self, constraint: str, stem: str, suffix: str) -> bytes:
        """
        Answers the request `served` reads for `stem`, `constraint`, and
        `suffix`, in the way `clipped`, `remote`, and `short` set the pass
        to be served.

        Returns:
            The body the service would answer with.
        """
        return served(
            clipped    = stem in self.clipped,
            constraint = constraint,
            remote     = stem in self.remote,
            short      = stem in self.short,
            stem       = stem,
            suffix     = suffix
        )

    def get(
        self,
        url     : str,
        headers : dict[str, str] | None = None,
        params  : dict[str, str] | None = None,
        stream  : bool       = False,
        timeout : int | None = None
    ) -> Response:
        """
        Answers the request for `url`, whose last part names the pass's stem
        beside `.dmr` or `.dap.nc4`, with the constraint `params` carries.

        Raises:
            ConnectionError: When `failing` names the pass.
        """
        stem, _, suffix = url.rsplit("/", 1)[-1].partition(".")
        constraint      = (params or {}).get("dap4.ce", "")
        self.asked.append((stem, constraint))

        if stem in self.failing:
            raise ConnectionError(f"the request for {stem} failed")
        if stem in self.missing:
            return reply(status_code=404, url=url)

        return reply(content=self.answer(constraint, stem, suffix))


def around() -> Subset:
    """
    Builds the manifest of a fetch kept within 50 km of the Bar Harbor
    gauge alone, which fills a directory under whichever data root the store
    points at, so a test taking the `data` fixture keeps it under its own.
    """
    return Subset(
        reach      = Reach(gauges=(BAR_HARBOR,), meters=50_000),
        short_name = "SWOT_L2_LR_SSH_D",
        variant    = Variant.EXPERT,
        version    = "D"
    )


def aviso_path(cycle: int, number: int, stream: str = "forward") -> str:
    """
    Spells the path the catalog gives a pass's file.
    """
    return (
        f"{AvisoPass.folder}/{stream}/cycle_{cycle:03d}/SWOT_L3_LR_SSH_Unsmoothed_"
        f"{cycle:03d}_{number:03d}_20260628T223205_20260628T232250_v3.0.nc"
    )


def described(tree: DataTree) -> bytes:
    """
    Writes the DMR PO.DAAC's OPeNDAP service answers for the pass `tree`
    holds, naming each dimension with its size, each variable beside the
    dimensions it spans, and each global attribute, the way a DAP4 metadata
    response does, with each group beneath the root written as a `Group`
    element holding its own.
    """
    def declared(node: DataTree) -> str:
        """
        Writes the dimensions and the variables of `node` and of each group
        beneath it.
        """
        prefix = node.path.rstrip("/")

        return "".join(
            [
                *(
                    f'<Dimension name="{name}" size="{size}"/>'
                    for name, size in node.dataset.sizes.items()
                ),
                *(
                    f'<Int32 name="{name}">'
                    + "".join(
                        f'<Dim name="{prefix}/{axis}"/>' for axis in variable.dims
                    )
                    + "</Int32>"
                    for name, variable in node.dataset.variables.items()
                ),
                *(
                    f'<Group name="{child.name}">{declared(child)}</Group>'
                    for child in node.children.values()
                )
            ]
        )

    attributes = "".join(
        f'<Attribute name="{name}" type="String"><Value>{value}</Value></Attribute>'
        for name, value in tree.attrs.items()
    )

    return (
        '<Dataset xmlns="http://xml.opendap.org/ns/DAP/4.0#" name="pass">'
        f"{declared(tree)}{attributes}</Dataset>"
    ).encode()


def encoding() -> dict[str, dict[str, object]]:
    """
    Packs each variable of a pass the way the product packs it, each quality
    mask a band is read from as an unsigned integer and each position and
    one height as a scaled whole number.
    """
    return {
        "ssh_karin_2": PACKED | {"scale_factor": 0.0001},
        **dict.fromkeys(
            SampleSchema.bands().values(),
            {"_FillValue": 2**32 - 1, "dtype": "uint32"}
        ),
        **dict.fromkeys(
            ["latitude", "longitude", *NADIR],
            PACKED | {"scale_factor": 1e-06}
        )
    }


def fetched(
    cores   : Executor,
    parts   : Parts,
    passes  : Sequence[Named],
    *,
    threads : int | None = None
) -> Iterator[tuple[Named, BaseException | None]]:
    """
    Fetches `passes` into the directory of `parts` through `Planned.landed`,
    as `tidemark fetch swot` fetches the passes each file lacks, `threads`
    requests at once or one for each pass, settling each part on `cores`.

    Yields:
        Each pass beside `None` once its part sits in the directory, or
        beside the error that stopped it.
    """
    return (
        (found, error)
        for _, found, error in Planned.landed(
            cores,
            [plan_of(parts, passes, threads=threads)]
        )
    )


def kin(granule: Granule, variant: Variant) -> Granule:
    """
    Reads the granule of the same pass, CRID, and product counter as
    `granule` in the file `variant` names, as a search of that file lists
    it.
    """
    return Granule.model_validate(
        result(
            counter      = granule.counter,
            crid         = granule.crid,
            cycle_number = granule.cycle_number,
            pass_number  = granule.pass_number,
            served       = granule.opendap is not None,
            variant      = variant
        )
    )


def ledger(
    *,
    fetched   : int,
    samples   : int,
    empty     : int = 0,
    failed    : int = 0,
    kept      : int = 0,
    listed    : int = 2,
    reach_km  : int = 50,
    refreshed : int = 0,
    replaced  : int = 0
) -> str:
    """
    Writes the rows of the ledger a fetch of SWOT passes closes a file on,
    as `CliRun.unwrapped` reads them, for a file listing `listed` passes.
    """
    return " ".join(
        [
            f"listed {listed} pass over {reach_km} km reaches",
            f"fetched {fetched} pass new",
            f"replaced {replaced} pass revised at the source",
            *([f"refreshed {refreshed} pass fetched again"] if refreshed else []),
            f"kept {kept} pass from an earlier fetch",
            f"empty {empty} pass no sample in reach",
            *([f"failed {failed} pass"] if failed else []),
            f"samples {samples} sample"
        ]
    )


@cache
def packed(
    cycle_number : int,
    pass_number  : int,
    *,
    remote       : bool,
    started      : datetime,
    variant      : Variant = Variant.EXPERT
) -> bytes:
    """
    Builds a whole pass of the file `variant` names as the bytes of a NetCDF
    file, once per process for each cycle, pass, placement, start, and file,
    holding every variable a fetch of the file requests beside one it does
    not, at the root, or for the Unsmoothed file in the groups `left` and
    `right`, with every line moved 14 degrees south where `remote` is set.

    Each group is four lines by five pixels over the Bar Harbor gauge. On
    the second and third lines the first three pixels sit within 10 km of
    it, the fourth sits far to the east, and the fifth has no position,
    whereas the first and last lines sit far to the south. Positions and
    one height are packed as whole numbers, longitudes run from 0 to 360,
    and the six samples within reach read good, suspect, suspect, degraded,
    degraded, and bad. Each height holds its pixel's index, 20 more in the
    `right` group, and each flag its line's code, so a test can tell which
    samples a read kept. The point beneath the satellite runs north a tenth
    of a degree a line, 0.3 degrees west of the gauge, on a heading of 17
    degrees, and the pass began at `started`, the instant its first line was
    measured, written without a zone as the product writes it.
    """
    grid     = ("num_lines", "num_pixels")
    position = arange(20.0).reshape(4, 5)

    def variable(name: str, shift: int) -> DataArray:
        """
        Builds the array the product holds under `name`, each height `shift`
        above its pixel's index.
        """
        if name == "time":
            return DataArray(
                [started + timedelta(seconds=line) for line in range(4)],
                dims = ("num_lines",)
            )

        if name in FLAGS:
            return DataArray(
                (
                    arange(4.0).repeat(5)
                               .reshape(4, 5)
                               .astype("uint8")
                ),
                attrs = {
                    "flag_meanings" : FLAGS[name],
                    "flag_values"   : arange(len(FLAGS[name].split()), dtype="uint8")
                },
                dims = grid
            )

        if name.endswith("_qual"):
            return DataArray(array(QUALITY, dtype="uint32"), dims=grid)

        if name in NADIR:
            return DataArray(
                array(NADIR[name]) - 14 * remote * (name == "latitude_nadir"),
                dims = ("num_lines",)
            )

        return DataArray(position + shift, dims=grid)

    def side(extra: str, names: Iterable[str], shift: int = 0) -> Dataset:
        """
        Builds one group holding the variables `names` lists beside `extra`,
        which no schema reads, on the grid over the gauge.
        """
        return Dataset(
            {name: variable(name, shift) for name in sorted(names)}
            | {extra: DataArray(position * 2, dims=grid)},
            coords = {
                "latitude"  : (grid, array(LATITUDE) - 14 * remote),
                "longitude" : (grid, LONGITUDE)
            }
        )

    attributes = {
        "crid"                 : "PGD0",
        "cycle_number"         : cycle_number,
        "ellipsoid_flattening" : 1 / 298.257223563,
        "ellipsoid_semi_major_axis" : 6378137.0,
        "pass_number"               : pass_number,
        "time_coverage_start"       : started.strftime("%Y-%m-%dT%H:%M:%S.%f")
    }

    names = {
        *SampleSchema.stored(
            Level.L2,
            *(Held.EXPERT,) if variant is Variant.EXPERT else ()
        ),
        *Subset.unread.get(variant, ())
    } - {*SampleSchema.held(Held.COORDINATE, Level.L2)}

    if variant is Variant.UNSMOOTHED:
        tree = {
            "/"      : Dataset(attrs=attributes),
            "/left"  : side("sig0_karin_2", names),
            "/right" : side("sig0_karin_2", names, shift=20)
        }
    else:
        tree = {
            "/": side(
                "sig0_karin",
                {*names, *TrackSchema.held(Held.VARIABLE, Level.L2)}
            ).assign_attrs(attributes)
        }

    with Parts.lock:
        return bytes(
            DataTree.from_dict(tree).to_netcdf(
                encoding = {
                    path: {
                        name: given
                        for name, given in encoding().items()
                        if name in group.variables
                    }
                    for path, group in tree.items()
                    if group.variables
                },
                engine = "netcdf4"
            )
        )


def level3(path: Path) -> Path:
    """
    Writes a part of the Level 3 file at `path` as a fetch cuts one, two
    lines of two pixels around a gauge near Portland, packed as AVISO packs
    them, with every value made up.
    """
    grid   = ("num_lines", "num_pixels")
    packed = {"add_offset": 0.0, "scale_factor": 1e-4}

    return Parts.written(
        Dataset(
            {
                "latitude"  : (grid, array([[43.65, 43.65], [43.66, 43.66]])),
                "longitude" : (grid, array([[289.75, 289.76], [289.75, 289.76]])),
                **{
                    name: (grid, full((2, 2), value, int32), packed)
                    for value, name in enumerate(
                        (
                            "ssha_unfiltered", "mss", "ocean_tide",
                            "dac", "internal_tide"
                        ),
                        start = 1
                    )
                }
            },
            attrs = {"cycle_number": 52, "pass_number": 270}
        ),
        path
    )


def listed(
    *passes      : int,
    cycle_number : int     = 29,
    served       : bool    = False,
    variant      : Variant = Variant.EXPERT
) -> list[Granule]:
    """
    Reads one granule per pass number in `passes` of the file `variant`
    names as the listing returns it, each naming an address on the OPeNDAP
    service where `served` is set.
    """
    return [
        Granule.model_validate(
            result(
                cycle_number = cycle_number,
                pass_number  = number,
                served       = served,
                variant      = variant
            )
        )
        for number in passes
    ]


def numbered(stem: str) -> dict[str, object]:
    """
    Reads the file, the cycle, and the pass out of a SWOT file's stem, which
    names them after the product, as the keywords `whole` takes them.
    """
    _, _, _, _, variant, cycle, number, *_ = stem.split("_")

    return {
        "cycle_number" : int(cycle),
        "pass_number"  : int(number),
        "variant"      : Variant(variant)
    }


def parted(granule: Granule, subset: Subset) -> Path:
    """
    Downloads, cuts, and keeps one pass in turn, as `Planned.landed` does
    for each pass across its pools, downloading into a `.partial` directory
    inside the fetch's own.

    Returns:
        The part, once it sits in the fetch's directory.
    """
    scratch = subset.directory / ".partial"
    scratch.mkdir(exist_ok=True)

    return subset.keep(granule, subset.cut(granule, subset.whole(granule, scratch)))


@cache
def served(
    constraint : str,
    stem       : str,
    suffix     : str,
    *,
    clipped    : bool,
    remote     : bool,
    short      : bool
) -> bytes:
    """
    Reads the whole pass `packed` builds for `stem` and answers its DMR, or
    what `constraint` names as `requested` reads it, where `suffix` is `dmr`
    or `dap.nc4`, once per process for each request, and the answer carries
    the pass's global attributes at its root, as the service's does. The
    pass is written far from every gauge where `remote` is set, its answer
    is bytes no NetCDF reader opens where `short` is set, and it answers one
    line fewer than the constraint names where `clipped` is set.

    Returns:
        The body the service would answer with.
    """
    with (
        Parts.lock,
        open_datatree(
            packed(**numbered(stem), remote=remote, started=STARTED),
            decode_times   = False,
            engine         = "netcdf4",
            mask_and_scale = False
        ) as stored
    ):
        if suffix == "dmr":
            return described(stored)
        if short:
            return b"not a NetCDF file"

        shared, names, cells = requested(constraint, clipped=clipped)

        answer = DataTree.from_dict(
            {
                group or "/": stored[group or "/"].dataset[chosen].isel(
                    cells.get(group, shared.get(group, {})),
                    missing_dims = "ignore"
                ).load()
                for group, chosen in names.items()
            }
        )
        answer.attrs = stored.attrs

        return bytes(answer.to_netcdf(engine="netcdf4"))


def plan_of(
    parts   : Parts,
    passes  : Sequence[Named],
    *,
    threads : int | None = None
) -> Planned:
    """
    Builds the plan of a fetch of the file `parts` keeps lacking `passes`,
    every one of them listed, needing no login of its own, and requested
    `threads` at once, or one for each pass.
    """
    return Planned(
        absent  = list(passes),
        listing = passes,
        login   = None,
        subset  = parts,
        threads = threads
    )


def requested(constraint: str, *, clipped: bool) -> tuple[
    dict[str, dict[str, slice]], dict[str, list[str]], dict[str, dict[str, slice]]
]:
    """
    Reads a DAP4 constraint into the slice it gives each group's `num_lines`
    and `num_pixels`, the variables it names in each group, and the strided
    lines and pixels it gives a group's variables, ending each line slice
    one line short where `clipped` is set. A constraint either slices the
    shared dimensions of each group and then names its variables, or names
    each variable beside a slice of its own lines and pixels, as a request
    for the positions does.

    Returns:
        The three mappings, each keyed by the group's path.
    """
    shared : dict[str, dict[str, slice]] = {}
    names  : dict[str, list[str]]        = {}
    cells  : dict[str, dict[str, slice]] = {}

    for clause in constraint.split(";"):
        path, _, bounds = clause.partition("=")
        path, _, index  = path.partition("[")
        group, _, name  = path.rpartition("/")

        if bounds:
            first, last = map(int, bounds.strip("[]").split(":"))
            shared.setdefault(group, {})[name] = slice(
                first,
                last + 1 - (clipped and name == "num_lines")
            )
        else:
            names.setdefault(group, []).append(name)

        if index:
            cells[group] = {
                dimension: slice(first, last + 1, stride)
                for dimension, (first, stride, last) in zip(
                    ("num_lines", "num_pixels"),
                    (map(int, triple) for triple in findall(
                        r"(\d+):(\d+):(\d+)",
                        index
                    ))
                )
            }

    return shared, names, cells


def result(
    *,
    counter      : int     = 1,
    crid         : str     = "PGD0",
    cycle_number : int     = 29,
    pass_number  : int     = 214,
    served       : bool    = False,
    variant      : Variant = Variant.EXPERT
) -> dict[str, object]:
    """
    Poses one granule as `earthaccess.search_data` returns it, carrying only
    the parts of the UMM record `Granule` reads beside the entries it passes
    over, and starting an hour later for each pass number so the listing's
    order follows the numbers.

    The record names the file `variant` names, and an address on PO.DAAC's
    OPeNDAP service where `served` is set, and none otherwise, so the pass
    downloads whole.

    Returns:
        The result, naming the pass the way the product's file names do.
    """
    stem = (
        f"SWOT_L2_LR_SSH_{variant}_{cycle_number:03d}_{pass_number:03d}_"
        f"20250304T011412_20250304T020457_{crid}_{counter:02d}"
    )
    bucket  = "podaac-swot-ops-cumulus-protected"
    archive = f"archive.swot.podaac.earthdata.nasa.gov/{bucket}"
    started = STARTED + timedelta(hours=pass_number)
    service = {
        "Description" : "OPeNDAP request URL",
        "Subtype"     : "OPENDAP DATA",
        "Type"        : "USE SERVICE API",
        "URL"         : f"{OPENDAP}/{stem}"
    }

    return {
        "umm": {
            "DataGranule": {
                "Identifiers": [
                    {"Identifier": stem, "IdentifierType": "ProducerGranuleId"},
                    {"Identifier": crid, "IdentifierType": "CRID"},
                    {
                        "Identifier"     : f"{counter:02d}",
                        "IdentifierName" : "ProductCounter",
                        "IdentifierType" : "Other"
                    }
                ]
            },

            "RelatedUrls": [
                {
                    "Type" : "GET DATA VIA DIRECT ACCESS",
                    "URL"  : f"s3://{bucket}/SWOT_L2_LR_SSH_D/{stem}.nc"
                },
                {
                    "Type" : "GET DATA",
                    "URL"  : f"https://{archive}/SWOT_L2_LR_SSH_D/{stem}.nc"
                },
                {
                    "Type" : "EXTENDED METADATA",
                    "URL"  : f"https://{archive}/SWOT_L2_LR_SSH_D/{stem}.met.json"
                },
                *([service] if served else [])
            ],

            "SpatialExtent": {
                "HorizontalSpatialDomain": {
                    "Track": {"Cycle": cycle_number, "Passes": [{"Pass": pass_number}]}
                }
            },

            "TemporalExtent": {
                "RangeDateTime": {
                    "BeginningDateTime" : started.isoformat() + "Z",
                    "EndingDateTime"    : (started + timedelta(
                        minutes = 52
                    )).isoformat() + "Z"
                }
            }
        }
    }


def revisit():
    """
    Keeps the pass over the Bar Harbor gauge in two cycles a repeat period
    apart, in the directory a fetch on the default settings fills under
    whichever data root the store points at.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)

    for cycle_number, started in ((29, STARTED), (30, STARTED + timedelta(days=21))):
        whole(
            cycle_number = cycle_number,
            path         = subset.directory / f"cycle-{cycle_number}.nc",
            started      = started
        )


def rewritten(part: Path, subset: Subset):
    """
    Writes the part at `part` again under its own name holding other bytes,
    a global attribute added beside every value it held, as a part fetched
    again from a file the archive replaced under the same name would.
    """
    with subset.lock, File(part, "a") as held:
        held.setncattr("rewritten", "yes")


def whole(
    path         : Path,
    cycle_number : int = 29,
    pass_number  : int = 214,
    *,
    remote       : bool     = False,
    started      : datetime = STARTED,
    variant      : Variant  = Variant.EXPERT
) -> Path:
    """
    Writes the whole pass `packed` builds for `cycle_number`, `pass_number`,
    `remote`, `started`, and `variant` to `path`.

    Returns:
        `path`, once the file is written.
    """
    path.write_bytes(
        packed(
            cycle_number = cycle_number,
            pass_number  = pass_number,
            remote       = remote,
            started      = started,
            variant      = variant
        )
    )

    return path
