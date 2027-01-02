"""
Holds the comparison of SWOT with the gauges the package ships, one Parquet
file for each gauge's summary of its residuals, one for the readings each
screen removes, one tracing each pass at each gauge from the ellipsoid to
its residual, and one holding the hourly levels of each gauge set beside
a neighbor. `Comparison` reads those files back and computes them again
from the passes and the series the fetches kept, which is what `tidemark
compare` and the `data:compare` task run, and `docs:render` writes what the
site's residuals and neighbors figures draw from them and the tables and the
paragraphs the statistics page sets out.
"""

from collections.abc import Iterable, Mapping
from datetime        import UTC, datetime, timedelta
from pathlib         import Path
from polars          import DataFrame, Float64, Int64, List, String, col, corr, format, max_horizontal, when
from typing          import Self

from tidemark.analysis.geodesy.sphere    import Position
from tidemark.analysis.matchup.frames    import HourlyFrame, ResidualFrame, ScreenFrame, TraceFrame
from tidemark.analysis.matchup.neighbors import Neighbor, Neighbors
from tidemark.analysis.pipeline.config   import Level, PipelineConfig, Span
from tidemark.analysis.pipeline.graph    import Graph
from tidemark.analysis.pipeline.promises import Promises
from tidemark.site.docs.outputs          import Bullets, Table
from tidemark.site.identity.logs         import pool
from tidemark.site.identity.terminal     import Sheet, Unit
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import Instant, KEY, SeriesSchema
from tidemark.sources.gauges.series      import GaugeSeries, Series
from tidemark.sources.storage.store      import Snapshot
from tidemark.sources.storage.tables     import Tables
from tidemark.sources.swot.frames        import Temporality
from tidemark.sources.swot.origins       import Digests, Origins
from tidemark.sources.swot.samples       import Samples
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Parts, Reach, Subset

FAR = "further below zero than the RMSD at any anchor"
"""
How far below zero a target's bias sits for `Comparison.far` to pick it out,
as the pages write it.
"""


PORTLAND = "NWLON_8418150"
"""
The key the catalog files the NOAA station at Portland under, whose level the
offsets page draws against each pass over it.
"""

LEVEL_SPAN = 8
"""
The hours each span of the levels `Comparison.leveled` writes covers, which
keeps each list of them within the points the sandbox draws.
"""


STATISTICS = (
    ("Bias", "bias", 1),
    ("Standard Deviation", "deviation", 1),
    ("RMSD", "rmsd", 1),
    ("Mean Absolute", "mean_absolute", 1),
    ("Median", "median", 1),
    ("MAD", "mad", 1),
    ("Correlation", "correlation", 3)
)
"""
The heading, column and decimal places for each residual statistic in the
statistics tables and the figures that draw the same values.
"""


class ComparedTables(Tables):
    """
    The tables `tidemark compare` ships, which a rebuild computes again
    from the SWOT parts and the ranges of each gauge's series the `compare`
    record names.
    """

    @classmethod
    def computed(
        cls,
        graph     : Graph | None   = None,
        recorded  : Origins | None = None,
        *,
        overrides : Mapping[str, object] | None = None,
        update    : bool = True
    ) -> Self:
        """
        Computes every table from the passes and the series the fetches
        kept, through `graph`, or through the analysis graph over the
        default each setting declares, reading back each table the graph's
        cache keeps under the same key, with `overrides` when precomputed or
        the results `overridden` gives in place of the steps it names.

        Args:
            graph: The graph computing the tables.
            recorded: The record of what the comparison was built from.
            overrides: Optional precomputed step overrides reused across
                       multiple `ComparedTables` subclasses.
            update: Whether to bring the samples table up to date first.
        """
        graph    = graph or Graph.over()
        resolved = (
            overrides
            if overrides is not None
            else cls.overridden(graph, recorded, update=update)
        )

        return super().computed(graph, resolved)

    @staticmethod
    def overridden(
        graph    : Graph,
        recorded : Origins | None,
        *,
        update   : bool = True
    ) -> dict[str, object]:
        """
        Reads what a rebuild of the comparison the record `recorded` names
        reads in place of the steps it was built from.

        Where `recorded` names what the comparison was built from, the
        samples table is brought up to date under `update` and read from the
        samples of the SWOT parts it names alone, and the nadir tracks from
        those parts alone, on every processor core at once, and each gauge's
        series up to the newest reading it names, as `Origins.series` builds
        them, each handed to every step reading `samples`, `tracks`, or
        `series` in place of that step, so a store holding later passes or
        readings rebuilds the comparison the record describes.

        Args:
            graph: The graph computing the tables.
            recorded: The record of what the comparison was built from.
            update: Whether to bring the samples table up to date, which
                    removes the samples of every part the store lacks.

        Returns:
            Those results under the names of the steps they stand in for,
            or none where `recorded` names nothing.
        """
        overrides = {}

        if recorded and recorded.compare:
            table  = Samples.over(config=graph.config)
            subset = Subset.over(config=graph.config)

            with pool() as cores:
                if update:
                    table.update(cores)

                overrides["samples"] = table.narrowed(
                    recorded.names("compare", table.fetches)
                )
                overrides["tracks"] = subset.tracks(
                    cores,
                    recorded.among("compare", subset) or []
                )

            overrides["series"] = list(map(Snapshot.of, recorded.series("compare")))
            overrides["gnss"]   = Snapshot.of(recorded.gnss("compare"))

        return overrides

    @staticmethod
    def said(value: float, digits: int = 1) -> str:
        """
        Writes `value` to `digits` places, with a true minus sign, and with
        no sign where it rounds to zero.
        """
        return f"{round(value, digits) + 0.0:.{digits}f}".replace("-", "\N{MINUS SIGN}")


class Comparison(ComparedTables):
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
    def chosen(self) -> DataFrame:
        """
        Picks the product and stream each gauge's figures and sentences
        read, Level 3 wherever the residuals summarize it, then the one
        whose screen keeps the most passes, then the reprocessed stream.
        """
        return (
            self.residuals.sort(
                col("product") == Level.L3,
                "passes",
                col("stream") == Temporality.REPROC,
                descending = True,
                nulls_last = True
            )
            .unique(KEY, keep="first", maintain_order=True)
            .select(KEY, "product", "stream")
        )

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
            "residuals" : (
                "product and stream at a gauge",
                f"{self.residuals['passes'].sum():,} passes"
            ),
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
        return self.passes.group_by(KEY).agg(
            kept = (
                col("screened").not_()
                               .sum()
                               .cast(Int64)
            ),
            pass_numbers = col("pass_number").unique().sort()
        )

    @property
    def passes(self) -> DataFrame:
        """
        Keeps each pass of the traces read from the product and stream
        `chosen` picks at its gauge.
        """
        return self.traces.join(
            self.chosen,
            how         = "semi",
            nulls_equal = True,
            on          = [KEY, "product", "stream"]
        )

    @property
    def summaries(self) -> DataFrame:
        """
        Keeps each gauge's row of the residuals for the product and stream
        `chosen` picks there.
        """
        return self.residuals.join(
            self.chosen,
            how         = "semi",
            nulls_equal = True,
            on          = [KEY, "product", "stream"]
        )

    @property
    def traced(self) -> dict[str, object]:
        """
        Writes what the site's findings figures draw of each pass at each
        gauge, every step its height took to NAVD 88, the gauge's level,
        the residual, and the height's uncertainty in centimeters, beside
        the instant to the minute, the cycle, the pass, the product and its
        stream, whether the satellite flew north, and whether the screen
        sets the pass aside.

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
            self.passes.sort(KEY, "time")
            .select(
                KEY,
                "cycle_number",
                "northbound",
                "pass_number",
                "product",
                "screened",
                "stream",
                (col(centimeters) * 100).round(1),
                col("time").dt.strftime("%Y-%m-%dT%H:%MZ")
            )
            .to_dict(as_series=False)
        )

        return {"passes": passes}

    def biased(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the paragraph the statistics page opens its large target
        biases on, naming each target `far` picks out that a neighbor
        accounts for, and each one no neighbor does, then each target by the
        cause its neighbor shows, a level well above NAVD 88 as the stations
        beside them read it, counted by who operates them, by a steady
        height or by one that steps once, or a level that does not follow
        the tide. Where `far` picks out no target, the paragraph says so.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        far = self.far(catalog, neighbors)

        if far.is_empty():
            return f"No target's bias sits {FAR}."

        traced, other = (
            far.filter(col("traced") == kept)["located"].to_list()
            for kept in (True, False)
        )
        placed = {
            cause: far.filter(col(KEY).is_in(stations))["place"].to_list()
            for cause, stations in (
                ("steady", neighbors.steady),
                ("stepped", neighbors.stepped),
                ("drawn", neighbors.drawn)
            )
        }
        nearby = (
            self.sides(catalog, neighbors)
                .filter(col(KEY).is_in(far[KEY]), ~col(KEY).is_in(neighbors.drawn))
                .group_by("neighbor_operator")
                .agg(col("neighbor").n_unique())
                .sort("neighbor_operator")
        )
        stations = Promises.listed(
            [
                f"{operator} station" if count == 1 else f"{count} {operator} stations"
                for operator, count in nearby.iter_rows()
            ]
        )
        heights = Promises.listed(
            [
                f"{height} at {Promises.listed(placed[cause])}"
                for cause, height in (
                    ("steady", "by a steady height"),
                    ("stepped", "by one that steps once")
                )
                if placed[cause]
            ]
        )
        caused = ", whereas ".join(
            f"at {Promises.listed(places)}, {cause}"
            for places, cause in (
                (
                    placed["steady"] + placed["stepped"],
                    "the published level sits well above NAVD 88 as the "
                    f"{stations} nearby read it, {heights}"
                ),
                (placed["drawn"], "the level does not follow the tide")
            )
            if places
        )
        each      = "the" if len(traced) == 1 else "each"
        accounted = (
            f"The {'bias' if len(traced) == 1 else 'biases'} far below zero at "
                f"{Promises.listed(traced)} {'sits' if len(traced) == 1 else 'sit'} "
                f"in {each} gauge's published level rather than in SWOT, since "
                f"{each} gauge's level departs from a neighboring gauge's by about "
                f"as much as its passes do"
        )
        opening = (
            f"{accounted}, whereas no neighbor accounts for the bias at "
                f"{Promises.listed(other)}."
            if traced and other
            else f"{accounted}."
            if traced
            else f"No neighbor accounts for the bias far below zero at "
                f"{Promises.listed(other)}."
        )
        compared = sum(map(len, placed.values()))

        return opening + (
            f" We compared {'this gauge' if compared == 1 else 'each of these gauges'} "
                "with its neighbor over the hours both series hold across the days its "
                "passes span, as hourly means of the readings the screens keep, and "
                f"found the cause in each record. {caused[0].upper()}{caused[1:]}."
            if caused
            else ""
        )

    def brook(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the paragraph the statistics page sets each gauge whose every
        hour the site draws against its neighbor in, the range nine of the
        gauge's hourly levels in ten fall in, the neighbor's distance and
        range, the correlation of the two, and the gauge's correlation in
        the table beside every other gauge's.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        named = self.named(catalog)
        sides = self.sides(catalog, neighbors).filter(col(KEY).is_in(neighbors.drawn))

        def written(side: dict[str, object]) -> str:
            correlation = named.filter(col(KEY) == side[KEY])["correlation"].item()
            others      = named.filter(col(KEY) != side[KEY])["correlation"].min()

            return (
                f"Over the hours from its first pass on {side['start']}, nine "
                    f"of its hourly levels in ten sit between "
                    f"{self.said(side['low'], 2)} and "
                    f"{self.said(side['high'], 2)} m, whereas the "
                    f"{side['neighbor_place']}, {self.said(side['apart'])} km "
                    f"away, ranges from {self.said(side['floor'], 2)} to "
                    f"{self.said(side['ceiling'], 2)} m over the same hours, and "
                    f"the hourly levels of the two correlate at "
                    f"{self.said(side['correlation'], 2)}. The passes at "
                    f"{side['place']} read the harbor's surface, as they do at the "
                    f"public landing, so each residual there is the harbor's level "
                    f"less the brook's, almost all the mismatch $\\epsilon_m$ in "
                    f"where the two read the water, which sets its correlation in "
                    f"the table at {self.said(correlation, 3)}"
                + (
                    f", below every other gauge's, the lowest of which is "
                        f"{self.said(others, 3)}."
                    if correlation < others
                    else "."
                )
            )

        return "\n\n".join(map(written, sides.to_dicts()))

    @staticmethod
    def displayed(frame: DataFrame) -> list[dict[str, object]]:
        """
        Rounds the statistics present in each row for both the tables and
        the figures. Rounding the same value as a Python float after the
        frame hands it back can put a halfway value on the other side.
        """
        return frame.with_columns(
            col(column).round(digits)
            for _, column, digits in STATISTICS
            if column in frame
        ).to_dicts()

    def document(self, catalog: Catalog) -> dict[str, object]:
        """
        Writes what the site's residuals, statistics, and pairing figures
        draw, one entry for each gauge the residuals summarize, in
        centimeters to a tenth and the correlation to a thousandth, beside
        the label the site gives it and the uncertainty of its NAVD 88
        offset, each product and stream the residuals summarize at each
        gauge, and the most minutes apart the readings around a pass may sit
        for the pass to pair. A statistic undefined at a gauge is none.

        Args:
            catalog: The station catalog naming each gauge.

        Returns:
            The entries under `gauges`, ordered by their key, each
            product and stream's under `pairs`, and the default
            `window_minutes` under `window`.
        """
        gauges = self.named(catalog).select(
            KEY,
            "anchor",
            "bias",
            "correlation",
            "deviation",
            "label",
            "mad",
            "mean_absolute",
            "median",
            col("offset").round(1),
            "passes",
            "rmsd",
            "screened",
            "tier",
            "uncertain"
        )
        pairs = self.residuals.select(
            KEY,
            "anchor",
            col("median") * 100,
            "product",
            "stream",
            "uncertain"
        )

        return {
            "gauges" : self.displayed(gauges),
            "pairs"  : self.displayed(pairs),
            "window" : PipelineConfig().window_minutes
        }

    def dropped(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the sentence the jumps page sets beside its sensor changes
        for each gauge whose level stepped, naming the day and how far the
        level moved against its neighbor, and that no record the project
        reads gives a cause.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        sides = self.sides(catalog, neighbors)

        def written(entry: Neighbor) -> str:
            before, after = sides.filter(col(KEY) == entry.station).to_dicts()
            drop          = before["gap"] - after["gap"]

            return (
                f"{before['located']} {'dropped' if drop > 0 else 'rose'} "
                f"{self.said(abs(drop))} cm against {before['neighbor_place']} on "
                f"{entry.shifted:%Y-%m-%d}, for a cause no record the project reads "
                f"gives, as [Levels Published High]"
                f"(statistics.md#levels-published-high) sets out from its "
                f"neighbor and its passes."
            )

        return "\n\n".join(
            written(entry) for entry in neighbors.neighbors if entry.shifted
        )

    def far(self, catalog: Catalog, neighbors: Neighbors) -> DataFrame:
        """
        Picks out each target whose bias sits `FAR`, meaning below the
        largest RMSD at an anchor with its sign turned, from the lowest
        bias up, beside whether a neighbor accounts for it, under `traced`,
        meaning the gauge is set beside a neighbor and on each side of its
        record the gauge's level less the neighbor's, read after any step,
        lies within the largest standard deviation of an anchor's residuals
        of that side's median residual with its sign turned, as `sides`
        measures it under `matched`.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        named   = self.named(catalog)
        anchors = named.filter("anchor")
        traced  = (
            (
                self.sides(catalog, neighbors)
                    .group_by(KEY)
                    .agg(
                        traced = (
                            (col("matched") <= anchors["deviation"].max())
                            .fill_null(False)
                            .all()
                        )
                    )
                    .filter("traced")
            )[KEY]
        )

        return (
            named.filter(~col("anchor"), col("bias") < -anchors["rmsd"].max())
                 .with_columns(traced=col(KEY).is_in(traced))
                 .sort("bias")
        )

    def gapped(self, catalog: Catalog, schedule: Schedule) -> str:
        """
        Writes the list the page sets out of each place no swath covers and
        no pass pairs at, from south to north.

        Args:
            catalog: The station catalog naming each gauge.
            schedule: The pass schedule counting the passes whose swath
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

    def leveled(self, series: GaugeSeries) -> dict[str, object]:
        """
        Writes the lowest and the highest hourly level of NOAA's station
        at Portland that the offsets page draws between the passes, over
        each span of `LEVEL_SPAN` hours from the first pass's day to the
        last pass's, where an hour's level is the mean of its readings the
        screens keep, which holds each list to the points the sandbox draws.

        Args:
            series: The series of the station at Portland.

        Returns:
            The hour of the first span under `first`, the hours in each span
            under `every`, and the lowest and the highest level of each span,
            in whole centimeters on NAVD 88, under `low` and `high` in a
            table whose lists each hold one level per span, with none for a
            span whose hours the screens leave empty.
        """
        times  = self.traces.filter(col(KEY) == PORTLAND)["time"]
        hourly = (
            series.frame(Span(times.min().date(), times.max().date()))
                  .filter(SeriesSchema.kept())
                  .select(col("time").cast(Instant), "navd88_meters")
                  .sort("time")
                  .group_by_dynamic("time", every="1h")
                  .agg(col("navd88_meters").mean())
                  .upsample("time", every="1h")
                  .select(
                      "time",
                      level = (col("navd88_meters") * 100).round(0).cast(Int64)
                  )
        )

        spans = hourly.group_by_dynamic(
            "time",
            every    = f"{LEVEL_SPAN}h",
            start_by = "datapoint"
        ).agg(low=col("level").min(), high=col("level").max())

        return {
            "first" : f"{hourly['time'].min():%Y-%m-%dT%H}",
            "every" : LEVEL_SPAN,
            "hours" : {"low": spans["low"].to_list(), "high": spans["high"].to_list()}
        }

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

    def named(self, catalog: Catalog, *, every: bool = False) -> DataFrame:
        """
        Sets each gauge's summary, or under `every` its summary of
        each product and stream the residuals hold, every difference
        in centimeters, beside the uncertainty of its NAVD 88 offset in
        centimeters, under `offset`, and the label the site gives it, under
        `label`, ordered by the gauge's key. The label is the place the
        catalog names the gauge by without its state, beside its sensor
        where another gauge the residuals summarize shares the place. A
        sentence names the gauge by that place's first part, under `place`,
        or by the whole place with its town set after an "in", under
        `located`.

        Args:
            catalog: The station catalog naming each gauge.
            every: Whether to keep every product and stream of each gauge
                   rather than the one `chosen` picks.
        """
        summaries = self.residuals if every else self.summaries

        return (
            summaries.join(catalog.labeled(summaries[KEY]), on=KEY)
            .join(
                catalog.stations.select(KEY, offset="navd88_offset_uncertainty_m"),
                on = KEY
            )
            .with_columns(
                located = col("name").str.replace(", ", " in ", literal=True),
                place   = col("name").str.split(", ").list.first()
            )
            .drop("name")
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
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.

        Returns:
            The entries under `sides`, ordered by the gauge's key and then
            by time, each naming the gauge and the neighbor by key and by
            label, and under `hours` the hour, the gauge's level, and the
            neighbor's, in columns, for each gauge whose entry is `hourly`.
        """
        sides = (
            self.sides(catalog, neighbors)
                .select(
                    KEY,
                    "neighbor",
                    "side",
                    col("correlation").round(2),
                    col("end").dt.to_string(),
                    col("gap").round(1),
                    "hours",
                    col("start").dt.to_string(),
                    col("deviation", "median").round(1),
                    "passes",
                    "label",
                    "neighbor_label"
                )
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

    def opened(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the sentence the statistics page closes its opening on,
        naming what follows the tables, the screens and the uncertain
        anchors first, then the targets `far` picks out, counted, and traced
        to each gauge's own published level where a neighbor traces every
        one, or saying it picks out none.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        far     = self.far(catalog, neighbors)
        count   = far.height
        screens = (
            "What the screens remove and how certain the NAVD 88 offsets the "
            "catalog measures at Bar Harbor and Camp Ellis are follow the tables"
        )

        if not count:
            return f"{screens}, whereas no target's bias sits {FAR}."

        traced = (
            f", {'traced' if count == 1 else 'each traced'} to the gauge's own "
            "published level"
            if far["traced"].all()
            else ""
        )

        return (
            f"{screens}, then the {'one target' if count == 1 else f'{count} targets'} "
            f"whose bias sits {FAR}{traced}."
        )

    @staticmethod
    def outlined() -> str:
        """
        Writes the paragraph the comparison method closes its statistics
        on, pointing to the statistics page and stating how far below zero
        a target's bias sits for the page to trace it and how close its
        neighbor's level sits for the neighbor to account for it.
        """
        return (
            "[Statistics and Biases](../findings/statistics.md) sets out each "
            "gauge's statistics as the `residuals` table holds them, the anchors "
            f"apart from the targets, and traces each target whose bias sits {FAR} "
            "to the gauge's own published level where a neighboring gauge "
            "accounts for it. A neighbor accounts for a bias where, on each side "
            "of the gauge's record, the gauge's level less the neighbor's lies "
            "within the largest anchor standard deviation of that side's median "
            "residual with its sign turned, reading the level after any step "
            "for both sides of a stepped record. "
            "[`mise run data:compare`](../reproduce/tasks.md#data) "
            "rebuilds the table, and that page's tables follow it through "
            "`mise run docs:render`."
        )

    @staticmethod
    def parts(
        config  : PipelineConfig | None = None,
        digests : Digests | None        = None
    ) -> dict[Parts | Series, list[Path]]:
        """
        Gathers what a rebuild reads under `config`, or under the default
        settings, which `tidemark compare` records: every part of each file
        the samples table is read from and of the file the nadir tracks are
        read from, or each part `digests` names where it is given, and the
        ranges of each gauge's series the catalog names that `tidemark fetch
        gauges` kept, as `reads` gathers them.
        """
        return reads(
            fetches = (
                *Samples.over(config=config).fetches,
                Subset.over(config=config)
            ),
            digests = digests
        )

    def placed(self, catalog: Catalog) -> DataFrame:
        """
        Sets each gauge the traces hold beside its place as `Catalog.listed`
        names it, ordered by name.
        """
        return self.paired.join(catalog.listed, on=KEY).sort("name", KEY)

    def portland(self, catalog: Catalog) -> str:
        """
        Writes the paragraph the offsets page sets Portland's figure under,
        stating the offset, the median residual over the passes the screen
        keeps, how widely half of them scatter about it, and how many of
        them sit above the gauge, then what the figure draws of every pass
        since the month of the first and of the hours between them.

        Args:
            catalog: The station catalog naming each gauge.
        """
        gauge = (
            self.named(catalog)
                .filter(col(KEY) == PORTLAND)
                .row(0, named=True)
        )
        traces = self.traces.filter(col(KEY) == PORTLAND)
        kept   = traces.filter(col("screened").not_())
        above  = kept.filter(col("residual") > 0).height
        role   = (
            "an agency anchor, so its offset measures SWOT itself"
            if gauge["anchor"]
            else "a network gauge, so its offset measures the gauge"
        )

        return (
            f"{gauge['place']} is {role}. The passes the screen keeps read the "
            f"water {self.said(abs(gauge['median']))} cm "
            f"{'above' if gauge['median'] >= 0 else 'below'} NOAA's gauge at "
            f"their median, half of them within {self.said(gauge['mad'])} cm of "
            f"it, and {above} of the {kept.height} sit above the gauge. The "
            f"figure below draws NOAA's level at each of the {traces.height} "
            f"passes since {traces['time'].min():%B %Y}, with the station's "
            "hourly level between them as a band. A thread runs from each pass "
            "in its window down to that pass's residual, and each pill spans "
            "the height's uncertainty. A second band covers half the kept "
            "passes, and a tick down the right edge marks every kept pass. "
            "[`mise run data:compare`](../reproduce/tasks.md#data) regenerates "
            "the table the figure draws."
        )

    def published(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the paragraph the statistics page sets out each gauge in
        whose level stands a steady height above its neighbor's, meaning
        neither stepped nor drawn hour by hour. It opens on the mark each
        neighbor's level reaches NAVD 88 through, where the catalog names
        one, then sets out each gauge from the highest: the mean of the
        gauge's level less the neighbor's and the first day the two share,
        the whole centimeters the quarters of each span stay within and each
        mean stays within of the median residual with its sign turned, and
        whether its residuals spread no wider than at the widest anchor. The
        residual at each gauge whose residuals do, and whose span's quarters
        and mean both stay within the standard deviation of its residuals,
        reads as the gauge's own share alone.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        widest = (
            self.named(catalog)
                .filter("anchor")
                .top_k(1, by="deviation")
                .row(0, named=True)
        )
        sides = (
            self.sides(catalog, neighbors)
                .filter(col(KEY).is_in(neighbors.steady))
                .sort("gap", descending=True)
                .with_columns(
                    narrow = col("deviation") <= widest["deviation"],
                    owned  = max_horizontal("drift", "matched") < col("deviation")
                )
        )
        bound, within = sides.select(
            bound  = col("drift").max().floor() + 1,
            within = col("matched").max().ceil()
        ).row(0)
        marked = (
            f"{place}'s hourly level sits on NAVD 88 through [its offset from mark "
            f"`{mark}`](../data/stations.md#the-navd-88-offset)."
            for place, mark in (
                sides.filter(col("neighbor_mark").is_not_null())
                     .select("neighbor_place", "neighbor_mark")
                     .unique(maintain_order=True)
                     .iter_rows()
            )
        )
        each = (
            f"{side['place']}'s hourly level averages {self.said(side['gap'])} cm "
            f"above {side['neighbor_place']}'s over the hours the two share from "
            f"{side['start']}."
            for side in sides.to_dicts()
        )
        wider, narrower = (
            sides.filter(col("narrow") == kept)["place"].to_list()
            for kept in (False, True)
        )
        spreads = [
            f"{lead} {Promises.listed(places)} {spread}"
            for lead, places, spread in (
                ("The residuals at", wider, "spread wider than at every anchor"),
                (
                    "those at" if wider else "The residuals at",
                    narrower,
                    f"spread no wider than at the widest anchor, {widest['place']}, "
                    f"at {self.said(widest['deviation'])} cm"
                )
            )
            if places
        ]
        owned = sides.filter("narrow", "owned")["place"].to_list()

        return (
            f"{' '.join((*marked, *each))} Each difference varies by less than "
                f"{bound:.0f} cm across the quarters of its span, and each lies within "
                f"{within:.0f} cm of the median residual the table gives the "
                f"gauge, with the sign turned. "
                f"{', whereas '.join(spreads)}."
            + (
                f" The residual at {'each of ' if len(owned) > 1 else ''}"
                    f"{Promises.listed(owned)} is almost all the "
                    "gauge's own share of [the residual's parts]"
                    "(../methods/comparison.md#the-residual-and-its-parts), "
                    "$\\epsilon_d - \\epsilon_z$, the same at every pass."
                if owned
                else ""
            )
        )

    def reached(self, catalog: Catalog, schedule: Schedule) -> str:
        """
        Writes the sentence and the list the page sets out of each place
        no swath covers where passes still pair, from south to north, each
        beside the pass numbers paired there and the passes the screen
        keeps.

        Args:
            catalog: The station catalog naming each gauge.
            schedule: The pass schedule counting the passes whose swath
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

    def settled(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the paragraph the statistics page sets after each gauge whose
        level stepped, on the level it holds afterward, giving the lowest
        and the highest of the monthly means of the gauge's level less
        the neighbor's over the months between the step's and the record's
        last, beside each month whose mean stands more than 3 cm from their
        median, and how far the 90 days after 2026-04-10 read from the 90
        days before.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        sides = self.sides(catalog, neighbors)

        def written(entry: Neighbor) -> str:
            before, after = sides.filter(col(KEY) == entry.station).to_dicts()
            place         = before["neighbor_place"]
            midpoint      = datetime(2026, 4, 10, tzinfo=UTC)
            gaps          = (
                self.hourly.filter(col(KEY) == entry.station)
                    .with_columns(
                        gap = (col("level_navd88") - col("neighbor_navd88")) * 100
                    )
                    .sort("time")
            )
            months = (
                gaps.filter(col("time") >= entry.settled)
                    .group_by_dynamic("time", every="1mo")
                    .agg(mean=col("gap").mean())
                    .filter(
                        col("time") > col("time").min(),
                        col("time") < col("time").max()
                    )
            )
            far   = (col("mean") - months["mean"].median()).abs() > 3
            apart = months.filter(far)
            kept  = months.filter(~far)["mean"]
            span  = timedelta(days=90)

            def over(since: datetime, until: datetime) -> float:
                return gaps.filter(
                    col("time").is_between(since, until, closed="left")
                )["gap"].mean()

            moved = over(midpoint, midpoint + span) - over(midpoint - span, midpoint)
            first, last = months["time"].min(), months["time"].max()
            higher      = "higher" if moved > 0 else "lower"
            stepped     = "drop" if before["gap"] > after["gap"] else "rise"
            held        = abs(moved) <= 3

            return (
                f"The level after the {stepped} "
                    f"{'holds near' if held else 'does not hold'} one height. "
                    f"Its monthly mean "
                    f"above {place}'s stays between {self.said(kept.min())} and "
                    f"{self.said(kept.max())} cm from {first:%B %Y} through "
                    f"{last:%B %Y}"
                + (
                    ", apart from "
                    + Promises.listed(
                        [
                            f"{month:%B} at {self.said(level)} cm"
                            for month, level in apart.select("time", "mean").iter_rows()
                        ]
                    )
                    if apart.height
                    else ""
                )
                + f". The 90 days after {midpoint:%Y-%m-%d} read "
                    f"{self.said(abs(moved))} cm {higher} than "
                    f"the 90 days before, "
                + (
                    f"so `changes.toml` records the one step on "
                    f"{entry.shifted:%Y-%m-%d} and no second."
                    if held
                    else f"a second step `changes.toml` does not record beside the "
                        f"one on {entry.shifted:%Y-%m-%d}."
                )
            )

        return "\n\n".join(
            written(entry) for entry in neighbors.neighbors if entry.shifted
        )

    def sides(self, catalog: Catalog, neighbors: Neighbors) -> DataFrame:
        """
        Sets out each side of each gauge's record beside its neighbor,
        split where `neighbors` names the instant its level `shifted` and
        whole elsewhere, every difference in centimeters and every level
        in meters: the first and the last day of the side, the hours both
        levels hold, the mean of the gauge's level less the neighbor's over
        them, under `gap`, and how far the means over the four quarters
        of the side's span lie apart, under `drift`, the correlation of
        the two levels, the 5th and the 95th percentiles of the gauge's
        level, under `low` and `high`, the lowest and the highest of the
        neighbor's, under `floor` and `ceiling`, and the passes the screen
        keeps on the side beside the median and the standard deviation of
        their residuals.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.

        Returns:
            One row per side, ordered by the gauge's key and then by time,
            naming the gauge and the neighbor by key, by label, and by place,
            beside who operates each and the mark the catalog reads its NAVD
            88 offset from, under `operator` and `mark`, the kilometers
            between them, under `apart`, and how far
            `gap` lies from the median residual with its sign turned, under
            `matched`, taking the `gap` after the step for the side before
            it, since the residuals level that side onto it.
        """
        named  = self.named(catalog)
        labels = (
            named.select(KEY, "label", "located", "place")
                .join(
                    catalog.stations.select(
                        KEY,
                        "latitude",
                        "longitude",
                        "operator",
                        mark = "navd88_offset_mark"
                    ),
                    on = KEY
                )
        )
        quarter = (
            (col("time") - col("time").min())
            / (col("time").max() - col("time").min())
            * 4
        ).floor().clip(upper_bound=3)
        hours = (
            neighbors.sided(self.hourly.drop("neighbor"))
            .with_columns(gap=(col("level_navd88") - col("neighbor_navd88")) * 100)
            .with_columns(quarter=quarter.over(KEY, "side"))
            .with_columns(quarterly=col("gap").mean().over(KEY, "side", "quarter"))
            .group_by(KEY, "neighbor", "side")
            .agg(
                ceiling     = col("neighbor_navd88").max(),
                correlation = corr("level_navd88", "neighbor_navd88"),
                drift       = col("quarterly").max() - col("quarterly").min(),
                end         = col("time").max().dt.date(),
                floor       = col("neighbor_navd88").min(),
                gap         = col("gap").mean(),
                high        = col("level_navd88").quantile(0.95),
                hours       = col("time").len(),
                low         = col("level_navd88").quantile(0.05),
                start       = col("time").min().dt.date()
            )
        )
        passes = (
            neighbors.sided(
                self.passes.filter(~col("screened")).select(KEY, "time", "residual")
            )
            .group_by(KEY, "side")
            .agg(
                deviation = col("residual").std() * 100,
                median    = col("residual").median() * 100,
                passes    = col("time").len()
            )
        )
        return (
            hours.join(passes, how="left", on=[KEY, "side"])
                 .join(labels, on=KEY)
                 .join(
                     labels.select(
                         col(KEY).alias("neighbor"),
                         col("*").exclude(KEY).name.prefix("neighbor_")
                     ),
                     on = "neighbor"
                 )
                 .join(
                     named.select(neighbor=KEY, neighbor_median="median"),
                     how = "left",
                     on  = "neighbor"
                 )
                 .with_columns(
                     apart = Reach.RADIUS / 1000 * Position(
                         col("latitude"),
                         col("longitude")
                     ).separation(
                         Position(col("neighbor_latitude"), col("neighbor_longitude"))
                     ),
                     matched = (
                         (
                             when(col("side") == "before")
                             .then(
                                 (
                                     col("gap").filter(col("side") == "after")
                                               .first()
                                               .over(KEY)
                                 )
                             )
                             .otherwise(col("gap"))
                         )
                         + col("median")
                     ).abs()
                 )
                 .drop(
                     "latitude",
                     "longitude",
                     "neighbor_median",
                     "neighbor_latitude",
                     "neighbor_longitude"
                 )
                 .sort(KEY, "start")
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

    def statistic_tables(self, catalog: Catalog) -> str:
        """
        Writes the two statistics tables the page sets out, the anchors'
        and the targets', each under the sentence naming its gauges and the
        units its columns take.

        Args:
            catalog: The station catalog naming each gauge.
        """
        return "\n\n".join(
            f"The statistics at each {kind}, every difference in centimeters "
            f"to a tenth.\n\n{self.statistics(anchor, catalog)}"
            for kind, anchor in (("anchor", True), ("target", False))
        )

    def statistics(self, anchor: bool, catalog: Catalog) -> str:
        """
        Writes the statistics of each anchor's residuals, or of each
        target's, as a table of one row for each product and stream at
        each gauge, Level 3 before Level 2, the reprocessed stream before
        the forward one, then in the order of the gauge's label, the label
        linking to the offsets page opened on the gauge, the passes the
        screen keeps and those it screens out beside every difference in
        centimeters to a tenth and the correlation to a thousandth, each
        with a true minus sign, a cell left empty where the statistic is
        undefined.

        Args:
            anchor: Whether the table covers the anchors or the targets.
            catalog: The station catalog naming each gauge.
        """
        products = {Level.L2: "Level 2", Level.L3: "Level 3"}
        streams  = {Temporality.FORWARD: "Forward", Temporality.REPROC: "Reprocessed"}
        gauges   = (
            self.named(catalog, every=True)
                .filter(col("anchor") == anchor)
                .sort(
                    col("product") == Level.L3,
                    col("stream") == Temporality.REPROC,
                    "label",
                    descending = [True, True, False],
                    nulls_last = True
                )
        )

        return str(
            Table(
                headers = [
                    "Product", "Stream", "Gauge", "Passes", "Screened",
                    *(header for header, _, _ in STATISTICS)
                ],
                rows = [
                    [
                        products[gauge["product"]],
                        streams.get(gauge["stream"], ""),
                        f"[{gauge['label']}](offsets.md?gauge={gauge[KEY]})",
                        str(gauge["passes"]),
                        str(gauge["screened"]),
                        *(
                            "" if gauge[column] is None else self.said(
                                gauge[column],
                                digits
                            )
                            for _, column, digits in STATISTICS
                        )
                    ]
                    for gauge in self.displayed(gauges)
                ]
            )
        )

    def stepped(self, catalog: Catalog, neighbors: Neighbors) -> str:
        """
        Writes the paragraph the statistics page sets out each gauge whose
        level stepped in: the day it stepped and by how much, the mean of
        the gauge's level less the neighbor's on either side, the first day
        of its passes, the hours its readings fail QARTOD's tests, and the
        passes on either side beside the median and the standard deviation
        of their residuals, which level the readings before the step onto
        the level after it by that difference of the means.

        Args:
            catalog: The station catalog naming each gauge.
            neighbors: Each gauge set beside a neighbor.
        """
        sides = self.sides(catalog, neighbors)

        def written(entry: Neighbor) -> str:
            before, after = sides.filter(col(KEY) == entry.station).to_dicts()
            drop          = before["gap"] - after["gap"]
            moved         = after["median"] - before["median"]

            return (
                f"{before['located']} sat the same way above NAVD 88 until "
                f"{entry.shifted:%Y-%m-%d}, when its level "
                f"{'dropped' if drop > 0 else 'rose'} by {self.said(abs(drop))} cm. "
                f"Its hourly level averages {self.said(before['gap'])} cm above "
                f"{before['neighbor_place']}'s from its first pass on "
                f"{before['start']} until the step "
                f"and {self.said(after['gap'])} cm after it, and its readings between "
                f"{entry.shifted:%H:%M} and {entry.settled:%H:%M} UTC on "
                f"{entry.shifted:%Y-%m-%d} fail QARTOD tests. The residuals "
                f"level each reading before the step onto the level after it, "
                f"{'down' if drop > 0 else 'up'} by {self.said(abs(drop))} cm, "
                f"which leaves a median residual of {self.said(before['median'])} cm "
                f"over the {before['passes']} passes the screen keeps before the step "
                f"and {self.said(after['median'])} cm over the {after['passes']} "
                f"after it, {self.said(abs(moved))} cm apart, with a standard "
                f"deviation of {self.said(before['deviation'])} and "
                f"{self.said(after['deviation'])} cm on either side."
            )

        return "\n\n".join(
            written(entry) for entry in neighbors.neighbors if entry.shifted
        )


def reads(
    fetches : Iterable[Parts],
    digests : Digests | None = None
) -> dict[Parts | Series, list[Path]]:
    """
    Gathers every part each of `fetches` keeps, or each part `digests`
    names in its directory where it is given, and the ranges of each
    gauge's series the catalog names that `tidemark fetch gauges` kept, as
    a `Snapshot` lists them, each under the fetch or the series keeping it,
    leaving out any keeping nothing.
    """
    return {
        fetch: passes
        for fetch in fetches
        if (passes := fetch.passes if digests is None else digests.passes(fetch))
    } | {
        series: paths
        for series in Catalog.shipped().series()
        if (paths := Snapshot.of(series).paths)
    }
