"""
Declares the tables the network fit computes, which `tidemark run` writes
under `data/runs/` and `tidemark compare` ships, apart from the first.
`RowSchema` holds what the fits read at each pass over each gauge beyond
the pairs, `BaselineSchema` each gauge's median residual, `CurveSchema` how
that median settles as passes accrue, `FitSchema` each gauge's elevation
the whole network sets, and `FoldSchema` the elevation each fold of held-out
gauges reads beside the one it is measured against, with the baseline's over
the same passes.
"""

from enum           import StrEnum, auto
from pandera.polars import Field
from pandera.typing.polars import DataFrame

from tidemark.sources.gauges.frames import KEY, TableSchema, catalog_key
from tidemark.sources.swot.frames   import Half, PassSchema, halved, produced


class FitSchema(TableSchema):
    """
    The fits table, one row for each gauge, holding the elevation the
    network fits to every gauge and every pass together, the sensor
    elevation except where the series reports no level at which its sensor
    measures no distance, where it is the offset of the gauge's published
    level, empty where no anchor reaches the gauge through the passes it
    shares with others.
    """

    anchor: bool = Field(description="Whether an agency fixed the gauge's zero point")
    elevation: float = Field(
        description = (
            "The fitted elevation in meters, the offset of the gauge's "
            "published level where its series reports no level at which "
            "the sensor measures no distance"
        ),
        nullable = True
    )
    high: float = Field(
        description = "One end of the 95% interval of the elevation, in meters",
        nullable    = True
    )
    low: float = Field(
        description = "One end of the 95% interval of the elevation, in meters",
        nullable    = True
    )
    passes  : int  = Field(description="The passes the gauge holds", ge=1)
    placed  : bool = Field(description="Whether an anchor reaches the gauge")
    station : str  = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


class Order(StrEnum):
    """
    Names the order a curve takes a gauge's passes in, `TIME` for the order
    their instants fall in and `RANDOM` for the middle of many shuffles.
    """

    RANDOM = auto()
    TIME   = auto()


def interval(of: str) -> object:
    """
    Declares a column holding one end of the 95% interval of `of`.
    """
    return Field(description=f"One end of the 95% interval of {of}, in meters")


class BaselineSchema(TableSchema):
    """
    The baseline table, one row for each gauge, holding the median of its
    residuals over its passes, each weighted by the inverse of its variance,
    with an interval from resampling whole passes.
    """

    high    : float = interval("the median")
    low     : float = interval("the median")
    median  : float = Field(description="The weighted median residual in meters")
    passes  : int   = Field(description="The passes the median rests on", ge=1)
    station : str   = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


class CurveSchema(TableSchema):
    """
    The curves table, one row for each gauge, order, and count of passes,
    holding the median residual over the first passes taken in that order.
    """

    estimate : float = Field(description="The weighted median residual in meters")
    high     : float = interval("the estimate")
    low      : float = interval("the estimate")
    n        : int   = Field(description="The passes the estimate rests on", ge=1)
    order    : str   = Field(
        description = "The order the passes are taken in",
        isin        = list(Order)
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge, order, and count.
        """

        unique = [KEY, "order", "n"]


class Role(StrEnum):
    """
    Names what a fold's reference is, `ANCHOR` for the zero point an agency
    fixed and `SURVEY` for the elevation a field survey measured.
    """

    ANCHOR = auto()
    SURVEY = auto()


class FoldSchema(TableSchema):
    """
    The folds table, one row for each gauge held out, holding the elevation
    the network reads from the gauge's own passes with the gauges at its
    place left out of the fit, beside the elevation it is measured against
    and the single-gauge baseline over the same passes.
    """

    baseline_difference: float = Field(
        description = (
            "The baseline's weighted median residual over the same passes less "
            "the reference, in meters"
        )
    )
    covered: bool = Field(
        description = "Whether the reference falls inside the interval",
        nullable    = True
    )
    difference: float = Field(
        description = "The held-out elevation less the reference, in meters"
    )
    elevation : float = Field(description="The held-out elevation in meters")
    high      : float = interval("the held-out elevation")
    low       : float = interval("the held-out elevation")
    passes    : int   = Field(description="The passes the elevation rests on", ge=1)
    place     : str   = Field(description="The place the gauge's fold holds out")
    reference : float = Field(
        description = (
            "The elevation the gauge is measured against in meters, the zero "
            "point at an anchor and the survey's at a target"
        ),
        nullable = True
    )
    role: str = Field(
        description = "What the reference is",
        isin        = list(Role),
        nullable    = True
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


class RowSchema(PassSchema):
    """
    The rows table, one row for each pass at each gauge, holding what the
    fits read that the pairs leave out: how far across the swath the gauge
    sits, whether the gauge or the pass is left out, and the distance to
    water the gauge's levels imply.
    """

    cross_track: float = Field(
        description = (
            "The distance in kilometers of the gauge from the pass's nadir track, "
            "negative on its left side and positive on its right"
        ),
        in_range = {"max_value": Half.OUTER / 1000, "min_value": -Half.OUTER / 1000}
    )
    damaged: bool = Field(
        description = (
            "Whether the pass falls in a period the lab records the gauge as "
            "damaged or out of place"
        )
    )
    distance_to_water: float = Field(
        description = (
            "The distance to water in meters the gauge's reading implies, the "
            "sensor elevation the network applied less the gauge's level"
        )
    )
    half_swath : str  = halved()
    product    : str  = produced()
    screened   : bool = Field(
        description = (
            "Whether the gauge's published levels leave a residual no water level "
            "reaches, so it enters no fit"
        )
    )
    sensor_navd88: float = Field(
        description = (
            "The sensor elevation in meters above NAVD 88 the gauge's network "
            "applied at the pass's instant, zero where the gauge reports none"
        )
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one pass at one gauge and level.
        """

        unique = [KEY, "cycle_number", "pass_number", "product"]


BaselineFrame = DataFrame[BaselineSchema]
CurveFrame    = DataFrame[CurveSchema]
FitFrame      = DataFrame[FitSchema]
FoldFrame     = DataFrame[FoldSchema]
RowFrame      = DataFrame[RowSchema]
