"""
Builds the stand-ins the SWOT tests read, meaning the search result
`earthaccess` hands back for a granule and a subset of one pass written as
NetCDF the way Harmony's subsetter returns one, so a test exercises the real
listing and reading paths offline.

The subset is a grid of three lines by four pixels. The first two lines sit
inside the default search box but for their third pixel, which sits west
of it, and the third line sits north of it, with its last pixel carrying
no position at all, as a pixel the product filled with nothing does. Its
longitudes run from 0 to 360 degrees, as the product writes them.
"""

from collections.abc    import Collection
from concurrent.futures import Future
from datetime           import datetime, timedelta
from numpy              import arange, array, nan
from os                 import environ
from pathlib            import Path
from xarray             import DataArray, Dataset

from tidemark.swot.frames  import Held, SampleSchema
from tidemark.swot.schemas import Granule

# Each flag's codes and names as a real subset of the Version D expert product
# declares them through `flag_values` and `flag_meanings`.
FLAGS = {
    "ancillary_surface_classification_flag": (
        "open_ocean land continental_water aquatic_vegetation continental_ice_snow "
        "floating_ice salted_basin"
    ),
    "dynamic_ice_flag"      : "no_ice probable_ice ice no_data",
    "height_cor_xover_qual" : "good suspect bad",
    "rain_flag"             : "no_rain probable_rain rain no_data"
}
LATITUDE  = [[44.0] * 4, [45.0] * 4, [46.0, 46.0, 46.0, nan]]
LONGITUDE = [
    [292.0, 292.5, 280.0, 293.0],
    [292.0, 292.5, 280.0, 293.0],
    [292.0] * 3 + [nan]
]
# One quality flag per pixel, holding each integer that bounds a band, laid out
# so the six pixels inside the box read good, suspect, suspect, degraded,
# degraded, and bad in the order the table holds them.
QUALITY = [
    [0, 1, 0, 2**30 - 1],
    [2**30, 2**31 - 1, 0, 2**31],
    [0, 0, 0, 0]
]
STARTED = datetime(2025, 3, 4, 1, 14)


class Harmony:
    """
    Stands in for a Harmony client over `granules`, writing a subset for
    each granule a request names under the name the subsetter gives one, and
    recording what it was sent.

    A granule outside `returned` gets no subset, as a granule does whose job
    Harmony failed, which `download_batch` answers with no file.
    """

    def __init__(
        self,
        granules : Collection[Granule],
        returned : Collection[str] | None = None
    ):
        """
        Starts with nothing submitted, naming each granule by its id and
        returning a subset for every one of them unless `returned` names
        fewer.
        """
        self.named     = {granule.identifier: granule for granule in granules}
        self.returned  = set(self.named if returned is None else returned)
        self.submitted = []
        self.verbose   = []

    def download_batch(
        self,
        jobs      : list[str],
        *,
        directory : str
    ) -> dict[str, list[Future]]:
        """
        Writes each submitted granule's subset into `directory`, prefixed
        with an item id as Harmony prefixes a staged result, and records
        whether `harmony-py` would print the paths it writes.
        """
        self.verbose.append(environ.get("VERBOSE"))

        return {
            job: [
                written(Path(directory), self.named[identifier])
                for identifier in request.granule_id
                if identifier in self.returned
            ]
            for job, request in zip(jobs, self.submitted, strict=True)
        }

    def submit_batch(self, requests: list) -> list[str]:
        """
        Records `requests` and returns one job id for each.
        """
        self.submitted.extend(requests)

        return [f"job-{index}" for index in range(len(requests))]


def listed(*passes: int) -> list[Granule]:
    """
    Reads one granule per pass number in `passes` as the listing returns it.
    """
    return [Granule.model_validate(result(pass_number=number)) for number in passes]


def result(
    *,
    crid         : str = "PGD0",
    cycle_number : int = 29,
    pass_number  : int = 214
) -> dict[str, object]:
    """
    Poses one granule as `earthaccess.search_data` returns it, carrying only
    the parts of the UMM record `Granule` reads.

    Returns:
        The result, naming the pass the way the product's file names do.
    """
    stem = (
        f"SWOT_L2_LR_SSH_Expert_{cycle_number:03d}_{pass_number:03d}_20250304T011412_"
        f"20250304T020457_{crid}_02"
    )

    return {
        "meta" : {"concept-id": f"G{cycle_number:03d}{pass_number:03d}-POCLOUD"},
        "umm"  : {
            "GranuleUR": f"{stem}_swot",

            "DataGranule": {
                "Identifiers": [
                    {"Identifier": f"{stem}.nc", "IdentifierType": "ProducerGranuleId"},
                    {"Identifier": crid, "IdentifierType": "CRID"},
                    {
                        "Identifier"     : "02",
                        "IdentifierName" : "ProductCounter",
                        "IdentifierType" : "Other"
                    }
                ]
            },

            "SpatialExtent": {
                "HorizontalSpatialDomain": {
                    "Track": {"Cycle": cycle_number, "Passes": [{"Pass": pass_number}]}
                }
            },

            "TemporalExtent": {
                "RangeDateTime": {
                    "BeginningDateTime" : "2025-03-04T01:13:58.180Z",
                    "EndingDateTime"    : "2025-03-04T02:05:55.910Z"
                }
            }
        }
    }


def subset(path: Path, cycle_number: int = 29, pass_number: int = 214) -> Path:
    """
    Writes a subset of one pass to `path`, holding every variable
    `SampleSchema` reads beside the global attributes it reads.

    Every height and correction holds its own pixel's position in the grid
    as meters, so a test can tell which pixels a read kept, and each flag
    holds the code of its own line, so the first line reads the first name a
    flag declares and the second line the second.

    Returns:
        `path`, once the file is written.
    """
    grid     = ("num_lines", "num_pixels")
    position = arange(12.0).reshape(3, 4)

    def variable(name: str) -> DataArray:
        """
        Builds the array the product holds under `name`.
        """
        if name == "time":
            return DataArray(
                [STARTED + timedelta(seconds=line) for line in range(3)],
                dims = ("num_lines",)
            )

        if name in FLAGS:
            return DataArray(
                arange(3.0).repeat(4).reshape(3, 4),
                attrs = {
                    "flag_meanings" : FLAGS[name],
                    "flag_values"   : arange(len(FLAGS[name].split()), dtype="uint8")
                },
                dims = grid
            )

        if name.endswith("_qual"):
            return DataArray(array(QUALITY, dtype=float), dims=grid)

        return DataArray(position, dims=grid)

    Dataset(
        {name: variable(name) for name in SampleSchema.held(Held.VARIABLE)},
        attrs = {
            "crid"                 : "PGD0",
            "cycle_number"         : cycle_number,
            "ellipsoid_flattening" : 1 / 298.257223563,
            "ellipsoid_semi_major_axis" : 6378137.0,
            "pass_number"               : pass_number
        },
        coords = {"latitude": (grid, LATITUDE), "longitude": (grid, LONGITUDE)}
    ).to_netcdf(path, engine="h5netcdf")

    return path


def written(directory: Path, granule: Granule) -> Future:
    """
    Writes the subset of `granule` into `directory`, standing in for a
    finished download.

    Returns:
        A future already resolved to that file, as `harmony-py` returns one
        for each file it downloads.
    """
    future = Future()
    future.set_result(
        str(
            subset(
                cycle_number = granule.cycle_number,
                pass_number  = granule.pass_number,
                path         = directory / f"36097_{granule.stem}_subsetted.nc"
            )
        )
    )

    return future
