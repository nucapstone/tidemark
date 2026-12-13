"""
Builds the samples the samples table keeps of either Unsmoothed level,
as small synthetic files of samples placed around a gauge in the samples
folder, so the steps that reduce each pass read the real files offline.
Every value is made up, so no value of AVISO's Level 3 product enters the
repository.
"""

from cProfile        import Profile
from collections.abc import Callable, Iterable
from common.granules import BAR_HARBOR, STARTED
from datetime        import UTC, timedelta
from math            import radians
from pathlib         import Path
from polars          import DataFrame, lit
from sys             import modules
from types           import CodeType

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, Variant
from tidemark.sources.swot.corrections import Correction
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Reach

SHARED = ("cycle_number", "latitude", "longitude", "pass_number", "time")
"""
The columns a Level 3 sample shares with the Level 2 Expert sample its load
and pole tides come from.
"""

TIDES = ("load_tide_fes", "ocean_tide_fes", "pole_tide")
"""
The tides a Level 3 sample takes from that Expert sample, of which
`ocean_tide_fes` tells an Expert sample over the ocean from one over land.
"""


def kept(level: Level, samples: Iterable[dict[str, object]]) -> list[Path]:
    """
    Writes `samples` of `level`, Level 2 ones as the Unsmoothed file's, into
    the samples folder under whichever data root the store points at, every
    column the table declares and a sample leaves out held empty. Level 3
    samples also write the Level 2 Expert samples their load and pole tides
    come from, one at each Level 3 sample carrying its `TIDES`.

    Returns:
        The path of each file it wrote, the Expert samples first.
    """
    posed = DataFrame(list(samples))

    if level is Level.L2:
        return [written(posed)]

    return [
        written(
            samples = posed.select(*SHARED, *TIDES).with_columns(
                file  = lit(Variant.EXPERT),
                level = lit(Level.L2)
            )
        ),
        written(posed.drop(TIDES))
    ]


def sample(
    height       : float,
    level        : Level,
    *,
    azimuth      : float    = 0.0,
    coast        : float    = 10_000.0,
    cross_track  : float    = 30_000.0,
    cycle_number : int      = 29,
    error        : float    = 0.03,
    gauge        : Position = BAR_HARBOR,
    load         : float    = 0.0,
    meters       : float    = 1_000.0,
    ocean        : bool     = True,
    pass_number  : int      = 214,
    pole         : float    = 0.0,
    quality      : str      = "good",
    seconds      : float    = 0.0,
    surface      : str      = "open_ocean",
    tide         : float    = 0.0,
    **columns    : object
) -> dict[str, object]:
    """
    Poses one Unsmoothed sample of `level` measured `seconds` after the
    start of the pass and `meters` from `gauge` toward `azimuth` degrees,
    whose height above the ellipsoid comes to `height` once its level
    rebuilds it, `pole` aside.

    A Level 3 sample carries `height` as its mean sea surface beside no
    anomaly and no correction but its ocean tide, and takes `quality` as
    its `quality_flag`. Either level carries `load` as its load tide, which
    it takes out of `height` beside the permanent tide at the sample's
    latitude, `tide` as its FES2022 tide less that load tide, which a Level
    3 sample holds in `ocean_tide` with the load tide and takes out of its
    mean sea surface, and the two summed as the `ocean_tide_fes` it holds,
    empty where the sample is not over the `ocean`, `pole` as the pole
    tide `height` leaves out, `coast` as its distance to the OpenStreetMap
    coastline, and `cross_track` as its distance from the nadir track.
    A Level 2 sample carries `height` as both of its heights beside no
    crossover correction and no solid Earth tide, and takes `quality` as
    the band of both, `error` as its random error, `coast` as the distance
    to the coast its file gives as well, and `surface` as its surface type.
    Each of `columns` sets one more column the sample carries.
    """
    placed = gauge.toward(meters / Reach.RADIUS, radians(azimuth))
    posed  = height + load - DataFrame({"latitude": [float(placed.latitude)]}).select(
        Correction.PERMANENT_TIDE.added(level)
    ).item()
    shared = {
        "coastline_distance"   : coast,
        "cross_track_distance" : cross_track,
        "cycle_number"         : cycle_number,
        "file"                 : Variant.UNSMOOTHED,
        "latitude"             : float(placed.latitude),
        "level"                : level,
        "load_tide_fes"        : load,
        "longitude"            : float(placed.longitude),
        "ocean_tide_fes"       : load + tide if ocean else None,
        "pass_number"          : pass_number,
        "pole_tide"            : pole,
        "time": STARTED.replace(tzinfo=UTC) + timedelta(seconds=seconds)
    }

    if level is Level.L3:
        return shared | columns | {
            "dac"             : 0.0,
            "internal_tide"   : 0.0,
            "mss"             : posed - tide - load,
            "ocean_tide"      : tide + load,
            "quality_flag"    : quality,
            "ssha_unfiltered" : 0.0
        }

    return shared | columns | {
        "ancillary_surface_classification_flag": surface,
        "distance_to_coast"   : coast,
        "height_cor_xover"    : 0.0,
        "solid_earth_tide"    : 0.0,
        "ssh_karin"           : posed,
        "ssh_karin_2"         : posed,
        "ssh_karin_2_quality" : quality,
        "ssh_karin_quality"   : quality,
        "ssh_karin_uncert"    : error
    }


def surrounding(
    count        : int,
    level        : Level,
    *,
    cycle_number : int   = 29,
    start        : float = -27.0,
    **posed      : object
):
    """
    Keeps `count` samples of `level` around Bar Harbor on one pass of
    `cycle_number`, each 500 meters further out, a centimeter higher, and
    a tenth of a second later than the one before, the first at `start`
    meters, posed with `posed`.
    """
    kept(
        level   = level,
        samples = [
            sample(
                start + k / 100,
                level,
                cycle_number = cycle_number,
                meters       = 500.0 * (k + 1),
                seconds      = k / 10,
                **posed
            )
            for k in range(count)
        ]
    )


def traced(read: Callable[[], object]) -> set[str]:
    """
    Runs `read` once, which loads each module it imports lazily, and then
    again under the standard library's profiler, which records the code of
    every function the second read calls on any thread, each named for the
    definition holding it, a lambda, a comprehension, or a nested function
    standing for the definition it sits in.

    Returns:
        The name of each `tidemark` definition among them, written as
        `module:qualname`.
    """
    read()

    with Profile() as profiler:
        read()

    loaded = {
        getattr(module, "__file__", None): name
        for name, module in tuple(modules.items())
        if name.startswith("tidemark.")
    }

    return {
        f"{loaded[code.co_filename]}:{code.co_qualname.partition('.<')[0]}"
        for code in (entry.code for entry in profiler.getstats())
        if isinstance(code, CodeType) and code.co_filename in loaded
    }


def written(samples: DataFrame) -> Path:
    """
    Writes `samples`, all of one level and one file, as one file of the
    samples folder named for them, every column the table declares and
    `samples` leaves out held empty.

    Returns:
        The file's path.
    """
    level, file = samples.select("level", "file").row(0)
    table       = Samples.folder() / f"{level}-{file}.parquet"
    table.parent.mkdir(exist_ok=True, parents=True)
    samples.match_to_schema(
        SampleSchema.empty().schema,
        missing_columns = "insert"
    ).write_parquet(table)

    return table
