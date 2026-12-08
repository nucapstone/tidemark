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
from tidemark.analysis.pipeline.schemas   import Operation, Process
from tidemark.analysis.temperature.fits   import Warming
from tidemark.analysis.temperature.frames import CorrectionFrame, CorrectionSchema, SensitivityFrame, SensitivitySchema
from tidemark.analysis.temperature.frames import SizeFrame, SizeSchema, Warmed
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.series       import CoopsSeries, GaugeSeries, fetched
from tidemark.sources.storage.store       import Snapshot
from tidemark.sources.swot.frames         import PassHeightFrame


@Process(
    summary = (
        "Differences the Machias ultrasonic gauge against the radar gauge beside it, "
        "reads that difference beside the air temperature at Cutler Farris Wharf, "
        "and fits it against the air temperature, the hour of day, and the season."
    ),
    operations = (
        Operation(
            does = (
                "Pair the six-minute means of both series at each instant both keep "
                "beside an air temperature no NOAA check flagged, leave out each day a "
                "sensor change spans, and drop each difference further from the "
                "median than the screen's deviations"
            ),
            runs     = (Warming.paired_from,),
            settings = ("screen_deviations",)
        ),
        Operation(
            does = (
                "Read the sensor's elevation from the level the ultrasonic gauge "
                "reports where it measures no distance, apart on each side of each of "
                "its sensor changes"
            ),
            runs = (Warming.paired_from,)
        ),
        Operation(
            does = (
                "Fit the difference against the air temperature, the hour, the season, "
                "a trend, and a step at each sensor change, with an interval from "
                "resampling whole days"
            ),
            runs     = (Warming.sensitivity, Warming.fitted),
            settings = ("resamples", "seed")
        ),
        Operation(
            does = (
                "Measure the daily size from the fitted hour and air terms within "
                "each day, and the seasonal size from the fitted annual harmonic and "
                "each day's mean of the fitted air term, across every reading and at "
                "the passes"
            ),
            runs = (Warming.sizes,)
        ),
        Operation(
            does = (
                "Measure the share of a correction recomputing the speed of sound from "
                "the air temperature that the difference carries"
            ),
            runs     = (Warming.correction,),
            settings = ("resamples", "seed")
        )
    )
)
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


@Process(
    summary = (
        "Stores the share of the full speed of sound correction the ultrasonic "
        "gauge's error carries, as a table with one row per gauge."
    )
)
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


@Process(
    summary = (
        "Stores each term of the fit of the ultrasonic gauge's error against the air "
        "temperature, the hour, and the season, as a table with one row per term and "
        "gauge."
    )
)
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


@Process(
    summary = (
        "Stores the daily and the seasonal size of the ultrasonic gauge's fitted error "
        "across every reading and at the passes, as a table with one row per gauge and "
        "set of instants."
    )
)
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
