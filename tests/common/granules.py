"""
Builds the stand-ins the SWOT tests read, meaning `result`, a granule
as `earthaccess.search_data` returns it, `whole`, a pass written as
NetCDF the way PO.DAAC's archive serves one, `revisit`, one pass kept
in two cycles, and `Archive`, `Search`, and `Service`, which stand in
for `earthaccess.download`, `earthaccess.search_data`, and a session on
PO.DAAC's OPeNDAP service, so a test exercises the real listing, requesting,
cutting, and reading paths offline.
"""
from common.services import Answered
from datetime        import datetime, timedelta
from functools       import cache
from io              import BytesIO
from numpy           import arange, array, nan
from pathlib         import Path
from xarray          import DataArray, Dataset, open_dataset

from tidemark.geodesy.sphere  import Position
from tidemark.pipeline.config import Variant
from tidemark.swot.frames     import Held, SampleSchema, TrackSchema
from tidemark.swot.schemas    import Granule, Reach, Subset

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
LATITUDE  = [[41.0] * 5, [44.39] * 5, [44.45] * 5, [41.5] * 5]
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
        params  : dict[str, str] | None = None,
        timeout : int | None            = None
    ) -> Answered:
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
            return Answered(status_code=404, url=url)

        return Answered(content=self.answer(constraint, stem, suffix))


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


def described(dataset: Dataset) -> bytes:
    """
    Writes the DMR PO.DAAC's OPeNDAP service answers for `dataset`, naming
    each dimension, each variable beside the dimensions it spans, and each
    global attribute, the way a DAP4 metadata response does.
    """
    dimensions = "".join(
        f'<Dimension name="{name}" size="{size}"/>'
        for name, size in dataset.sizes.items()
    )
    variables = "".join(
        f'<Int32 name="{name}">'
        + "".join(f'<Dim name="/{dimension}"/>' for dimension in variable.dims)
        + "</Int32>"
        for name, variable in dataset.variables.items()
    )
    attributes = "".join(
        f'<Attribute name="{name}" type="String"><Value>{value}</Value></Attribute>'
        for name, value in dataset.attrs.items()
    )

    return (
        '<Dataset xmlns="http://xml.opendap.org/ns/DAP/4.0#" name="pass">'
        f"{dimensions}{variables}{attributes}</Dataset>"
    ).encode()


def listed(*passes: int, cycle_number: int = 29, served: bool = False) -> list[Granule]:
    """
    Reads one granule per pass number in `passes` as the listing returns it,
    each naming an address on the OPeNDAP service where `served` is set.
    """
    return [
        Granule.model_validate(
            result(cycle_number=cycle_number, pass_number=number, served=served)
        )
        for number in passes
    ]


def numbered(stem: str) -> dict[str, int]:
    """
    Reads the cycle and the pass out of a SWOT file's stem, which names them
    after the product, as the keywords `whole` takes them.
    """
    _, _, _, _, _, cycle, number, *_ = stem.split("_")

    return {"cycle_number": int(cycle), "pass_number": int(number)}


def result(
    *,
    counter      : int  = 1,
    crid         : str  = "PGD0",
    cycle_number : int  = 29,
    pass_number  : int  = 214,
    served       : bool = False
) -> dict[str, object]:
    """
    Poses one granule as `earthaccess.search_data` returns it, carrying only
    the parts of the UMM record `Granule` reads beside the entries it passes
    over, and starting an hour later for each pass number so the listing's
    order follows the numbers.

    The record names an address on PO.DAAC's OPeNDAP service where `served`
    is set, and none otherwise, so the pass downloads whole.

    Returns:
        The result, naming the pass the way the product's file names do.
    """
    stem = (
        f"SWOT_L2_LR_SSH_Expert_{cycle_number:03d}_{pass_number:03d}_20250304T011412_"
        f"20250304T020457_{crid}_{counter:02d}"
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


@cache
def packed(
    cycle_number : int,
    pass_number  : int,
    *,
    remote       : bool,
    started      : datetime
) -> bytes:
    """
    Builds a whole pass as the bytes of a NetCDF file, once per process
    for each cycle, pass, placement, and start, holding every variable
    `SampleSchema` and `TrackSchema` read beside one neither does, with
    every line moved 14 degrees south where `remote` is set.

    The pass is four lines by five pixels over the Bar Harbor gauge. On the
    second and third lines the first three pixels sit within 50 km of it,
    the fourth sits far to the east, and the fifth has no position, whereas
    the first and last lines sit far to the south. Positions and one height
    are packed as whole numbers, longitudes run from 0 to 360, and the six
    samples within reach read good, suspect, suspect, degraded, degraded,
    and bad. Each height holds its pixel's index and each flag its line's
    code, so a test can tell which samples a read kept. The point beneath
    the satellite runs north a tenth of a degree a line, 0.3 degrees west of
    the gauge, on a heading of 17 degrees, and the pass began at `started`,
    the instant its first line was measured, written without a zone as the
    product writes it.
    """
    grid     = ("num_lines", "num_pixels")
    position = arange(20.0).reshape(4, 5)

    def variable(name: str) -> DataArray:
        """
        Builds the array the product holds under `name`.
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

        return DataArray(position, dims=grid)

    variables = {
        name: variable(name)
        for name in sorted(
            {*SampleSchema.held(Held.VARIABLE), *TrackSchema.held(Held.VARIABLE)}
        )
    }
    variables["sig0_karin"] = DataArray(position * 2, dims=grid)

    return bytes(
        Dataset(
            variables,
            attrs = {
                "crid"                 : "PGD0",
                "cycle_number"         : cycle_number,
                "ellipsoid_flattening" : 1 / 298.257223563,
                "ellipsoid_semi_major_axis" : 6378137.0,
                "pass_number"               : pass_number,
                "time_coverage_start"       : started.strftime("%Y-%m-%dT%H:%M:%S.%f")
            },
            coords = {
                "latitude"  : (grid, array(LATITUDE) - 14 * remote),
                "longitude" : (grid, LONGITUDE)
            }
        ).to_netcdf(
            encoding = {
                "ssh_karin_2": PACKED | {"scale_factor": 0.0001},
                **dict.fromkeys(
                    SampleSchema.bands().values(),
                    {"_FillValue": 2**32 - 1, "dtype": "uint32"}
                ),
                **dict.fromkeys(
                    ["latitude", "longitude", *NADIR],
                    PACKED | {"scale_factor": 1e-06}
                )
            },
            engine = "h5netcdf"
        )
    )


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
    the lines and the variables `constraint` names, where `suffix` is `dmr`
    or `dap.nc4`, once per process for each request. The pass is written far
    from every gauge where `remote` is set, its answer is bytes no NetCDF
    reader opens where `short` is set, and it answers one line fewer than
    the constraint names where `clipped` is set.

    Returns:
        The body the service would answer with.
    """
    with open_dataset(
        BytesIO(packed(**numbered(stem), remote=remote, started=STARTED)),
        decode_times   = False,
        engine         = "h5netcdf",
        mask_and_scale = False
    ) as stored:
        if suffix == "dmr":
            return described(stored)
        if short:
            return b"not a NetCDF file"

        sliced = constraint.split(";")
        lines  = slice(None)

        if sliced[0].startswith("/num_lines="):
            first, last = map(
                int,
                (
                    sliced.pop(0)
                          .removeprefix("/num_lines=")
                          .strip("[]")
                          .split(":")
                )
            )
            lines = slice(first, last + (not clipped))

        answer = stored[[clause.removeprefix("/") for clause in sliced]].isel(
            num_lines = lines
        ).load()

    return bytes(answer.to_netcdf(engine="h5netcdf"))


def whole(
    path         : Path,
    cycle_number : int = 29,
    pass_number  : int = 214,
    *,
    remote       : bool     = False,
    started      : datetime = STARTED
) -> Path:
    """
    Writes the whole pass `packed` builds for `cycle_number`, `pass_number`,
    `remote`, and `started` to `path`.

    Returns:
        `path`, once the file is written.
    """
    path.write_bytes(
        packed(
            cycle_number = cycle_number,
            pass_number  = pass_number,
            remote       = remote,
            started      = started
        )
    )

    return path
