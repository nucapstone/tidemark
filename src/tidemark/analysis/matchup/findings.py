"""
Holds the measurement of how far SWOT departs from each gauge the package
ships, one Parquet file for each product's departure at each gauge and one
for that departure across the gauges under each condition. `Findings` reads
those files back and computes them again from the samples and the series
the fetches kept, which is what `tidemark measure` and the `data:measure`
task run.
"""

from pathlib import Path
from polars  import col
from typing  import Self

from tidemark.analysis.matchup.comparison import reads
from tidemark.analysis.matchup.frames     import Condition, DepartureFrame, SpreadFrame
from tidemark.analysis.pipeline.config    import PipelineConfig
from tidemark.analysis.pipeline.graph     import Graph
from tidemark.site.identity.logs          import pool
from tidemark.site.identity.terminal      import Sheet
from tidemark.sources.gauges.series       import Series
from tidemark.sources.storage.tables      import Tables
from tidemark.sources.swot.origins        import Origins
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schemas        import Parts


class Findings(Tables):
    """
    How far SWOT departs from the gauges, meaning each product's departure
    at each gauge for each correction and quality band, and that departure
    across the gauges under each condition.

    Constructing one validates each table against its schema.
    """

    departures : DepartureFrame
    spreads    : SpreadFrame

    @property
    def document(self) -> dict[str, object]:
        """
        Writes what the site's spread figure draws, one entry for each
        product, correction, condition, and bin but the processing baseline,
        with the median absolute deviation in centimeters and the share
        beyond three of them as a percentage, beside the gauges, the passes,
        and the samples behind it.

        Returns:
            The entries under `spreads`, ordered by product, correction,
            condition, and bin.
        """
        spreads = (
            self.spreads.filter(col("condition") != Condition.BASELINE)
                .with_columns((col("mad", "beyond") * 100).round(1))
                .sort("level", "file", "corrected", "condition", "bin")
                .to_dicts()
        )

        return {"spreads": spreads}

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
                "spreads"    : (
                    "condition and bin",
                    f"{spreads['samples'].sum():,} samples"
                )
            }
        )

    @classmethod
    def computed(cls, graph: Graph | None = None, recorded: Origins | None = None) -> Self:
        """
        Computes every table from the samples and the series the fetches
        kept, through `graph`, or through the analysis graph over the
        default each setting declares, reading back each table the graph's
        cache keeps under the same key.

        Where `recorded` names what the measurement was built from, the
        samples table is brought up to date and read from the samples of the
        SWOT parts it names alone, handed to every step reading `samples` in
        place of that step.
        """
        graph     = graph or Graph.over()
        overrides = {}

        if recorded and recorded.measure:
            table = Samples.over(config=graph.config)

            with pool() as cores:
                table.update(cores)

            overrides["samples"] = table.narrowed(
                recorded.names("measure", table.fetches)
            )

        return super().computed(graph, overrides)

    @staticmethod
    def parts(config: PipelineConfig | None = None) -> dict[Parts | Series, list[Path]]:
        """
        Gathers what a rebuild reads under `config`, or under the default
        settings, which `tidemark measure` records: every part of each
        file the samples table is read from, and the ranges of each gauge's
        series the catalog names that `tidemark fetch gauges` kept, as a
        `Snapshot` lists them, each under the fetch or the series keeping
        it, leaving out any keeping nothing.
        """
        return reads(Samples.over(config=config).fetches)
