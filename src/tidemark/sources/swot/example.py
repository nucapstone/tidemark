"""
Holds the Level 2 Unsmoothed pass the methods page draws at each gauge,
beside the pass the 1.0 presentation narrates at Bar Harbor, shipped as
a Parquet file beside the pass schedule. `Example` reads that file back
and copies the passes again out of the samples `tidemark fetch swot` kept,
which is what `tidemark excerpt` and the `data:excerpt` task run, and
`docs:render` writes what the page's widget draws of each pass.
"""

from importlib.resources import files
from numpy               import column_stack, ones
from numpy.linalg        import lstsq
from pathlib             import Path
from polars              import (
    Int64,
    LazyFrame,
    all_horizontal,
    col,
    concat,
    len as count,
    read_parquet,
    scan_parquet
)
from pydantic import BaseModel
from typing   import ClassVar, Self

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, PipelineConfig, Surface, Variant
from tidemark.site.identity.terminal   import Item, Sheet
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.storage.tables   import unmatched
from tidemark.sources.swot.frames      import ExampleFrame, ExampleSchema, Half, SampleSchema
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Parts, Reach, Subset


class Example(BaseModel, extra="forbid"):
    """
    The samples within 10 km of each gauge the lab keeps on one Level 2
    Unsmoothed pass, the pass whose height stands nearest the median of
    the heights above the ellipsoid the gauge's Level 2 passes give. A
    pass gives a height where at least `min_samples` of its Level 2 samples
    within `radius_m` of the gauge meet every condition, and its height is
    their median, so a pass the method reads stands for the gauge's typical
    pass. Of two passes equally near to a millimeter, the one keeping more
    usable samples stands. It also holds the samples of the pass `TALK`
    names, whatever its height.

    Constructing one validates the table against `ExampleSchema`.
    """

    RADIUS  : ClassVar[int] = 10_000
    STATION : ClassVar[str] = "NWLON_8413320"
    """
    The Bar Harbor gauge, whose pass the methods page opens on.
    """

    TALK: ClassVar[dict[str, object]] = {
        "cycle_number" : 11,
        "pass_number"  : 520,
        KEY            : STATION
    }
    """
    The gauge, the cycle, and the number of the pass the presentation under
    `docs/classroom/presentations/1.0/` narrates, which `docs:render` writes
    on its own as `talk.json`, its distance to the coast read from the Level
    2 file's `distance_to_coast` as the presentation measured it.
    """

    samples: ExampleFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists the example as the ledger `tidemark excerpt` closes on, naming
        its file, how many samples it holds, and how many gauges' passes
        they were copied from.
        """
        return Sheet.tables(
            [
                Item(
                    count = len(self.samples),
                    label = self.destination().name,
                    link  = self.destination(),
                    rest  = ("sample", f"the passes at {len(self.stations)} gauges")
                )
            ]
        )

    @property
    def stations(self) -> list[str]:
        """
        Lists the key of each gauge the example holds a pass at, in
        alphabetical order.
        """
        return (
            self.samples[KEY]
            .unique()
            .sort()
            .to_list()
        )

    @classmethod
    def computed(cls, catalog: Catalog | None = None) -> Self:
        """
        Copies each gauge's pass and the pass `TALK` names out of the Level
        2 Unsmoothed samples of the samples table, kept around the gauges
        `catalog` holds, or the catalog the package ships, reading each
        height and its quality band as the default settings read them.

        Returns:
            The example, holding no row where the fetch kept no pass giving
            a height at any gauge.
        """
        catalog  = catalog or Catalog.shipped()
        config   = PipelineConfig()
        table    = Samples.over(catalog, config)
        stations = catalog.stations.filter(~col(KEY).is_in(Ratings.shipped().dropped))
        keys     = [KEY, "cycle_number", "pass_number"]
        selected = {
            expression.meta.output_name(): expression
            for expression in SampleSchema.selected(config, Level.L2)
        }
        heights = (
            table.nearby(config, stations, table.tables, usable=True)
                 .filter("usable", col("product") == Level.L2)
                 .group_by(keys)
                 .agg(height=col("height_ellipsoid").median(), usable=count())
                 .filter(col("usable") >= config.min_samples)
        )
        nearest = (
            heights.with_columns(
                off = (col("height") - col("height").median().over(KEY)).abs().round(3)
            ).sort(
                "off",
                "usable",
                "cycle_number",
                "pass_number",
                descending = [False, True, False, False]
            ).unique(
                KEY,
                keep           = "first",
                maintain_order = True
            ).select(
                keys
            )
        )

        return cls(
            samples = table.near(
                cls.RADIUS,
                stations,
                table.tables
            ).filter(
                table.unsmoothed.rows
            ).join(
                concat([nearest, LazyFrame([cls.TALK])], how="diagonal_relaxed"),
                how = "semi",
                on  = keys
            ).with_columns(
                selected["height_ellipsoid"],
                selected["sample_uncertainty"],
                col(config.height.band).alias("quality")
            ).select(
                ExampleSchema.columns()
            ).sort(
                KEY,
                "time",
                "cross_track_distance"
            ).collect(
                engine = "streaming"
            )
        )

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the Parquet file the package ships the example in, resolving
        it through the installed package.
        """
        return files("tidemark.sources.swot") / "tables" / "example.parquet"

    def document(
        self,
        catalog : Catalog,
        station : str,
        pinned  : bool = False
    ) -> dict[str, object]:
        """
        Gathers the samples the example holds at the gauge keyed `station`
        the way the methods page's widget reads them, as `drawn` reads
        them, leaving out each one the surface map classifies as land,
        which the widget never draws. The pass is the one `TALK` names where
        `pinned` is set, each sample's distance to the coast then read from
        the Level 2 file's `distance_to_coast` in place of the distance to
        the OpenStreetMap coastline, and the gauge's other pass otherwise,
        unless `TALK` names the gauge's only pass.

        Each sample sits east and north of the gauge in meters, measured
        along and across true north as `Position.track_offsets` splits the
        angle toward it, on the sphere's radius. Its line is the rank of
        its instant among the pass's lines, land's included. The grid is the
        least-squares fit of those offsets to the line and the cross-track
        distance, which places any line and any distance across the swath on
        the page.

        Returns:
            The pass's cycle, its number, its day, the gauge's name and key,
            the radius the samples were kept within and the swath's outer
            edge, both in meters, the grid as the offset of line 0 at the
            nadir track beside the shift one line and one meter across the
            swath each make, the default of each setting the widget offers,
            and each sample's columns, every distance to a tenth of a meter
            and every height and error to a tenth of a millimeter.
        """
        config = PipelineConfig()
        gauge  = catalog.stations.filter(col(KEY) == station).row(0, named=True)
        talk   = all_horizontal(col(name) == value for name, value in self.TALK.items())
        kept   = self.samples.filter(col(KEY) == station).filter(
            talk if pinned else ~talk | talk.all()
        ).with_columns(
            line = col("time").rank("dense").cast(Int64) - 1
        ).filter(
            col("ancillary_surface_classification_flag") != Surface.LAND
        )
        north, east = (
            Reach.RADIUS * angle
            for angle in Position(gauge["latitude"], gauge["longitude"]).track_offsets(
                0.0,
                Position(kept["latitude"].to_numpy(), kept["longitude"].to_numpy())
            )
        )
        design = column_stack(
            [ones(len(kept)), *kept.select("line", "cross_track_distance").to_numpy().T]
        )
        fitted = lstsq(design, column_stack([east, north]), rcond=None)[0]

        return {
            "cycle": kept["cycle_number"][0],

            "day": (
                kept["time"].min()
                            .date()
                            .isoformat()
            ),

            "edge"    : Half.OUTER,
            "gauge"   : gauge["name"],
            "number"  : kept["pass_number"][0],
            "radius"  : self.RADIUS,
            "station" : station,
            "grid": dict(zip(("origin", "line", "cross"), fitted.round(6).tolist())),

            "defaults": {
                "coast"     : config.min_coast_distance_m,
                "fewest"    : config.min_samples,
                "radius"    : config.radius_m,
                "reduction" : config.reduction,
                "resamples" : config.resamples,
                "surfaces"  : config.surfaces
            },

            "samples": {
                "coast"    : kept[
                    "distance_to_coast" if pinned else "coastline_distance"
                ].round(1).to_list(),
                "cross"    : kept["cross_track_distance"].round(1).to_list(),
                "distance" : kept["distance"].round(1).to_list(),
                "east"     : east.round(1).tolist(),
                "error"    : kept["sample_uncertainty"].round(4).to_list(),
                "height"   : kept["height_ellipsoid"].round(4).to_list(),
                "line"     : kept["line"].to_list(),
                "north"    : north.round(1).tolist(),
                "surface"  : kept["ancillary_surface_classification_flag"].to_list()
            }
        }

    @classmethod
    def drawn(cls) -> Self:
        """
        Reads the samples of the shipped example the methods page's widget
        draws from, each carrying a height in a quality band the default
        settings admit, through a scan of the file that filters each row as
        it reads.
        """
        return cls(
            samples = scan_parquet(cls.destination()).filter(
                col("height_ellipsoid").is_not_null(),
                col("quality").is_in(PipelineConfig().quality_flag.admitted)
            ).collect()
        )

    def drift(self, live: Self) -> list[str]:
        """
        Compares the shipped example against `live`.

        Returns:
            One line naming how many samples each holds and how many of
            them the two share where the two differ, and an empty list
            where they agree.
        """
        return [] if self.samples.equals(live.samples) else [
            f"The example holds {len(self.samples)} samples in the package and "
            f"{len(live.samples)} in a copy from the fetch, the two sharing "
            f"{len(self.samples) - len(unmatched(self.samples, live.samples))}"
        ]

    def parts(self) -> dict[Parts, list[Path]]:
        """
        Finds the parts the example is copied out of, the Level 2 Unsmoothed
        part of each pass it holds beside the Expert part its samples take
        their corrections from, as `Subset.joined` finds it.

        Returns:
            Each part under the manifest of the fetch keeping it, holding
            nothing where the fetch kept no part of any pass.
        """
        unsmoothed = Subset.over(variant=Variant.UNSMOOTHED)
        passes     = {
            (f"{cycle:03}", f"{number:03}")
            for cycle, number in (
                self.samples.select("cycle_number", "pass_number")
                    .unique()
                    .iter_rows()
            )
        }
        found = [
            path
            for path in unsmoothed.passes
            if unsmoothed.numbered(path) in passes
        ]

        return {
            unsmoothed        : found,
            unsmoothed.expert : [
                joined for path in found if (joined := unsmoothed.joined(path))
            ]
        }

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the example the package ships.
        """
        return cls(samples=read_parquet(cls.destination()))

    def write(self):
        """
        Writes the example to the Parquet file the package ships it in.
        """
        self.samples.write_parquet(self.destination())
