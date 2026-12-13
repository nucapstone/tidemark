"""
Declares the tables the air temperature fit computes as steps of the
analysis graph, which `tidemark run` computes and `tidemark compare` ships,
each split out of one read of every pair, the Machias ultrasonic and radar
series beside the air temperature at Cutler Farris Wharf and each low-cost
gauge beside its nearest NOAA station: the fit of each difference against
the air temperature, the hour, and the season, the size of that difference
across every reading and at the passes, and the share of a correction
recomputing the speed of sound that difference carries.
"""

from polars import DataFrame, col, concat, lit

from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.pipeline.graph     import checked
from tidemark.analysis.pipeline.schemas   import Operation, Process
from tidemark.analysis.temperature.fits   import Warming, located, nearest
from tidemark.analysis.temperature.frames import CorrectionFrame, CorrectionSchema, SensitivityFrame, SensitivitySchema
from tidemark.analysis.temperature.frames import SizeFrame, SizeSchema, Warmed
from tidemark.analysis.tides.fits         import Tide
from tidemark.sources.gauges.frames       import KEY, StationFrame
from tidemark.sources.gauges.ratings      import Ratings
from tidemark.sources.gauges.series       import CoopsSeries, GaugeSeries, fetched
from tidemark.sources.storage.store       import Snapshot
from tidemark.sources.swot.frames         import PassHeightFrame, PassHeightSchema


@Process(
    summary = (
        "Differences the Machias ultrasonic gauge against the radar gauge beside it, "
        "and each low-cost gauge against its nearest NOAA station once both tides "
        "are out, and fits each difference against the station's air temperature, "
        "the hour of day, and the season."
    ),
    operations = (
        Operation(
            does = (
                "Pair the Machias ultrasonic gauge with the radar beside the air "
                "temperature at Cutler Farris Wharf, and each low-cost gauge the lab "
                "keeps, the radar among them, with the nearest NOAA station holding "
                "an air temperature"
            ),
            runs = (nearest, located)
        ),
        Operation(
            does = (
                "Take each gauge's fitted tide less the station's out of their "
                "difference, both left without the radiational constituents S1, "
                "SA, and SSA, after leaving out each reading a dry-bed gauge "
                "takes at its bed"
            ),
            runs     = (Warming.between, Tide.predicted),
            settings = ("dry_beds",)
        ),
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
                "Read the sensor's elevation from the level the gauge reports where it "
                "measures no distance, apart on each side of each of its sensor "
                "changes, leaving it empty where the gauge reports no such level"
            ),
            runs = (Warming.paired_from,)
        ),
        Operation(
            does = (
                "Fit the difference against the air temperature, the hour, the season, "
                "a trend, and a step at each sensor change, with an interval from "
                "resampling whole days, wherever the paired readings span a year, "
                "the period of the seasonal term"
            ),
            runs     = (Warming.between, Warming.sensitivity, Warming.fitted),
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
                "the air temperature that the difference carries, beside the trend and "
                "the steps and again beside the whole fit, wherever the sensor's "
                "elevation is known"
            ),
            runs     = (Warming.correction,),
            settings = ("resamples", "seed")
        )
    )
)
def warming(
    config   : PipelineConfig,
    heights  : PassHeightFrame,
    ratings  : Ratings,
    series   : list[Snapshot[GaugeSeries]],
    stations : StationFrame
) -> Warmed:
    """
    Differences the Machias ultrasonic series against the radar series
    beside it, which reads the distance to the water without sound, beside
    the air temperature at Cutler Farris Wharf, and differences each
    low-cost gauge the lab keeps, the Machias radar among them, against the
    nearest NOAA station holding an air temperature, beside that station's
    air temperature, once each series' fitted tide is out. A pair whose
    series the fetch did not keep, whose tide `Warming.between` cannot
    fit, or whose paired readings span less than `Warming.shortest` gives
    no rows.

    Args:
        config: The settings naming the gauges reading a dry bed, the
                screen's width, the resamples, and the seed.
        heights: The height each pass gives at each gauge, whose instants at
                 each gauge set where its error is sampled, each pass once
                 whichever levels read it.
        ratings: The lab's rating of each gauge.
        series: The snapshot of each gauge's series.
        stations: Every gauge the catalog holds, its position, whether it is
                  an anchor, and its sensor.

    Raises:
        ValueError: When a gauge and its reference share no instant beside
                    an air temperature, as `Warming.paired_from` sets out.
    """
    held  = fetched(series)
    aired = [
        key
        for key, record in held.items()
        if isinstance(record, CoopsSeries) and record.air.ranges.held
    ]
    pairs = concat(
        [
            located(
                DataFrame(
                    {
                        "reference" : ["Hohonu_tide_Machias_radar"],
                        KEY         : ["Hohonu_tide_Machias_ultrasonic"]
                    }
                ),
                stations
            ).with_columns(air_station=lit("NWLON_8411060")),
            nearest(
                aired,
                (key for key in held if key not in ratings.dropped),
                stations
            ).with_columns(air_station=col("reference"))
        ],
        how = "diagonal"
    ).filter(
        col(KEY).is_in(list(held)),
        col("reference").is_in(list(held)),
        col("air_station").is_in(aired)
    )
    placed = pairs.select(KEY, "reference", "reference_distance_m", "sensor")
    passes = PassHeightSchema.preferred(heights)
    warmed = [
        found
        for pair in pairs.iter_rows(named=True)
        if (found := Warming.between(config, held, pair)) is not None
    ]

    return {
        "correction"  : CorrectionSchema.stacked(
            warming.correction(config) for warming in warmed
        ),
        "sensitivity" : SensitivitySchema.stacked(
            warming.sensitivity(config).join(placed, on=[KEY, "reference"])
            for warming in warmed
        ),
        "sizes"       : SizeSchema.stacked(
            warming.sizes(passes.filter(col(KEY) == warming.station)["time"])
            for warming in warmed
        )
    }


@Process(
    summary = (
        "Stores the share of the full speed of sound correction each low-cost gauge's "
        "error carries, as a table with one row per gauge and reference."
    )
)
@checked
def correction(warming: Warmed) -> CorrectionFrame:
    """
    Measures the share of a correction recomputing the speed of sound from
    the air temperature that each low-cost gauge's error carries.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each pair's series give.
    """
    return warming["correction"]


@Process(
    summary = (
        "Stores each term of the fit of each low-cost gauge's error against the air "
        "temperature, the hour, and the season, as a table with one row per term, "
        "gauge, and reference."
    )
)
@checked
def sensitivity(warming: Warmed) -> SensitivityFrame:
    """
    Sets out each term of the fit of each low-cost gauge's error against the
    air temperature, the hour of day, and the season.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each pair's series give.
    """
    return warming["sensitivity"]


@Process(
    summary = (
        "Stores the daily and the seasonal size of each low-cost gauge's fitted error "
        "across every reading and at the passes, as a table with one row per gauge, "
        "reference, and set of instants."
    )
)
@checked
def sizes(warming: Warmed) -> SizeFrame:
    """
    Measures the daily and the seasonal size of each low-cost gauge's error
    across every reading and at the instants SWOT passes over it.

    Args:
        warming: The sensitivity, the sizes, and the correction one read of
                 each pair's series give.
    """
    return warming["sizes"]
