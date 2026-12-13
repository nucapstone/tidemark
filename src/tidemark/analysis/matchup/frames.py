"""
Declares the tables the comparison of SWOT with the gauges computes,
which `tidemark run` writes under `data/runs/` and `tidemark compare`
and `tidemark measure` ship. `PairSchema` holds each pass paired with the
gauge's level at its instant, `ScreenSchema` how many readings each screen
removes from each gauge, `HourlySchema` the hourly levels of each gauge set
beside a neighbor and the neighbor's, `ResidualSchema` each gauge's summary
of its residuals, and `TraceSchema` each pair beside every step its height
took to NAVD 88. `DepartureSchema` holds how far each product's samples
depart from each gauge, `SpreadSchema` that spread across the gauges under
each condition `Condition` names and bins, and `JumpSchema` how far it moves
across each known change. `Matched` and `Measured` are the tables one read
of each gauge's series gives, and `labeled` names each bin by its edges.
"""

from datetime       import date
from enum           import StrEnum, auto
from pandera.polars import Field
from pandera.typing.polars import DataFrame
from polars                import Expr, String, col, format, lit, when
from typing                import Any, TypedDict

from tidemark.analysis.matchup.changes import Kind
from tidemark.analysis.pipeline.config import Level, Variant
from tidemark.analysis.tides.frames    import ConstituentFrame, GapFrame, OutageFrame, TideReadSchema
from tidemark.sources.gauges.frames    import Instant, KEY, TableSchema, catalog_key
from tidemark.sources.gauges.ratings   import Tier
from tidemark.sources.swot.frames      import PassHeightSchema, produced, streamed


def rated() -> Any:
    """
    Declares the column naming the tier the lab rates a row's gauge in,
    which every table summarizing one gauge carries.
    """
    return Field(description="The tier the lab rates the gauge in", isin=list(Tier))


class Condition(StrEnum):
    """
    Names each condition the spreads bin the samples by, `all` holding every
    sample in one bin.
    """

    ALL         = auto()
    BASELINE    = auto()
    COAST       = auto()
    CROSS_TRACK = auto()
    NEAREST     = auto()
    WAVES       = auto()

    @property
    def binned(self) -> Expr:
        """
        Names the bin of this condition each sample falls in, by the
        kilometers from the nadir track in steps of 10 from 10 to 60, where
        the DUACS Level 3 handbook counts a pixel valid (Table 2), the
        meters to the coast at 0, 1,000, 2,000, and 5,000, the minutes to
        the nearer gauge reading at 1, 3, 6, and 15, the wave height in
        thirds of every sample holding one, or the processing baseline, with
        `all` holding every sample in one bin.
        """
        edges = {"include_intervals": True, "labels": False}

        match self:
            case Condition.ALL      : return lit(self)
            case Condition.BASELINE : return col("baseline").cast(String)
            case Condition.COAST:
                return labeled(
                    binned = col("coast").bin_intervals([0, 1000, 2000, 5000], **edges)
                )
            case Condition.CROSS_TRACK:
                return labeled(
                    binned = col("cross_track").bin_intervals(
                        range(10, 70, 10),
                        **edges
                    )
                )
            case Condition.NEAREST:
                return labeled(
                    binned = col("nearest_minutes").bin_intervals(
                        [1, 3, 6, 15],
                        **edges
                    )
                )
            case Condition.WAVES: return labeled(col("waves").bin_quantiles(3, **edges))


def labeled(binned: Expr) -> Expr:
    """
    Names each bin of `binned`, the struct `Expr.bin_intervals` or
    `Expr.bin_quantiles` gives under `include_intervals`, by its edges as
    `[left, right)`, an open edge written `-inf` or `inf`, leaving a value
    in no bin empty.
    """
    left, right = (
        (
            binned.struct.field(edge)
                  .round(2)
                  .cast(String)
        ) for edge in ("left", "right")
    )

    return when(binned.struct.field("bin").is_not_null()).then(
        format("[{}, {})", left.fill_null("-inf"), right.fill_null("inf"))
    )


class HourlySchema(TableSchema):
    """
    The hourly table, one row for each hour that a gauge the comparison sets
    beside a neighbor and the neighbor both hold, over the days the gauge's
    passes span, each level the mean of the hour's readings the screens
    keep.
    """

    level_navd88: float = Field(
        description =
            "The gauge's mean level over the hour, in meters above NAVD 88"
    )
    neighbor: str = Field(
        description = "The neighbor's key, as the station catalog files it"
    )
    neighbor_navd88: float = Field(
        description =
            "The neighbor's mean level over the hour, in meters above NAVD 88"
    )
    station : str     = catalog_key()
    time    : Instant = Field(description="The hour's first instant, in UTC")

    class Config:
        """
        Refuses a second row for one hour at one gauge.
        """

        unique = [KEY, "time"]


class JumpSchema(TableSchema):
    """
    The jumps table, one row for each known change, product, and correction
    at each gauge it touches with enough passes on both sides, and across
    the gauges for a processing change, measuring how far the samples'
    median difference from the gauge moves across the change.
    """

    after: int = Field(
        description = "The passes in the window after the change",
        ge          = 1
    )
    before: int = Field(
        description = "The passes in the window before the change",
        ge          = 1
    )
    change: str = Field(
        description = (
            "What changed, the temporality or the version a processing change "
            "moves from and to, or the sensor change as the gauge's installation "
            "history records it"
        )
    )
    corrected: bool = Field(
        description = (
            "Whether the height adds `height_cor_xover` on Level 2 or keeps the "
            "calibration `ssha_unfiltered` carries on Level 3"
        )
    )
    days: int = Field(
        description = (
            "The days each window holds, whole repeats of the 21-day orbit, on "
            "either side of the days the change spans"
        ),
        ge = 21
    )
    end  : date = Field(description="The last day the change spans, left out")
    file : str  = Field(
        description = "The file of its level the samples were read from",
        isin        = list(Variant)
    )
    high: float = Field(
        description = (
            "The upper end in meters of the jump's 95% interval, from resamples of "
            "whole passes on each side"
        )
    )
    jump: float = Field(
        description = (
            "The median difference of the samples from the gauge's level in the "
            "window after the change less the median in the window before, in meters"
        )
    )
    kind: str = Field(
        description = (
            "What the change changed, `temporality` for a switch between the "
            "reprocessed passes and those processed as they arrived, `version` for "
            "a new version of the Level 3 product, and `sensor` for a change to a "
            "gauge's sensor"
        ),
        isin = list(Kind)
    )
    level: str = Field(
        description = "The level of SWOT product the samples were read from",
        isin        = list(Level)
    )
    low: float = Field(
        description = (
            "The lower end in meters of the jump's 95% interval, from resamples of "
            "whole passes on each side"
        )
    )
    samples_after: int = Field(
        description = "The samples in the window after the change",
        ge          = 1
    )
    samples_before: int = Field(
        description = "The samples in the window before the change",
        ge          = 1
    )
    start   : date = Field(description="The first day the change spans, left out")
    station : str  = Field(
        description = (
            "Which gauge the row measures, named as the station catalog files it, "
            "empty for every gauge together"
        ),
        nullable = True
    )

    class Config:
        """
        Refuses a second row for one change, gauge, product, and correction.
        """

        unique = ["change", "level", KEY, "file", "corrected"]


class PairSchema(TideReadSchema):
    """
    The pairs table, one row for each pass at each gauge and each level
    its height was read from whose readings on either side of the pass sit
    within the window, beside the gauge's level interpolated to the pass's
    instant.
    """

    gauge_navd88: float = Field(
        description = (
            "The gauge's water surface elevation in meters above NAVD 88, "
            "interpolated to the pass's instant"
        )
    )
    high_water_minutes: float = Field(
        description = (
            "The minutes from the nearest high water the gauge's fitted tide "
            "predicts, negative before it, empty where no tide was fit"
        ),
        nullable = True
    )
    level_navd88: float = Field(
        description = (
            "The level the pass is paired with, in meters above NAVD 88, the "
            "gauge's own plus the head `heads` sets at the pass where it names one"
        )
    )
    residual: float = Field(
        description = (
            "The pass's height less the gauge's level, in meters, before the "
            "correction for the error the pass shares across gauges"
        )
    )
    shared: float = Field(
        description = (
            "The correction in meters for the error the pass shares across the "
            "gauges it crosses, which the scores add to the residual, zero where "
            "the gauge's passes before it are too few, its median sits past 20 "
            "centimeters, no other gauge crosses the overpass, the screen sets the "
            "pass aside, or `shared_pass` is off"
        )
    )
    tide_navd88: float = Field(
        description =
            "The gauge's fitted tide at the pass's instant, in meters above NAVD 88",
        nullable = True
    )


class ProductSchema(TableSchema):
    """
    The columns naming one product a sample is read from and whether its
    last correction is applied, which every table measuring the samples'
    departures shares.
    """

    beyond: float = Field(
        description = (
            "The share of the samples departing from their median by more than "
            "three median absolute deviations"
        ),
        in_range = {"max_value": 1, "min_value": 0}
    )
    corrected: bool = Field(
        description = (
            "Whether the height adds `height_cor_xover` on Level 2 or keeps the "
            "calibration `ssha_unfiltered` carries on Level 3"
        )
    )
    file: str = Field(
        description = "The file of its level the samples were read from",
        isin        = list(Variant)
    )
    level: str = Field(
        description = "The level of SWOT product the samples were read from",
        isin        = list(Level)
    )
    mad: float = Field(
        description = (
            "The median absolute deviation in meters of the samples' height above "
            "the mean sea surface less the gauge's level, once each gauge's median "
            "comes out, over the passes the screen keeps at each gauge"
        ),
        ge = 0
    )
    passes: int = Field(
        description = "The passes the samples come from, each holding enough samples",
        ge          = 1
    )
    samples: int = Field(description="The samples paired with a gauge's level", ge=1)


class ResidualSchema(TableSchema):
    """
    The residuals table, one row for each gauge and each product and stream
    holding a paired pass there, summarizing the residuals of those passes
    the screen keeps beside the lab's rating of the gauge, so no row mixes
    two products or two streams of one.
    """

    anchor: bool = Field(
        description = (
            "Whether an agency established the gauge's vertical reference, so "
            "its residual holds SWOT's error beside the error of the gauge's tie "
            "to NAVD 88"
        )
    )
    bias: float = Field(
        description = "The mean of the gauge's residuals, its bias, in meters"
    )
    correlation: float = Field(
        description = (
            "The Pearson correlation of the pass heights with the paired "
            "levels, empty where either holds a single value"
        ),
        in_range = (-1, 1),
        nullable = True
    )
    deviation: float = Field(
        description = (
            "The standard deviation of the gauge's residuals about their bias, "
            "in meters, empty where a single pass pairs"
        ),
        ge       = 0,
        nullable = True
    )
    level_sigma: float = Field(
        description = (
            "The uncertainty in meters of the level an anchor's median residual reads, "
            "from its land shift, GEOID18, its NAVD 88 offset where the catalog states "
            "that uncertainty, and the spread of its residuals, empty at a target"
        ),
        ge       = 0,
        nullable = True
    )
    mad: float = Field(
        description =
            "The median absolute deviation of the gauge's residuals, in meters",
        ge = 0
    )
    mean_absolute: float = Field(
        description =
            "The mean absolute difference of the gauge's residuals, in meters",
        ge = 0
    )
    median : float = Field(description="The median of the gauge's residuals, in meters")
    passes : int   = Field(
        description = "The passes paired with the gauge that the screen keeps",
        ge          = 1
    )
    product : str   = produced()
    rmsd    : float = Field(
        description =
            "The root-mean-square difference of the gauge's residuals, in meters",
        ge = 0
    )
    screened: int = Field(
        description = (
            "The passes paired with the gauge that the screen leaves out, each "
            "residual further from the median of every residual at the gauge than "
            "`max_deviations` standard deviations"
        ),
        ge = 0
    )
    station   : str  = catalog_key()
    stream    : str  = streamed()
    tier      : str  = rated()
    uncertain : bool = Field(
        description = (
            "Whether the uncertainty of the anchor's NAVD 88 offset exceeds the "
            "median absolute deviation of its residuals"
        )
    )

    class Config:
        """
        Refuses a second row for one product and stream at one gauge.
        """

        unique = [KEY, "product", "stream"]


class ScreenSchema(TableSchema):
    """
    The screens table, one row for each screen at each gauge, counting the
    readings the screen removes from the gauge's series over the span its
    passes cover.
    """

    removed : int = Field(description="The readings the screen removes", ge=0)
    screen  : str = Field(
        description = (
            "The screen, `qartod` for a reading a QARTOD test failed, `no_distance` "
            "for each other reading at the level the gauge reports when its sensor "
            "measures no distance, and `dropped` for every reading of a gauge the lab "
            "does not trust"
        ),
        isin = ["dropped", "no_distance", "qartod"]
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one screen at one gauge.
        """

        unique = [KEY, "screen"]


class DepartureSchema(ProductSchema):
    """
    The departures table, one row for each gauge, product, correction,
    and quality band holding enough passes, measuring how far the samples'
    height above the mean sea surface departs from the gauge's level once
    the gauge's median comes out.
    """

    anchor: bool = Field(
        description = (
            "Whether an agency established the gauge's vertical reference, so "
            "its departure, taken less the gauge's own median, holds SWOT's error "
            "about it"
        )
    )
    band: str = Field(
        description = (
            "The quality band of the samples, `ssh_karin_quality` on Level 2 and "
            "`quality_flag` on Level 3"
        )
    )
    correlation: float = Field(
        description = (
            "The Pearson correlation of each sample's departure with the gauge's "
            "level"
        ),
        nullable = True
    )
    residual_mad: float = Field(
        description = (
            "The median absolute deviation in meters of the gauge's residuals on the "
            "same level that the screen keeps, one height per pass"
        ),
        nullable = True
    )
    slope: float = Field(
        description = (
            "The least squares slope of each sample's departure against the "
            "gauge's level, in meters per meter"
        ),
        nullable = True
    )
    station : str = catalog_key()
    tier    : str = rated()

    class Config:
        """
        Refuses a second row for one gauge, product, correction, and band.
        """

        unique = [KEY, "level", "file", "corrected", "band"]


class SpreadSchema(ProductSchema):
    """
    The spreads table, one row for each product, correction, condition,
    and bin of that condition holding enough passes, measuring how far the
    samples of every gauge depart from their gauge's median.
    """

    bin: str = Field(
        description = (
            "The bin of the condition, an interval in kilometers, meters, minutes, "
            "or meters of wave height, the `crid` of a Level 2 pass or the "
            "`product_version` of a Level 3 pass, or `all` for every sample"
        )
    )
    condition: str = Field(
        description = (
            "The condition the samples are binned by, `cross_track` for the "
            "distance from the nadir track, `coast` for the distance to the "
            "coast, `nearest` for the minutes to the nearer gauge reading, `waves` "
            "for the significant wave height, `baseline` for the processing "
            "baseline, and `all` for every sample in one bin"
        ),
        isin = list(Condition)
    )
    gauges: int = Field(description="The gauges the samples sit near", ge=1)

    class Config:
        """
        Refuses a second row for one product, correction, condition, and
        bin.
        """

        unique = ["level", "file", "corrected", "condition", "bin"]


class TraceSchema(PairSchema, PassHeightSchema):
    """
    The traces table, one row for each pair the pairs table holds, beside
    every column the heights table gives the pass at that gauge, so each
    step of the height's conversion to NAVD 88 sits beside the level it is
    set against, whether the screen sets the pass aside, and the direction
    the satellite flew.
    """

    northbound: bool = Field(
        description = (
            "Whether the satellite flew north over the gauge, read from the "
            "`velocity_heading` of the pass's ground track"
        )
    )
    screened: bool = Field(
        description = (
            "Whether the screen sets the pass aside, its residual further from "
            "the median of every residual at the gauge than `max_deviations` "
            "standard deviations"
        )
    )


DepartureFrame = DataFrame[DepartureSchema]
HourlyFrame    = DataFrame[HourlySchema]
JumpFrame      = DataFrame[JumpSchema]
PairFrame      = DataFrame[PairSchema]
ResidualFrame  = DataFrame[ResidualSchema]
ScreenFrame    = DataFrame[ScreenSchema]
SpreadFrame    = DataFrame[SpreadSchema]
TraceFrame     = DataFrame[TraceSchema]


class Matched(TypedDict):
    """
    The pairs, the tides, and the screens one read of each gauge's series
    gives, which the analysis graph splits into a step apiece.
    """

    constituents: ConstituentFrame
    """
    The constituents the fit keeps at each gauge.
    """

    gaps: GapFrame
    """
    How far the tide's reading misses across gaps of each length at the
    anchors.
    """

    outages: OutageFrame
    """
    Each pass the window leaves unpaired, beside the tide's reading of the
    gauge.
    """

    pairs: PairFrame
    """
    Each pass paired with the gauge's level at its instant.
    """

    screens: ScreenFrame
    """
    The readings each screen removes from each gauge's series.
    """


class Measured(TypedDict):
    """
    The departures, the spreads, and the jumps one read of each gauge's
    samples and series gives, which the analysis graph splits into a step
    apiece.
    """

    departures: DepartureFrame
    """
    How far each product's samples depart from each gauge.
    """

    jumps: JumpFrame
    """
    How far each product's samples move across each known change.
    """

    spreads: SpreadFrame
    """
    How far the samples of every gauge depart under each condition.
    """
