"""
Declares the tables the air temperature fit computes as steps of the
analysis graph, which `tidemark run` computes and `tidemark compare` ships,
each split out of one read of the Machias ultrasonic and radar series beside
the air temperature at Cutler Farris Wharf: the fit of their difference
against the air temperature, the hour, and the season, the size of that
difference across every reading and at the passes, and the share of a
correction recomputing the speed of sound that difference carries.
"""

from polars import col

from tidemark.analysis.matchup.changes    import Changes
from tidemark.analysis.pipeline.config    import PipelineConfig, Span
from tidemark.analysis.pipeline.graph     import checked
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.frames import CorrectionFrame, CorrectionSchema, SensitivityFrame, SensitivitySchema
from tidemark.analysis.temperature.frames import SizeFrame, SizeSchema, Warmed
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.series       import CoopsSeries, GaugeSeries, fetched
from tidemark.sources.storage.store       import Snapshot
from tidemark.sources.swot.frames         import PassHeightFrame


def warming(
    config  : PipelineConfig,
    heights : PassHeightFrame,
    series  : list[Snapshot[GaugeSeries]]
) -> Warmed:
    """
    Differences the Machias ultrasonic series against the radar series
    beside it, which reads the distance to the water without sound, over the
    days the ultrasonic series holds, and reads that difference beside the
    air temperature at Cutler Farris Wharf, the nearest NOAA station. Where
    the fetch kept either Machias series, Cutler's water levels, or Cutler's
    air temperature not at all, each table is empty.

    Args:
        config: The settings naming the resamples and the seed.
        heights: The height each pass gives at each gauge, whose instants at
                 the ultrasonic gauge set where its error is sampled.
        series: The snapshot of each gauge's series.

    Raises:
        TypeError: When the series filed under Cutler's key is not a NOAA
                   station's.
        ValueError: When the ultrasonic series reports no sensor elevation,
                    or the Machias series share no instant beside Cutler's
                    air temperature, as `Warming.paired_from` sets out.
    """
    empty: Warmed = {
        "correction"  : CorrectionSchema.empty(),
        "sensitivity" : SensitivitySchema.empty(),
        "sizes"       : SizeSchema.empty()
    }
    held  = fetched(series)
    named = (
        "Hohonu_tide_Machias_ultrasonic", "Hohonu_tide_Machias_radar", "NWLON_8411060"
    )

    if any(station not in held for station in named):
        return empty

    ultrasonic, radar, cutler = (held[station] for station in named)

    if not isinstance(cutler, CoopsSeries):
        raise TypeError(
            f"{cutler.station} is no NOAA station, so it holds no air temperature"
        )
    if not cutler.air.ranges.held:
        return empty

    extent = ultrasonic.ranges.extent
    span   = Span(extent.first.date(), extent.last.date())
    warmed = Warming.paired_from(
        air        = cutler.air.frame(),
        changes    = Changes.shipped().touching(*named[:2]),
        config     = config,
        reference  = radar.frame(span),
        ultrasonic = ultrasonic.frame(span)
    )

    return {
        "correction"  : warmed.correction(config),
        "sensitivity" : warmed.sensitivity(config),
        "sizes"       : warmed.sizes(
            heights.filter(col(KEY) == warmed.station)["time"]
        )
    }


@checked
def correction(warming: Warmed) -> CorrectionFrame:
    """
    Measures the share of a correction recomputing the speed of sound from
    the air temperature that the ultrasonic gauge's error carries.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each ultrasonic gauge's series gives.
    """
    return warming["correction"]


@checked
def sensitivity(warming: Warmed) -> SensitivityFrame:
    """
    Sets out each term of the fit of the ultrasonic gauge's error against
    the air temperature, the hour of day, and the season.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each ultrasonic gauge's series gives.
    """
    return warming["sensitivity"]


@checked
def sizes(warming: Warmed) -> SizeFrame:
    """
    Measures the daily and the seasonal size of the ultrasonic gauge's error
    across every reading and at the instants SWOT passes over it.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each ultrasonic gauge's series gives.
    """
    return warming["sizes"]
