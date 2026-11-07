"""
Holds the pass schedule the package ships beside the station catalog, one
Parquet file for each table the schedule's steps compute, from the start
of every cycle to every look due at each gauge. `Schedule` reads those
files back and computes them again from the passes `tidemark fetch swot`
kept, which is what `tidemark schedule` and the `data:schedule` task run.
`docs:render` writes what the site's schedule page draws from them, the half
swaths `Schedule.swaths` outlines among them.
"""

from importlib.resources import files
from numpy               import ndarray, radians
from pathlib             import Path
from polars              import (
    DataFrame,
    Series,
    col,
    concat_list,
    concat_str,
    format,
    lit,
    read_parquet,
    when
)
from pydantic import BaseModel
from typing   import Self, get_args

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.site.docs.outputs        import Bullets, Table
from tidemark.site.identity.logs       import pool
from tidemark.site.identity.terminal   import Item, Sheet, Unit
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY, StationSchema, TableSchema
from tidemark.sources.swot.frames      import CountFrame, CycleFrame, DistanceFrame, GroundTrackFrame, Half, LookFrame
from tidemark.sources.swot.origins     import Origins
from tidemark.sources.swot.schemas     import Reach, Subset


class Schedule(BaseModel, extra="forbid"):
    """
    The pass schedule, one table under the name of each step that computes
    it, meaning how many passes cover each gauge, when each cycle began,
    where each gauge sits across every pass that runs within 60 km of it,
    the ground track of each of those passes, and every look due at each
    gauge.

    Constructing one validates each table against its schema.
    """

    counts        : CountFrame
    cycles        : CycleFrame
    distances     : DistanceFrame
    ground_tracks : GroundTrackFrame
    looks         : LookFrame

    @property
    def covering(self) -> Series:
        """
        Lists each pass number whose swath covers a gauge once, in the order
        the counts first name it.
        """
        return self.counts["pass_numbers"].explode(empty_as_null=False).unique(
            maintain_order = True
        )

    @property
    def document(self) -> dict[str, object]:
        """
        Gathers the schedule the way the site's schedule page reads it, each
        instant in milliseconds since the Unix epoch, the time a browser
        counts in.

        Returns:
            The start of every cycle, then each gauge with where it sits
            across every pass near it, every look due there, and its
            counts, then each pass's ground track as longitude and
            latitude pairs beside the direction it flew at the middle line
            of that track, then the radius of the sphere every distance is
            measured on, then the bounds of a half swath, both in meters,
            and last the outline of each half swath `swaths` gives, to a
            millionth of a degree.
        """
        distances = self.distances.drop(KEY).pipe(partitioned, self.distances[KEY])
        looks     = self.looks.select(
            "pass_number",
            "seen",
            col("time").dt.epoch("ms")
        ).pipe(partitioned, self.looks[KEY])

        return {
            "cycles": self.cycles.select(
                "cycle_number",
                col("start").dt.epoch("ms")
            ).to_dicts(),

            "gauges": [
                {
                    **gauge,
                    "distances" : distances.get(gauge[KEY], []),
                    "looks"     : looks.get(gauge[KEY], [])
                }
                for gauge in self.counts.to_dicts()
            ],

            "passes": self.ground_tracks.group_by(
                "pass_number",
                maintain_order = True
            ).agg(
                heading = col("velocity_heading").get(
                    col("velocity_heading").len() // 2
                ),
                track = concat_list("longitude", "latitude")
            ).to_dicts(),

            "radius" : Reach.RADIUS,
            "swath"  : {"inner": Half.INNER, "outer": Half.OUTER},
            "swaths" : [outline.round(6).tolist() for outline in self.swaths]
        }

    @property
    def held(self) -> str:
        """
        Writes the sentence the page counts every look in, the looks due at
        every gauge, two sensors at one place counted apart, beside those
        the fetched passes hold.
        """
        return (
            f"Of the {self.looks.height:,} looks due at the gauges, which count two "
            f"sensors at one place apart, the fetched passes hold "
            f"{self.looks['seen'].sum():,}."
        )

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark schedule` closes on, naming
        its file, how many rows it holds, what one row is, and a note read
        from the table: how many gauges any pass covers, the months the
        cycles span, the reach the distances keep within, how many passes
        the ground tracks run along, and how many of the looks due the
        fetched passes hold.
        """
        passes = self.ground_tracks["pass_number"].n_unique()
        starts = self.cycles["start"]
        notes  = {
            "counts"    : ("gauge", f"{(self.counts['passes'] > 0).sum()} with a pass"),
            "cycles"    : ("cycle", f"{starts.min():%Y-%m} to {starts.max():%Y-%m}"),
            "distances" : ("pair", f"within {Half.OUTER / 1000:g} km"),
            "ground_tracks" : ("point", f"along {Unit.PASS.amount(passes)}"),
            "looks"         : ("look due", f"{self.looks['seen'].sum():,} held")
        }

        return Sheet.tables(
            [
                Item(
                    count = len(getattr(self, table)),
                    label = f"{table}.parquet",
                    link  = self.destination(table),
                    rest  = rest
                )
                for table, rest in notes.items()
            ]
        )

    @property
    def swaths(self) -> list[ndarray]:
        """
        Outlines each half swath of every pass that covers a gauge, from
        10 to 60 km off the nadir track on its side, as `Half.INNER` and
        `Half.OUTER` bound it, along the lines of each pass's ground track.

        Returns:
            One outline per half swath, as longitude and latitude pairs
            running out along its inner edge and back along its outer edge.
        """
        return [
            nadir.across(near / Reach.RADIUS, heading).outlined(
                nadir.across(far / Reach.RADIUS, heading)
            )
            for nadir, heading in self.tracks
            for near, far in (half.edges for half in Half)
        ]

    @property
    def tracks(self) -> list[tuple[Position, ndarray]]:
        """
        Reads the nadir track of each pass that covers a gauge, from the
        ground tracks the schedule keeps.

        Returns:
            Each pass's positions beneath the satellite, line by line,
            beside the direction it flew at each line in radians clockwise
            from true north.
        """
        return [
            (
                Position(track["latitude"].to_numpy(), track["longitude"].to_numpy()),
                radians(track["velocity_heading"].to_numpy())
            )
            for track in self.ground_tracks.filter(
                col("pass_number").is_in(self.covering.implode())
            ).partition_by("pass_number", maintain_order=True)
        ]

    @classmethod
    def computed(cls, graph: Graph | None = None, recorded: Origins | None = None) -> Self:
        """
        Computes every table from the passes the fetch kept, through
        `graph`, or through the analysis graph over the default each setting
        declares, reading back each table the graph's cache keeps under the
        same key.

        Where `recorded` names the parts the schedule was built from, the
        nadir tracks are read from those parts alone, on every processor
        core at once, and handed to every step reading `tracks` in place of
        that step, so a store holding later passes rebuilds the schedule the
        record describes.
        """
        graph     = graph or Graph.over()
        subset    = cls.parts(graph.config)
        overrides = {}

        if recorded and (names := recorded.named("schedule", subset)) is not None:
            with pool() as cores:
                overrides["tracks"] = subset.tracks(
                    cores,
                    [path for path in subset.passes if path.name in names]
                )

        return cls(**graph.compute(*cls.model_fields, overrides=overrides))

    @classmethod
    def destination(cls, table: str) -> Path:
        """
        Locates the Parquet file the package ships `table` in, resolving it
        through the installed package.

        Returns:
            The path of that file, which reads the same from any working
            directory.
        """
        return files("tidemark.sources.swot") / "tables" / f"{table}.parquet"

    def drift(self, live: Self) -> list[str]:
        """
        Compares this schedule against `live` one table at a time, with this
        schedule as the shipped side of every line.

        Returns:
            One line for each table the two read differently, naming how
            many rows each holds and how many of them the two share, or
            that they share every row in another row or column order, and an
            empty list
            where the two schedules agree.
        """
        return [
            f"{table} holds {len(mine)} rows in the package and {len(theirs)} in a "
            f"rebuild, the two sharing {len(mine) - len(unmatched(mine, theirs))}"
            if len(mine) != len(theirs) or not unmatched(mine, theirs).is_empty()
            else f"{table} holds the same rows in the package and in a rebuild, in "
            "another row or column order"
            for table, mine, theirs in (
                (table, getattr(self, table), getattr(live, table))
                for table in type(self).model_fields
            )
            if not mine.equals(theirs)
        ]

    @classmethod
    def folder(cls) -> Path:
        """
        Locates the folder the package ships every table in, the one each
        file `destination` names sits in.
        """
        return cls.destination("counts").parent

    def gapped(self, catalog: Catalog) -> str:
        """
        Writes the list the page sets out of each place no pass covers, from
        south to north.
        """
        return str(
            Bullets(
                items = self.named(catalog).filter(
                    col("pass_numbers").list.len() == 0
                ).sort("latitude", maintain_order=True)["listed"].to_list()
            )
        )

    def most(self, catalog: Catalog) -> str:
        """
        Writes the sentence and the list the page sets out of the places the
        most pass numbers cover, the sentence counting those pass numbers.
        """
        most   = self.counts["pass_numbers"].list.len().max()
        places = self.named(catalog).filter(col("pass_numbers").list.len() == most)

        return (
            "Every other gauge a pass covers is seen by two or more pass "
            f"numbers, and each gauge below by {most}, the most of any:\n\n"
            f"{Bullets(items=places['listed'].to_list())}"
        )

    def named(self, catalog: Catalog) -> DataFrame:
        """
        Pairs each gauge the counts hold with the name the catalog gives it,
        its latitude, and the way a list on the page names it, which marks
        an anchor as one.

        Returns:
            The counts beside each gauge's name, latitude, and listing,
            ordered by name.
        """
        return self.counts.join(
            catalog.stations.select(
                KEY,
                "latitude",
                "name",
                listed = concat_str(
                    "name",
                    when(StationSchema.anchored()).then(lit(", an anchor")),
                    ignore_nulls = True
                )
            ),
            on = KEY
        ).sort("name", KEY)

    @staticmethod
    def parts(config: PipelineConfig | None = None) -> Subset:
        """
        Builds the manifest of the fetch whose parts the schedule reads the
        nadir tracks of, the file `config` names, or the one the default
        settings name.
        """
        return Subset.over(config=config)

    @classmethod
    def schemas(cls) -> dict[str, type[TableSchema]]:
        """
        Names the schema each table the package ships is checked against,
        read off the annotation of the field holding the table.

        Returns:
            Each schema, under the name of the table it checks.
        """
        return {
            table: get_args(field.annotation)[0]
            for table, field in cls.model_fields.items()
        }

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads every table the package ships.
        """
        return cls(
            **{table: read_parquet(
                cls.destination(table)
            ) for table in cls.model_fields}
        )

    def sides(self, catalog: Catalog) -> str:
        """
        Writes the table the page's ring map stands over, one row for each
        place the catalog names, listing the passes whose swath covers it
        and those whose gap it sits in, nearest first, each with how far off
        the track and on which side of it the place sits.
        """
        described = self.distances.sort(
            KEY,
            col("cross_track_distance").abs()
        ).with_columns(
            said = format(
                "{} at {} km {}",
                "pass_number",
                (col("cross_track_distance").abs() / 1000).round(1),
                when(col("cross_track_distance") < 0).then(lit("left")).otherwise(
                    lit("right")
                )
            )
        )
        listed = {
            covered: dict(
                (
                    described.filter(col("half_swath").is_not_null() == covered)
                             .group_by(KEY, maintain_order=True)
                             .agg(col("said").str.join(", "))
                             .iter_rows()
                )
            )
            for covered in (True, False)
        }

        return str(
            Table(
                headers = ["Gauge", "Covered By", "In the Gap Of"],
                rows    = [
                    list(row)
                    for row in dict.fromkeys(
                        (
                            name,
                            listed[True].get(station, "None"),
                            listed[False].get(station, "None")
                        )
                        for station, name in self.named(catalog).select(
                            KEY,
                            "name"
                        ).iter_rows()
                    )
                ]
            )
        )

    def single(self, catalog: Catalog) -> str:
        """
        Writes the list the page sets out of each place one pass number
        alone covers, each beside that pass, in the order of its number.
        """
        alone = col("pass_numbers").list.first()

        return str(
            Bullets(
                items = self.named(catalog).filter("single_pass_number").sort(
                    alone,
                    "name"
                ).select(
                    format("{}, on pass {}", "listed", alone)
                ).to_series().to_list()
            )
        )

    def tally(self, catalog: Catalog) -> str:
        """
        Writes the table the page's calendar stands over, one row for each
        place the catalog names that a pass covers, counting the looks
        due there, the looks the fetched passes hold, and those held in an
        average cycle.
        """
        counted = (
            self.looks.group_by(KEY)
                .agg(due=col("seen").len(), held=col("seen").sum())
        )

        return str(
            Table(
                headers = ["Gauge", "Pass Numbers", "Due", "Held", "Per Cycle"],
                rows    = [
                    list(row)
                    for row in dict.fromkeys(
                        (
                            row["name"],
                            ", ".join(map(str, row["pass_numbers"])),
                            str(row["due"]),
                            str(row["held"]),
                            f"{row['passes_per_cycle']:.2f}"
                        )
                        for row in self.named(catalog).join(counted, on=KEY).iter_rows(
                            named = True
                        )
                    )
                ]
            )
        )

    def write(self):
        """
        Writes each table to the Parquet file the package ships it in.
        """
        for table in type(self).model_fields:
            getattr(self, table).write_parquet(self.destination(table))


def partitioned(
    frame    : DataFrame,
    stations : object
) -> dict[str, list[dict[str, object]]]:
    """
    Splits the rows of `frame` by the gauge `stations` names beside each,
    keeping their order.

    Returns:
        The rows of each gauge, under its key.
    """
    return {
        station: rows.drop(KEY).to_dicts()
        for (station,), rows in frame.with_columns(stations).partition_by(
            KEY,
            as_dict        = True,
            maintain_order = True
        ).items()
    }


def unmatched(frame: DataFrame, other: DataFrame) -> DataFrame:
    """
    Separates out the rows of `frame` that `other` does not hold, reading
    two empty values as matching.
    """
    return frame.join(other, how="anti", nulls_equal=True, on=frame.columns)
