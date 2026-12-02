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
        left  = (
            f", leaving out {', '.join(aside)}, whose datum is uncertain"
            if aside
            else ""
        )

        return (
            f"SWOT reads {Comparison.said(abs(self.middle))} cm "
            f"{'above' if self.middle >= 0 else 'below'} the gauges at the median "
            f"anchor offset, the median over the {kept.height} anchors "
            f"whose datum the comparison trusts{left}. "
            f"{self.counted(kept, 'anchors')}, {self.drawn}."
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
    def drawn(self) -> str:
        """
        Writes the clause naming the page that draws each counted gauge's
        offset, against zero rather than the median anchor offset.
        """
        return (
            "each offset drawn on [Offsets and Spreads]"
            "(offsets.md#every-gauge-s-offset) against zero rather than against "
            "the median anchor offset"
        )

    @property
    def table(self) -> str:
        """
        Writes the table of each target's offset less the median anchor
        offset beside its median absolute deviation, sorted by label, each
        label linking to the offsets page opened on the gauge, under the
        summary line the page folds it behind.
        """
        table = Table(
            headers = [
                "Gauge", "Offset Less Median", "MAD",
                f"Offset Within {self.GOAL} cm",
                f"MAD Within {self.GOAL} cm"
            ],
            rows = [
                [
                    f"[{gauge['label']}](offsets.md?gauge={gauge[KEY]})",
                    Comparison.said(gauge["shifted"]),
                    Comparison.said(gauge["mad"]),
                    "Yes" if gauge["near"] else "No",
                    "Yes" if gauge["steady"] else "No"
                ]
                for gauge in self.gauges.filter(~col("anchor")).to_dicts()
            ]
        )

        return str(table)

    @property
    def targets(self) -> str:
        """
        Writes the sentence counting the targets within the goal in offset
        and in spread.
        """
        counted = self.counted(self.gauges.filter(~col("anchor")), "targets")

        return f"{counted}, {self.drawn}."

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

    @classmethod
    def read(cls, catalog: Catalog, comparison: Comparison) -> Self:
        """
        Reads the summary from the comparison, naming each gauge through
        the catalog.

        Args:
            catalog: The station catalog naming each gauge.
            comparison: The comparison of SWOT with the gauges.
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
