"""
Holds the comparison of SWOT with the gauges the package ships, one Parquet
file for each gauge's summary of its residuals, one for the readings each
screen removes, one tracing each pass at each gauge from the ellipsoid to
its residual, and one holding the hourly levels of each gauge set beside a
neighbor. `Comparison` reads those files back and computes them again from
the passes and the series the fetches kept, which is what `tidemark compare`
and the `data:compare` task run, and `docs:render` writes what the site's
residuals and neighbors figures draw from them.
"""

from collections.abc import Iterable
from pathlib         import Path
from polars          import DataFrame, Float64, Int64, List, String, col, concat_str, corr, format, when
from typing          import Self

from tidemark.analysis.matchup.frames    import HourlyFrame, ResidualFrame, ScreenFrame, TraceFrame
from tidemark.analysis.matchup.neighbors import Neighbors
from tidemark.analysis.pipeline.config   import PipelineConfig
from tidemark.analysis.pipeline.graph    import Graph
from tidemark.analysis.pipeline.promises import Promises
from tidemark.site.docs.outputs          import Bullets, Table
from tidemark.site.identity.logs         import pool
from tidemark.site.identity.terminal     import Sheet, Unit
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.gauges.series      import Series
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.storage.tables     import Tables
from tidemark.sources.swot.origins       import Origins
from tidemark.sources.swot.samples       import Samples
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Parts, Subset


class Comparison(Tables):
    """
    The comparison of SWOT with the gauges, meaning the statistics of each
    gauge's residuals and the passes behind them beside the lab's rating of
    the gauge, the readings each screen removes from each gauge's series,
    and each pass at each gauge traced through every step its height took
    to NAVD 88.

    Constructing one validates each table against its schema.
    """

    hourly    : HourlyFrame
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
            "hourly"    : (
                "hour at a gauge",
                f"{self.hourly[KEY].n_unique():,} gauges beside a neighbor"
            ),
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
    def paired(self) -> DataFrame:
        """
        Gathers, for each gauge the traces hold, the pass number of every
        pass paired there, each once and in order, and how many of its
        passes the screen keeps.
        """
        return self.traces.group_by(KEY).agg(
            kept = (
                col("screened").not_()
                               .sum()
                               .cast(Int64)
            ),
            pass_numbers = col("pass_number").unique().sort()
        )

    @property
    def traced(self) -> dict[str, object]:
        """
        Writes what the site's findings figures draw of each pass at each
        gauge, every step its height took to NAVD 88, the gauge's level, the
        residual, and the height's uncertainty in centimeters, beside the
        instant to the minute, the cycle, the pass, the product, whether the
        satellite flew north, and whether the screen sets the pass aside.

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
                "screened",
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
        label the site gives it and the uncertainty of its NAVD 88 offset,
        and the most minutes apart the readings around a pass may sit for
        the pass to pair.

        Args:
            catalog: The station catalog naming each gauge.

        Returns:
            The entries under `gauges`, ordered by their key, and the
            default `window_minutes` under `window`.
        """
        gauges = (
            self.named(catalog)
                .select(
                    KEY,
                    "anchor",
                    "mad",
                    "label",
                    "median",
                    "offset",
                    "passes",
                    "tier",
                    "uncertain"
                )
                .with_columns(col("mad", "median", "offset").round(1))
                .to_dicts()
        )

        return {"gauges": gauges, "window": PipelineConfig().window_minutes}

    def gapped(self, catalog: Catalog, schedule: Schedule) -> str:
        """
        Writes the list the page sets out of each place no swath covers and
        no pass pairs at, from south to north.

        Args:
            catalog  : The station catalog naming each gauge.
            schedule : The pass schedule counting the passes whose swath
                       covers each gauge.
        """
        return str(
            Bullets(
                items = (
                    catalog.listed.join(schedule.uncovered, how="semi", on=KEY)
                           .join(self.paired, how="anti", on=KEY)
                           .sort("latitude", maintain_order=True)
                )["listed"]
                .to_list()
            )
        )

    def labels(self, catalog: Catalog) -> DataFrame:
        """
        Separates out the label the site gives each gauge, under `label`,
        beside its key, as `named` writes it.
        """
        return self.named(catalog).select(KEY, "label")

    def most(self, catalog: Catalog) -> str:
        """
        Writes the sentence and the list the page sets out of the places
        paired on the most pass numbers, the sentence counting those pass
        numbers.
        """
        placed = self.placed(catalog)
        many   = col("pass_numbers").list.len()
        most   = placed.select(many.max()).item()

        return (
            f"Each gauge below pairs on {most} pass numbers, the most of any:\n\n"
            f"{Bullets(items=placed.filter(many == most)['listed'].to_list())}"
        )

    def named(self, catalog: Catalog) -> DataFrame:
        """
        Sets each gauge's summary, every difference in centimeters,
        beside the uncertainty of its NAVD 88 offset in centimeters, under
        `offset`, and the label the site gives it, under `label`, ordered by
        the gauge's key. The label is the place the catalog names the gauge
        by without its state, beside its sensor where another gauge the
        residuals summarize shares the place.

        Args:
            catalog: The station catalog naming each gauge.
        """
        return (
            self.residuals.join(
                catalog.stations.select(
                    KEY,
                    "name",
                    "sensor",
                    offset = "navd88_offset_uncertainty_m"
                ),
                on = KEY
            )
            .with_columns(
                label = concat_str(
                    col("name").str.replace(r", (ME|Maine)$", ""),
                    when(col("name").is_duplicated()).then("sensor"),
                    ignore_nulls = True,
                    separator    = ", "
                )
            )
            .drop("name", "sensor")
            .with_columns(col(Float64).exclude("correlation") * 100)
            .sort(KEY)
        )

    def neighbored(self, catalog: Catalog, neighbors: Neighbors) -> dict[str, object]:
        """
        Gathers what the site's figures of the gauges set beside a neighbor
        draw, one entry for each side of each gauge's record, split
        where `neighbors` names the instant its level `shifted` and whole
        elsewhere, every length in centimeters to a tenth: the first and the
        last day of the side, the hours both levels hold and the mean of the
        gauge's level less the neighbor's over them, their correlation to
        a hundredth, and the passes the screen keeps on the side beside the
        median and the standard deviation of their residuals.

        Args:
            catalog   : The station catalog naming each gauge.
            neighbors : Each gauge set beside a neighbor.

        Returns:
            The entries under `sides`, ordered by the gauge's key and then
            by time, each naming the gauge and the neighbor by key and by
            label, and under `hours` the hour, the gauge's level, and the
            neighbor's, in columns, for each gauge whose entry is `hourly`.
        """
        labels   = self.labels(catalog)
        gap      = (col("level_navd88") - col("neighbor_navd88")) * 100
        residual = col("residual") * 100
        hours    = (
            neighbors.sided(self.hourly.drop("neighbor"))
            .group_by(KEY, "neighbor", "side")
            .agg(
                correlation = corr("level_navd88", "neighbor_navd88").round(2),
                end         = col("time").max().dt.date(),
                gap         = gap.mean().round(1),
                hours       = col("time").len(),
                start       = col("time").min().dt.date()
            )
        )
        passes = (
            neighbors.sided(
                self.traces.filter(~col("screened")).select(KEY, "time", "residual")
            )
            .group_by(KEY, "side")
            .agg(
                deviation = residual.std().round(1),
                median    = residual.median().round(1),
                passes    = col("time").len()
            )
        )
        sides = (
            hours.join(passes, how="left", on=[KEY, "side"])
                 .join(labels, on=KEY)
                 .join(
                     labels.rename({"label": "neighbor_label", KEY: "neighbor"}),
                     on = "neighbor"
                 )
                 .with_columns(col("start", "end").dt.to_string())
                 .sort(KEY, "start")
        )

        return {
            "hours" : {
                station: (
                    self.hourly.filter(col(KEY) == station)
                    .select(
                        col("time").dt.strftime("%Y-%m-%dT%H"),
                        level    = (col("level_navd88") * 100).round(1),
                        neighbor = (col("neighbor_navd88") * 100).round(1)
                    )
                    .to_dict(as_series=False)
                )
                for station in neighbors.drawn
            },
            "sides" : sides.to_dicts()
        }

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

    def placed(self, catalog: Catalog) -> DataFrame:
        """
        Sets each gauge the traces hold beside its place as `Catalog.listed`
        names it, ordered by name.
        """
        return self.paired.join(catalog.listed, on=KEY).sort("name", KEY)

    def reached(self, catalog: Catalog, schedule: Schedule) -> str:
        """
        Writes the sentence and the list the page sets out of each place
        no swath covers where passes still pair, from south to north, each
        beside the pass numbers paired there and the passes the screen
        keeps.

        Args:
            catalog  : The station catalog naming each gauge.
            schedule : The pass schedule counting the passes whose swath
                       covers each gauge.
        """
        places = (
            self.placed(catalog)
                .join(schedule.uncovered, how="semi", on=KEY)
                .with_columns(col("pass_numbers").cast(List(String)))
                .sort("latitude", maintain_order=True)
        )
        radius = PipelineConfig().radius_m / 1000
        lines  = [
            f"{place['listed']}, on passes {Promises.listed(place['pass_numbers'])}, "
            f"{Unit.PASS.amount(place['kept'])} the screen keeps"
            for place in places.to_dicts()
        ]

        return (
            f"Heights within {radius:g} km of each gauge below still pair with its "
            f"level, though no swath covers it:\n\n{Bullets(items=lines)}"
        )

    def single(self, catalog: Catalog) -> str:
        """
        Writes the sentence and the list the page sets out of each place
        paired on one pass number alone, each beside that pass, in the order
        of its number, or the sentence stating no place is.
        """
        alone  = col("pass_numbers").list.first()
        places = self.placed(catalog).filter(col("pass_numbers").list.len() == 1)

        if places.is_empty():
            return (
                "The comparison pairs each gauge it holds on two or more pass numbers, "
                "so no gauge rests on one pass number alone."
            )

        return "Each gauge below pairs on one pass number alone:\n\n" + str(
            Bullets(
                items = (
                    places.sort(alone, "name")
                          .select(format("{}, on pass {}", "listed", alone))
                          .to_series()
                          .to_list()
                )
            )
        )

    def statistics(self, anchor: bool, catalog: Catalog) -> str:
        """
        Writes the statistics of each anchor's residuals, or of each
        target's, as a table of one row for each gauge in the order of its
        label, the label linking to the offsets page opened on the gauge,
        the passes the screen keeps and those it screens out beside every
        difference in centimeters to a tenth and the correlation to a
        thousandth, each with a true minus sign, a cell left empty where the
        statistic is undefined.

        Args:
            anchor  : Whether the table covers the anchors or the targets.
            catalog : The station catalog naming each gauge.
        """
        shown = [
            ("Bias", "bias", "{:.1f}"),
            ("Standard Deviation", "deviation", "{:.1f}"),
            ("RMSD", "rmsd", "{:.1f}"),
            ("Mean Absolute", "mean_absolute", "{:.1f}"),
            ("Median", "median", "{:.1f}"),
            ("MAD", "mad", "{:.1f}"),
            ("Correlation", "correlation", "{:.3f}")
        ]
        gauges = (
            self.named(catalog)
                .filter(col("anchor") == anchor)
                .sort("label")
        )

        return str(
            Table(
                headers = [
                    "Gauge", "Passes", "Screened",
                    *(header for header, _, _ in shown)
                ],
                rows = [
                    [
                        f"[{gauge['label']}](offsets.md?gauge={gauge[KEY]})",
                        str(gauge["passes"]),
                        str(gauge["screened"]),
                        *(
                            ""
                            if gauge[column] is None
                            else (
                                form.format(gauge[column])
                                    .replace("-", "\N{MINUS SIGN}")
                            )
                            for _, column, form in shown
                        )
                    ]
                    for gauge in gauges.to_dicts()
                ]
            )
        )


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
