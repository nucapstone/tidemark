"""
Declares the comparison of SWOT with the gauges as steps of the analysis
graph, which `tidemark run` computes and `tidemark compare` and `tidemark
measure` ship. The steps read each gauge's series once beside the passes
over it, both to pair each pass over a gauge the lab keeps with the gauge's
level at the pass's instant and to count the readings each screen removes,
summarize each gauge's residuals over the passes lying near their median
beside the lab's rating of the gauge, and trace each pair through every
step its height took to NAVD 88, and set the hourly level of each gauge
`neighbors.toml` names beside its neighbor's. They also pair every sample
near a gauge with the gauge's level and measure how far each product
departs from it, at each gauge and across the gauges under each condition,
each reading the one screen `tidemark.analysis.matchup.measures.screened`
declares.
"""

from hamilton.function_modifiers import cache
from operator import attrgetter
from polars   import DataFrame, Float64, Int64, col, concat, corr, lit

from tidemark.analysis.matchup.changes   import Changes
from tidemark.analysis.matchup.frames    import Condition, DepartureFrame, DepartureSchema, HourlyFrame, HourlySchema
from tidemark.analysis.matchup.frames    import JumpFrame, JumpSchema, Matched, Measured, PairFrame, PairSchema
from tidemark.analysis.matchup.frames    import ResidualFrame, ResidualSchema, ScreenFrame, ScreenSchema, SpreadFrame
from tidemark.analysis.matchup.frames    import SpreadSchema, TraceFrame, TraceSchema
from tidemark.analysis.matchup.measures  import Measure, deviation, rms, screened, summarized
from tidemark.analysis.matchup.neighbors import Neighbors
from tidemark.analysis.matchup.pairing   import Pairing, gathered
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.pipeline.graph    import checked
from tidemark.analysis.tides.frames      import HeadFrame, READ
from tidemark.analysis.tides.pairs       import TidePairs
from tidemark.sources.gauges.frames      import KEY, Placement, StationFrame
from tidemark.sources.gauges.ratings     import Ratings
from tidemark.sources.gauges.series      import GaugeSeries
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.swot.frames        import GroundTrackFrame, PassHeightFrame
from tidemark.sources.swot.samples       import Samples


def measurements(
    config    : PipelineConfig,
    heads     : HeadFrame,
    pairs     : PairFrame,
    ratings   : Ratings,
    residuals : ResidualFrame,
    samples   : Snapshot[Samples],
    series    : list[Snapshot[GaugeSeries]],
    stations  : StationFrame
) -> Measured:
    """
    Pairs every sample within `radius_m` of each gauge the lab keeps with
    the gauge's level at the sample's instant, plus the head of the sample's
    pass where `heads` names one for the gauge, one gauge at a time, leaving
    out each pass the screen sets aside at that gauge, and measures how far
    each product's height above the mean sea surface departs from that level
    once the gauge's median comes out, at each gauge and across the gauges
    under each condition.

    The departures sit beside the spread of the gauge's residuals, one
    height per pass, whether the gauge is an anchor, and the tier the lab
    rates it in. The spreads pool the samples whose band `GOOD` names into
    the bins `Condition.binned` names for each condition.

    Args:
        config: The settings naming the radius, the window, how far off the
                screen keeps a pass, and the fewest samples and passes a row
                rests on.
        heads: The head of each pass at each gauge `PipelineConfig.heads`
               names.
        pairs: Each pass paired with the gauge's level at its instant.
        ratings: The lab's rating of each gauge.
        residuals: Each gauge's summary of its residuals.
        samples: The snapshot of the samples table.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds.
    """
    with Measure.over(
        config   = config,
        heads    = heads,
        ratings  = ratings,
        samples  = samples,
        screened = pairs.filter(screened(config)).select(
            KEY,
            "cycle_number",
            "pass_number"
        ),
        series   = series,
        stations = stations
    ) as measures:
        gauges = list(filter(None, map(attrgetter("summaries"), measures)))

    pooled = concat(
        [spread for _, spread in gauges] or [DataFrame()],
        how = "vertical_relaxed"
    )

    return {
        "departures": (
            DepartureSchema.stacked(departed for departed, _ in gauges)
                           .drop("anchor", "residual_mad", "tier")
                           .join(
                               residuals.select(KEY, residual_mad="mad"),
                               how = "left",
                               on  = KEY
                           )
                           .join(stations.select(KEY, "anchor"), on=KEY)
                           .join(ratings.frame.select(KEY, "tier"), on=KEY)
                           .select(DepartureSchema.columns())
                           .sort(KEY, "level", "file", "corrected", "band")
        ),
        "spreads" : SpreadSchema.stacked(
            summarized(
                config = config,
                frame  = (
                    pooled.lazy()
                          .with_columns(bin=condition.binned)
                          .drop_nulls("bin")
                ),
                gauges = col(KEY).n_unique(),
                keys   = ["level", "file", "corrected", "bin"]
            ).with_columns(condition=lit(condition))
            for condition in Condition
            if gauges
        )
        .sort("level", "file", "corrected", "condition", "bin"),
        "jumps"   : DataFrame(
            Changes.read(pooled).jumps(config, pooled) if gauges else [],
            schema = JumpSchema.empty().schema
        )
        .sort("start", "change", "level", KEY, "file", "corrected", nulls_last=False)
    }


@checked
def hourly(
    config    : PipelineConfig,
    neighbors : Neighbors,
    pairs     : PairFrame,
    series    : list[Snapshot[GaugeSeries]]
) -> HourlyFrame:
    """
    Sets the hourly level of each gauge `neighbors` names beside its
    neighbor's, over the days the gauge's passes span and the hours both
    series hold, each level the mean of the hour's readings the screens
    keep, leaving out a gauge with no pass or either series unfetched.

    Args:
        config: The settings naming the window between two readings.
        neighbors: Each gauge set beside a neighbor.
        pairs: Each pass paired with the gauge's level at its instant.
        series: The snapshot of each gauge's series.
    """
    fetched = {
        snapshot.record.station: snapshot.record
        for snapshot in series
        if snapshot.paths
    }
    passes = pairs.partition_by(KEY, as_dict=True, include_key=False)

    levels = gathered(
        read = lambda entry: entry.leveled(
            passes         = passes[(entry.station,)],
            series         = fetched,
            window_minutes = config.window_minutes
        ),
        gauges = [
            entry
            for entry in neighbors.neighbors
            if (entry.station,)                 in passes
            and {entry.neighbor, entry.station} <= fetched.keys()
        ]
    )

    return HourlySchema.stacked(levels).sort(KEY, "time")


@cache(behavior="recompute")
def neighbors() -> Neighbors:
    """
    Reads each gauge the comparison sets beside a neighbor from the
    `neighbors.toml` the package ships, on every run.
    """
    return Neighbors.shipped()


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
    config        : PipelineConfig,
    ground_tracks : GroundTrackFrame,
    heights       : PassHeightFrame,
    pairs         : PairFrame
) -> TraceFrame:
    """
    Sets each pair beside every column the heights table gives the pass
    at that gauge, whether the screen sets the pass aside there, and the
    direction the satellite flew, north wherever the median cosine of the
    pass's `velocity_heading`, in degrees clockwise from true north, is
    positive.

    Args:
        config: The settings naming how far off the screen keeps a pass.
        ground_tracks: The ground track of every pass near a gauge.
        heights: The height each pass gives at each gauge.
        pairs: Each pass paired with the gauge's level at its instant.
    """
    keys = [KEY, "cycle_number", "pass_number"]

    return (
        pairs.with_columns(screened=screened(config))
        .join(heights.drop("time"), on=keys)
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

    The screen keeps each pass `screened` leaves unmarked.

    The statistics are the mean of the residuals as the bias and their
    standard deviation, as Fan and colleagues report a bias as the signed
    mean difference, the root-mean-square and the mean absolute differences
    Lichtman and colleagues report, the median and the median absolute
    deviation, which a few stray passes barely move, and the Pearson
    correlation of the pass heights with the paired levels.

    Args:
        config: The settings naming how far off the screen keeps a pass.
        pairs: Each pass paired with the gauge's level at its instant.
        ratings: The lab's rating of each gauge.
        stations: Every gauge the catalog covers.
    """
    kept     = col("kept")
    residual = col("residual").filter(kept)

    return (
        pairs.with_columns(kept=screened(config).not_())
        .group_by(KEY)
        .agg(
            bias        = residual.mean(),
            correlation = corr(
                col("height_navd88_2010").filter(kept),
                col("level_navd88").filter(kept)
            ).fill_nan(None),
            deviation     = residual.std(),
            mad           = deviation(residual).median(),
            mean_absolute = residual.abs().mean(),
            median        = residual.median(),
            passes        = residual.len().cast(Int64),
            rmsd          = rms(residual),
            screened      = (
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
    config   : PipelineConfig,
    heads    : HeadFrame,
    heights  : PassHeightFrame,
    ratings  : Ratings,
    series   : list[Snapshot[GaugeSeries]],
    stations : StationFrame
) -> Matched:
    """
    Pairs each pass over every gauge the lab keeps with the gauge's level
    at the pass's instant, plus the pass's head where `heads` names one for
    the gauge, reads the gauge there from its own fitted tide as well, and
    counts the readings each screen removes from each gauge's series over
    the days its passes span, reading each series once for all three and
    several gauges at a time.

    The screens count every reading of a gauge the lab does not trust and,
    at every other gauge, each reading a QARTOD test failed and each other
    reading at the level the gauge reports when its sensor measures no
    distance. `TidePairs.fitted` reads the gauge from its tide and sets the
    error the anchors measure on each reading.

    Args:
        config: The settings naming the window between two readings, the
                gauges reading a dry bed, and the stretches hidden at each
                anchor and the seed they are drawn from.
        heads: The head of each pass at each gauge `PipelineConfig.heads`
               names.
        heights: The height each pass gives at each gauge.
        ratings: The lab's rating of each gauge.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds, its latitude and whether it
                  is an anchor.
    """
    placed = Placement.placed(stations)
    gauges = gathered(
        read = lambda pairing: (
            pairing.pairs, pairing.removed, pairing.station,
            TidePairs.fitted(config, pairing, placed)
        ),
        gauges = Pairing.over(config, heads, heights, ratings, series)
    )
    tides = TidePairs.joined(fit for *_, fit in gauges)
    keys  = [KEY, "cycle_number", "pass_number"]
    tidal = [*READ, "tide_error"]

    return {
        "constituents" : tides.constituents,
        "gaps"         : tides.gaps.frame,
        "outages"      : tides.outages(config.window_minutes),
        "pairs"        : PairSchema.stacked(pairs for pairs, *_ in gauges)
        .drop(tidal)
        .join(
            tides.read.select(*keys, *tidal),
            how = "left",
            on  = keys
        )
        .select(PairSchema.columns())
        .sort(KEY, "time"),
        "screens"      : DataFrame(
            [
                {"removed": count, "screen": screen, KEY: station}
                for _, removed, station, _ in gauges
                for screen, count in removed.items()
            ],
            schema = ScreenSchema.empty().schema
        )
        .select(ScreenSchema.columns())
        .sort(KEY, "screen")
    }


@checked
def jumps(measurements: Measured) -> JumpFrame:
    """
    Measures how far each product's samples move across each known change,
    each switch in how SWOT's passes were processed and each change to a
    gauge's sensor, for each correction.

    Args:
        measurements: The departures, the spreads, and the jumps one read of
                      each gauge's samples gives.
    """
    return measurements["jumps"]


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
