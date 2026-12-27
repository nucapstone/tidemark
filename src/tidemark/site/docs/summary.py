"""
Holds `Summary`, the answer the findings summary page gives, which
`docs:render` writes from the network fit the package ships, so no figure on
the page is typed by hand.
"""

from polars   import DataFrame, col
from pydantic import BaseModel, InstanceOf
from typing   import ClassVar, Self

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.analysis.pipeline.promises  import Promises
from tidemark.site.docs.outputs           import Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


class Summary(BaseModel, extra="forbid", frozen=True):
    """
    The anchors' held-out elevations and each target's fitted elevation
    beside its interval, and whether each falls within the goal, the form
    the summary page states the answer in.
    """

    GOAL: ClassVar[int] = 5
    """
    The five centimeters a field survey's protocol is designed to hold the
    total vertical uncertainty under.
    """

    anchors: InstanceOf[DataFrame]
    """
    One row for each anchor held out, sorted by label, with its label, the
    held-out elevation less the zero point under `difference`, the ends of
    its interval less the zero point under `low` and `high`, and whether the
    zero point falls inside it under `covered`, every difference in
    centimeters.
    """

    targets: InstanceOf[DataFrame]
    """
    One row for each target, sorted by label, with its key, its label, the
    network's elevation at it under `elevation` and the ends of its interval
    under `low` and `high` in centimeters, empty where the fit holds no row
    for it or no anchor reaches it, whether an anchor reaches it under
    `placed`, empty where the fit holds no row, and whether the ends sit
    within the goal of the elevation under `near`.
    """

    @property
    def concluded(self) -> str:
        """
        Writes the sentences stating how many targets hold their interval
        within the goal of their elevation, how many fall outside it or have
        no elevation, and that surveyed target elevations are unavailable so
        direct accuracy against surveys rests on the held-out anchors.
        """
        targets = self.targets
        near    = targets.filter(col("near")).height
        left    = targets.height - self.fitted.height

        return (
            f"{near} of the {targets.height} targets hold both ends of the 95% "
            f"interval of their elevation within {self.GOAL} cm of it, the bar the "
            f"survey protocol is designed to hold the total vertical uncertainty "
            f"under[^baranes2026], and the other "
            f"{targets.height - near} do not, {left} of them with no elevation "
            f"to give. Field-surveyed sensor elevations for these targets are not "
            f"available to compare against, so direct accuracy against surveys "
            f"rests on [Held-Out Accuracy at the Anchors](accuracy.md)."
        )

    @property
    def counted(self) -> str:
        """
        Writes the sentence counting the targets the fit holds an elevation
        for and the targets whose interval sits within the goal, naming each
        target the fit leaves out and where the page traces why.
        """
        absent   = self.targets.filter(col("placed").is_null())
        screen   = absent.filter("drawn")["label"].to_list()
        unpaired = absent.filter(~col("drawn"))["label"].to_list()
        apart    = self.targets.filter(~col("placed"))["label"].to_list()
        out      = "".join(
            [
                (
                    f", and leaves out {' and '.join(screen)}, whose gauge reads "
                    f"the brook rather than the harbor, as [The Brook Against the "
                    f"Harbor](statistics.md#the-brook-against-the-harbor) sets "
                    f"out, so no pass over it enters the fit"
                )
                if screen
                else "",
                f", and holds no pass to fit over {' and '.join(unpaired)}"
                if unpaired
                else "",
                (
                    f", and holds no elevation for {' and '.join(apart)}, which no "
                    f"anchor reaches through the passes it shares with others"
                )
                if apart
                else ""
            ]
        )

        return (
            f"The fit sets {self.fitted.height} of the {self.targets.height} "
            f"targets' elevations, {self.targets.filter(col('near')).height} "
            f"of them with the ends of the 95% interval within {self.GOAL} cm of the "
            f"elevation{out}."
        )

    @property
    def fitted(self) -> DataFrame:
        """
        The rows of `targets` the fit holds an elevation for.
        """
        return self.targets.drop_nulls("elevation")

    @property
    def held(self) -> str:
        """
        Writes the sentences stating how many anchors the fit holds, each
        one's held-out elevation less its zero point in centimeters ahead
        of its label, how many sit within the goal of it, and how many zero
        points fall inside the 95% interval.
        """
        anchors = self.anchors
        near    = anchors.filter(col("difference").abs() <= self.GOAL).height
        covered = anchors["covered"].drop_nulls()
        each    = Promises.listed(
            [
                f"{Comparison.said(row['difference'])} cm at {row['label']}"
                for row in anchors.to_dicts()
            ]
        )

        return (
            f"The network fit holds {anchors.height} anchors and reads each from "
            f"its own passes with the sensors at its place held out. The held-out "
            f"elevation less the zero point comes to {each}, with {near} of "
            f"{anchors.height} within {self.GOAL} cm, and the zero point falls "
            f"inside the 95% interval at {covered.sum()} of {len(covered)}, as "
            f"[Held-Out Accuracy at the Anchors](accuracy.md) tabulates."
        )

    @property
    def table(self) -> str:
        """
        Writes the table of each target's elevation and the ends of its
        interval in centimeters beside whether they sit within the goal,
        sorted by label, each label linking to the offsets page opened on
        the gauge, with a dash where the fit holds no row for it.
        """
        table = Table(
            headers = ["Gauge", "Elevation", "Low", "High", f"Within {self.GOAL} cm"],
            rows    = [
                [
                    f"[{gauge['label']}](offsets.md?gauge={gauge[KEY]})",
                    *(
                        [
                            Comparison.said(gauge[each])
                            for each in ("elevation", "low", "high")
                        ]
                        if gauge["elevation"] is not None
                        else ["—"] * 3
                    ),
                    "Yes" if gauge["near"] else "No"
                ]
                for gauge in self.targets.to_dicts()
            ]
        )

        return str(table)

    @classmethod
    def read(
        cls,
        accuracy   : Accuracy,
        catalog    : Catalog,
        comparison : Comparison,
        neighbors  : Neighbors
    ) -> Self:
        """
        Reads the summary from the network fit, naming each gauge through
        the catalog and the comparison.

        Args:
            accuracy: The network fit.
            catalog: The station catalog naming each gauge.
            comparison: The comparison of SWOT with the gauges.
            neighbors: Each gauge set beside a neighbor, whose drawn gauges
                       read the brook rather than the harbor.
        """
        named = comparison.named(catalog).select(KEY, "anchor", "label")
        folds = accuracy.folds.select(
            KEY,
            difference = col("difference") * 100,
            low        = (col("low") - col("reference")) * 100,
            high       = (col("high") - col("reference")) * 100,
            covered    = col("covered")
        )
        fits = accuracy.fits.select(
            KEY,
            elevation = (col("elevation") * 100).fill_nan(None),
            low       = (col("low") * 100).fill_nan(None),
            high      = (col("high") * 100).fill_nan(None),
            placed    = col("placed")
        )

        return cls(
            anchors = (
                named.filter("anchor")
                     .join(folds, on=KEY)
                     .drop("anchor", KEY)
                     .sort("label")
            ),
            targets = (
                named.filter(~col("anchor"))
                     .join(fits, how="left", on=KEY)
                     .with_columns(drawn=col(KEY).is_in(neighbors.drawn))
                     .with_columns(
                         near = (
                             (col("high") - col("elevation")).round(1).le(cls.GOAL)
                             & (col("elevation") - col("low")).round(1).le(cls.GOAL)
                         ).fill_null(False)
                     )
                     .drop("anchor")
                     .sort("label")
            )
        )
