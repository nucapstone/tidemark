"""
Declares the tables the comparison of SWOT with the gauges computes, which
`tidemark run` writes, meaning `PairSchema` for each pass paired with the
gauge's level at its instant, `ScreenSchema` for how many readings each
screen removes from each gauge, and `ResidualSchema` for each gauge's
summary of its residuals, beside `Matched`, the pairs and the screens one
read of each gauge's series gives.
"""

from pandera.polars        import Field
from pandera.typing.polars import DataFrame
from typing                import TypedDict

from tidemark.sources.gauges.frames  import Instant, KEY, TableSchema, catalog_key
from tidemark.sources.gauges.ratings import Tier
from tidemark.sources.swot.frames    import PassSchema


class PairSchema(PassSchema):
    """
    The pairs table, one row for each pass at each gauge whose readings on
    either side of the pass sit within the window, beside the gauge's level
    interpolated to the pass's instant.
    """

    gap_minutes: float = Field(
        description =
            "The minutes between the gauge readings on either side of the pass",
        ge = 0
    )
    height_navd88_2010: float = Field(
        description = (
            "The pass's height in meters on NAVD 88 at epoch 2010.0, once the "
            "land's motion is taken out"
        )
    )
    level_navd88: float = Field(
        description = (
            "The gauge's water surface elevation in meters above NAVD 88, "
            "interpolated to the pass's instant"
        )
    )
    residual: float = Field(
        description = "The pass's height less the gauge's level, in meters"
    )
    station: str  = catalog_key()
    time: Instant = Field(description="The instant the pass crossed the gauge, in UTC")

    class Config:
        """
        Refuses a second row for one pass at one gauge.
        """

        unique = [KEY, "cycle_number", "pass_number"]


class ResidualSchema(TableSchema):
    """
    The residuals table, one row for each gauge with a paired pass,
    summarizing the residuals of the passes the screen keeps beside the
    lab's rating of the gauge.
    """

    anchor: bool = Field(
        description = (
            "Whether an agency established the gauge's vertical reference, so "
            "its residual measures SWOT's own error"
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
    rmsd: float = Field(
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
    station : str = catalog_key()
    tier    : str = Field(
        description = "The tier the lab rates the gauge in",
        isin        = list(Tier)
    )
    uncertain: bool = Field(
        description = (
            "Whether the uncertainty of the anchor's NAVD 88 offset exceeds the "
            "median absolute deviation of its residuals"
        )
    )

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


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


PairFrame     = DataFrame[PairSchema]
ResidualFrame = DataFrame[ResidualSchema]
ScreenFrame   = DataFrame[ScreenSchema]


class Matched(TypedDict):
    """
    The pairs and the screens one read of each gauge's series gives, which
    the analysis graph splits into a step apiece.
    """

    pairs: PairFrame
    """
    Each pass paired with the gauge's level at its instant.
    """

    screens: ScreenFrame
    """
    The readings each screen removes from each gauge's series.
    """
