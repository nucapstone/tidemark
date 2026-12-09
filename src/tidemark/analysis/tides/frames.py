"""
Declares the tables the tide fit computes, which `tidemark run` writes under
`data/runs/` and `tidemark compare` ships. `ConstituentSchema` holds each
gauge's fitted constituents, `GapSchema` how far the tide's reading misses
across gaps of each length at the anchors, `HeadSchema` the head of each
pass at each gauge `PipelineConfig.heads` names, `OutageSchema` each pass
the window between two readings leaves unpaired beside the tide's reading
of the gauge, `ReferenceSchema` the fit at each NOAA station set against the
constants NOAA publishes, and `ShortenedSchema` how far a fit over a record
as short as a low-cost gauge's departs from them.
"""

from pandera.polars        import Field
from pandera.typing.polars import DataFrame
from typing                import TypedDict

from tidemark.sources.gauges.frames import Instant, KEY, TableSchema, catalog_key
from tidemark.sources.swot.frames   import PassSchema, produced, streamed

CHECKED = ["K1", "M2", "N2", "O1", "S2"]
"""
The constituents the fit at each NOAA station is checked on against the
constants NOAA publishes.
"""

READ = ["high_water_minutes", "tide_level_navd88", "tide_navd88"]
"""
The columns the tide's reading of a gauge sets beside each pass, empty
where no tide was fit.
"""


class ConstituentSchema(TableSchema):
    """
    The constituents table, one row for each constituent the fit keeps at
    each gauge, over the readings of the days the gauge's passes span.
    """

    amplitude: float = Field(description="The constituent's amplitude in meters", ge=0)
    amplitude_ci: float = Field(
        description = (
            "The half width in meters of the 95% confidence interval of the "
            "amplitude, as UTide's linearized estimate gives it"
        ),
        ge = 0
    )
    constituent : str = Field(description="The constituent's standard name, such as M2")
    phase       : float = Field(
        description = "The constituent's Greenwich phase lag in degrees",
        in_range    = {"max_value": 360, "min_value": 0}
    )
    phase_ci: float = Field(
        description = (
            "The half width in degrees of the 95% confidence interval of the "
            "phase lag"
        ),
        ge = 0
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one constituent at one gauge.
        """

        unique = [KEY, "constituent"]


class GapSchema(TableSchema):
    """
    The gaps table, one row for each length of the stretches hidden at the
    anchors, measuring how far the tide's reading of a hidden reading misses
    it beside how far the straight line between the readings left on either
    side does.
    """

    anchors: int = Field(description="The anchors the stretches were hidden at", ge=1)
    gap_hours   : float = Field(description="The length of each stretch in hours", ge=0)
    gap_minutes : float = Field(
        description = (
            "The mean minutes between the readings left on either side of a "
            "stretch, which reach past its length"
        ),
        ge = 0
    )
    line_rmsd: float = Field(
        description = (
            "The root-mean-square difference in meters of the straight line's "
            "reading from the hidden reading"
        ),
        ge = 0
    )
    rmsd: float = Field(
        description = (
            "The root-mean-square difference in meters of the tide's reading from "
            "the hidden reading, the error each tide reading across such a gap "
            "takes"
        ),
        ge = 0
    )
    trials: int = Field(description="The stretches hidden", ge=1)

    class Config:
        """
        Refuses a second row for one length.
        """

        unique = ["gap_hours"]


class TideReadSchema(PassSchema):
    """
    The columns every table reading a gauge from its tide at a pass carries,
    one row for each pass at each gauge and each level its height was read
    from, beside the gap between the readings on either side and the tide's
    reading of the gauge at the pass's instant.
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
    product    : str   = produced()
    station    : str   = catalog_key()
    stream     : str   = streamed()
    tide_error : float = Field(
        description = (
            "The error in meters of the tide's reading, the root-mean-square miss "
            "the anchors give across a gap that long, empty past the longest gap "
            "measured"
        ),
        ge       = 0,
        nullable = True
    )
    tide_level_navd88: float = Field(
        description = (
            "The gauge's water surface elevation in meters above NAVD 88 at the "
            "pass's instant, the predicted tide plus the residual interpolated "
            "across the gap, empty where the tide or either reading beside the "
            "pass reaches no higher than a dry bed's floor"
        ),
        nullable = True
    )
    time: Instant = Field(description="The instant the pass crossed the gauge, in UTC")

    class Config:
        """
        Refuses a second row for one level at one pass at one gauge.
        """

        unique = [KEY, "cycle_number", "pass_number", "product"]


class HeadSchema(PassSchema):
    """
    The heads table, one row for each pass at each gauge
    `PipelineConfig.heads` names, holding how far the water the pass's
    pixels see stands above the water at the gauge at the pass's instant.
    """

    head: float = Field(
        description = (
            "How far the water the pass's pixels see stands above the water at the "
            "gauge at the pass's instant, in meters"
        )
    )
    source: str = Field(
        description = "Where the head is read from, `noaa`, `ec2015`, or `gomofs`"
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one pass at one gauge.
        """

        unique = [KEY, "cycle_number", "pass_number"]


class OutageSchema(TideReadSchema):
    """
    The outages table, one row for each pass at each gauge the lab keeps
    whose readings on either side sit further apart than the window, its
    Level 3 height where it holds one, beside the tide's reading of the
    gauge at the pass's instant.
    """

    class Config:
        """
        Refuses a second row for one pass at one gauge.
        """

        unique = [KEY, "cycle_number", "pass_number"]

    residual: float = Field(
        description =
            "The pass's height less the tide's reading of the gauge, in meters",
        nullable = True
    )


class ModeledSchema(TableSchema):
    """
    The modeled table, one row for each gauge whose fitted tide reads at
    least two of the passes it pairs with, setting that tide at each pass's
    instant against the FES2022 ocean tide the pass's kept samples carry.
    """

    deviation: float = Field(
        description = (
            "The standard deviation in meters over the passes of the fitted tide "
            "less the FES tide"
        ),
        ge = 0
    )
    offset: float = Field(
        description = (
            "The mean in meters over the passes of the fitted tide less the FES "
            "tide, which holds the mean level above NAVD 88 the fit keeps and the "
            "FES tide leaves out"
        )
    )
    passes  : int = Field(description="The passes the gauge's fitted tide reads", ge=2)
    station : str = catalog_key()

    class Config:
        """
        Refuses a second row for one gauge.
        """

        unique = [KEY]


class ReferenceSchema(TableSchema):
    """
    The references table, one row for each constituent `CHECKED` names at
    each NOAA station, setting the vector average of the fits over each year
    NOAA's own analysis averages against the constants NOAA publishes.
    """

    amplitude: float = Field(
        description = "The amplitude of the fits' vector average, in meters",
        ge          = 0
    )
    amplitude_difference: float = Field(
        description = "The fits' amplitude less NOAA's, in meters"
    )
    constituent: str = Field(
        description = "The constituent's standard name",
        isin        = CHECKED
    )
    noaa_amplitude: float = Field(
        description = "The amplitude NOAA publishes, in meters",
        ge          = 0
    )
    noaa_phase: float = Field(
        description = "The Greenwich phase lag NOAA publishes, in degrees",
        in_range    = {"max_value": 360, "min_value": 0}
    )
    phase: float = Field(
        description = "The Greenwich phase lag of the fits' vector average, in degrees",
        in_range    = {"max_value": 360, "min_value": 0}
    )
    phase_difference: float = Field(
        description = (
            "The fits' phase lag less NOAA's, wrapped to the half turn either "
            "side of zero, in degrees"
        ),
        in_range = {"max_value": 180, "min_value": -180}
    )
    station : str = catalog_key()
    years   : int = Field(description="The years of readings fit, one fit apiece", ge=1)

    class Config:
        """
        Refuses a second row for one constituent at one station.
        """

        unique = [KEY, "constituent"]


class ShortenedSchema(TableSchema):
    """
    The shortened table, one row for each constituent `CHECKED` names, NOAA
    station, and low-cost gauge, measuring how far fits over stretches of
    the station's readings as long as the gauge's record depart from the
    constants NOAA publishes.
    """

    amplitude_rmsd: float = Field(
        description = (
            "The root-mean-square difference in meters of the stretches' "
            "amplitudes from NOAA's, empty where no stretch kept the constituent"
        ),
        ge       = 0,
        nullable = True
    )
    constituent: str = Field(
        description = "The constituent's standard name",
        isin        = CHECKED
    )
    days: int = Field(
        description = "The days the gauge's record and each stretch span",
        ge          = 1
    )
    gauge: str = Field(
        description = (
            "The low-cost gauge whose record sets the stretch's length, named as the "
            "station catalog files it"
        )
    )
    phase_rmsd: float = Field(
        description = (
            "The root-mean-square difference in degrees of the stretches' phase "
            "lags from NOAA's, each wrapped to the half turn either side of zero, "
            "empty where no stretch kept the constituent"
        ),
        ge       = 0,
        nullable = True
    )
    resolved: int = Field(
        description = "The stretches whose fit kept the constituent",
        ge          = 0
    )
    station   : str = catalog_key()
    stretches : int = Field(description="The stretches fit", ge=1)

    class Config:
        """
        Refuses a second row for one constituent, station, and gauge.
        """

        unique = [KEY, "gauge", "constituent"]


ConstituentFrame = DataFrame[ConstituentSchema]
GapFrame         = DataFrame[GapSchema]
ModeledFrame     = DataFrame[ModeledSchema]
HeadFrame        = DataFrame[HeadSchema]
OutageFrame      = DataFrame[OutageSchema]
ReferenceFrame   = DataFrame[ReferenceSchema]
ShortenedFrame   = DataFrame[ShortenedSchema]


class Referenced(TypedDict):
    """
    The references and the shortened records one read of each NOAA station's
    series gives, which the analysis graph splits into a step apiece.
    """

    references: ReferenceFrame
    """
    The fit at each NOAA station set against the constants NOAA publishes.
    """

    shortened: ShortenedFrame
    """
    How far fits over records as short as the low-cost gauges' depart from
    those constants.
    """
