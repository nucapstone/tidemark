"""
Holds `Corrections`, every correction tried and set aside, or still open,
which `corrections.toml` in the `tables` folder beside this module declares
beside `Correction`, one correction's question, method, reason, and finding,
and `Figure`, a figure of the shipped tables set beside it. `docs:render`
writes the Findings page's table and the file its widget reads from them,
each figure of the residuals read from the comparison the package ships
rather than typed by hand.
"""

from collections.abc     import Iterable
from importlib.resources import files
from math                import sqrt
from polars              import col
from pydantic            import BaseModel, model_validator
from statistics          import stdev
from tomllib             import loads
from typing              import ClassVar, Literal, Self

from tidemark.analysis.matchup.comparison import Comparison
from tidemark.site.docs.outputs           import Bullets, Table
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.services.schemas    import Fetched

type Measure = Literal["mad", "median", "rmsd"]
"""
Each statistic of a gauge's residuals the comparison ships that a figure
reads.
"""

type Verdict = Literal["failed", "held", "none", "open"]
"""
What a correction came to, `held` for one the site's other pages carry.
"""

type Group = Literal["data", "every", "outside", "moved", "bath", "judging"]
"""
What a correction went after, in the order the page sets the groups out.
"""


class Figure(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One statistic of the residuals at a gauge, as the comparison the package
    ships holds it.
    """

    STATISTICS: ClassVar[dict[Measure, str]] = {
        "mad"    : "a median absolute deviation of",
        "median" : "a median offset of",
        "rmsd"   : "an RMSD of"
    }
    """
    The words each statistic is stated under.
    """

    gauge: str
    """
    The key the station catalog files the gauge under.
    """

    measure: Measure
    """
    The statistic, over the gauge's unscreened passes.
    """

    def said(
        self,
        all_gauges : Iterable[dict[str, object]],
        cycles     : dict[str, str]
    ) -> str:
        """
        Writes the figure as a clause stating the statistic, the gauge, the
        passes it covers, and the cycles of those passes.

        Args:
            all_gauges: Each gauge's row of the residuals the comparison
                        ships.
            cycles: The cycles each gauge's unscreened passes span.
        """
        row    = next(each for each in all_gauges if each[KEY] == self.gauge)
        stated = (
            f"{self.STATISTICS[self.measure]} "
            f"{Comparison.said(row[self.measure])} cm"
        )
        return (
            f"{row['label']} has {stated} over its {row['passes']} passes, "
            f"cycles {cycles[self.gauge]}"
        )


class Correction(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One correction, named for what it changes, with the question it asked,
    what was tried, why, and what it found.
    """

    found: str
    """
    What it found, in a sentence or two.
    """

    group: Group
    """
    What the correction went after.
    """

    key: str
    """
    The word the correction goes by in the page's address and in the file the
    widget reads.
    """

    name: str
    """
    What the correction changes.
    """

    question: str
    """
    The question it asked.
    """

    tried: str
    """
    What was tried, in the order it was done.
    """

    verdict: Verdict
    """
    Whether it failed, is still open, came to no verdict, or held.
    """

    why: str
    """
    Why it was worth trying.
    """

    figures: tuple[Figure, ...] = ()
    """
    The statistics of the shipped residuals the correction would move, each
    read afresh from the tables.
    """

    issue: int | None = None
    """
    The issue that carries the correction where one does.
    """

    studies: tuple[str, ...] = ()
    """
    The key of each study the correction rests on, the study to cite first
    leading.
    """

    def clauses(
        self,
        all_gauges : Iterable[dict[str, object]],
        cycles     : dict[str, str]
    ) -> list[str]:
        """
        Writes each figure as the clause the table and the widget both
        state.

        Args:
            all_gauges: Each gauge's row of the residuals the comparison
                        ships.
            cycles: The cycles each gauge's unscreened passes span.
        """
        return [figure.said(all_gauges, cycles) for figure in self.figures]


class Corrections(BaseModel, extra="forbid", frozen=True):
    """
    Every correction the declaration holds, in the order the page lists them
    within each group.
    """

    GROUPS: ClassVar[dict[Group, str]] = {
        "bath"    : "The River Gauges at Bath",
        "data"    : "New Data",
        "every"   : "Corrections Across Every Gauge",
        "judging" : "Judging a Result",
        "moved"   : "Gauges That Moved",
        "outside" : "Outside Signals"
    }
    """
    The words each group opens on.
    """

    LISTED: ClassVar[tuple[Verdict, ...]] = ("failed", "open", "none", "held")
    """
    What each verdict means, written once for the page's list of verdicts and
    the margin of each correction in its widget.
    """

    MEANINGS: ClassVar[dict[Verdict, str]] = {
        "failed" : "the correction failed a test it was held to or made a gauge worse",
        "held"   : "the correction is carried by the issue or the page its entry links",
        "none"   : "it has not run, or ran without a clear answer",
        "open"   : (
            "it passed some of its tests and waits on one more, or on cycles "
            "the project has held back for it"
        )
    }
    """
    The groups in the order the page sets them out.
    """

    ORDER: ClassVar[tuple[Group, ...]] = (
        "data", "every", "outside", "moved", "bath", "judging"
    )
    """
    The verdicts in the order the page lists them and the widget sets its bars.
    """

    VERDICTS: ClassVar[dict[Verdict, str]] = {
        "failed" : "Failed",
        "held"   : "Held",
        "none"   : "No verdict",
        "open"   : "Still open"
    }
    """
    The words each verdict is written as.
    """

    WORDS: ClassVar[tuple[str, ...]] = (
        "zero", "one", "two", "three", "four", "five",
        "six", "seven", "eight", "nine", "ten"
    )
    """
    Each count up to ten as a word.
    """

    corrections: tuple[Correction, ...]

    def bar(self, catalog: Catalog, comparison: Comparison) -> str:
        """
        Writes the sentence stating how far the five anchors whose datum the
        comparison trusts spread in offset, and the standard error of their
        mean taken across the gauges, the error bar no gain a correction
        reaches across them can be told from.

        Args:
            catalog: The station catalog naming each gauge.
            comparison: The comparison of SWOT with the gauges.
        """
        anchors = comparison.named(catalog).filter(col("anchor") & ~col("uncertain"))
        medians = anchors["median"].to_list()
        passes  = anchors["passes"].sum()
        rmsd    = sqrt(
            (anchors["passes"] * anchors["rmsd"] ** 2).sum() / passes
        )

        return (
            f"The {self.WORDS[anchors.height]} anchors whose datum the comparison "
            f"trusts hold "
            f"{passes} passes, with offsets from {Comparison.said(min(medians))} to "
            f"{Comparison.said(max(medians))} cm and an RMSD of "
            f"{Comparison.said(rmsd)} cm over all of them, so the standard error of "
            f"their mean offset taken across the gauges is "
            f"{Comparison.said(stdev(medians) / sqrt(len(medians)))} cm. "
            f"A gain smaller than that across the anchors cannot be told from none, "
            f"so it bounds every verdict below."
        )

    def cycles(self, comparison: Comparison) -> dict[str, str]:
        """
        Reads the first and last cycle of each gauge's unscreened passes.

        Args:
            comparison: The comparison of SWOT with the gauges.
        """
        return {
            row[KEY]: f"{row['first']} to {row['last']}"
            for row in comparison.traces.filter(~col("screened"))
            .group_by(KEY)
            .agg(
                first = col("cycle_number").min(),
                last  = col("cycle_number").max()
            )
            .to_dicts()
        }

    @model_validator(mode="after")
    def distinct(self) -> Self:
        """
        Holds each correction to a key of its own and a group the page sets
        out, and each one that held to the issue carrying it.
        """
        keys = [correction.key for correction in self.corrections]
        if len(keys) != len(set(keys)):
            raise ValueError("Two corrections share a key.")
        if missing := set(self.GROUPS) - {each.group for each in self.corrections}:
            raise ValueError(f"No correction sits in {sorted(missing)}.")
        if unlinked := [
            each.key
            for each in self.corrections
            if each.verdict == "held" and not each.issue
        ]:
            raise ValueError(f"No issue carries the held corrections {unlinked}.")
        return self

    def document(self, catalog: Catalog, comparison: Comparison) -> dict[str, object]:
        """
        Gathers what the widget draws, each correction in its group, every
        figure written as the sentence the table writes.

        Args:
            catalog: The station catalog naming each gauge.
            comparison: The comparison of SWOT with the gauges.
        """
        rows   = comparison.named(catalog).to_dicts()
        cycles = self.cycles(comparison)

        return {
            "groups"   : {
                key: {
                    "name"        : self.GROUPS[key],
                    "corrections" : [
                        {
                            **correction.model_dump(
                                exclude = {"figures", "group", "issue"}
                            ),
                            "figures" : correction.clauses(rows, cycles),
                            "link"    : (
                                self.issue(correction.issue)
                                if correction.issue
                                else None
                            )
                        }
                        for correction in self.corrections
                        if correction.group == key
                    ]
                }
                for key in self.ORDER
            },
            "meanings" : self.MEANINGS,
            "order"    : list(self.ORDER),
            "verdicts" : self.VERDICTS
        }

    @staticmethod
    def issue(number: int) -> str:
        """
        Writes the address of issue `number` on the repository
        `[project.urls]` names.

        Args:
            number: The issue's number.
        """
        return f"{Fetched.addresses()['Repository']}/issues/{number}"

    def meant(self) -> str:
        """
        Writes the list of verdicts, each under its words and its meaning.
        """
        return str(
            Bullets(
                items = [
                    f"{self.VERDICTS[verdict]} means {self.MEANINGS[verdict]}"
                    for verdict in self.LISTED
                ]
            )
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the declaration the package ships.
        """
        path = files("tidemark.site.docs") / "tables" / "corrections.toml"
        return cls.model_validate(loads(path.read_text(encoding="utf-8")))

    def table(self, catalog: Catalog, comparison: Comparison) -> str:
        """
        Writes every correction as a row of one table, each beside its
        group, its verdict, its question, what it found with the footnote
        of each study it rests on, and the figures of the shipped tables
        it reads.

        Args:
            catalog: The station catalog naming each gauge.
            comparison: The comparison of SWOT with the gauges.
        """
        rows   = comparison.named(catalog).to_dicts()
        cycles = self.cycles(comparison)

        return str(
            Table(
                headers = [
                    "Group", "Correction", "Verdict",
                    "Question", "What It Found", "Shipped Figures"
                ],
                rows = [
                    [
                        self.GROUPS[correction.group],
                        correction.name,
                        self.VERDICTS[correction.verdict],
                        Table.cell(correction.question),
                        (
                            f"[Issue {correction.issue}]"
                            f"({self.issue(correction.issue)})"
                            if correction.verdict == "held"
                            else Table.cell(correction.found)
                            + (
                                f" ([Issue {correction.issue}]"
                                f"({self.issue(correction.issue)}))"
                                if correction.issue
                                else ""
                            )
                        )
                        + "".join(f"[^{key}]" for key in correction.studies),
                        Table.cell("; ".join(correction.clauses(rows, cycles)))
                    ]
                    for correction in self.corrections
                ]
            )
        )
