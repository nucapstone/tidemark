"""
Declares the tables the tide fit computes as steps of the analysis
graph, which `tidemark run` computes and `tidemark compare` ships, each
split out of the one read of every gauge's series the `pairings` step in
`tidemark.analysis.matchup.steps` gives: each gauge's fitted constituents,
how far the tide's reading misses across gaps of each length at the anchors,
and each pass the window between two readings leaves unpaired beside the
tide's reading of the gauge. The `checks` step reads each NOAA station's
series once to set the fit against the constants NOAA publishes and against
them again over records as short as the low-cost gauges'. The `heads` step
reads the head of each pass at each gauge `PipelineConfig.heads` names, from
NOAA's predicted tides the `predictions` step snapshots, from the EC2015
tidal database the `ec2015` step snapshots, or from GoMOFS's water level the
`gomofs` step snapshots, for the `pairings` and `measurements` steps to add
to the gauge's level.
"""

from hamilton.function_modifiers import cache
from polars import col

from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.matchup.frames       import Matched
from tidemark.analysis.matchup.pairing      import gathered
from tidemark.analysis.pipeline.config      import HeadSource, PipelineConfig, Reference
from tidemark.analysis.pipeline.graph       import checked
from tidemark.analysis.pipeline.schemas     import Branch, Operation, Process, Split
from tidemark.analysis.tides.databases      import TidalDatabase
from tidemark.analysis.tides.fits           import Tide
from tidemark.analysis.tides.frames         import ConstituentFrame, GapFrame, HeadFrame, OutageFrame, ReferenceFrame
from tidemark.analysis.tides.frames         import ReferenceSchema, Referenced, ShortenedFrame, ShortenedSchema
from tidemark.analysis.tides.heads          import Heads, PASS_KEYS, Waters, fitted, predicted, synthesized
from tidemark.analysis.tides.references     import ReferenceCheck
from tidemark.sources.gauges.catalog        import Catalog
from tidemark.sources.gauges.frames         import KEY, Placement, StationFrame
from tidemark.sources.gauges.harmonics      import Harmonics
from tidemark.sources.gauges.nowcasts       import GomofsNowcasts
from tidemark.sources.gauges.predictions    import CoopsPredictions
from tidemark.sources.gauges.ratings        import Ratings
from tidemark.sources.gauges.series         import CoopsSeries, GaugeSeries
from tidemark.sources.storage.store         import Snapshot
from tidemark.sources.swot.frames           import PassHeightFrame
from tidemark.sources.swot.heights          import Gathered
from tidemark.sources.swot.samples          import Samples


@Process(
    summary = (
        "Stores the tidal constituents the pairings step's fit keeps at each gauge, "
        "as a table with one row per gauge and constituent."
    )
)
@checked
def constituents(pairings: Matched) -> ConstituentFrame:
    """
    Sets out the constituents the fit keeps at every gauge the lab keeps.

    Args:
        pairings: The pairs, the tides, and the screens one read of each
                  series gives.
    """
    return pairings["constituents"]


@Process(
    summary = (
        "Stores how far the tide's reading misses across gaps of each length at the "
        "anchors, from the stretches of readings the pairings step hides there."
    )
)
@checked
def gaps(pairings: Matched) -> GapFrame:
    """
    Measures how far the tide's reading misses across gaps of each length at
    the anchors.

    Args:
        pairings: The pairs, the tides, and the screens one read of each
                  series gives.
    """
    return pairings["gaps"]


@Process(
    summary = (
        "Stores each pass whose two gauge readings sit further apart than the window, "
        "beside the SWOT height minus the tide's reading of the gauge, as a table "
        "with one row per pass at each gauge."
    )
)
@checked
def outages(pairings: Matched) -> OutageFrame:
    """
    Reads the gauge from its tide at each pass whose readings on either side
    sit further apart than the window.

    Args:
        pairings: The pairs, the tides, and the screens one read of each
                  series gives.
    """
    return pairings["outages"]


@Process(
    summary = (
        "Reads the harmonic constants NOAA publishes for each NOAA station from "
        "constants.parquet on every run, skipping the cache, so a rebuilt table is "
        "always picked up."
    ),
    operations = (Operation(runs=(Harmonics.shipped,)),)
)
@cache(behavior="recompute")
def harmonics() -> Harmonics:
    """
    Reads the harmonic constants NOAA publishes for each NOAA station from
    the `constants.parquet` the package ships, on every run.
    """
    return Harmonics.shipped()


@Process(
    summary = (
        "Checks the tide fit at each NOAA station against the constants NOAA "
        "publishes for it, over the years NOAA's analysis spans and again over "
        "stretches as short as each low-cost gauge's record."
    ),
    operations = (
        Operation(
            does = (
                "Take each kept low-cost gauge's record length as the days its "
                "readings span between its first pass and its last"
            ),
            runs = ("checks",)
        ),
        Operation(
            does = (
                "Fit the tide at each NOAA station once for each calendar year NOAA's "
                "analysis spans, average the yearly fits as vectors, and compare each "
                "constituent with NOAA's"
            ),
            runs = (ReferenceCheck.references,)
        ),
        Operation(
            does = (
                "Fit the tide again over consecutive stretches as long as each record "
                "and measure how far those fits depart from NOAA's constants"
            ),
            runs = (ReferenceCheck.shortened,)
        )
    )
)
def checks(
    harmonics : Harmonics,
    heights   : PassHeightFrame,
    ratings   : Ratings,
    series    : list[Snapshot[GaugeSeries]],
    stations  : StationFrame
) -> Referenced:
    """
    Checks the tide fit at each NOAA station whose series `tidemark fetch
    gauges` kept against the constants NOAA publishes for it, over the
    calendar years NOAA's analysis spans, and over stretches of those years
    as long as the record each low-cost gauge's own fit reads, the days its
    series holds between its first pass and its last, both ends included,
    for each gauge the lab keeps, several stations at a time.

    Args:
        harmonics: The constants NOAA publishes for each NOAA station.
        heights: The height each pass gives at each gauge, whose first and
                 last instants bound the days each gauge's fit reads.
        ratings: The lab's rating of each gauge, whose dropped gauges are
                 fit no tide and so set no record length.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds, its latitude and whether it
                  is an anchor.
    """
    fetched = {
        snapshot.record.station: snapshot.record
        for snapshot in series
        if snapshot.paths
    }
    placed = Placement.placed(stations)
    spans  = heights.group_by(KEY).agg(
        first = col("time").min().dt.date(),
        last  = col("time").max().dt.date()
    )
    lengths = {
        station: days
        for station, first, last in spans.iter_rows()
        if station in fetched and not placed[station].anchor
        and station not in ratings.dropped
        and (extent := fetched[station].ranges.extent).first is not None
        and (days := (min(last, extent.last.date()) - max(
            first,
            extent.first.date()
        )).days + 1) > 0
    }
    checked = gathered(
        read   = lambda reference: (reference.references, reference.shortened(lengths)),
        gauges = [
            ReferenceCheck(
                constants = harmonics.constants.filter(col(KEY) == station),
                latitude  = placed[station].latitude,
                series    = record,
                years     = years
            )
            for station, record in fetched.items()
            if isinstance(record, CoopsSeries) and (years := harmonics.years(station))
        ]
    )

    return {
        "references" : ReferenceSchema.stacked(
            references for references, _ in checked
        ).sort(KEY, "constituent"),
        "shortened"  : ShortenedSchema.stacked(
            shortened for _, shortened in checked
        ).sort(KEY, "days", "gauge", "constituent")
    }


@Process(
    summary = (
        "Stores how far the fit at each NOAA station departs from the constants NOAA "
        "publishes, as a table with one row per station and constituent."
    )
)
@checked
def references(checks: Referenced) -> ReferenceFrame:
    """
    Sets the fit at each NOAA station against the constants NOAA publishes.

    Args:
        checks: The references and the shortened records one read of each
                NOAA station's series gives.
    """
    return checks["references"]


@Process(
    summary = (
        "Stores how far fits over records as short as the low-cost gauges' depart "
        "from NOAA's constants, as a table with one row per station, record length, "
        "gauge, and constituent."
    )
)
@checked
def shortened(checks: Referenced) -> ShortenedFrame:
    """
    Measures how far fits over records as short as the low-cost gauges'
    depart from the constants NOAA publishes.

    Args:
        checks: The references and the shortened records one read of each
                NOAA station's series gives.
    """
    return checks["shortened"]


@Process(
    summary = (
        "Reads how far the water each pass's pixels see stands above the water at "
        "the gauge at the pass's instant, at each gauge whose head is set, for the "
        "pairings and measurements steps to add to the gauge's level."
    ),
    operations = (
        Split(
            branches = (
                Branch(
                    name       = "NOAA",
                    operations = (
                        Operation(
                            does = (
                                "Take NOAA's predicted tide at the harmonic station "
                                "the head names less its predicted tide at the gauge, "
                                "both at the pass's instant"
                            ),
                            runs     = (Heads.noaa, CoopsPredictions.at),
                            settings = ("heads",)
                        ),
                    )
                ),
                Branch(
                    name       = "EC2015",
                    operations = (
                        Operation(
                            does = "Keep the samples each pass reduces to its height",
                            runs     = (Samples.taken,),
                            settings = ("radius_m", "min_samples")
                        ),
                        Operation(
                            does = (
                                "Fit the tide to the gauge's own readings over the "
                                "days the head names, carry each constituent to every "
                                "pixel by the ratio of EC2015's constants at the pixel "
                                "and at the gauge, and take the median tide over the "
                                "pass's pixels less the fitted tide at the gauge"
                            ),
                            runs     = (Heads.ec2015, fitted, synthesized),
                            settings = ("heads",)
                        )
                    )
                ),
                Branch(
                    name       = "FES",
                    operations = (
                        Operation(
                            does = (
                                "Keep the samples each pass reduces to its height, "
                                "moved onto the reference as the height moves them"
                            ),
                            runs = (
                                Samples.taken, FrameChange.to_nad83, GeoidGrid.to_navd88
                            ),
                            settings = ("radius_m", "min_samples", "reference")
                        ),
                        Operation(
                            does = (
                                "Fit the tide to the gauge's own readings over the "
                                "days its passes span, and reduce the FES2022 tide "
                                "over the pixels the pass's height keeps the way "
                                "the height reduces, less the fitted short-period "
                                "tide at the gauge about its mean"
                            ),
                            runs = (
                                Heads.fes, Heads.transferred, Waters.gauged,
                                Waters.watered, Waters.tide, Tide.solved,
                                Tide.tidal, Gathered.clipped,
                                Gathered.beside, Gathered.center
                            ),
                            settings = ("heads", "clip_deviations", "reduction")
                        )
                    )
                ),
                Branch(
                    name       = "GoMOFS",
                    operations = (
                        Operation(
                            does = (
                                "Keep the samples each pass reduces to its height, "
                                "moved onto the reference as the height moves them"
                            ),
                            runs = (
                                Samples.taken, FrameChange.to_nad83, GeoidGrid.to_navd88
                            ),
                            settings = ("radius_m", "min_samples", "reference")
                        ),
                        Operation(
                            does = (
                                "Refuse a gauge whose nearest wet cell of GoMOFS's "
                                "grid lies past the farthest distance allowed, "
                                "interpolate GoMOFS's hourly water level to the "
                                "pass's instant, and reduce it over the cells nearest "
                                "the pixels the pass's height keeps the way the "
                                "height reduces, less its value at the cell nearest "
                                "the gauge"
                            ),
                            runs = (
                                Heads.gomofs, Heads.transferred, Waters.refused,
                                Waters.gauged, Waters.watered, GomofsNowcasts.nearest,
                                GomofsNowcasts.levels, Gathered.clipped,
                                Gathered.beside, Gathered.center
                            ),
                            settings = (
                                "heads", "max_cell_distance_m",
                                "clip_deviations", "reduction"
                            )
                        )
                    )
                )
            ),
            over = "by source"
        ),
        Operation(
            does = "Stack the heads of every gauge whose head is set into one table",
            runs = (Heads.frame,)
        )
    )
)
@checked
def heads(
    config      : PipelineConfig,
    ec2015      : Snapshot[TidalDatabase],
    geoid       : Snapshot[GeoidGrid],
    gomofs      : list[Snapshot[GomofsNowcasts]],
    heights     : PassHeightFrame,
    predictions : list[Snapshot[CoopsPredictions]],
    samples     : Snapshot[Samples],
    series      : list[Snapshot[GaugeSeries]],
    stations    : StationFrame
) -> HeadFrame:
    """
    Reads the head of each pass at each gauge `PipelineConfig.heads` names,
    how far the water the pass's pixels see stands above the water at the
    gauge at the pass's instant, from the source each names, as `Heads` sets
    out. The pixels of a pass are the samples `Samples.taken` keeps for it,
    which its height reduces, in the order the `heights` step reads them,
    each moved onto the reference the settings name as that step moves it,
    so a head read from `FES` or `GOMOFS` clips the pixels its height clips.

    Args:
        config: The settings naming each gauge's head, the radius, the
                conditions, and the fewest samples the pixels are kept by,
                and the reference, the clip, and the reduction a head read
                from `FES` or `GOMOFS` reduces them through.
        ec2015: The snapshot of the EC2015 tidal database.
        geoid: The snapshot of the GEOID18 grid.
        gomofs: The snapshot of GoMOFS's water level around each gauge a
                head read from GoMOFS reads.
        heights: The height each pass gives at each gauge.
        predictions: The snapshot of the predicted tide at each harmonic
                     station a head read from NOAA reads.
        samples: The snapshot of the samples table.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds.

    Raises:
        FileNotFoundError: Where a head reads a predicted tide, the tidal
                           database, or GoMOFS's cells `tidemark fetch
                           tides` has not fetched.
        ValueError: Where a head read from NOAA names a gauge NOAA does
                    not operate, one read from EC2015 fits days a pass
                    falls inside, one read from FES names a gauge whose
                    readings are too short to fit, or one read from
                    GoMOFS names a gauge farther from GoMOFS's water than
                    `max_cell_distance_m`.
    """
    headed = config.headed(HeadSource.EC2015, HeadSource.FES, HeadSource.GOMOFS)
    pixels = samples.record.taken(
        config,
        stations.filter(col(KEY).is_in(headed)),
        samples.paths
    ).sort(KEY, *PASS_KEYS, "time", "latitude", "longitude")

    if headed and config.reference is Reference.NAVD88:
        pixels = geoid.record.to_navd88(
            FrameChange().to_nad83(
                pixels.collect(engine="streaming").with_columns(
                    height_itrf2014 = "height_ellipsoid"
                )
            )
        ).lazy()

    return Heads(
        config      = config,
        database    = ec2015.record,
        nowcasts    = {each.record.station: each.record for each in gomofs},
        passes      = heights.select(KEY, *PASS_KEYS, "time"),
        pixels      = pixels,
        predictions = {each.record.station: each.record for each in predictions},
        series      = {each.record.station: each.record for each in series},
        stations    = stations
    ).frame


@Process(
    fetched = ("tidemark fetch tides",),
    summary = (
        "Records a checksum of the EC2015 tidal database, so the heads step reruns "
        "when it changes."
    ),
    operations = (
        Operation(
            runs     = (TidalDatabase.over, Snapshot.of),
            settings = ("reach_m", "unsmoothed_reach_m")
        ),
    )
)
@cache(behavior="recompute")
def ec2015(catalog: Catalog, config: PipelineConfig) -> Snapshot[TidalDatabase]:
    """
    Takes a snapshot of the EC2015 tidal database `tidemark fetch tides`
    cuts into `data/gauges/ec2015/` around every gauge's reach, on every
    run.

    Args:
        catalog: The station catalog the package ships.
        config: The settings naming the reach of each grid.
    """
    return Snapshot.of(TidalDatabase.over(catalog, config))


@Process(
    fetched = ("tidemark fetch tides",),
    summary = (
        "Records a checksum of GoMOFS's water level around each gauge a head reads "
        "it at and each gauge the sweep scores, so the heads and sweep steps rerun "
        "when new hours arrive."
    ),
    operations = (
        Operation(
            runs     = (GomofsNowcasts.over, Snapshot.of),
            settings = (
                "heads", "reach_m", "scored_anchors",
                "spread_gauges", "unsmoothed_reach_m"
            )
        ),
    )
)
@cache(behavior="recompute")
def gomofs(
    config   : PipelineConfig,
    stations : StationFrame
) -> list[Snapshot[GomofsNowcasts]]:
    """
    Takes a snapshot of GoMOFS's water level `tidemark fetch tides` keeps
    under `data/gauges/gomofs/` around each gauge `PipelineConfig.nowcasted`
    names, on every run.

    Args:
        config: The settings naming each gauge's head, the gauges a sweep
                scores, and the reach of each grid.
        stations: Every gauge the catalog holds.
    """
    return [
        Snapshot.of(GomofsNowcasts.over(config, station, stations))
        for station in config.nowcasted
    ]


@Process(
    fetched = ("tidemark fetch tides",),
    summary = (
        "Records a checksum of NOAA's predicted tide at each harmonic station a "
        "head reads, so the heads step reruns when new predictions arrive."
    ),
    operations = (Operation(runs=(predicted, Snapshot.of), settings=("heads",)),)
)
@cache(behavior="recompute")
def predictions(
    config   : PipelineConfig,
    stations : StationFrame
) -> list[Snapshot[CoopsPredictions]]:
    """
    Takes a snapshot of the predicted tide `tidemark fetch tides` keeps
    under `data/gauges/predictions/` for each harmonic station a head read
    from NOAA reads, the one it names and the gauge's own, on every run.

    Args:
        config: The settings naming each gauge's head.
        stations: Every gauge the catalog holds.
    """
    return [
        Snapshot.of(CoopsPredictions(station=station))
        for station in predicted(config, stations)
    ]
