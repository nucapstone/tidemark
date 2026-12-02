"""
Holds the measurement of how far SWOT departs from each gauge the package
ships, one Parquet file for each product's departure at each gauge, one for
that departure across the gauges under each condition, and one for the jump
it makes across each known change. `Findings` reads those files back and
computes them again from the samples and the series the fetches kept, which
is what `tidemark measure` and the `data:measure` task run.
"""

from pathlib import Path
from polars  import DataFrame, Expr, String, col, concat_str, format, lit, max_horizontal, min_horizontal
from typing  import Self

from tidemark.analysis.matchup.changes    import Kind
from tidemark.analysis.matchup.comparison import reads
from tidemark.analysis.matchup.frames     import Condition, DepartureFrame, JumpFrame, SpreadFrame
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.pipeline.graph     import Graph
from tidemark.analysis.pipeline.promises  import Promises
from tidemark.site.docs.outputs           import Table
from tidemark.site.identity.logs          import pool
from tidemark.site.identity.terminal      import Sheet
from tidemark.sources.gauges.frames       import KEY
from tidemark.sources.gauges.series       import Series
from tidemark.sources.storage.store       import Snapshot
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.origins        import Digests, Origins
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schemas        import Parts


class Findings(Tables):
    """
    How far SWOT departs from the gauges, meaning each product's departure
    at each gauge for each correction and quality band, that departure
    across the gauges under each condition, and the jump it makes across
    each switch in SWOT's processing and each change to a gauge's sensor.

    Constructing one validates each table against its schema.
    """

    departures : DepartureFrame
    jumps      : JumpFrame
    spreads    : SpreadFrame

    @property
    def document(self) -> dict[str, object]:
        """
        Writes what the site's spread figure draws, one row for each
        product, correction, condition, and bin but the processing baseline,
        with the median absolute deviation in centimeters and the share
        beyond three of them as a percentage, beside the gauges, the passes,
        and the samples behind it.

        Returns:
            One list per column under `spreads`, its rows ordered by
            product, correction, condition, and bin.
        """
        spreads = (
            self.spreads.filter(col("condition") != Condition.BASELINE)
                .with_columns((col("mad", "beyond") * 100).round(1))
                .sort("level", "file", "corrected", "condition", "bin")
                .to_dict(as_series=False)
        )

        return {"spreads": spreads}

    @property
    def jumped(self) -> dict[str, object]:
        """
        Writes what the site's jumps figure draws, one row for each change,
        product, and correction at each gauge and across the gauges, the
        jump and its interval in centimeters and the days the change spans
        as dates.

        Returns:
            One list per column under `jumps`, its rows in the order the
            table keeps, by the change's first day, the change, the level,
            and the gauge, the row across the gauges first, then the file
            and the correction.
        """
        jumps = (
            self.jumps.with_columns(
                (col("jump", "low", "high") * 100).round(1),
                col("start", "end").dt.to_string()
            )
            .to_dict(as_series=False)
        )

        return {"jumps": jumps}

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark measure` closes on, naming
        its file, how many rows it holds, what one row is, and how many
        samples the rows rest on, counting the rows without the correction
        alone, since the rows with it read the same samples.
        """
        departures = self.departures.filter(corrected=False)
        spreads    = self.spreads.filter(condition=Condition.ALL, corrected=False)

        return self.tabled(
            {
                "departures" : (
                    "gauge and product",
                    f"{departures['samples'].sum():,} samples"
                ),
                "jumps"      : (
                    "change, gauge, and product",
                    f"{self.jumps['change'].n_unique():,} changes"
                ),
                "spreads"    : (
                    "condition and bin",
                    f"{spreads['samples'].sum():,} samples"
                )
            }
        )

    def changed(self, labels: DataFrame, sensor: bool) -> str:
        """
        Writes the jumps across each change to a gauge's sensor at each
        gauge it touches, or across each switch in SWOT's processing
        over every gauge together, as a table of one row for each change
        and product, the passes on either side with the product's last
        correction applied beside the jump with it applied and left out,
        each as `labeled` writes it beside its 95% interval.

        Args:
            labels: The label the site gives each gauge, under `label`,
                    beside its key.
            sensor: Whether the table covers the sensor changes or the
                    processing switches.
        """
        named   = {"Applied": True, "Left Out": False}
        widened = (
            self.labeled(labels)
            .filter(
                (col("kind") == Kind.SENSOR) == sensor,
                col(KEY).is_not_null() == sensor
            )
            .with_columns(
                format("{} ({} to {})", "said_jump", "said_low", "said_high").alias(
                    "said"
                )
            )
            .sort("corrected", descending=True)
            .group_by("change", "label", "product", maintain_order=True)
            .agg(
                col("start", "end", "days", "before", "after").first(),
                *(
                    (
                        col("said").filter(col("corrected") == applied)
                                   .first()
                                   .alias(header)
                    )
                    for header, applied in named.items()
                )
            )
            .sort("start", "label", "product", descending=[False, False, True])
        )

        return str(
            Table(
                headers = [
                    "Change",
                    *(["Gauge"] if sensor else []),
                    "Product", "From", "To", "Window", "Passes",
                    *named
                ],
                rows = [
                    [
                        row["change"],
                        *([row["label"]] if sensor else []),
                        row["product"],
                        str(row["start"]),
                        str(row["end"]),
                        f"{row['days']} days",
                        f"{row['before']} and {row['after']}",
                        *(row.get(header) or "" for header in named)
                    ]
                    for row in widened.iter_rows(named=True)
                ]
            )
        )

    @classmethod
    def computed(
        cls,
        graph    : Graph | None   = None,
        recorded : Origins | None = None,
        *,
        update   : bool           = True
    ) -> Self:
        """
        Computes every table from the samples and the series the fetches
        kept, through `graph`, or through the analysis graph over the
        default each setting declares, reading back each table the graph's
        cache keeps under the same key.

        Where `recorded` names what the measurement was built from, the
        samples table is brought up to date under `update` and read from the
        samples of the SWOT parts it names alone, and each gauge's series
        up to the newest reading it names, as `Origins.series` builds them,
        each handed to every step reading `samples` or `series` in place of
        that step.

        Args:
            graph: The graph computing the tables.
            recorded: The record of what the measurement was built from.
            update: Whether to bring the samples table up to date, which
                    removes the samples of every part the store lacks.
        """
        graph     = graph or Graph.over()
        overrides = {}

        if recorded and recorded.measure:
            table = Samples.over(config=graph.config)

            if update:
                with pool() as cores:
                    table.update(cores)

            overrides["samples"] = table.narrowed(
                recorded.names("measure", table.fetches)
            )
            overrides["series"] = list(map(Snapshot.of, recorded.series("measure")))
            overrides["gnss"]   = Snapshot.of(recorded.gnss("measure"))

        return super().computed(graph, overrides)

    @staticmethod
    def holds() -> Expr:
        """
        Reads whether each jump's 95% interval holds zero.
        """
        return col("low").le(0) & col("high").ge(0)

    def labeled(self, labels: DataFrame) -> DataFrame:
        """
        Sets beside each jump the label the site gives its gauge, under
        `label`, the product it was measured on as the site names it, under
        `product`, and the jump and the ends of its interval as `said`
        writes them, under `said_jump`, `said_low`, and `said_high`.

        Args:
            labels: The label the site gives each gauge, under `label`,
                    beside its key.
        """
        return self.jumps.with_columns(
            *(self.said(col(name)).alias(f"said_{name}") for name in (
                "jump", "low", "high"
            )),
            product = concat_str(
                lit("Level "),
                col("level").str.slice(1),
                lit(" "),
                col("file")
            )
        ).join(labels, how="left", on=KEY)

    @staticmethod
    def parts(
        config  : PipelineConfig | None = None,
        digests : Digests | None        = None
    ) -> dict[Parts | Series, list[Path]]:
        """
        Gathers what a rebuild reads under `config`, or under the default
        settings, which `tidemark measure` records: every part of each file
        the samples table is read from, or each part `digests` names where
        it is given, and the ranges of each gauge's series the catalog names
        that `tidemark fetch gauges` kept, as `reads` gathers them.
        """
        return reads(Samples.over(config=config).fetches, digests)

    @staticmethod
    def passes() -> list[Expr]:
        """
        Reads the fewest and the most passes on either side of the jumps.
        """
        return [
            min_horizontal("before", "after").min().alias("fewest"),
            max_horizontal("before", "after").max().alias("most")
        ]

    def raised(self, labels: DataFrame) -> str:
        """
        Writes the paragraph the jumps page opens its sensor changes on,
        whether each 95% interval of a sensor change holds zero with the
        correction applied, the jump at each sensor, named as its gauge's
        label names it after the place, and the fewest and the most passes
        on either side.

        Args:
            labels: The label the site gives each gauge, under `label`,
                    beside its key.
        """
        rows = self.labeled(labels).filter(col("kind") == Kind.SENSOR, "corrected")
        held = rows.select(self.holds().all()).item()
        each = (
            rows.sort("label")
                .select(
                    format(
                        "the {} sensor's residual moving by {} cm",
                        col("label").str.split(", ").list.last(),
                        "said_jump"
                    )
                )
                .to_series()
                .to_list()
        )
        fewest, most = rows.select(self.passes()).row(0)

        return (
            f"Raising both sensors at Machias "
            f"{'left zero inside' if held else 'moved zero outside'} each gauge's "
            f"95% interval with the crossover correction applied, "
            f"{Promises.listed(each)} over {fewest} to {most} passes a side, whereas "
            f"the Level 3 product holds too few passes at Machias to reach "
            f"`min-passes` on at least one side."
        )

    @staticmethod
    def said(value: Expr) -> Expr:
        """
        Writes a length in meters as centimeters to a tenth, with a true
        minus sign.
        """
        return (
            (value * 100).round(1)
                         .cast(String)
                         .str.replace_all("-", "\N{MINUS SIGN}")
        )

    def switched(self, labels: DataFrame) -> str:
        """
        Writes the paragraph the jumps page sets above its table of the
        processing switches, the largest jump across every gauge with the
        correction applied and whether each interval holds zero, the largest
        with the correction left out beside its interval, the fewest and
        the most passes on either side at each gauge and across every gauge,
        and each jump at a gauge whose interval leaves out zero with the
        correction applied.

        Args:
            labels: The label the site gives each gauge, under `label`,
                    beside its key.
        """
        rows          = self.labeled(labels).filter(col("kind") != Kind.SENSOR)
        across        = rows.filter(col(KEY).is_null())
        largest, held = across.filter("corrected").select(
            self.said(col("jump").abs().max()),
            self.holds().all()
        ).row(0)
        product, dropped, jump, near, far = (
            across.filter(~col("corrected"))
                  .sort(col("jump").abs())
                  .tail(1)
                  .select(
                      "product",
                      col("jump").lt(0).alias("dropped"),
                      self.said(col("jump").abs()),
                      self.said(min_horizontal(col("low", "high").abs())).alias("near"),
                      self.said(max_horizontal(col("low", "high").abs())).alias("far")
                  )
                  .row(0)
        )
        each        = rows.filter(col(KEY).is_not_null())
        fewer, more = each.select(self.passes()).row(0)
        least, most = across.select(self.passes()).row(0)
        outside     = (
            each.filter("corrected", ~self.holds())
                .sort("label", "level")
                .select(
                    format(
                        "- {} cm on {} at {}, over {} passes before and {} after",
                        "said_jump",
                        "product",
                        "label",
                        "before",
                        "after"
                    )
                )
                .to_series()
                .to_list()
        )

        return (
            f"With each product's last correction applied, no switch from "
                f"reprocessed to forward passes moves SWOT less the gauge across "
                f"every gauge by more than {largest} cm, and "
                f"{'each' if held else 'not every'} 95% interval holds zero. With the "
                f"correction left out, the {product} heights "
                f"{'drop' if dropped else 'rise'} by {jump} cm across the switch, by "
                f"between {near} and {far} cm, so the crossover correction of the "
                f"forward passes takes up a step their uncorrected heights make. The "
                f"jump at each gauge spreads wider, since its windows hold {fewer} to "
                f"{more} passes where the windows across every gauge hold {least} to "
                f"{most}, and with the correction applied the jumps below leave zero "
                f"outside their intervals:\n\n"
            + "\n".join(outside)
        )
