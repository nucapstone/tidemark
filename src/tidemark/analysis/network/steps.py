"""
Declares the network fit as steps of the analysis graph, which `tidemark
run` computes and `tidemark compare` ships. The `network_rows` step reads
each gauge's series once beside its passes for what the fits read that the
pairs leave out, and the `fitting` step lays the kept passes out once, from
which the `baseline` step takes each gauge's median residual, the `curves`
step how that median settles as passes accrue, the `fits` step the fitted
elevation at each gauge, and the `folds` step the elevation each gauge reads
with the gauges at its place held out.
"""

from polars import DataFrame, col, lit

from tidemark.analysis.matchup.changes  import Changes
from tidemark.analysis.matchup.frames   import PairFrame, ResidualFrame
from tidemark.analysis.matchup.pairing  import gathered
from tidemark.analysis.network.fitting  import Fitting, READ
from tidemark.analysis.network.frames   import BaselineFrame, CurveFrame, FitFrame, FoldFrame, RowFrame, RowSchema
from tidemark.analysis.network.sensing  import Sensing
from tidemark.analysis.pipeline.config  import PipelineConfig, Span
from tidemark.analysis.pipeline.graph   import checked
from tidemark.analysis.pipeline.schemas import Operation, Process
from tidemark.sources.gauges.frames     import KEY, StationFrame
from tidemark.sources.gauges.ratings    import Ratings
from tidemark.sources.gauges.series     import GaugeSeries, fetched
from tidemark.sources.storage.store     import Snapshot
from tidemark.sources.swot.frames       import PassHeightFrame, PassHeightSchema

PREFERRED = Operation(
    does = (
        "Keep one row for each pass at each gauge, from the first level the "
        "settings name that holds a height there"
    ),
    runs     = (PassHeightSchema.preferred,),
    settings = ("levels",)
)


@Process(
    summary = (
        "Stores what the network fit reads at each pass over each gauge beyond the "
        "pairs: how far across the swath the gauge sits, whether the gauge's levels "
        "reach the water SWOT measures, whether the lab records the gauge damaged, "
        "and the distance to water its readings imply."
    ),
    operations = (
        PREFERRED,
        Operation(
            does = (
                "Read the sensor elevation each gauge's network applied in each era "
                "between two changes to its sensor, the highest level its series "
                "reports where the sensor measures no distance, and subtract the "
                "gauge's level at the pass"
            ),
            runs = (Sensing.zeros, Sensing.rows)
        ),
        Operation(
            does = (
                "Mark each gauge whose passes' median height sits outside the span of "
                "the levels it published, and each pass in a period the lab records "
                "the gauge as damaged or out of place"
            ),
            runs = (Sensing.reaches, Sensing.within)
        )
    )
)
@checked
def network_rows(
    config  : PipelineConfig,
    heights : PassHeightFrame,
    pairs   : PairFrame,
    ratings : Ratings,
    series  : list[Snapshot[GaugeSeries]]
) -> RowFrame:
    """
    Sets beside each pass the pairs hold, one at a time for each gauge whose
    series the fetch kept, how far across the swath the gauge sits, the
    sensor elevation its network applied and the distance to water its level
    implies, whether its published levels reach the water SWOT measures, and
    whether the lab records it damaged. A pass over a gauge sitting within
    10 km of the nadir track or past 60 km from it holds no cross-track
    distance and is left out.

    Args:
        config: The order in which each pass takes the available levels.
        heights: The height each pass gives at each gauge, holding how far
                 across the swath the gauge sits.
        pairs: Each pass paired with its gauge's level.
        ratings: The lab's rating of each gauge, holding each period it
                 records the gauge damaged.
        series: The snapshot of each gauge's series.
    """
    changes = Changes.shipped()
    damaged = ratings.damaged
    held    = fetched(series)
    paired  = PassHeightSchema.preferred(pairs, config.levels[0])

    def read(station: str) -> DataFrame:
        """
        Reads one gauge's rows.
        """
        group   = paired.filter(col(KEY) == station)
        days    = group["time"].dt.date()
        sensing = Sensing(
            changes  = tuple(changes.touching(station)),
            damaged  = damaged.filter(col(KEY) == station),
            readings = held[station].frame(Span(days.min(), days.max()))
        )

        return sensing.rows(
            group.select(*READ, "product", "time", "gauge_navd88")
        ).with_columns(
            screened = lit(not sensing.reaches(group["height_navd88_2010"]))
        )

    return (
        RowSchema.stacked(
            gathered(
                [station for station in paired[KEY].unique(
                    maintain_order = True
                ) if station in held],
                read
            )
        )
        .drop("cross_track", "half_swath")
        .join(
            heights.select(
                *READ,
                "product",
                "half_swath",
                cross_track = col("cross_track_distance") / 1000
            ).drop_nulls("cross_track"),
            on = [*READ, "product"]
        )
        .select(RowSchema.columns())
        .sort(KEY, "cycle_number", "pass_number", "product")
    )


@Process(
    operations = (PREFERRED,),
    summary    = (
        "Lays the passes the network fit keeps out once, each beside the level its "
        "gauge's distance to water gives and the error the level carries, with the "
        "anchors holding the zero point and the elevation each gauge held out is "
        "measured against."
    )
)
def fitting(
    config       : PipelineConfig,
    heights      : PassHeightFrame,
    network_rows : RowFrame,
    pairs        : PairFrame,
    residuals    : ResidualFrame,
    stations     : StationFrame
) -> Fitting:
    """
    Keeps each pass at every gauge the rows leave in, the one level each
    pass reads from where it holds two, as `Fitting.read` sets out.

    Args:
        config: The order in which each pass takes the available levels.
        heights: The height each pass gives at each gauge, whose uncertainty
                 is the pass's spread.
        network_rows: What the fits read at each pass beyond the pairs.
        pairs: Each pass paired with its gauge's level.
        residuals: The statistics of each gauge's residuals.
        stations: Every gauge the catalog holds.
    """
    return Fitting.read(
        pairs = PassHeightSchema.preferred(pairs, config.levels[0]).join(
            heights.select(*READ, "product", spread="uncertainty"),
            on = [*READ, "product"]
        ),
        references = Fitting.anchored(stations),
        residuals  = residuals,
        rows       = network_rows,
        stations   = stations
    )


@Process(
    summary = (
        "Stores each gauge's median residual over its kept passes, each weighted by "
        "the inverse of its variance, with an interval from resampling whole passes, "
        "as a table with one row per gauge."
    ),
    operations = (
        Operation(
            does = (
                "Take the weighted median of each gauge's residuals, resampling its "
                "passes whole for the interval"
            ),
            runs     = (Fitting.baseline,),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def baseline(config: PipelineConfig, fitting: Fitting) -> BaselineFrame:
    """
    Takes each gauge's median residual, the single-gauge baseline the
    network fit is measured against.

    Args:
        config: The settings naming the resamples and the seed.
        fitting: The passes the fits keep.
    """
    return fitting.baseline(config.resamples, config.seed)


@Process(
    summary = (
        "Stores each gauge's median residual after its first passes, taken in time "
        "order and in random orders, as a table with one row per gauge, order, and "
        "count of passes."
    ),
    operations = (
        Operation(
            does = (
                "Take the median over the first passes for each count of them, with "
                "an interval from resampling those passes, and over random orders of "
                "the passes the middle of the medians they give"
            ),
            runs     = (Fitting.curves,),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def curves(config: PipelineConfig, fitting: Fitting) -> CurveFrame:
    """
    Takes each gauge's convergence curve, how many passes its median needs.

    Args:
        config: The settings naming the resamples, which also set the orders
                drawn, and the seed.
        fitting: The passes the fits keep.
    """
    return fitting.curves(config.resamples, config.resamples, config.seed)


@Process(
    summary = (
        "Stores one row per gauge. If the series reports a water level at which "
        "the sensor measures zero distance, the fitted elevation estimates the "
        "sensor elevation. Otherwise it gives the offset to add to the gauge's "
        "published level. The field stays empty where no anchor reaches the gauge."
    ),
    operations = (
        Operation(
            does = (
                "Solve for each gauge's fitted elevation and each pass's offset and "
                "tilt together by Student's t reweighted least squares, with the "
                "anchors holding the zero point"
            ),
            runs     = (Fitting.fits,),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def fits(config: PipelineConfig, fitting: Fitting) -> FitFrame:
    """
    Fits the network to every kept pass at every gauge.

    Args:
        config: The settings naming the resamples and the seed.
        fitting: The passes the fits keep.
    """
    return fitting.fits(config.resamples, config.seed)


@Process(
    summary = (
        "Stores the elevation each gauge reads with the gauges at its place held "
        "out of the fit, beside the elevation it is measured against and the "
        "single-gauge baseline's over the same passes, as a table with one row per "
        "gauge held out."
    ),
    operations = (
        Operation(
            does = (
                "Fit the network without each gauge and the gauges at its place, read "
                "the gauge's elevation from its own passes beside the offsets and "
                "tilts the rest give them, and measure it against the zero point at "
                "an anchor"
            ),
            runs     = (Fitting.folds,),
            settings = ("resamples", "seed")
        ),
    )
)
@checked
def folds(config: PipelineConfig, fitting: Fitting) -> FoldFrame:
    """
    Holds each gauge out of the fit in turn, with the sensors at its place.

    Args:
        config: The settings naming the resamples and the seed.
        fitting: The passes the fits keep.
    """
    return fitting.folds(config.resamples, config.seed)
