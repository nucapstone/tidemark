"""
Holds the comparison of SWOT with the gauges the package ships, one Parquet
file for each gauge's summary of its residuals, one for the readings each
screen removes, and one tracing each pass at each gauge from the ellipsoid
to its residual. `Comparison` reads those files back and computes them again
from the passes and the series the fetches kept, which is what `tidemark
compare` and the `data:compare` task run, and `docs:render` writes what the
site's residuals figure draws from them.
"""

from collections.abc import Iterable
from pathlib         import Path
from polars          import col
from typing          import Self

from tidemark.analysis.matchup.frames  import ResidualFrame, ScreenFrame, TraceFrame
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.site.identity.logs       import pool
from tidemark.site.identity.terminal   import Sheet
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.series    import Series
from tidemark.sources.storage.store    import Snapshot
from tidemark.sources.storage.tables   import Tables
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Parts, Subset


class Comparison(Tables):
    """
    The comparison of SWOT with the gauges, meaning each gauge's median
    residual, the median absolute deviation, and the passes behind them
    beside the lab's rating of the gauge, the readings each screen removes
    from each gauge's series, and each pass at each gauge traced through
    every step its height took to NAVD 88.

    Constructing one validates each table against its schema.
    """

    residuals : ResidualFrame
    screens   : ScreenFrame
    traces    : TraceFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on, naming
        its file, how many rows it holds, what one row is, and a note read
        from the table: how many passes the residuals rest on and how many
        readings the screens remove.
        """
        notes = {
            "residuals" : ("gauge", f"{self.residuals['passes'].sum():,} passes"),
            "screens"   : (
                "screen",
                f"{self.screens['removed'].sum():,} readings removed"
            ),
            "traces"    : (
                "pass at a gauge",
                f"{self.traces['northbound'].sum():,} northbound"
            )
        }

        return self.tabled(notes)

    @property
    def traced(self) -> dict[str, object]:
        """
        Writes what the site's findings figures draw of each pass at each
        gauge, every step its height took to NAVD 88, the gauge's level, the
        residual, and the height's uncertainty in centimeters, beside the
        instant to the minute, the cycle, the pass, the product, and whether
        the satellite flew north.

        Returns:
            Each column under its name in `passes`, one value per pass at a
            gauge, ordered by gauge and then by instant.
        """
        centimeters = (
            "frame_shift", "geoid_height", "height_ellipsoid",
            "height_navd88", "height_navd88_2010", "land_shift",
            "level_navd88", "residual", "uncertainty"
        )
        passes = (
            self.traces.sort(KEY, "time")
            .select(
                KEY,
                "cycle_number",
                "northbound",
                "pass_number",
                "product",
                (col(centimeters) * 100).round(1),
                col("time").dt.strftime("%Y-%m-%dT%H:%MZ")
            )
            .to_dict(as_series=False)
        )

        return {"passes": passes}

    @classmethod
    def computed(cls, graph: Graph | None = None, recorded: Origins | None = None) -> Self:
        """
        Computes every table from the passes and the series the fetches
        kept, through `graph`, or through the analysis graph over the
        default each setting declares, reading back each table the graph's
        cache keeps under the same key.

        Where `recorded` names what the comparison was built from, the
        samples table is brought up to date and read from the samples of
        the SWOT parts it names alone, and the nadir tracks from those parts
        alone, on every processor core at once, each handed to every step
        reading `samples` or `tracks` in place of that step, so a store
        holding later passes rebuilds the comparison the record describes.
        """
        graph     = graph or Graph.over()
        overrides = {}

        if recorded and recorded.compare:
            table  = Samples.over(config=graph.config)
            subset = Subset.over(config=graph.config)

            with pool() as cores:
                table.update(cores)
                overrides["samples"] = table.narrowed(
                    recorded.names("compare", table.fetches)
                )
                overrides["tracks"] = subset.tracks(
                    cores,
                    recorded.among("compare", subset) or []
                )

        return super().computed(graph, overrides)

    def document(self, catalog: Catalog) -> dict[str, object]:
        """
        Writes what the site's residuals and pairing figures draw, one entry
        for each gauge the residuals summarize, in centimeters, beside the
        name and the sensor the catalog gives it and the uncertainty of its
        NAVD 88 offset, and the most minutes apart the readings around a
        pass may sit for the pass to pair.

        Args:
            catalog: The station catalog naming each gauge.

        Returns:
            The entries under `gauges`, ordered by their key, and the
            default `window_minutes` under `window`.
        """
        gauges = (
            self.residuals.join(
                catalog.stations.select(
                    KEY,
                    "name",
                    "sensor",
                    offset = "navd88_offset_uncertainty_m"
                ),
                on = KEY
            )
            .with_columns((col("mad", "median", "offset") * 100).round(1))
            .sort(KEY)
            .to_dicts()
        )

        return {"gauges": gauges, "window": PipelineConfig().window_minutes}

    @staticmethod
    def parts(config: PipelineConfig | None = None) -> dict[Parts | Series, list[Path]]:
        """
        Gathers what a rebuild reads under `config`, or under the default
        settings, which `tidemark compare` records: every part of each file
        the samples table is read from and of the file the nadir tracks are
        read from, and the ranges of each gauge's series the catalog names
        that `tidemark fetch gauges` kept, as a `Snapshot` lists them, each
        under the fetch or the series keeping it, leaving out any keeping
        nothing.
        """
        return reads((*Samples.over(config=config).fetches, Subset.over(config=config)))


def reads(fetches: Iterable[Parts]) -> dict[Parts | Series, list[Path]]:
    """
    Gathers every part each of `fetches` keeps and the ranges of each
    gauge's series the catalog names that `tidemark fetch gauges` kept, as
    a `Snapshot` lists them, each under the fetch or the series keeping it,
    leaving out any keeping nothing.
    """
    return {fetch: passes for fetch in fetches if (passes := fetch.passes)} | {
        series: paths
        for series in Catalog.shipped().series()
        if (paths := Snapshot.of(series).paths)
    }
