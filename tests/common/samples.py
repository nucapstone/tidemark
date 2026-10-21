"""
Builds the samples tables a fetch of either Unsmoothed level writes, as
small synthetic tables of samples placed around a gauge, so the steps that
reduce each pass read the real files offline. Every value is made up, so no
value of AVISO's Level 3 product enters the repository.
"""

from collections.abc import Iterable
from common.granules import BAR_HARBOR, STARTED
from datetime        import UTC, timedelta
from math            import radians
from pathlib         import Path
from polars          import DataFrame, concat

from tidemark.geodesy.sphere  import Position
from tidemark.pipeline.config import Level, Variant
from tidemark.swot.aviso      import AvisoSubset
from tidemark.swot.schemas    import Reach, Subset

SHARED = ("cycle_number", "latitude", "longitude", "pass_number", "time")
"""
The columns a Level 3 sample shares with the Level 2 Expert sample its load
tide comes from.
"""


def kept(level: Level, samples: Iterable[dict[str, object]]) -> Path:
    """
    Writes `samples` as the samples table a fetch of `level` keeps on the
    default settings, under whichever data root the store points at, every
    column the level's schema declares and a sample leaves out held empty.
    Level 3 samples also write the Level 2 Expert samples their load tide
    comes from, one at each Level 3 sample carrying its `load_tide_fes`.

    Returns:
        The table's path.
    """
    parts = AvisoSubset.over() if level is Level.L3 else Subset.over(
        variant = Variant.UNSMOOTHED
    )
    posed = DataFrame(list(samples))

    if level is Level.L3:
        written(
            parts   = Subset.over(variant=Variant.EXPERT),
            samples = posed.select(*SHARED, "load_tide_fes")
        )
        posed = posed.drop("load_tide_fes")

    return written(parts, posed)


def sample(
    height       : float,
    level        : Level,
    *,
    azimuth      : float    = 0.0,
    coast        : float    = 10_000.0,
    cycle_number : int      = 29,
    error        : float    = 0.03,
    gauge        : Position = BAR_HARBOR,
    load         : float    = 0.0,
    meters       : float    = 1_000.0,
    pass_number  : int      = 214,
    quality      : str      = "good",
    seconds      : float    = 0.0,
    surface      : str      = "open_ocean"
) -> dict[str, object]:
    """
    Poses one sample of `level` measured `seconds` after the start of the
    pass and `meters` from `gauge` toward `azimuth` degrees, whose height
    above the ellipsoid comes to `height` once its level rebuilds it.

    A Level 3 sample carries `height` as its mean sea surface beside no
    anomaly and no correction, and takes `quality` as its `quality_flag`.
    Either level carries `load` as its load tide, which it takes out of
    `height`. A Level 2 sample carries `height` as both of its heights
    beside no crossover correction and no tide, and takes `quality` as the
    band of both, `error` as its random error, `coast` as its distance to
    the coast, and `surface` as its surface type.
    """
    placed = gauge.toward(meters / Reach.RADIUS, radians(azimuth))
    shared = {
        "cycle_number"  : cycle_number,
        "latitude"      : float(placed.latitude),
        "load_tide_fes" : load,
        "longitude"     : float(placed.longitude),
        "pass_number"   : pass_number,
        "time"          : STARTED.replace(tzinfo=UTC) + timedelta(seconds=seconds)
    }

    if level is Level.L3:
        return shared | {
            "dac"             : 0.0,
            "internal_tide"   : 0.0,
            "mss"             : height + load,
            "ocean_tide"      : 0.0,
            "quality_flag"    : quality,
            "ssha_unfiltered" : 0.0
        }

    return shared | {
        "ancillary_surface_classification_flag": surface,
        "distance_to_coast"   : coast,
        "height_cor_xover"    : 0.0,
        "pole_tide"           : 0.0,
        "solid_earth_tide"    : 0.0,
        "ssh_karin"           : height + load,
        "ssh_karin_2"         : height + load,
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


def written(parts: AvisoSubset | Subset, samples: DataFrame) -> Path:
    """
    Writes `samples` as the table of `parts`, every column its schema
    declares and `samples` leaves out held empty.

    Returns:
        The table's path.
    """
    parts.directory.mkdir(exist_ok=True, parents=True)
    concat([parts.schema.empty(), samples], how="diagonal_relaxed").write_parquet(
        parts.table
    )

    return parts.table
