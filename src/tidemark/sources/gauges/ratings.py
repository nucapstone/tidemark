"""
Holds the Coastal Dynamics Lab's rating of each gauge the station catalog
covers, which `ratings.toml` in the `tables` folder beside this module
records and which the comparison of SWOT with the gauges reads to decide
which gauges it keeps and which it marks.
"""

from enum                import StrEnum, auto
from importlib.resources import files
from polars              import DataFrame, Date, String
from pydantic            import BaseModel
from tomllib             import loads
from typing              import Self

from tidemark.analysis.pipeline.config import Days
from tidemark.sources.gauges.frames    import KEY


class Damage(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One period the lab records a gauge as damaged or out of place.
    """

    days: Days
    """
    The first and the last day of the period, both taken whole.
    """

    reason: str
    """
    What the lab records as damaged or moved, in its words where it gave them.
    """


class Survey(StrEnum):
    """
    The methods the lab names for surveying a gauge, where a base station on
    a benchmark corrects the receiver at the gauge under `BENCHMARK`, and a
    real-time network of Continuously Operating Reference Stations corrects
    it under `NETWORK`.
    """

    BENCHMARK = auto()
    NETWORK   = auto()


class Tier(StrEnum):
    """
    The tiers the lab rates a gauge in, where a gauge it does not trust is
    dropped from the comparison and every other gauge stays in it.
    """

    DROPPED = auto()
    HIGH    = auto()
    LOWER   = auto()
    PENDING = auto()


class Rating(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The lab's rating of one gauge.
    """

    reason: str
    """
    Each period the lab records the gauge as damaged or out of place, whose
    passes the network fit leaves out.
    """

    station: str
    """
    Why the gauge sits in its tier, in the lab's words where it gave them.
    """

    tier: Tier
    """
    The key the station catalog files the gauge under.
    """

    damaged: list[Damage] = []
    """
    The tier the lab rates the gauge in.
    """

    survey: Survey | None = None
    """
    The method the lab names for the gauge's survey, or `None` where it names
    none.
    """


class Ratings(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The lab's rating of every gauge, as `ratings.toml` records it.
    """

    ratings: list[Rating]
    """
    One rating per gauge.
    """

    @property
    def damaged(self) -> DataFrame:
        """
        Lays each period the lab records a gauge as damaged or out of place
        out as a table, one row per period, holding the `station` key, the
        `start` and `end` days, and the `reason`.
        """
        return DataFrame(
            [
                {
                    "end"    : period.days.end,
                    "reason" : period.reason,
                    "start"  : period.days.start,
                    KEY      : rating.station
                }
                for rating in self.ratings
                for period in rating.damaged
            ],
            schema = {
                "end"    : Date,
                "reason" : String,
                "start"  : Date,
                KEY      : String
            }
        )

    @property
    def dropped(self) -> list[str]:
        """
        Names each gauge the lab does not trust, which the comparison of
        SWOT with the gauges leaves out.
        """
        return [
            rating.station
            for rating in self.ratings
            if rating.tier is Tier.DROPPED
        ]

    @property
    def frame(self) -> DataFrame:
        """
        Lays the ratings out as a table, one row per gauge, holding the
        `station` key, the `tier`, the `survey`, and the `reason`.
        """
        return DataFrame([rating.model_dump() for rating in self.ratings]).select(
            KEY,
            "tier",
            "survey",
            "reason"
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the ratings the package ships in `ratings.toml`.
        """
        path = files("tidemark.sources.gauges") / "tables" / "ratings.toml"

        return cls.model_validate(loads(path.read_text()))
