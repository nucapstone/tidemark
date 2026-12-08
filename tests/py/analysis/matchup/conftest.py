"""
Defines the fixtures the matchup tests share, meaning `paired`, which saves
readings of the Hohonu gauge at Bath and pairs passes with them, `rising`,
two good readings of it six minutes apart, `measured`, which sets samples
beside them, `stepped`, which lays out samples stepping across a switch
in SWOT's processing, and `comparison`, `document`, and `neighbors`, the
comparison the package ships, what the site's figures draw from it, and the
gauges it sets beside a neighbor, each read once for every case that only
reads it.
"""

from collections.abc import Callable, Mapping, Sequence
from common.matchup  import BATH, GOOD, Measuring, Paired, STEPPED, SWITCHED, TERMS, flagged
from common.series   import utc
from datetime        import timedelta
from numpy.random    import default_rng
from polars          import DataFrame, col
from pytest          import fixture

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.measures   import Measure, corrections
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.matchup.pairing    import Pairing
from tidemark.analysis.pipeline.config    import Height, Level, PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.series       import GaugeSeries
from tidemark.sources.storage.store       import Store
from tidemark.sources.swot.frames         import Temporality


@fixture(scope="session")
def comparison() -> Comparison:
    """
    Reads the comparison the package ships.
    """
    return Comparison.shipped()


@fixture(scope="session")
def document(catalog: Catalog, comparison: Comparison) -> dict[str, object]:
    """
    Writes what the site's residuals and pairing figures draw from the
    comparison the package ships.
    """
    return comparison.document(catalog)


@fixture(scope="session")
def neighbors() -> Neighbors:
    """
    Reads the gauges the package sets beside a neighbor.
    """
    return Neighbors.shipped()


@fixture(scope="session")
def stepped() -> Callable[..., DataFrame]:
    """
    Builds the factory that lays out paired samples at two gauges, one pass
    every two days from 2025-01-01, each pass holding ten samples at each
    gauge, whose differences step up once the satellite's processing moves
    from reprocessed to forward on 2025-05-01.

    Returns:
        A function taking the size of the step in meters, the level,
        and the passes, which returns one row per sample as the jumps read them,
        each difference the step plus a spread of 3 cm drawn from seed 1.
    """
    def samples(
        jump   : float = 0.05,
        level  : Level = Level.L2,
        passes : int   = 120
    ) -> DataFrame:
        random = default_rng(1)
        times  = [utc(2025, 1, 1) + timedelta(days=2 * each) for each in range(passes)]

        return DataFrame(
            [
                {
                    "baseline"     : "PGD0" if time < SWITCHED else "PID0",
                    "corrected"    : False,
                    "cycle_number" : each // 10,
                    "difference"   : random.normal(
                        0,
                        0.03
                    ) + (jump if time >= SWITCHED else 0),
                    "file"         : "Unsmoothed",
                    "level"        : level,
                    "pass_number"  : each,
                    "temporality"  : "reproc" if time < SWITCHED else "forward",
                    "time"         : time,
                    KEY            : station
                }
                for each, time in enumerate(times)
                for station in STEPPED
                for _ in range(10)
            ]
        )

    return samples


@fixture
def paired(data: Store) -> Paired:
    """
    Builds the factory that saves readings of the Hohonu gauge at Bath and
    sets them beside passes.

    Returns:
        A function taking the aggregate QARTOD flag of each reading, the
        levels, the minutes after midnight on 2025-06-01 each was taken, the
        minutes and the heights of the passes, and the window, the default
        setting's unless given, which returns the `Pairing` of the two.
    """
    def pairing(
        flags   : Sequence[int],
        levels  : Sequence[float],
        minutes : Sequence[int],
        passes  : Sequence[tuple[int, float]],
        window  : int = PipelineConfig().window_minutes
    ) -> Pairing:
        series = flagged(
            flags   = flags,
            levels  = levels,
            minutes = minutes,
            station = BATH
        )

        return Pairing(
            passes = DataFrame(
                {
                    "cycle_number"       : [1] * len(passes),
                    "height_navd88_2010" : [height for _, height in passes],
                    "pass_number"        : list(range(len(passes))),
                    "product"            : Level.L3,
                    "stream"             : Temporality.REPROC,
                    "time"               : [utc(2025, 6, 1) + timedelta(
                        minutes = at
                    ) for at, _ in passes]
                }
            ),
            series         = series,
            window_minutes = window
        )

    return pairing


@fixture
def rising(paired: Paired) -> GaugeSeries:
    """
    Saves two good readings of the Hohonu gauge at Bath six minutes apart,
    the level rising from 0 to 0.6 m, which every sample measured between
    them pairs with.
    """
    return paired([GOOD, GOOD], [0.0, 0.6], [0, 6], []).series


@fixture
def measured(rising: GaugeSeries) -> Measuring:
    """
    Builds the factory that sets SWOT samples beside the readings of
    `rising`.

    Returns:
        A function taking the changes each sample makes to `TERMS`, the
        settings, the default ones unless given, the level the samples read
        at, Level 2 unless given, and whether each copy of the samples takes
        the level's last correction, one copy without it unless given, which
        returns the `Measure` of those samples at the gauge.
    """
    def measure(
        rows      : Sequence[Mapping[str, object]],
        *,
        config    : PipelineConfig = PipelineConfig(),
        corrected : Sequence[bool] = (False,),
        level     : Level          = Level.L2
    ) -> Measure:
        # An empty `rows` still keeps every column `TERMS` names.
        samples = DataFrame([TERMS | dict(row) for row in rows or [{}]]).head(len(rows))

        return Measure(
            config = config,
            near   = samples.lazy()
            .select(corrections(Height.SSH_KARIN_2, level))
            .with_columns(
                col("corrected", "above").list.gather([int(each) for each in corrected])
            ),
            series = rising
        )

    return measure
