"""
Declares the comparison of SWOT with the gauges as steps of the analysis
graph, which `tidemark run` computes and `tidemark compare` and `tidemark
measure` ship. The steps read each gauge's series once beside the passes
over it, both to pair each pass over a gauge the lab keeps with the gauge's
level at the pass's instant and to count the readings each screen removes,
summarize each gauge's residuals beside the lab's rating of it, and trace
each pair through every step its height took to NAVD 88. They also pair
every sample near a gauge with the gauge's level and measure how far each
product departs from it, at each gauge and across the gauges under each
condition.
"""

from operator import attrgetter
from polars   import DataFrame, Int64, col, concat, lit

from tidemark.analysis.matchup.frames   import Condition, DepartureFrame, DepartureSchema, Matched, Measured, PairFrame
from tidemark.analysis.matchup.frames   import PairSchema, ResidualFrame, ResidualSchema, ScreenFrame, ScreenSchema
from tidemark.analysis.matchup.frames   import SpreadFrame, SpreadSchema, TraceFrame, TraceSchema
from tidemark.analysis.matchup.measures import Measure, deviation, summarized
from tidemark.analysis.matchup.pairing  import Pairing, gathered
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.analysis.pipeline.graph   import checked
from tidemark.sources.gauges.frames     import KEY, StationFrame
from tidemark.sources.gauges.ratings    import Ratings
from tidemark.sources.gauges.series     import GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import GroundTrackFrame, PassHeightFrame
from tidemark.sources.swot.samples      import Samples


def measurements(
    config    : PipelineConfig,
    ratings   : Ratings,
    residuals : ResidualFrame,
    samples   : Snapshot[Samples],
    series    : list[Snapshot[GaugeSeries]],
    stations  : StationFrame
) -> Measured:
    """
    Pairs every sample within `radius_m` of each gauge the lab keeps with
    the gauge's level at the sample's instant, four gauges at a time,
    and measures how far each product's height above the mean sea surface
    departs from that level once the gauge's median comes out, at each gauge
    and across the gauges under each condition.

    The departures sit beside the spread of the gauge's residuals, one
    height per pass, whether the gauge is an anchor, and the tier the lab
    rates it in. The spreads pool the samples whose band `GOOD` names into
    the bins `Condition.binned` names for each condition.

    Args:
        config    : The settings naming the radius, the window, and the
                    fewest samples and passes a row rests on.
        ratings   : The lab's rating of each gauge.
        residuals : Each gauge's summary of its residuals.
        samples   : The snapshot of the samples table.
        series    : The snapshot of each gauge's series.
        stations  : Every gauge the catalog holds.
    """
    gauges = list(
        filter(
            None,
            gathered(
                read   = attrgetter("summaries"),
                gauges = Measure.over(config, ratings, samples, series, stations)
            )
        )
    )

    pooled = concat(
        [spread for _, spread in gauges] or [DataFrame()],
        how = "vertical_relaxed"
    )

    return {
        "departures" : concat(
            [DepartureSchema.empty(), *(departed for departed, _ in gauges)],
            how = "diagonal_relaxed"
        )
        .drop("anchor", "residual_mad", "tier")
        .join(residuals.select(KEY, residual_mad="mad"), how="left", on=KEY)
        .join(stations.select(KEY, "anchor"), on=KEY)
        .join(ratings.frame.select(KEY, "tier"), on=KEY)
        .select(DepartureSchema.columns())
        .sort(KEY, "level", "file", "corrected", "band"),
        "spreads"    : concat(
            [
                SpreadSchema.empty(),
                *(
                    summarized(
                        config = config,
                        frame  = pooled.with_columns(bin=condition.binned).drop_nulls(
                            "bin"
                        ),
                        gauges = col(KEY).n_unique(),
                        keys   = ["level", "file", "corrected", "bin"]
                    ).with_columns(condition=lit(condition))
                    for condition in Condition
                    if gauges
                )
            ],
            how = "diagonal_relaxed"
        )
        .select(SpreadSchema.columns())
        .sort("level", "file", "corrected", "condition", "bin")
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
def traces(
    ground_tracks : GroundTrackFrame,
    heights       : PassHeightFrame,
    pairs         : PairFrame
) -> TraceFrame:
    """
    Sets each pair beside every column the heights table gives the pass
    at that gauge and the direction the satellite flew, north wherever the
    median cosine of the pass's `velocity_heading`, in degrees clockwise
    from true north, is positive.

    Args:
        ground_tracks : The ground track of every pass near a gauge.
        heights       : The height each pass gives at each gauge.
        pairs         : Each pass paired with the gauge's level at its
                        instant.
    """
    keys = [KEY, "cycle_number", "pass_number"]

    return (
        pairs.join(heights.drop("time"), on=keys)
        .join(
            ground_tracks.group_by("pass_number").agg(
                northbound = (
                    col("velocity_heading")
                    .radians()
                    .cos()
                    .median()
                ) > 0
            ),
            on = "pass_number"
        )
        .select(TraceSchema.columns())
        .sort(keys)
    )


@checked
def residuals(
    pairs    : PairFrame,
    ratings  : Ratings,
    stations : StationFrame
) -> ResidualFrame:
    """
    Summarizes each gauge's residuals by their median and their median
    absolute deviation, each rounded to a tenth of a millimeter, and the
    passes behind them, beside whether the gauge is an anchor, the tier
    the lab rates it in, and whether the uncertainty of an anchor's NAVD 88
    offset exceeds the spread of its residuals, as the ±1.31 m USGS gives
    the gage datum at Camp Ellis does.

    Args:
        pairs    : Each pass paired with the gauge's level at its instant.
        ratings  : The lab's rating of each gauge.
        stations : Every gauge the catalog covers.
    """
    residual = col("residual")

    return (
        pairs.group_by(KEY)
        .agg(
            mad    = deviation(residual).median(),
            median = residual.median(),
            passes = residual.len().cast(Int64)
        )
        .with_columns(col("mad", "median").round(4))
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


@checked
def departures(measurements: Measured) -> DepartureFrame:
    """
    Measures how far each product's samples depart from each gauge the lab
    keeps, for each correction and quality band.

    Args:
        measurements: The departures and the spreads one read of each
                      gauge's samples gives.
    """
    return measurements["departures"]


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
    gauges = gathered(
        read   = attrgetter("pairs", "removed", "station"),
        gauges = Pairing.over(config, heights, ratings, series)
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
def spreads(measurements: Measured) -> SpreadFrame:
    """
    Measures how far the samples of every gauge the lab keeps depart
    from their gauge's median under each condition, for each product and
    correction.

    Args:
        measurements: The departures and the spreads one read of each
                      gauge's samples gives.
    """
    return measurements["spreads"]
