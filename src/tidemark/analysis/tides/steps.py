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
reads the head of each pass at each gauge `PipelineConfig.heads` names,
from NOAA's predicted tides the `predictions` step snapshots or from the
EC2015 tidal database the `ec2015` step snapshots, for the `pairings` and
`measurements` steps to add to the gauge's level.
"""

from hamilton.function_modifiers import cache
from polars import col

from tidemark.analysis.matchup.frames    import Matched
from tidemark.analysis.matchup.pairing   import gathered
from tidemark.analysis.pipeline.config   import HeadSource, PipelineConfig
from tidemark.analysis.pipeline.graph    import checked
from tidemark.analysis.tides.databases   import TidalDatabase
from tidemark.analysis.tides.frames      import ConstituentFrame, GapFrame, HeadFrame, OutageFrame, ReferenceFrame
from tidemark.analysis.tides.frames      import ReferenceSchema, Referenced, ShortenedFrame, ShortenedSchema
from tidemark.analysis.tides.heads       import Heads, predicted
from tidemark.analysis.tides.references  import ReferenceCheck
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY, Placement, StationFrame
from tidemark.sources.gauges.harmonics   import Harmonics
from tidemark.sources.gauges.predictions import CoopsPredictions
from tidemark.sources.gauges.ratings     import Ratings
from tidemark.sources.gauges.series      import CoopsSeries, GaugeSeries
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.swot.frames        import PassHeightFrame
from tidemark.sources.swot.samples       import Samples


@checked
def constituents(pairings: Matched) -> ConstituentFrame:
    """
    Sets out the constituents the fit keeps at every gauge the lab keeps.

    Args:
        pairings: The pairs, the tides, and the screens one read of each
                  series gives.
    """
    return pairings["constituents"]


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


@cache(behavior="recompute")
def harmonics() -> Harmonics:
    """
    Reads the harmonic constants NOAA publishes for each NOAA station from
    the `constants.parquet` the package ships, on every run.
    """
    return Harmonics.shipped()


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


@checked
def references(checks: Referenced) -> ReferenceFrame:
    """
    Sets the fit at each NOAA station against the constants NOAA publishes.

    Args:
        checks: The references and the shortened records one read of each
                NOAA station's series gives.
    """
    return checks["references"]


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


@checked
def heads(
    config      : PipelineConfig,
    ec2015      : Snapshot[TidalDatabase],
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
    which its height reduces.

    Args:
        config: The settings naming each gauge's head, and the radius, the
                conditions, and the fewest samples the pixels are kept by.
        ec2015: The snapshot of the EC2015 tidal database.
        heights: The height each pass gives at each gauge.
        predictions: The snapshot of the predicted tide at each harmonic
                     station a head read from NOAA reads.
        samples: The snapshot of the samples table.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds.

    Raises:
        FileNotFoundError: Where a head reads a predicted tide or the tidal
                           database `tidemark fetch tides` has not fetched.
        ValueError: Where a head read from NOAA names a gauge NOAA does not
                    operate, or one read from EC2015 fits days a pass falls
                    inside.
    """
    return Heads(
        config   = config,
        database = ec2015.record,
        passes   = heights.select(KEY, "cycle_number", "pass_number", "time"),
        pixels   = samples.record.taken(
            config,
            stations.filter(
                col(KEY).is_in(
                    [
                        station
                        for station, head in config.heads.items()
                        if head.source is HeadSource.EC2015
                    ]
                )
            ),
            samples.paths
        ),
        predictions = {each.record.station: each.record for each in predictions},
        series      = {each.record.station: each.record for each in series},
        stations    = stations
    ).frame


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
