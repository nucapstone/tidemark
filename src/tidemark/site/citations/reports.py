"""
Holds `Reported`, the error one study in `docs/references.bib` reports for
SWOT's heights against a reference of its own, and `Goal`, the uncertainty
a survey of a sensor is designed to stay under, beside `Reports`, every such
figure the talks under `docs/classroom/presentations/` draw. `docs:render`
writes them to `docs/.vitepress/lib/rendered/reported.json` beside the names
and the year each study is cited by.
"""

from pydantic import BaseModel, Field
from typing   import Literal, Self

from tidemark.site.citations.schemas import Bibliography


class Goal(BaseModel, extra="forbid", frozen=True):
    """
    The total vertical uncertainty, in centimeters, a survey of a sensor's
    elevation is designed to stay under, as the study it is cited to states
    it.
    """

    key         : str
    centimeters : float = Field(gt=0)


class Reported(BaseModel, extra="forbid", frozen=True):
    """
    The error one study reports, in centimeters, under the statistic it
    reports it as, across what it compared.
    """

    key: str
    """
    The study's key in `docs/references.bib`.
    """

    scope: str
    """
    What the study compared SWOT's heights against, in a few words.
    """

    statistic: Literal["RMS", "SD"]
    """
    How the error is measured, as a root mean square or as the standard
    deviation of the differences.
    """

    centimeters: float = Field(gt=0)
    """
    The error the study reports across everything it compared.
    """

    corrected: float | None = Field(default=None, gt=0)
    """
    The error once the study removes each gauge's own constant offset, where
    it reports one.
    """


class Reports(BaseModel, extra="forbid", frozen=True):
    """
    Every study's reported error the talks draw, and the survey's goal they
    are read against, each cited to its entry in `docs/references.bib`.
    """

    goal     : Goal
    reported : list[Reported]

    @property
    def listed(self) -> dict[str, object]:
        """
        Sets out the goal and each figure the way a talk reads them, each
        beside the authors, the first surname, and the year its study is
        cited by.

        Raises:
            KeyError: Where a figure names a key no entry in the
                      bibliography holds.
        """
        studies = Bibliography.shipped().studies

        def cited(figure: Goal | Reported) -> dict[str, object]:
            study = studies[figure.key]
            return figure.model_dump() | {
                "authors" : study.authors,
                "surname" : study.names[0],
                "year"    : study.year
            }

        return {
            "goal"     : cited(self.goal),
            "reported" : [cited(figure) for figure in self.reported]
        }

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares each figure, every one checked against the study's own
        words at the place its comment names.
        """
        return cls(
            # The SECOORA protocol the stakeholder's surveys follow, page 5.
            goal     = Goal(centimeters=5, key="baranes2026"),
            reported = [
                # The 12 NOAA CO-OPS stations pooled, page 393.
                Reported(
                    centimeters = 29.5,
                    key         = "fan2026",
                    scope       = "12 NOAA gauges",
                    statistic   = "RMS"
                ),
                # Every gauge less each site's slope, then its offset too, section 3.5.
                Reported(
                    centimeters = 13.7,
                    corrected   = 10.1,
                    key         = "lichtman2025",
                    scope       = "Severn estuary",
                    statistic   = "RMS"
                ),
                # The 98 matchups within 3 km, page 5, and their STD, page 6.
                Reported(
                    centimeters = 13,
                    key         = "rong2026",
                    scope       = "98 matchups",
                    statistic   = "SD"
                ),
                # The nine GNSS buoys in Bass Strait combined, section 5.1.
                Reported(
                    centimeters = 3.33,
                    key         = "hay2025",
                    scope       = "against buoys",
                    statistic   = "SD"
                )
            ]
        )
