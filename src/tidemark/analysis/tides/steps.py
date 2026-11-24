"""
Declares the tables the tide fit computes as steps of the analysis
graph, which `tidemark run` computes and `tidemark compare` ships, each
split out of the one read of every gauge's series the `pairings` step in
`tidemark.analysis.matchup.steps` gives: each gauge's fitted constituents,
how far the tide's reading misses across gaps of each length at the anchors,
and each pass the window between two readings leaves unpaired beside the
tide's reading of the gauge. The `modeled` step sets each gauge's fitted
tide against the FES2022 ocean tide at its passes, and the `checks` step
reads each NOAA station's series once to set the fit against the constants
NOAA publishes and against them again over records as short as the low-cost
gauges'.
"""

from hamilton.function_modifiers import cache
from polars import Int64, col

from tidemark.analysis.matchup.frames   import Matched, TraceFrame
from tidemark.analysis.matchup.pairing  import gathered
from tidemark.analysis.pipeline.graph   import checked
from tidemark.analysis.tides.frames     import ConstituentFrame, GapFrame, ModeledFrame, ModeledSchema, OutageFrame
from tidemark.analysis.tides.frames     import ReferenceFrame, ReferenceSchema, Referenced, ShortenedFrame
from tidemark.analysis.tides.frames     import ShortenedSchema
from tidemark.analysis.tides.references import ReferenceCheck
from tidemark.sources.gauges.frames     import KEY, Placement, StationFrame
from tidemark.sources.gauges.harmonics  import Harmonics
from tidemark.sources.gauges.ratings    import Ratings
from tidemark.sources.gauges.series     import CoopsSeries, GaugeSeries
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import PassHeightFrame, PassHeightSchema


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
def modeled(traces: TraceFrame) -> ModeledFrame:
    """
    Sets each gauge's fitted tide at the instant of each pass it pairs with
    against the FES2022 tide the pass's kept samples carry, once for each
    pass as `PassHeightSchema.preferred` keeps it, giving the mean and the
    standard deviation of the difference at each gauge whose fit reads at
    least two passes, leaving out each pass whose kept samples carry no
    FES2022 tide.

    Args:
        traces: Each pair beside the heights table's row for its pass.
    """
    difference = col("tide_navd88") - col("tide_fes")

    return (
        PassHeightSchema.preferred(traces)
              .group_by(KEY)
              .agg(
                  deviation = difference.std(),
                  offset    = difference.mean(),
                  passes    = difference.count().cast(Int64)
              )
              .filter(col("passes") >= 2)
              .select(ModeledSchema.columns())
              .sort(KEY)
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
