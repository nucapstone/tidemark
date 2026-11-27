"""
Holds `Summary`, the answer the findings summary page gives, which
`docs:render` writes from the comparison the package ships, so no figure on
the page is typed by hand.
"""

from polars   import DataFrame, col
from pydantic import BaseModel, InstanceOf
from typing   import ClassVar, Self

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.site.docs.outputs           import Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


class Summary(BaseModel, extra="forbid", frozen=True):
    """
    Each gauge's offset less the median anchor offset beside its median
    absolute deviation, and whether each falls within the goal, the form the
    summary page states the answer in.
    """

    GOAL: ClassVar[int] = 5
    """
    The five centimeters a field survey's protocol is designed to hold the
    total vertical uncertainty under, as the offsets figure draws it.
    """

    gauges: InstanceOf[DataFrame]
    """
    One row for each gauge the comparison summarizes, sorted by label, with
    its key, whether it anchors, whether its datum is uncertain, its label,
    its median absolute deviation, its offset less the median anchor offset
    under `shifted`, and whether that offset and that deviation each fall
    within the goal, under `near` and `steady`, every difference in
    centimeters.
    """

    middle: float
    """
    The median anchor offset, the median over every anchor whose NAVD 88
    offset the comparison trusts of that anchor's median residual.
    """

    @classmethod
    def read(cls, comparison: Comparison, catalog: Catalog) -> Self:
        """
        Reads the summary from the comparison, naming each gauge through the
        catalog.

        Args:
            comparison: The comparison of SWOT with the gauges.
            catalog: The station catalog naming each gauge.
        """
        named  = comparison.named(catalog)
        middle = named.filter(col("anchor") & ~col("uncertain"))["median"].median()

        return cls(
            gauges = named.select(
                KEY,
                "anchor",
                "label",
                "mad",
                "uncertain",
                shifted = col("median") - middle
            )
            .with_columns(
                near   = col("shifted").abs() <= cls.GOAL,
                steady = col("mad") <= cls.GOAL
            )
            .sort("label"),
            middle = middle
        )

    @property
    def anchors(self) -> str:
        """
        Writes the sentence stating the median anchor offset, how many
        anchors it is the median over, and how many of them sit within the
        goal of it in offset and in spread, naming the anchor it sets aside
        where one's datum is uncertain.
        """
        kept  = self.gauges.filter(col("anchor") & ~col("uncertain"))
        aside = self.gauges.filter(col("anchor") & col("uncertain"))["label"].to_list()
        left  = f", leaving out {', '.join(aside)}, whose datum is uncertain" if aside else ""

        return (
            f"SWOT reads {self.said(abs(self.middle))} cm "
            f"{'above' if self.middle >= 0 else 'below'} the gauges at the median "
            f"anchor offset, the median over the {kept.height} anchors "
            f"whose datum the comparison trusts{left}. {self.counted(kept, 'anchors')}, "
            f"{self.drawn}."
        )

    @property
    def concluded(self) -> str:
        """
        Writes the sentence stating how many targets hold both their offset
        and their deviation within the goal and how many fall outside it on
        one or both.
        """
        targets = self.gauges.filter(~col("anchor"))
        both    = targets.filter(col("near") & col("steady")).height

        return (
            f"{both} of the {targets.height} targets hold both their offset less "
            f"the median anchor offset and their median absolute deviation within "
            f"{self.GOAL} cm, the bar the survey protocol is designed to hold the "
            f"total vertical uncertainty under[^baranes2026], and the other "
            f"{targets.height - both} fall outside it on one or both."
        )

    @property
    def targets(self) -> str:
        """
        Writes the sentence counting the targets within the goal in offset
        and in spread, over the table of each target's offset less the median
        anchor offset beside its median absolute deviation, sorted by label,
        each label linking to the offsets page opened on the gauge.
        """
        targets = self.gauges.filter(~col("anchor"))
        table   = Table(
            headers = [
                "Gauge",
                "Offset Less Median",
                "MAD",
                f"Offset Within {self.GOAL} cm",
                f"MAD Within {self.GOAL} cm"
            ],
            rows = [
                [
                    f"[{gauge['label']}](offsets.md?gauge={gauge[KEY]})",
                    self.said(gauge["shifted"]),
                    self.said(gauge["mad"]),
                    "Yes" if gauge["near"] else "No",
                    "Yes" if gauge["steady"] else "No"
                ]
                for gauge in targets.to_dicts()
            ]
        )

        return f"{self.counted(targets, 'targets')}, {self.drawn}.\n\n{table}"

    @property
    def drawn(self) -> str:
        """
        Writes the clause naming the page that sets each count's gauges
        beside the median anchor offset.
        """
        return "as [Offsets and Spreads](offsets.md#every-gauge-s-offset) sets each beside it"

    def counted(self, gauges: DataFrame, noun: str) -> str:
        """
        Writes how many of `gauges` sit within the goal of the median anchor
        offset and how many of those hold their deviation within it too.

        Args:
            gauges: The rows of `self.gauges` to count.
            noun: What the rows are, in the plural.
        """
        near = gauges.filter(col("near"))
        both = near.filter(col("steady")).height

        return (
            f"Of the {gauges.height} {noun}, {near.height} sit within {self.GOAL} cm "
            f"of the median anchor offset, {both} of them with a median absolute "
            f"deviation within {self.GOAL} cm too"
        )

    @staticmethod
    def said(value: float) -> str:
        """
        Writes `value` to a tenth, with a true minus sign.

        Args:
            value: A difference in centimeters.
        """
        return Comparison.said(value)
