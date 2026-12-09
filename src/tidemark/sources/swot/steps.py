"""
Declares the pass schedule and the heights at each gauge as steps of the
analysis graph, which `tidemark run` computes over the passes `tidemark
fetch swot` kept. The steps take a `Snapshot` of each directory under
`data/` they read, read the nadir track of every pass, find where each
gauge sits across every pass that runs near it, count the passes whose swath
covers each gauge, list every look due at each gauge, bring the samples
table up to date with the parts each fetch kept, compare each sample's
distance to the coast with the one the Level 2 file gives it, reduce each
pass at each gauge to one height, and report what the selection behind those
heights keeps.
"""

from hamilton.function_modifiers import cache
from polars import DataFrame, Float64, Int64, coalesce, col, int_ranges, lit

from tidemark.analysis.geodesy.coast        import Coastline
from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.motion       import MidasTable
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import PipelineConfig, Reference
from tidemark.analysis.pipeline.graph       import checked
from tidemark.analysis.pipeline.schemas     import Branch, Operation, Process, Split
from tidemark.site.identity.logs            import pool
from tidemark.sources.gauges.catalog        import Catalog
from tidemark.sources.gauges.frames         import Instant, KEY, StationFrame
from tidemark.sources.storage.store         import Snapshot
from tidemark.sources.swot.frames           import CoastFrame, CoastSchema, CountFrame, CountSchema, CrossingFrame
from tidemark.sources.swot.frames           import CrossingSchema, CycleFrame, CycleSchema, DistanceFrame
from tidemark.sources.swot.frames           import DistanceSchema, GroundTrackFrame, GroundTrackSchema, Half, LookFrame
from tidemark.sources.swot.frames           import LookSchema, PassHeightFrame, PassHeightSchema, PassSchema
from tidemark.sources.swot.frames           import SampleSchema, SelectionFrame, SelectionSchema, TrackFrame
from tidemark.sources.swot.heights          import Gathered
from tidemark.sources.swot.samples          import Samples
from tidemark.sources.swot.schemas          import Parts, Reach, Subset


@Process(
    summary = (
        "Uses tracks and the gauge list to find how far each gauge sits to the side "
        "of each pass's nadir track and when the satellite flew by. It is a table "
        "with one row per pass at each gauge."
    ),
    operations = (
        Operation(
            does = (
                "Keep each pass whose lines reach past the gauge on both sides and "
                "whose nadir track runs no farther from it than the outer edge of a "
                "half swath"
            ),
            runs = (Position.track_offsets,)
        ),
        Operation(
            does = (
                "Label the half swath (left or right) that holds the gauge. SWOT "
                "measures two strips, one on each side of the nadir track, each "
                "running from 10 to 60 km out. Left and right are judged facing the "
                "way the satellite flies, and a gauge inside 10 km gets none, since "
                "it sits in the gap between the strips"
            ),
            runs = (Half.of,)
        )
    )
)
@checked
def crossings(stations: StationFrame, tracks: TrackFrame) -> CrossingFrame:
    """
    Finds, for every pass and every gauge, how far the gauge sits from
    the pass's nadir track, which half swath holds it, and when the swath
    crossed it, keeping each pass whose nadir track runs within 60 km of the
    gauge, the outer edge of either half swath.

    Each gauge is measured from every line of the pass on the sphere `Reach`
    measures a reach on, through `Position.track_offsets`, which splits the
    angle from the line's nadir point to the gauge into a part along the
    satellite's heading and a part across it, positive to the right as JPL
    D-56407 counts a cross-track distance. The line nearest the gauge along
    the track is the line of the swath crossing it, and a pass whose lines
    stop short of the gauge on either side is left out. A pass whose track
    runs within 10 km of the gauge is kept with no half swath, since the
    gauge then sits in the gap the two swaths leave beneath the satellite.

    Args:
        stations: Every gauge the catalog holds.
        tracks: The nadir track of every pass the fetch kept.
    """
    along, across = Position(
        col("latitude_nadir"),
        col("longitude_nadir")
    ).track_offsets(
        col("velocity_heading").radians(),
        Position(col("latitude"), col("longitude"))
    )

    return (
        tracks.lazy()
        .join(stations.lazy().select(KEY, "latitude", "longitude"), how="cross")
        .with_columns(
            along                = along,
            cross_track_distance = Reach.RADIUS * across
        )
        .group_by("cycle_number", "pass_number", KEY)
        .having((col("along").min() < 0) & (col("along").max() > 0))
        .agg(col("cross_track_distance", "time").get(col("along").abs().arg_min()))
        .filter(col("cross_track_distance").abs() <= Half.OUTER)
        .with_columns(half_swath=Half.of("cross_track_distance"))
        .select(CrossingSchema.columns())
        .sort(KEY, "time")
        .collect()
    )


@Process(
    summary = (
        "Dates the start of each 21-day orbit cycle from the start times of the "
        "downloaded passes in tracks. It is a table with one row per cycle, holding "
        "the cycle number and its start time."
    ),
    operations = (
        Operation(
            does = "Take the start time of each downloaded pass on the 21-day orbit",
            runs = (PassSchema.nominal,)
        ),
        Operation(
            does = (
                "Measure the repeat period as the median time between two cycles of "
                "the same pass number (the ID of a ground path that repeats every "
                "cycle)"
            ),
            runs = ("cycles",)
        ),
        Operation(
            does = (
                "Date the first cycle as the median of the first-cycle start times "
                "implied by each pass, then step forward one repeat period at a "
                "time, so a cycle with no downloaded pass still gets a date"
            ),
            runs = (PassSchema.opening,)
        )
    )
)
@checked
def cycles(tracks: TrackFrame) -> CycleFrame:
    """
    Dates the start of every cycle of the 21-day orbit, from the first the
    fetch kept a pass from to the last, from the instant each pass it kept
    began.

    The instant a pass began places the start of its cycle through
    `PassSchema.opening`, given the repeat period, which is the median time
    between two cycles of one pass number. The start of the first cycle is
    the median of where every pass places it, which holds where a granule
    begins some minutes after its pass did, and each later cycle starts one
    repeat period after the one before, so a cycle the fetch kept no pass
    from is dated as well.

    Args:
        tracks: The nadir track of every pass the fetch kept.

    Raises:
        ValueError: Where the fetch kept passes of the 21-day orbit but
                    no pass number in two cycles, which leaves the repeat
                    period unmeasured.
    """
    passes = tracks.filter(PassSchema.nominal()).group_by(
        "cycle_number",
        "pass_number"
    ).agg(began=col("time_coverage_start").dt.epoch("us").first())
    repeat = (col("began").diff() / col("cycle_number").diff()).over(
        "pass_number",
        order_by = "cycle_number"
    ).median()
    first = (
        PassSchema.opening(col("began"), col("repeat"))
        - (col("cycle_number") - 1) * col("repeat")
    ).median()

    dated = (
        passes.with_columns(repeat=repeat)
        .select(
            cycle_number = int_ranges(
                col("cycle_number").min(),
                col("cycle_number").max() + 1
            ),
            first  = first,
            repeat = col("repeat").first()
        )
        .explode("cycle_number", empty_as_null=False)
        .drop_nulls("cycle_number")
        .with_columns(
            start = (
                (col("first") + (col("cycle_number") - 1) * col("repeat"))
                .cast(Int64)
                .cast(Instant)
            )
        )
        .select(CycleSchema.columns())
    )

    if dated["start"].has_nulls():
        raise ValueError(
            "The fetch kept no pass number in two cycles of the 21-day orbit, so no "
            "repeat period dates the cycles"
        )

    return dated


@Process(
    summary = (
        "Takes the median over cycles of how far each gauge sits to the side of each "
        "pass, since a pass repeats its path to within about a kilometer each cycle. "
        "It is a table with one row per gauge and pass number, which the "
        "ground_tracks step and the site's pass schedule read."
    ),
    operations = (Operation(runs=(PassSchema.nominal, Half.of)),)
)
@checked
def distances(crossings: CrossingFrame) -> DistanceFrame:
    """
    Measures how far each gauge sits from the nadir track of every pass
    of the 21-day orbit that runs within 60 km of it, and which half swath
    holds it, as the median over the cycles the fetch kept, since a pass
    flies the same ground track in every cycle to within about a kilometer.

    Args:
        crossings: Every pass whose nadir track runs within 60 km of a
                   gauge.
    """
    return (
        crossings.filter(PassSchema.nominal())
                 .group_by(KEY, "pass_number")
                 # To a millimeter, since the trigonometry differs past it by CPU
                 .agg(col("cross_track_distance").median().round(3))
                 .with_columns(half_swath=Half.of("cross_track_distance"))
                 .select(DistanceSchema.columns())
                 .sort(KEY, "pass_number")
    )


@Process(
    summary = "Holds the ground path of each pass near a gauge, for the site's maps.",
    operations = (Operation(runs=(PassSchema.nominal,)),)
)
@checked
def ground_tracks(distances: DistanceFrame, tracks: TrackFrame) -> GroundTrackFrame:
    """
    Traces the ground track of every pass of the 21-day orbit whose nadir
    track runs within 60 km of a gauge, reading every line of the cycle the
    fetch kept the most lines of that pass from, the earliest such cycle
    where two keep as many, in the order the satellite flew them.

    Args:
        distances: Where each gauge sits across every pass near it.
        tracks: The nadir track of every pass the fetch kept.
    """
    fullest = (
        tracks.filter(PassSchema.nominal())
              .join(distances.select("pass_number").unique(), on="pass_number")
              .group_by("pass_number", "cycle_number")
              .len(name="lines")
              .sort("lines", "cycle_number", descending=[True, False])
              .unique("pass_number", keep="first")
    )

    return (
        tracks.join(fullest, on=["pass_number", "cycle_number"])
        .sort("pass_number", "time")
        .select(
            "pass_number",
            # The product packs each angle to a millionth of a degree, and no further
            col("velocity_heading").round(6),
            latitude  = col("latitude_nadir").round(6),
            longitude = col("longitude_nadir").round(6)
        )
        .select(GroundTrackSchema.columns())
    )


@Process(
    summary = (
        "Lists every time SWOT is due over each gauge and marks the ones a "
        "downloaded pass covers."
    ),
    operations = (Operation(runs=(CrossingSchema.covering,)),)
)
@checked
def looks(crossings: CrossingFrame, cycles: CycleFrame) -> LookFrame:
    """
    Lists every look due at each gauge, meaning each cycle of each pass
    whose swath covers it, from the first crossing the fetch kept to the
    last, beside whether the fetched passes hold that look.

    A pass crosses a gauge the same time into every cycle, since it flies
    the same ground track on the same timing, so the median time into its
    cycle over the looks the fetched passes hold dates each look they lack.
    A look they hold carries the instant the swath crossed the gauge, and
    one they lack carries the instant it was due, whether the fetch kept no
    part of that pass or kept one whose swath left the gauge in the gap.

    Args:
        crossings: Every pass whose nadir track runs within 60 km of a
                   gauge.
        cycles: The instant each cycle of the 21-day orbit began.
    """
    crossed = crossings.select(
        KEY,
        "cycle_number",
        "half_swath",
        "pass_number",
        crossed = col("time")
    )
    fetched = crossings.filter(PassSchema.nominal()).select(
        first = col("time").min(),
        last  = col("time").max()
    )

    return (
        crossings.filter(CrossingSchema.covering())
        .join(cycles, on="cycle_number")
        .group_by(KEY, "pass_number")
        .agg(into=(col("time") - col("start")).median())
        .join(cycles, how="cross")
        .with_columns(time=col("start") + col("into"))
        .join(fetched, how="cross")
        .filter(col("time").is_between("first", "last"))
        .join(crossed, how="left", on=[KEY, "cycle_number", "pass_number"])
        .with_columns(
            seen = col("half_swath").is_not_null(),
            time = coalesce("crossed", "time")
        )
        .select(LookSchema.columns())
        .sort(KEY, "time")
    )


@Process(
    summary = (
        "Checks the coastline that a later step, heights, uses to drop land pixels. "
        "For each Level 2 Unsmoothed pixel within the search radius of a gauge, it "
        "compares the distance to the coast that the SWOT file reports with the "
        "distance Tidemark calculates from the OpenStreetMap coastline, then "
        "summarizes the comparison at each gauge as:"
    ),
    operations = (
        Operation(runs=(Samples.near,), settings=("radius_m",)),
        Operation(
            does = "The median of the OpenStreetMap distance minus the SWOT distance",
            runs = ("coasts",)
        ),
        Operation(
            does = (
                "The 90th percentile of the absolute difference between the two "
                "distances, so 90% of the pixels disagree by less than this"
            ),
            runs = ("coasts",)
        ),
        Operation(
            does = (
                "The share of pixels where one distance says sea and the other says "
                "land. The heights step keeps or drops each pixel by the "
                "OpenStreetMap distance, so for these pixels the SWOT distance would "
                "have kept a dropped pixel or dropped a kept one"
            ),
            runs = (SampleSchema.landward,)
        )
    )
)
@checked
def coasts(
    config   : PipelineConfig,
    samples  : Snapshot[Samples],
    stations : StationFrame
) -> CoastFrame:
    """
    Compares, at every gauge, each Level 2 Unsmoothed sample's distance to
    the OpenStreetMap coastline with the `distance_to_coast` the Level 2
    file gives the same sample, which the Expert file measures for the 2
    km pixel holding it, over the samples within the search radius of the
    gauge, as `Samples.near` reads them.

    Both distances are negative on the land side of their coast, so a sample
    lies on different sides of the two where `SampleSchema.landward` matches
    exactly one of them.

    Args:
        config: The settings naming the search radius.
        samples: The snapshot of the samples table, up to date with the
                 parts each fetch kept.
        stations: Every gauge the catalog holds.
    """
    table      = samples.record
    difference = col("coastline_distance") - col("distance_to_coast")

    return (
        table.near(config.radius_m, stations, samples.paths)
        .filter(table.unsmoothed.rows, col("distance_to_coast").is_not_null())
        .group_by(KEY)
        .agg(
            difference_median = difference.median(),
            difference_p90    = difference.abs().quantile(0.9),
            samples           = col("time").len().cast(Int64),
            sides_differ      = (
                SampleSchema.landward("coastline_distance")
                != SampleSchema.landward("distance_to_coast")
            ).mean()
        )
        .select(CoastSchema.columns())
        .sort(KEY)
        .collect(engine="streaming")
    )


@Process(
    summary    = "Counts how often SWOT covers each gauge.",
    operations = (
        Operation(
            does = (
                "Flag a gauge that only one pass number covers. That pass always sees "
                "the gauge from the same distance to the side, so the gauge's own "
                "passes can't separate a SWOT error that varies with that distance "
                "from the gauge's height"
            ),
            runs = (CrossingSchema.covering,)
        ),
    )
)
@checked
def counts(crossings: CrossingFrame, stations: StationFrame) -> CountFrame:
    """
    Counts, for every gauge, the passes of the 21-day orbit whose swath
    covers it, the pass numbers among them, and the passes in an average
    cycle, flagging a gauge that one pass number alone covers.

    JPL's `SWOT Science Data Products User Handbook`, JPL D-109532, gives
    a pass number the same ground track in every cycle of one orbit alone,
    so the count reads only the crossings of the 21-day orbit whose swath
    covers a gauge, which `CrossingSchema.covering` matches. A cycle counts
    where any pass of it covers a gauge. Ubelmann and colleagues found
    the errors SWOT shares across a pass vary with the distance across the
    swath, so a gauge that one pass number alone covers sits at one distance
    in every cycle, where its own passes cannot tell such an error apart
    from its sensor's elevation.

    Args:
        crossings: Every pass whose nadir track runs within 60 km of a
                   gauge.
        stations: Every gauge the catalog holds.
    """
    covering = crossings.filter(CrossingSchema.covering())
    counted  = covering["cycle_number"].n_unique()

    return (
        stations.select(KEY)
        .join(covering, how="left", on=KEY)
        .group_by(KEY)
        .agg(
            pass_numbers = (
                col("pass_number")
                .drop_nulls()
                .unique()
                .sort()
            ),
            passes = col("pass_number").count().cast(Int64)
        )
        .with_columns(
            # Dividing by no value leaves the rate empty where no cycle holds a gauge.
            passes_per_cycle   = col("passes") / lit(counted or None, Float64),
            single_pass_number = col("pass_numbers").list.len() == 1
        )
        .select(CountSchema.columns())
        .sort(KEY)
    )


@Process(
    fetched = ("tidemark fetch geoid",),
    summary = (
        "Records a checksum of the GEOID18 file, so the steps that read it rerun when "
        "it changes."
    ),
    operations = (Operation(runs=(Snapshot.of,)),)
)
@cache(behavior="recompute")
def geoid() -> Snapshot[GeoidGrid]:
    """
    Takes a snapshot of the GEOID18 grid `tidemark fetch geoid` keeps in
    `data/geoid/`, on every run, one listing no file where the fetch has
    kept none.
    """
    return Snapshot.of(GeoidGrid())


@Process(
    fetched = ("tidemark fetch gnss",),
    summary = (
        "Records a checksum of the land motion table, so the steps that read it "
        "rerun when it changes."
    ),
    operations = (Operation(runs=(Snapshot.of,)),)
)
@cache(behavior="recompute")
def gnss() -> Snapshot[MidasTable]:
    """
    Takes a snapshot of the Nevada Geodetic Laboratory's table of MIDAS
    velocities `tidemark fetch gnss` keeps in `data/gnss/`, on every run,
    one listing no file where the fetch has kept none.
    """
    return Snapshot.of(MidasTable())


@Process(
    summary = (
        "Works out one SWOT water height per pass at each gauge, on the reference the "
        "settings name and corrected for land motion to 2010.0, with its uncertainty. "
        "2010.0 means the start of 2010, the reference date of the NAD83(2011) "
        "coordinate frame."
    ),
    operations = (
        Operation(
            does     = "Gather the pixels within the search radius of the gauge",
            runs     = (Samples.nearby,),
            settings = ("radius_m",)
        ),
        Split(
            branches = (
                Branch(
                    name       = "Level 2",
                    operations = (
                        Operation(
                            does  = "Keep the pixels that:",
                            items = (
                                "Pass the quality flag",
                                (
                                    "Lie over open ocean or continental water on "
                                    "the MODIS and GlobCover surface map the SWOT "
                                    "file carries"
                                ),
                                (
                                    "Sit at least the set distance out to sea from "
                                    "the OpenStreetMap coastline"
                                ),
                                "Lie within the set distances from the nadir track"
                            ),
                            runs = (
                                SampleSchema.selected, PipelineConfig.seaward,
                                PipelineConfig.across
                            ),
                            settings = (
                                "height", "quality_flag",
                                "surfaces", "min_coast_distance_m",
                                "min_cross_track_m", "max_cross_track_m"
                            )
                        ),
                    )
                ),
                Branch(
                    name       = "Level 3",
                    operations = (
                        Operation(
                            does  = "Keep the pixels that:",
                            items = (
                                "Carry a quality flag of good or eclipse",
                                (
                                    "Sit at least the set distance out to sea from "
                                    "the OpenStreetMap coastline"
                                ),
                                "Lie within the set distances from the nadir track"
                            ),
                            runs = (
                                SampleSchema.selected, PipelineConfig.seaward,
                                PipelineConfig.across
                            ),
                            settings = (
                                "min_coast_distance_m", "min_cross_track_m",
                                "max_cross_track_m"
                            )
                        ),
                        Operation(
                            does = (
                                "Give each pixel the median load tide of the Level 2 "
                                "Expert pixels of the same pass"
                            ),
                            runs     = (Samples.carrying,),
                            settings = ("radius_m",)
                        )
                    )
                )
            ),
            over = "by level"
        ),
        Operation(
            does = (
                "Use the first level the settings name where enough pixels remain, "
                "Level 3 ahead of Level 2 by default, else no height"
            ),
            runs     = (Samples.taken,),
            settings = ("levels", "min_samples")
        ),
        Operation(
            does = (
                "Move each pixel onto the reference, through NAD83(2011) and GEOID18 "
                "for NAVD 88, drop each pixel further from the pass's median than "
                "the set number of standard deviations where one is set, and reduce "
                "the rest to one height the way the settings name, leaving out a "
                "pass that gives none"
            ),
            runs = (
                FrameChange.to_nad83, GeoidGrid.to_navd88,
                Gathered.clipped, Gathered.center
            ),
            settings = ("reference", "clip_deviations", "reduction")
        ),
        Operation(
            does = (
                "Estimate the uncertainty of the pass height as a standard error, "
                "in each of these ways:"
            ),
            items = (
                (
                    "Analytic: from the standard deviation of the pixel heights, "
                    "estimated from their MAD"
                ),
                (
                    "SWOT: from the median of the error SWOT reports for each pixel "
                    "(Level 2 only)"
                ),
                (
                    "Bootstrap: resample the pixels, reduce each resample the same "
                    "way, and use the spread of those heights"
                )
            ),
            runs     = (Gathered.reduced,),
            settings = ("uncertainty", "resamples", "seed")
        ),
        Operation(
            does = (
                "Correct for land motion. The land under a gauge rises or sinks a few "
                "millimeters a year, so the pass height is moved to its value at "
                "2010.0, using the rate from one nearby GNSS station:"
            ),
            items = (
                (
                    "The station with the most precisely measured rate within the "
                    "GNSS radius, among those with a long enough record"
                ),
                (
                    "The nearest station beyond that radius, where no station within "
                    "it qualifies"
                )
            ),
            runs     = (MidasTable.chosen, MidasTable.to_reference),
            settings = ("gnss_radius_m", "gnss_span_years")
        )
    )
)
@checked
def heights(
    config    : PipelineConfig,
    crossings : CrossingFrame,
    geoid     : Snapshot[GeoidGrid],
    gnss      : Snapshot[MidasTable],
    samples   : Snapshot[Samples],
    stations  : StationFrame
) -> PassHeightFrame:
    """
    Reduces each pass at each gauge to one height on the reference the
    settings name, read from the samples of the first level `levels` names
    that keeps `min_samples` usable samples, Level 3 ahead of Level 2 by
    default, and not at all where no level does, beside the stream the
    level's product was processed in and where the gauge sits across the
    pass, so no row mixes two levels or two streams.

    On NAVD 88, each sample's height above the WGS 84 ellipsoid is read
    as its height in ITRF2014, as `FrameChange` sets out. Before the pass
    reduces, `FrameChange.to_nad83` moves that height to NAD83(2011) and
    `GeoidGrid.to_navd88` moves it onto NAVD 88, each at the sample's own
    position and instant. `MidasTable.to_reference` then moves each pass's
    height to `GeoidGrid.EPOCH` by the land's motion beneath its gauge. On
    the ellipsoid, every column those steps add stays empty.

    The samples are those `Samples.taken` keeps of the files the snapshot
    of the samples table lists. Each pass's samples reduce through
    `Gathered.reduced` in the order of their instants and, among the samples
    of one line, which share its instant, of their positions, and the
    bootstrap of each draws from the generator that `PipelineConfig.drawn`
    starts for that pass at that gauge. A pass the reduction gives no
    height, such as one whose gauge lies outside its samples under `LINEAR`,
    gives no row.

    Args:
        config: The settings naming the search radius, every condition a
                usable sample meets, the reference, the fewest samples, the
                clip, the reduction, the bootstrap, and the GNSS station
                each gauge reads its land motion from.
        crossings: Every pass whose nadir track runs within 60 km of a
                   gauge.
        geoid: The snapshot of the GEOID18 grid.
        gnss: The snapshot of NGL's table of MIDAS velocities.
        samples: The snapshot of the samples table, up to date with the
                 parts each fetch kept.
        stations: Every gauge the catalog holds.

    Raises:
        FileNotFoundError: On NAVD 88, where `data/geoid/` or `data/gnss/`
                           does not hold what `tidemark fetch geoid` or
                           `tidemark fetch gnss` downloads.
    """
    keys   = [KEY, "cycle_number", "pass_number"]
    navd88 = config.reference is Reference.NAVD88
    taken  = (
        samples.record.taken(config, stations, samples.paths)
               .sort(*keys, "time", "latitude", "longitude")
               .collect(engine="streaming")
    )
    if taken.is_empty():
        return PassHeightSchema.empty().select(PassHeightSchema.columns())

    if navd88:
        taken = geoid.record.to_navd88(
            FrameChange().to_nad83(
                taken.with_columns(height_itrf2014="height_ellipsoid")
            )
        )

    rows = [
        {
            "cycle_number" : cycle,
            "pass_number"  : number,
            "product"      : product,
            "stream"       : stream,
            KEY            : station
        }
        | reduced
        for (station, cycle, number, product, stream), part in taken.partition_by(
            *keys,
            "product",
            "stream",
            as_dict        = True,
            maintain_order = True
        ).items()
        if (
            reduced := Gathered.read(part, config.reference).reduced(
                config,
                config.drawn(cycle, number, station=station)
            )
        ) is not None
    ]
    if not rows:
        return PassHeightSchema.empty().select(PassHeightSchema.columns())

    passes = (
        DataFrame(rows, infer_schema_length=None)
        .with_columns(col("time", "time_end", "time_start").cast(Instant))
        .join(
            crossings.select(*keys, "cross_track_distance", "half_swath"),
            how = "left",
            on  = keys
        )
    )

    if navd88:
        passes = gnss.record.to_reference(
            config,
            passes.join(stations.select(KEY, "latitude", "longitude"), on=KEY)
        )

    return PassHeightSchema.stacked([passes]).sort(KEY, "time", "product")


@Process(
    fetched = ("tidemark fetch swot",),
    summary = (
        "Records a checksum of each Level 2 Expert file, so the tracks step and every "
        "step after it rerun when a pass arrives."
    ),
    operations = (
        Operation(
            runs     = (Subset.over, Snapshot.of),
            settings = (
                "collection_short_name", "collection_version",
                "collection_variant", "reach_m"
            )
        ),
    )
)
@cache(behavior="recompute")
def parts(catalog: Catalog, config: PipelineConfig) -> Snapshot[Subset]:
    """
    Takes a snapshot of the parts `tidemark fetch swot` kept of the file the
    settings name, on every run.

    Args:
        catalog: The station catalog the package ships, whose gauges the
                 fetch kept each pass around.
        config: The settings naming the collection and the file.
    """
    return Snapshot.of(Subset.over(catalog, config))


@Process(
    fetched = ("tidemark fetch coast", "tidemark fetch swot"),
    summary = (
        "Builds one table of every SWOT pixel near a gauge, from both SWOT levels "
        "(Level 2 and Level 3), and keeps it current as passes arrive."
    ),
    operations = (
        Operation(
            does     = "Rebuild from scratch when an input or the code changes",
            runs     = (Samples.over, Samples.update),
            settings = (
                "collection_short_name", "collection_version",
                "reach_m", "unsmoothed_reach_m"
            )
        ),
        Operation(
            does = "Add new passes and remove deleted ones",
            runs = (Samples.update,)
        ),
        Split(
            branches = (
                Branch(
                    name       = "Level 2 Expert",
                    operations = (
                        Operation(
                            does = "Read each new or changed pass",
                            runs = (Parts.staged,)
                        ),
                    )
                ),
                Branch(
                    name       = "Level 2 Unsmoothed",
                    operations = (
                        Operation(
                            does = (
                                "Read each new or changed pass, taking its correction "
                                "terms from the Expert file of the same pass"
                            ),
                            runs = (Parts.staged,)
                        ),
                    )
                ),
                Branch(
                    name       = "Level 3",
                    operations = (
                        Operation(
                            does = "Read each new or changed pass",
                            runs = (Parts.staged,)
                        ),
                    )
                )
            ),
            over = "by file, on every processor core at once"
        ),
        Operation(
            does = (
                "Measure each pixel's distance along the Earth's surface to the "
                "nearest point of the OpenStreetMap coastline, positive out to sea "
                "and negative on the land side, so the heights step can drop pixels "
                "over land and up rivers"
            ),
            runs = (Coastline.measured,)
        )
    )
)
@cache(behavior="recompute")
def samples(catalog: Catalog, config: PipelineConfig) -> Snapshot[Samples]:
    """
    Brings the samples table up to date with the parts each fetch kept, as
    `Samples.update` sets out, reading on every processor core at once each
    part of the Level 2 Expert, the Level 2 Unsmoothed, and the Level 3 file
    whose samples file is missing or out of date, and starting no process
    where none is, then takes a snapshot of its folder, on every run.

    Args:
        catalog: The station catalog the package ships, whose gauges each
                 fetch kept its passes around.
        config: The settings naming the collection and each file's reach.
    """
    table = Samples.over(catalog, config)

    with pool() as cores:
        table.update(cores)

    return Snapshot.of(table)


@Process(
    summary = (
        "Reports the share of pixels each filter in the heights step removes, beside "
        "the passes and pixels it keeps, per gauge and SWOT level (Level 2 or Level "
        "3)."
    ),
    operations = (
        Operation(
            runs     = (Samples.nearby,),
            settings = (
                "radius_m", "height", "quality_flag",
                "surfaces", "min_coast_distance_m", "min_samples"
            )
        ),
    )
)
@checked
def selection(
    config   : PipelineConfig,
    heights  : PassHeightFrame,
    samples  : Snapshot[Samples],
    stations : StationFrame
) -> SelectionFrame:
    """
    Reports, for every gauge and each level holding a sample within the
    search radius of it, the passes and the samples there, the share of
    those samples each condition removes, and the passes and the samples the
    selection leaves, beside the passes whose height the heights table reads
    from that level.

    The samples are those `Samples.nearby` gathers from the files the
    snapshot of the samples table lists. A share counts each condition on
    its own, so a sample two conditions remove counts in both, and it stays
    empty for a condition the level carries nothing for.

    Args:
        config: The settings naming the search radius, every condition a
                usable sample meets, and the fewest usable samples a pass
                keeps.
        heights: One height for each pass at each gauge.
        samples: The snapshot of the samples table, up to date with the
                 parts each fetch kept.
        stations: Every gauge the catalog holds.
    """
    levels = [KEY, "product"]
    nearby = samples.record.nearby(config, stations, samples.paths)
    passes = (
        nearby.group_by(*levels, "cycle_number", "pass_number")
        .agg(usable=col("usable").sum())
        .group_by(levels)
        .agg(
            passes        = col("usable").len(),
            usable_passes = (col("usable") >= config.min_samples).sum()
        )
    )
    chosen = (
        heights.lazy()
               .group_by(levels)
               .agg(chosen_passes=col("cycle_number").len())
    )

    return (
        nearby.group_by(levels)
        .agg(
            coast_removed   = col("coast").not_().mean(),
            quality_removed = col("quality").not_().mean(),
            samples         = col("usable").len(),
            surface_removed = col("surface").not_().mean(),
            track_removed   = col("track").not_().mean(),
            usable          = col("usable").sum()
        )
        .join(passes, on=levels)
        .join(chosen, how="left", on=levels)
        .with_columns(
            col("chosen_passes").fill_null(0).cast(Int64),
            col("passes", "samples", "usable", "usable_passes").cast(Int64)
        )
        .select(SelectionSchema.columns())
        .sort(levels)
        .collect(engine="streaming")
    )


@Process(
    summary = (
        "Reads the nadir track, the path of the point straight below the satellite, "
        "for every downloaded pass from its Level 2 Expert file. It is a table of "
        "points, one row per cross-track line of pixels, holding the point's "
        "latitude and longitude, the time, and the satellite's heading."
    ),
    operations = (Operation(runs=(Subset.tracks,)),)
)
@checked
def tracks(parts: Snapshot[Subset]) -> TrackFrame:
    """
    Reads the nadir track of every pass `tidemark fetch swot` kept, from
    each part the snapshot of the fetch lists, one row per line of each
    pass, reading the parts on every processor core at once.

    Args:
        parts: The snapshot of the parts the fetch kept of the file the
               settings name.
    """
    with pool() as cores:
        return parts.record.tracks(cores, parts.paths)
