"""
Declares the pass schedule as steps of the analysis graph, which `tidemark
run` computes over the passes `tidemark fetch swot` kept. The steps read
the nadir track of every pass, find where each gauge sits across every pass
that runs near it, count the passes whose swath covers each gauge, and list
every look those passes promised each gauge. Every step sets its caching to
`RECOMPUTE`, because the first reads files the graph did not write and each
calls code defined outside its own source.
"""

from concurrent.futures          import ProcessPoolExecutor
from hamilton.function_modifiers import cache
from polars import Datetime, Int64, coalesce, col, int_ranges, len as count

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY, StationFrame
from tidemark.geodesy.sphere  import Position
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import checking
from tidemark.swot.frames     import CrossingFrame, CrossingSchema, CycleFrame, CycleSchema, DistanceFrame
from tidemark.swot.frames     import DistanceSchema, GroundTrackFrame, GroundTrackSchema, Half, LookFrame, LookSchema
from tidemark.swot.frames     import PassSchema, ScheduleFrame, ScheduleSchema, TrackFrame, TrackSchema
from tidemark.swot.schemas    import Reach, Subset


@cache(behavior="recompute")
@checking(CrossingSchema)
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
        stations : Every gauge the catalog holds.
        tracks   : The nadir track of every pass the fetch kept.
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


@cache(behavior="recompute")
@checking(CycleSchema)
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

    return (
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
                .cast(Datetime("us", "UTC"))
            )
        )
        .select(CycleSchema.columns())
    )


@cache(behavior="recompute")
@checking(DistanceSchema)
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


@cache(behavior="recompute")
@checking(GroundTrackSchema)
def ground_tracks(distances: DistanceFrame, tracks: TrackFrame) -> GroundTrackFrame:
    """
    Traces the ground track of every pass of the 21-day orbit whose nadir
    track runs within 60 km of a gauge, reading every line of the cycle the
    fetch kept the most lines of that pass from, the earliest such cycle
    where two keep as many, in the order the satellite flew them.

    Args:
        distances : Where each gauge sits across every pass near it.
        tracks    : The nadir track of every pass the fetch kept.
    """
    fullest = (
        tracks.filter(PassSchema.nominal())
              .join(distances.select("pass_number").unique(), on="pass_number")
              .group_by("pass_number", "cycle_number")
              .agg(lines=count())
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


@cache(behavior="recompute")
@checking(LookSchema)
def looks(crossings: CrossingFrame, cycles: CycleFrame) -> LookFrame:
    """
    Lists every look the schedule promised each gauge, meaning each cycle of
    each pass whose swath covers it, from the first crossing the fetch kept
    to the last, beside whether the record holds that look.

    A pass crosses a gauge the same time into every cycle, since it flies
    the same ground track on the same timing, so the median time into its
    cycle over the looks the record holds dates each look it lacks. A look
    the record holds carries the instant the swath crossed the gauge, and
    one it lacks carries the instant it was due, whether the fetch kept no
    part of that pass or kept one whose swath left the gauge in the gap.

    Args:
        crossings : Every pass whose nadir track runs within 60 km of
                    a gauge.
        cycles    : The instant each cycle of the 21-day orbit began.
    """
    crossed = crossings.select(
        KEY,
        "cycle_number",
        "half_swath",
        "pass_number",
        crossed = col("time")
    )
    record = crossings.filter(PassSchema.nominal()).select(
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
        .join(record, how="cross")
        .filter(col("time").is_between("first", "last"))
        .join(crossed, how="left", on=[KEY, "cycle_number", "pass_number"])
        .with_columns(
            seen = col("half_swath").is_not_null(),
            time = coalesce("crossed", "time")
        )
        .select(LookSchema.columns())
        .sort(KEY, "time")
    )


@cache(behavior="recompute")
@checking(ScheduleSchema)
def schedule(crossings: CrossingFrame, stations: StationFrame) -> ScheduleFrame:
    """
    Counts, for every gauge, the passes of the 21-day orbit whose swath
    covers it, the pass numbers among them, and the passes in an average
    repeat cycle, flagging a gauge that one pass number alone covers.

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
        crossings : Every pass whose nadir track runs within 60 km of
                    a gauge.
        stations  : Every gauge the catalog holds.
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
            passes = col("pass_number").count()
        )
        .with_columns(
            # Dividing by no value leaves the rate empty where no cycle holds a gauge.
            passes_per_cycle   = col("passes") / (counted or None),
            single_pass_number = col("pass_numbers").list.len() == 1
        )
        .select(ScheduleSchema.columns())
        .sort(KEY)
    )


@cache(behavior="recompute")
@checking(TrackSchema)
def tracks(catalog: Catalog, config: PipelineConfig) -> TrackFrame:
    """
    Reads the nadir track of every pass `tidemark fetch swot` kept, from
    the collection and the file the settings name, one row per line of each
    pass, reading the passes on every processor core at once.

    Args:
        catalog : The station catalog the package ships, whose gauges the
                  fetch kept each pass around.
        config  : The settings naming the collection and the file.
    """
    with ProcessPoolExecutor() as cores:
        return Subset.over(catalog, config).tracks(cores)
