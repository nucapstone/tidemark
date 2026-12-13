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
from math     import pi
from operator import attrgetter
from polars   import DataFrame, Float64, Int64, col, concat, corr, lit, when

from tidemark.analysis.geodesy.geoid     import GeoidGrid
from tidemark.analysis.matchup.changes   import Change, Changes, resampled
from tidemark.analysis.matchup.frames    import Condition, DepartureFrame, DepartureSchema, HourlyFrame, HourlySchema
from tidemark.analysis.matchup.frames    import JumpFrame, JumpSchema, Matched, Measured, PairFrame, PairSchema
from tidemark.analysis.matchup.frames    import ResidualFrame, ResidualSchema, ScreenFrame, ScreenSchema, SpreadFrame
from tidemark.analysis.matchup.frames    import SpreadSchema, TraceFrame, TraceSchema
from tidemark.analysis.matchup.measures  import Measure, corrections, deviation, rms, screened, summarized
from tidemark.analysis.matchup.neighbors import Neighbor, Neighbors
from tidemark.analysis.matchup.pairing   import Pairing, gathered
from tidemark.analysis.matchup.shared    import Shared
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.pipeline.graph    import checked
from tidemark.analysis.pipeline.schemas  import Branch, Operation, Process, Split
from tidemark.analysis.tides.frames      import HeadFrame, READ
from tidemark.analysis.tides.pairs       import TidePairs
from tidemark.sources.gauges.frames      import KEY, Placement, StationFrame
from tidemark.sources.gauges.ratings     import Ratings
from tidemark.sources.gauges.series      import GaugeSeries, fetched
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.swot.frames        import GroundTrackFrame, PassHeightFrame
from tidemark.sources.swot.samples       import Samples


@Process(
    summary = (
        "Compares each SWOT pixel to the gauge level, per product. Each product ships "
        "one last correction in its files (the crossover correction in Level 2, the "
        "calibration in Level 3), and the step works out every pixel's height both "
        "with and without it, to show how much that correction changes the match."
    ),
    operations = (
        Operation(
            does     = "Skip the passes the residuals step set aside",
            runs     = (screened,),
            settings = ("max_deviations",)
        ),
        Split(
            branches = (
                Branch(
                    name       = "Level 2",
                    operations = (
                        Operation(
                            does = (
                                "Take each pixel's height above the mean sea surface, "
                                "with and without the crossover correction"
                            ),
                            runs     = (Measure.over, corrections),
                            settings = ("radius_m", "height")
                        ),
                    )
                ),
                Branch(
                    name       = "Level 3",
                    operations = (
                        Operation(
                            does = (
                                "Take each pixel's height above the mean sea surface, "
                                "with and without the calibration"
                            ),
                            runs     = (Measure.over, corrections),
                            settings = ("radius_m",)
                        ),
                    )
                )
            ),
            over = "by level"
        ),
        Operation(
            does = (
                "Subtract the gauge level, plus the pass's head where the gauge's head "
                "is set, dropping each pixel whose two readings sit further apart than "
                "the window or that sits closer to the coast than the set distance, "
                "then subtract the median difference of each product and correction at "
                "the gauge so only the scatter remains"
            ),
            runs     = (Pairing.leveled, PipelineConfig.seaward),
            settings = ("window_minutes", "heads", "min_coast_distance_m")
        ),
        Operation(
            does = (
                "Summarize that scatter as its MAD (median absolute deviation, the "
                "median distance of the values from their median) and how it changes "
                "with the water level"
            ),
            runs     = (summarized,),
            settings = ("min_samples", "min_passes")
        )
    )
)
def measurements(
    config   : PipelineConfig,
    heads    : HeadFrame,
    pairs    : PairFrame,
    ratings  : Ratings,
    samples  : Snapshot[Samples],
    series   : list[Snapshot[GaugeSeries]],
    stations : StationFrame
) -> Measured:
    """
    Pairs every sample within `radius_m` of each gauge the lab keeps with
    the gauge's level at the sample's instant, plus the head of the sample's
    pass where `heads` names one for the gauge, one gauge at a time, leaving
    out each pass the screen sets aside at that gauge, and measures how far
    each product's height above the mean sea surface departs from that level
    once the gauge's median comes out, at each gauge and across the gauges
    under each condition.

    The departures sit beside the spread of the gauge's residuals on the
    same level that the screen keeps, one height per pass, whether the gauge
    is an anchor, and the tier the lab rates it in. The spreads pool the
    samples whose band `GOOD` names into the bins `Condition.binned` names
    for each condition.

    Args:
        config: The settings naming the radius, the window, how far off the
                screen keeps a pass, and the fewest samples and passes a row
                rests on.
        heads: The head of each pass at each gauge `PipelineConfig.heads`
               names.
        pairs: Each pass paired with the gauge's level at its instant.
        ratings: The lab's rating of each gauge.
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
            "pass_number",
            level = "product"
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
                               pairs.filter(~screened(config))
                                    .group_by(KEY, level="product")
                                    .agg(
                                        residual_mad = deviation(
                                            col("residual")
                                        ).median()
                                    ),
                               how = "left",
                               on  = [KEY, "level"]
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


@Process(
    summary = (
        "Lines up the hourly level of each gauge the neighbors step lists with its "
        "neighbor's hourly level, over the days from the gauge's first pass to its "
        "last. This check compares no SWOT height. When a gauge disagrees with SWOT, "
        "this comparison shows whether the gauge's own level is off. It is a table "
        "with one row per hour at each gauge."
    ),
    operations = (
        Operation(
            runs     = (Neighbor.leveled, Pairing.screened),
            settings = ("window_minutes",)
        ),
    )
)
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
    held   = fetched(series)
    passes = pairs.partition_by(KEY, as_dict=True, include_key=False)

    levels = gathered(
        read = lambda entry: entry.leveled(
            passes         = passes[(entry.station,)],
            series         = held,
            window_minutes = config.window_minutes
        ),
        gauges = [
            entry
            for entry in neighbors.neighbors
            if (entry.station,)                 in passes
            and {entry.neighbor, entry.station} <= held.keys()
        ]
    )

    return HourlySchema.stacked(levels).sort(KEY, "time")


@Process(
    summary = (
        "Loads each low-cost gauge the comparison sets beside a nearby gauge, with "
        "the reason for the pairing and, where the gauge's published level stepped, "
        "the time of that step. Comparing a gauge's level with its neighbor's shows "
        "whether a gauge's disagreement with SWOT sits in the gauge rather than in "
        "SWOT."
    ),
    operations = (Operation(runs=(Neighbors.shipped,)),)
)
@cache(behavior="recompute")
def neighbors() -> Neighbors:
    """
    Reads each gauge the comparison sets beside a neighbor from the
    `neighbors.toml` the package ships, on every run.
    """
    return Neighbors.shipped()


@Process(
    summary = (
        "Stores the pairings step's matches as a table, one row per pass at each "
        "gauge, with the SWOT height, the gauge level at that moment, and the "
        "residual."
    )
)
@checked
def pairs(pairings: Matched) -> PairFrame:
    """
    Pairs each pass over every gauge the lab keeps with the gauge's level at
    the pass's instant, leaving out each gauge the lab does not trust.

    Args:
        pairings: The pairs and the screens one read of each series gives.
    """
    return pairings["pairs"]


@Process(
    summary = (
        "Lists each row of pairs beside every value used to compute its SWOT height, "
        "so one comparison can be followed step by step. It is a table with one row "
        "per pass at each gauge."
    ),
    operations = (
        Operation(
            does     = "Mark whether the residuals step removes the pass as an outlier",
            runs     = (screened,),
            settings = ("max_deviations",)
        ),
        Operation(
            does  = "Add every column of the pass's row in heights:",
            items = (
                (
                    "The height above the ellipsoid, each shift applied to it (frame "
                    "change, geoid, land motion), and the NAVD 88 height before and "
                    "after the land-motion shift"
                ),
                (
                    "The SWOT level it came from, the pixel count, the pixels' MAD, "
                    "and their mean distance from the gauge"
                ),
                (
                    "The analytic, SWOT, and bootstrap uncertainties, the median error "
                    "SWOT reports per pixel, "
                    "and the spread excess (how much the pixels scatter beyond that "
                    "reported error)"
                ),
                "The GNSS station used and its rate",
                "The gauge's distance to the side of the pass and its half swath"
            ),
            runs = ("traces",)
        ),
        Operation(
            does = "Add the direction the satellite flew, north or south",
            runs = ("traces",)
        )
    )
)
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
    keys = [KEY, "cycle_number", "pass_number", "product"]

    return (
        pairs.with_columns(screened=screened(config))
        .join(heights.drop("stream", "time"), on=keys)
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


@Process(
    summary    = "Measures how well SWOT agrees with each gauge.",
    operations = (
        Operation(
            does = (
                "Remove outlier passes, meaning any pass whose residual sits further "
                "from the gauge's median residual than the set number of standard "
                "deviations. The standard deviation is estimated from the MAD "
                "(median absolute deviation, the median distance of the residuals "
                "from their median), which a few bad passes barely move"
            ),
            runs     = (screened,),
            settings = ("max_deviations",)
        ),
        Operation(
            does = "Summarize the rest (bias, standard deviation, RMSD, correlation)",
            runs = (deviation, rms)
        ),
        Operation(
            does = (
                "Flag anchors whose NAVD 88 offset is less certain than the spread "
                "of their residuals, since that offset is too uncertain to test SWOT "
                "against"
            ),
            runs = ("residuals",)
        )
    )
)
@checked
def residuals(
    config   : PipelineConfig,
    heights  : PassHeightFrame,
    pairs    : PairFrame,
    ratings  : Ratings,
    stations : StationFrame
) -> ResidualFrame:
    """
    Summarizes each gauge's residuals on each product and stream apart
    by the statistics the comparisons of SWOT with gauges report, each
    difference rounded to a tenth of a millimeter and the correlation to
    four places, over the passes the screen keeps, beside how many passes
    it keeps and how many it screens out, whether the gauge is an anchor,
    the tier the lab rates it in, and whether the uncertainty of an anchor's
    NAVD 88 offset exceeds the spread of its residuals, as the ±1.31 m USGS
    gives the gage datum at Camp Ellis does.

    The screen keeps each pass `screened` leaves unmarked.

    An anchor's level uncertainty adds four terms in quadrature, as
    independent of each other, meaning the median over its passes of the
    uncertainty of its land shift, GEOID18's own `SIGMA`, the uncertainty
    of its NAVD 88 offset where the catalog states one, and the standard
    error of a median, √(π/2) times the standard deviation of the residuals
    over the square root of the passes, so an anchor whose datum states no
    uncertainty reads a lower bound. It leaves out what every anchor shares,
    the product's own level, the change of frame, the permanent tide, and
    the pole tide, and holds no covariance between anchors a pass crosses
    together.

    The statistics are the mean of the residuals as the bias and their
    standard deviation, as Fan and colleagues report a bias as the signed
    mean difference, the root-mean-square and the mean absolute differences
    Lichtman and colleagues report, the median and the median absolute
    deviation, which a few stray passes barely move, and the Pearson
    correlation of the pass heights with the paired levels.

    Args:
        config: The settings naming how far off the screen keeps a pass.
        heights: The height each pass gives at each gauge.
        pairs: Each pass paired with the gauge's level at its instant.
        ratings: The lab's rating of each gauge.
        stations: Every gauge the catalog covers.
    """
    keys     = [KEY, "cycle_number", "pass_number", "product"]
    read     = [KEY, "product", "stream"]
    kept     = col("kept")
    residual = col("residual").filter(kept)

    return (
        pairs.with_columns(kept=screened(config).not_())
        .join(heights.select(*keys, "land_shift_sigma"), how="left", on=keys)
        .group_by(read)
        .agg(
            bias        = residual.mean(),
            correlation = corr(
                col("height_navd88_2010").filter(kept),
                col("level_navd88").filter(kept)
            ).fill_nan(None),
            deviation     = residual.std(),
            land          = col("land_shift_sigma").filter(kept).median(),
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
        .join(stations.select(KEY, "anchor", "navd88_offset_uncertainty_m"), on=KEY)
        .with_columns(
            level_sigma = when(col("anchor")).then(
                (
                    col("land").pow(2)
                    + GeoidGrid.SIGMA ** 2
                    + col("navd88_offset_uncertainty_m").fill_null(0).pow(2)
                    + pi / 2 * col("deviation").pow(2) / col("passes")
                ).sqrt()
            )
        )
        .with_columns(
            col(Float64).exclude("navd88_offset_uncertainty_m").round(4)
        )
        .join(ratings.frame.select(KEY, "tier"), on=KEY)
        .with_columns(
            uncertain = col("anchor")
            & (col("navd88_offset_uncertainty_m").fill_null(0) > col("mad"))
        )
        .select(ResidualSchema.columns())
        .sort(read, nulls_last=True)
    )


@Process(
    summary = (
        "Stores how many gauge readings the pairings step dropped under each of its "
        "checks (qartod, no_distance, dropped), as a table with one row per gauge "
        "and check."
    )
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


@Process(
    summary = (
        "Measures how far single SWOT pixels scatter around each gauge's level, "
        "pooling the pixels from every kept pass at that gauge. It is a table with "
        "one row per gauge, product, correction, and quality flag."
    )
)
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


@Process(
    summary = (
        "Matches each SWOT height to the gauge's water level at the moment of the "
        "pass, plus the pass's head where the gauge's head is set, and reads the "
        "gauge from its fitted tide at that moment as well."
    ),
    operations = (
        Operation(
            does = (
                "Drop the gauge readings that fail any of these checks, and count "
                "the dropped readings for each check:"
            ),
            items = (
                "qartod: the reading failed a QARTOD quality test",
                (
                    "no_distance: the reading sits at the gauge's highest level on "
                    "more than one day, which marks a sensor that read no distance to "
                    "the water"
                ),
                "dropped: GMRI rated the whole gauge dropped"
            ),
            runs = (Pairing.removed,)
        ),
        Operation(
            does = (
                "At each gauge whose published level stepped, add to each reading "
                "before the step how far the gauge's hourly level moved against its "
                "neighbor's across it, leaving out the hours between the step and "
                "the last reading QARTOD fails"
            ),
            runs     = (Neighbors.offsets, Pairing.screened),
            settings = ("window_minutes",)
        ),
        Operation(
            does = (
                "Estimate the gauge level at the moment of the pass by drawing a "
                "straight line between the reading just before the pass and the "
                "reading just after it, then add the pass's head where the gauge's "
                "head is set. Skip the pass if those two readings sit further apart "
                "than the window"
            ),
            runs     = (Pairing.leveled,),
            settings = ("window_minutes", "heads")
        ),
        Operation(
            does = "Take the residual: the SWOT height minus the gauge level",
            runs = (Pairing.pairs,)
        ),
        Operation(
            does = (
                "Fit the error each pass shares across the gauges it crosses, from "
                "each cycle's earlier passes and the other gauges' readings of the "
                "same pass alone, and set its negative beside each residual"
            ),
            runs     = (Shared.read,),
            settings = ("shared_pass", "max_deviations")
        ),
        Operation(
            does = (
                "Fit the tide to each kept gauge's readings and read the gauge from "
                "that tide at every pass"
            ),
            runs     = (TidePairs.fitted,),
            settings = ("dry_beds",)
        ),
        Operation(
            does = (
                "At each anchor, hide stretches of readings of each length and "
                "measure how far the tide's reading misses across them"
            ),
            runs     = (TidePairs.fitted, TidePairs.joined),
            settings = ("gap_hours", "gap_trials", "seed")
        ),
        Operation(
            does = (
                "List each pass whose two readings sit further apart than the "
                "window, beside its height minus the tide's reading of the gauge"
            ),
            runs     = (TidePairs.outages,),
            settings = ("window_minutes",)
        )
    )
)
def pairings(
    config    : PipelineConfig,
    heads     : HeadFrame,
    heights   : PassHeightFrame,
    neighbors : Neighbors,
    ratings   : Ratings,
    series    : list[Snapshot[GaugeSeries]],
    stations  : StationFrame
) -> Matched:
    """
    Pairs each pass over every gauge the lab keeps with the gauge's level
    at the pass's instant, plus the pass's head where `heads` names one for
    the gauge, reads the gauge there from its own fitted tide as well, and
    counts the readings each screen removes from each gauge's series over
    the days its passes span, reading each series once for all three and
    several gauges at a time, except that the series of a gauge whose level
    stepped and its neighbor's are read once more to measure the step.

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
        neighbors: Each gauge set beside a neighbor, naming the instant each
                   stepped gauge's level shifted.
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
        gauges = Pairing.over(
            config,
            heads,
            heights,
            ratings,
            series,
            neighbors.offsets(heights, fetched(series), config.window_minutes)
        )
    )
    tides  = TidePairs.joined(fit for *_, fit in gauges)
    keys   = [KEY, "cycle_number", "pass_number", "product"]
    tidal  = [*READ, "tide_error"]
    paired = (
        PairSchema.stacked(pairs for pairs, *_ in gauges)
        .drop([*tidal, "shared"])
        .join(
            tides.read.select(*keys, *tidal),
            how = "left",
            on  = keys
        )
    )

    return {
        "constituents" : tides.constituents,
        "gaps"         : tides.gaps.frame,
        "outages"      : tides.outages(config.window_minutes),
        "pairs"        : paired
        .join(
            Shared.read(config, paired),
            how = "left",
            on  = [KEY, "cycle_number", "pass_number"]
        )
        .with_columns(col("shared").fill_null(0.0))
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


@Process(
    summary = (
        "Tests whether the SWOT-minus-gauge difference jumps at a known change, such "
        "as a SWOT reprocessing or a gauge sensor swap."
    ),
    operations = (
        Split(
            branches = (
                Branch(
                    name       = "Processing",
                    operations = (
                        Operation(
                            does = (
                                "Read each switch in how SWOT's passes were processed "
                                "from the pixels"
                            ),
                            runs = (Change.switched,)
                        ),
                    )
                ),
                Branch(
                    name       = "Sensor",
                    operations = (
                        Operation(
                            does = (
                                "Read each change to a gauge's sensor from "
                                "changes.toml"
                            ),
                            runs = (Changes.read,)
                        ),
                    )
                )
            ),
            over = "by kind of change"
        ),
        Operation(
            does = (
                "Compare the median difference after the change with the median "
                "before, over up to the set number of cycles on each side"
            ),
            runs     = (Change.jumps,),
            settings = ("jump_cycles", "min_passes")
        ),
        Operation(
            does =
                "Put a 95% confidence interval on the jump by resampling whole passes",
            runs     = (resampled,),
            settings = ("resamples", "seed")
        )
    )
)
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


@Process(
    summary = (
        "Pools the good-band pixels of every gauge once whole and then binned by "
        "each of these conditions in turn:"
    ),
    operations = (
        Operation(
            items = (
                "Distance from the satellite's path", "Distance to the coast",
                "Time to the nearest gauge reading", "Wave height",
                "Processing version"
            ),
            runs     = (Condition.binned, summarized),
            settings = ("min_samples", "min_passes")
        ),
    )
)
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
