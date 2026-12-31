"""
Holds `Example`, the Level 2 Unsmoothed pass the methods page draws at each
gauge, beside the pass the 1.0 presentation narrates at Bar Harbor, drawn
out of the samples table `tidemark fetch swot` keeps in the store, from
which `docs:render` writes what the page's widget draws of each pass.
"""

from numpy        import column_stack, ones
from numpy.linalg import lstsq
from polars       import Int64, LazyFrame, all_horizontal, col, concat, len as count
from pydantic     import BaseModel
from typing       import ClassVar, Self

from tidemark.analysis.pipeline.config import Level, PipelineConfig, Surface
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY, StationFrame
from tidemark.sources.swot.frames      import ExampleFrame, ExampleSchema, Half, SampleSchema
from tidemark.sources.swot.samples     import Samples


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
    names, whatever its height. Of each pass it holds only the samples
    carrying a height in a quality band the default settings admit, which
    are the ones the widget draws.

    Constructing one validates the table against `ExampleSchema`.
    """

    KEYS    : ClassVar[list[str]] = [KEY, "cycle_number", "pass_number"]
    RADIUS  : ClassVar[int]       = 10_000
    STATION : ClassVar[str]       = "NWLON_8413320"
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
    on its own as `talk.json`.
    """

    samples: ExampleFrame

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

    def document(
        self,
        catalog : Catalog,
        station : str,
        pinned  : bool = False
    ) -> dict[str, object]:
        """
        Gathers the samples the example holds at the gauge keyed `station`
        the way the methods page's widget reads them, leaving out each one
        the surface map classifies as land, which the widget never draws.
        The pass is the one `TALK` names where `pinned` is set, and the
        gauge's other pass otherwise, unless `TALK` names the gauge's only
        pass.

        Each sample sits east and north of the gauge in meters, as
        `Samples.near` measures it. Its line is the rank of its instant
        among the pass's lines, land's included. The grid is the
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
        design = column_stack(
            [ones(len(kept)), *kept.select("line", "cross_track_distance").to_numpy().T]
        )
        fitted = lstsq(design, kept.select("east", "north").to_numpy(), rcond=None)[0]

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
            "grid"    : dict(
                zip(("origin", "line", "cross"), fitted.round(6).tolist())
            ),

            "defaults": {
                "coast"     : config.min_coast_distance_m,
                "fewest"    : config.min_samples,
                "radius"    : config.radius_m,
                "reduction" : config.reduction,
                "resamples" : config.resamples,
                "surfaces"  : config.surfaces
            },

            "samples": {
                "coast"    : kept["coastline_distance"].round(1).to_list(),
                "cross"    : kept["cross_track_distance"].round(1).to_list(),
                "distance" : kept["distance"].round(1).to_list(),
                "east"     : kept["east"].round(1).to_list(),
                "error"    : kept["sample_uncertainty"].round(4).to_list(),
                "height"   : kept["height_ellipsoid"].round(4).to_list(),
                "line"     : kept["line"].to_list(),
                "north"    : kept["north"].round(1).to_list(),
                "surface"  : kept["ancillary_surface_classification_flag"].to_list()
            }
        }

    @classmethod
    def drawn(cls, catalog: Catalog | None = None) -> Self:
        """
        Draws each gauge's pass and the pass `TALK` names out of the Level 2
        Unsmoothed samples of the samples table the store holds, kept around
        the gauges `catalog` holds, or the catalog the package ships, less
        those the shipped ratings drop, reading each height and its quality
        band as the default settings read them.

        Returns:
            The example, holding no row where the store holds no pass giving
            a height at any gauge, as in a clone that has fetched none.
        """
        catalog  = catalog or Catalog.shipped()
        stations = catalog.rated
        nearest  = (
            cls.ranked(catalog, stations)
               .unique(KEY, keep="first", maintain_order=True)
        )

        return cls.held(
            catalog,
            concat([nearest, LazyFrame([cls.TALK])], how="diagonal_relaxed"),
            stations
        )

    @classmethod
    def held(cls, catalog: Catalog, passes: LazyFrame, stations: StationFrame) -> Self:
        """
        Draws the passes `passes` keys out of the Level 2 Unsmoothed samples
        of the samples table the store holds around `stations`, as `drawn`
        reads them.
        """
        config   = PipelineConfig()
        table    = Samples.over(catalog, config)
        selected = {
            expression.meta.output_name(): expression
            for expression in SampleSchema.selected(config, Level.L2)
        }

        return cls(
            samples = table.near(
                cls.RADIUS,
                stations,
                table.tables
            ).filter(
                table.unsmoothed.rows
            ).join(
                passes,
                how = "semi",
                on  = cls.KEYS
            ).with_columns(
                selected["height_ellipsoid"],
                selected["sample_uncertainty"],
                col(config.height.band).alias("quality")
            ).filter(
                col("height_ellipsoid").is_not_null(),
                col("quality").is_in(config.quality_flag.admitted)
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
    def ranked(cls, catalog: Catalog, stations: StationFrame) -> LazyFrame:
        """
        Ranks the Level 2 passes giving a height at each gauge of `stations`
        by how near it stands to the median of the gauge's heights, to a
        millimeter, the pass keeping more usable samples first among equals.

        Returns:
            The gauge's key, the cycle, and the number of each pass, each
            gauge's nearest pass first.
        """
        config = PipelineConfig()
        table  = Samples.over(catalog, config)

        return (
            table.nearby(config, stations, table.tables, usable=True)
                 .filter("usable", col("product") == Level.L2)
                 .group_by(cls.KEYS)
                 .agg(height=col("height_ellipsoid").median(), usable=count())
                 .filter(col("usable") >= config.min_samples)
                 .with_columns(
                     off = (
                         (col("height") - col("height").median().over(KEY))
                         .abs()
                         .round(3)
                     )
                 )
                 .sort(
                     "off",
                     "usable",
                     "cycle_number",
                     "pass_number",
                     descending = [False, True, False, False]
                 )
                 .select(cls.KEYS)
        )
