"""
Declares the comparison of SWOT with the gauges as steps of the analysis
graph, which `tidemark run` computes. The steps read each gauge's series
once beside the passes over it, both to pair each pass over a gauge the lab
keeps with the gauge's level at the pass's instant and to count the readings
each screen removes, and summarize each gauge's residuals over the passes
lying near their median beside the lab's rating of the gauge.
"""

from concurrent.futures import ThreadPoolExecutor
from operator           import attrgetter
from polars             import DataFrame, Float64, Int64, col, concat, corr
from statistics         import NormalDist

from tidemark.analysis.matchup.frames  import Matched, PairFrame, PairSchema, ResidualFrame, ResidualSchema, ScreenFrame
from tidemark.analysis.matchup.frames  import ScreenSchema
from tidemark.analysis.matchup.pairing import Pairing
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import checked
from tidemark.sources.gauges.frames    import KEY, StationFrame
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.gauges.series    import GaugeSeries
from tidemark.sources.storage.store    import Snapshot
from tidemark.sources.swot.frames      import PassHeightFrame


def pairings(
    config  : PipelineConfig,
    heights : PassHeightFrame,
    ratings : Ratings,
    series  : list[Snapshot[GaugeSeries]]
) -> Matched:
    """
    Pairs each pass over every gauge the lab keeps with the gauge's level
    at the pass's instant, and counts the readings each screen removes from
    each gauge's series over the days its passes span, reading each series
    once for both and four gauges at a time.

    The screens count every reading of a gauge the lab does not trust
    and, at every other gauge, each reading a QARTOD test failed and each
    other reading at the level the gauge reports when its sensor measures
    no distance.

    Args:
        config  : The settings naming the window between two readings.
        heights : The height each pass gives at each gauge.
        ratings : The lab's rating of each gauge.
        series  : The snapshot of each gauge's series.
    """
    # Polars releases the GIL while it reads and joins, so four gauges run at once.
    with ThreadPoolExecutor(max_workers=4) as threads:
        gauges = list(
            threads.map(
                attrgetter("pairs", "removed", "station"),
                Pairing.over(config, heights, ratings, series)
            )
        )

    return {
        "pairs"   : concat(
            [PairSchema.empty(), *(pairs for pairs, _, _ in gauges)],
            how = "diagonal_relaxed"
        )
        .select(PairSchema.columns())
        .sort(KEY, "time"),
        "screens" : DataFrame(
            [
                {"removed": count, "screen": screen, KEY: station}
                for _, removed, station in gauges
                for screen, count in removed.items()
            ],
            schema = ScreenSchema.empty().schema
        )
        .select(ScreenSchema.columns())
        .sort(KEY, "screen")
    }


@checked
def pairs(pairings: Matched) -> PairFrame:
    """
    Pairs each pass over every gauge the lab keeps with the gauge's level at
    the pass's instant, leaving out each gauge the lab does not trust.

    Args:
        pairings: The pairs and the screens one read of each series gives.
    """
    return pairings["pairs"]


@checked
def residuals(
    config   : PipelineConfig,
    pairs    : PairFrame,
    ratings  : Ratings,
    stations : StationFrame
) -> ResidualFrame:
    """
    Summarizes each gauge's residuals by the statistics the comparisons
    of SWOT with gauges report, each difference rounded to a tenth of a
    millimeter and the correlation to four places, over the passes the
    screen keeps, beside how many passes it keeps and how many it screens
    out, whether the gauge is an anchor, the tier the lab rates it in, and
    whether the uncertainty of an anchor's NAVD 88 offset exceeds the spread
    of its residuals, as the ±1.31 m USGS gives the gage datum at Camp Ellis
    does.

    The screen keeps each pass whose residual sits at most `max_deviations`
    standard deviations from the median of every residual at its gauge,
    each standard deviation the median absolute deviation of every residual
    there scaled by 1/Φ⁻¹(3/4), and screens out every pass further off. A
    pass exactly that far off is kept, and where most of a gauge's residuals
    share one value, only the passes at that value are.

    The statistics are the mean of the residuals as the bias and their
    standard deviation, as Fan and colleagues report a bias as the signed
    mean difference, the root-mean-square and the mean absolute differences
    Lichtman and colleagues report, the median and the median absolute
    deviation, which a few stray passes barely move, and the Pearson
    correlation of the pass heights with the paired levels.

    Args:
        config   : The settings naming how far off the screen keeps a pass.
        pairs    : Each pass paired with the gauge's level at its instant.
        ratings  : The lab's rating of each gauge.
        stations : Every gauge the catalog covers.
    """
    departure = (col("residual") - col("residual").median().over(KEY)).abs()
    kept      = col("kept")
    residual  = col("residual").filter(kept)

    return (
        pairs.with_columns(
            kept = departure
            <= config.max_deviations
            * departure.median().over(KEY)
            / NormalDist().inv_cdf(0.75)
        )
        .group_by(KEY)
        .agg(
            bias        = residual.mean(),
            correlation = corr(
                col("height_navd88_2010").filter(kept),
                col("level_navd88").filter(kept)
            ).fill_nan(None),
            deviation     = residual.std(),
            mad           = (residual - residual.median()).abs().median(),
            mean_absolute = residual.abs().mean(),
            median        = residual.median(),
            passes        = residual.len().cast(Int64),
            rmsd          = (
                residual.pow(2)
                        .mean()
                        .sqrt()
            ),
            screened = (
                kept.not_()
                    .sum()
                    .cast(Int64)
            )
        )
        .with_columns(col(Float64).round(4))
        .join(stations.select(KEY, "anchor", "navd88_offset_uncertainty_m"), on=KEY)
        .join(ratings.frame.select(KEY, "tier"), on=KEY)
        .with_columns(
            uncertain = col("anchor")
            & (col("navd88_offset_uncertainty_m").fill_null(0) > col("mad"))
        )
        .select(ResidualSchema.columns())
        .sort(KEY)
    )


@checked
def screens(pairings: Matched) -> ScreenFrame:
    """
    Counts the readings each screen removes from each gauge's series over
    the days its passes span, every reading of a gauge the lab does not
    trust and, at every other gauge, each reading a QARTOD test failed
    and each other reading at the level the gauge reports when its sensor
    measures no distance.

    Args:
        pairings: The pairs and the screens one read of each series gives.
    """
    return pairings["screens"]
