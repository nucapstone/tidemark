"""
Declares the tables the sweep of the height's settings computes, which
`tidemark run scores` writes under `data/runs/`. `ScoreSchema` holds each
setting's score at each anchor held out and across every anchor at once,
`SpreadScoreSchema` its spread at each gauge `PipelineConfig.spread_gauges`
names, `ChosenSchema` the setting chosen for each anchor on the others, and
`PickSchema` the setting a sweep picks as the default.
"""

from pandera.polars        import Field
from pandera.typing.polars import DataFrame

from tidemark.sources.gauges.frames import KEY, TableSchema, catalog_key


def placed() -> object:
    """
    Declares the column naming a setting by its place among those
    `Grid.settings` yields.
    """
    return Field(
        description = "The setting, by its place among those the sweep's grid yields",
        ge          = 0
    )


class DepartureSchema(TableSchema):
    """
    The columns every table scoring a setting by its departures from the
    network offset carries.
    """

    datum: float = Field(
        description = "The median departure in meters, the anchor's datum error"
    )
    deviation: float = Field(
        description = "The standard deviation of the departures in meters",
        ge          = 0,
        nullable    = True
    )
    mean   : float = Field(description="The mean departure in meters")
    passes : int   = Field(description="The passes the score rests on", ge=1)
    rms    : float = Field(
        description = (
            "The root-mean-square departure in meters from the network offset the "
            "other anchors set"
        ),
        ge = 0
    )
    setting: int = placed()


class ChosenSchema(DepartureSchema):
    """
    The chosen table, one row for each anchor, naming the setting chosen on
    the other anchors alone and the score it takes at the anchor held out.
    """

    station : str   = catalog_key()
    trained : float = Field(
        description = (
            "The root-mean-square departure in meters the setting scored across "
            "the other anchors"
        ),
        ge = 0
    )

    class Config:
        """
        Refuses a second row for one anchor.
        """

        unique = [KEY]


class ScoreSchema(DepartureSchema):
    """
    The scores table, one row for each setting at each anchor held out, and
    one for each setting across every anchor at once.
    """

    station: str = Field(
        description = (
            "Which anchor the row scores, named as the station catalog files it, "
            "empty for the row scoring every anchor at once"
        ),
        nullable = True
    )

    class Config:
        """
        Refuses a second row for one setting at one anchor.
        """

        unique = ["setting", KEY]


class SpreadScoreSchema(TableSchema):
    """
    The spread scores table, one row for each setting at each gauge
    `PipelineConfig.spread_gauges` names, scored by the standard deviation
    of its residuals.
    """

    datum: float = Field(
        description = (
            "The median departure in meters from the median of every anchor's median "
            "residual, the gauge's datum error"
        )
    )
    passes  : int   = Field(description="The passes the spread rests on", ge=1)
    setting : int   = placed()
    spread  : float = Field(
        description = "The standard deviation of the gauge's residuals in meters",
        ge          = 0,
        nullable    = True
    )
    station: str = catalog_key()

    class Config:
        """
        Refuses a second row for one setting at one gauge.
        """

        unique = ["setting", KEY]


class PickSchema(TableSchema):
    """
    The pick table, one row for each choice of the sweep's grid, naming
    the value the setting a sweep picks as the default takes, beside that
    setting's network score, the best score, and the margin it sits within.
    """

    best_rms: float = Field(
        description = "The least network score among the settings scored, in meters",
        ge          = 0
    )
    choice : str  = Field(description="The choice, as the sweep's grid names it")
    fixed  : bool = Field(
        description = (
            "Whether every value of the choice, the picked setting's others held, "
            "scores within the margin"
        )
    )
    margin: float = Field(
        description = "The best network score plus its standard error, in meters",
        ge          = 0
    )
    place: int = Field(
        description = "The place of the value the picked setting takes, simplest first",
        ge          = 0
    )
    rms: float = Field(
        description = "The picked setting's network score in meters",
        ge          = 0
    )
    setting : int = placed()
    value   : str = Field(description="The value the picked setting takes, as JSON")

    class Config:
        """
        Refuses a second row for one choice.
        """

        unique = ["choice"]


ChosenFrame      = DataFrame[ChosenSchema]
PickFrame        = DataFrame[PickSchema]
ScoreFrame       = DataFrame[ScoreSchema]
SpreadScoreFrame = DataFrame[SpreadScoreSchema]
