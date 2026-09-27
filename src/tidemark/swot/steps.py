"""
Declares the pass schedule as steps of the analysis graph, which `tidemark
run` computes over the passes `tidemark fetch swot` kept. One step reads
the nadir track of every pass, a second finds where each gauge sits across
the swath of every pass whose swath covers it, and a third counts those
passes for each gauge. Every step sets its caching to `RECOMPUTE`, because
the first reads files the graph did not write and each calls code defined
outside its own source.
"""

from concurrent.futures          import ProcessPoolExecutor
from hamilton.function_modifiers import cache
from polars import arctan2, col

from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY, StationFrame
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import checking
from tidemark.swot.frames     import CrossingFrame, CrossingSchema, Half, ScheduleFrame, ScheduleSchema, TrackFrame
from tidemark.swot.frames     import TrackSchema
from tidemark.swot.schemas    import Position, Reach, Subset


@cache(behavior="recompute")
@checking(CrossingSchema)
def crossings(stations: StationFrame, tracks: TrackFrame) -> CrossingFrame:
    """
    Finds, for every pass and every gauge, how far the gauge sits from
    the pass's nadir track, which half swath holds it, and when the swath
    crossed it, keeping each pass whose swath covers the gauge.

    Each gauge is measured from every line of the pass on the sphere `Reach`
    measures a reach on, through the angle `Reach.separation` gives between
    the line's nadir point and the gauge and the bearing `Reach.bearing`
    gives from one to the other. The bearing against the satellite's heading
    splits that angle into a part along the track and a part across it,
    positive to the right as JPL D-56407 counts a cross-track distance. The
    line nearest the gauge along the track is the line of the swath crossing
    it, and a pass whose lines stop short of the gauge on either side is
    left out.

    Args:
        stations : Every gauge the catalog holds.
        tracks   : The nadir track of every pass the fetch kept.
    """
    nadir = Position(col("latitude_nadir"), col("longitude_nadir"))
    gauge = Position(col("latitude"), col("longitude"))
    apart = Reach.separation(nadir, gauge)
    turn  = Reach.bearing(nadir, gauge) - col("velocity_heading").radians()

    return (
        tracks.lazy()
        .join(stations.lazy().select(KEY, "latitude", "longitude"), how="cross")
        .with_columns(
            along                = arctan2(apart.sin() * turn.cos(), apart.cos()),
            cross_track_distance = Reach.RADIUS * (apart.sin() * turn.sin()).arcsin()
        )
        .group_by("cycle_number", "pass_number", KEY)
        .having((col("along").min() < 0) & (col("along").max() > 0))
        .agg(col("cross_track_distance", "time").get(col("along").abs().arg_min()))
        .with_columns(half_swath=Half.of("cross_track_distance"))
        .drop_nulls("half_swath")
        .select(CrossingSchema.columns())
        .sort(KEY, "time")
        .collect()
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
    so the count reads only the crossings of the 21-day orbit, which
    `CrossingSchema.nominal` matches. A cycle counts where any pass of it
    covers a gauge. Ubelmann and colleagues found the errors SWOT shares
    across a pass vary with the distance across the swath, so a gauge
    that one pass number alone covers sits at one distance in every cycle,
    where its own passes cannot tell such an error apart from its sensor's
    elevation.

    Args:
        crossings : Every pass whose swath covers a gauge.
        stations  : Every gauge the catalog holds.
    """
    nominal = crossings.filter(CrossingSchema.nominal())
    cycles  = nominal["cycle_number"].n_unique()

    return (
        stations.select(KEY)
        .join(nominal, how="left", on=KEY)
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
            passes_per_cycle   = col("passes") / (cycles or None),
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
