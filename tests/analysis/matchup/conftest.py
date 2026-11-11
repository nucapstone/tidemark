"""
Defines the fixtures the matchup tests share, meaning `paired`, which saves
readings of the Hohonu gauge at Bath and pairs passes with them, `rising`,
two good readings of it six minutes apart, `measured`, which sets samples
beside them, and `comparison` and `document`, the comparison the package
ships and what the site's figures draw from it, each read once for every
case that only reads it.
"""

from collections.abc import Mapping, Sequence
from common.matchup  import BATH, GOOD, Measuring, Paired, TERMS
from common.series   import saved, utc
from common.services import erddap_readings
from datetime        import timedelta
from polars          import DataFrame, concat
from pytest          import fixture

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.measures   import Measure, surfaced
from tidemark.analysis.matchup.pairing    import Pairing
from tidemark.analysis.pipeline.config    import Height, Level, PipelineConfig
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.series       import ErddapSeries, GaugeSeries
from tidemark.sources.storage.store       import Store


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
        series = ErddapSeries(station=BATH)
        saved(
            series,
            readings  = erddap_readings(levels, minutes, qartod_qc_rollup=list(flags)),
            variables = ("navd88_meters", "qartod_qc_rollup", "time")
        )

        return Pairing(
            passes = DataFrame(
                {
                    "cycle_number"       : [1] * len(passes),
                    "height_navd88_2010" : [height for _, height in passes],
                    "pass_number"        : list(range(len(passes))),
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
            near   = concat(
                [
                    samples.select(
                        surfaced(level, corrected=each, height=Height.SSH_KARIN_2)
                    )
                    for each in corrected
                ]
            ).lazy(),
            series = rising
        )

    return measure
