"""
Holds `Products`, the three products `tidemark fetch swot` keeps beside
the samples each one holds around one gauge on one pass, drawn out of the
samples table in the store, from which `docs:render` writes the table the
SWOT page sets under The Passes Kept and what the page's widget draws.
"""

from functools     import reduce
from polars        import DataFrame, Expr, Int64, col
from pydantic      import BaseModel
from scipy.spatial import KDTree
from statistics    import fmean
from typing        import ClassVar, Self

from tidemark.analysis.pipeline.config import Level, PipelineConfig, Variant
from tidemark.site.docs.outputs        import Table
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.example     import Example
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.samples     import Samples


class Spots(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Where each of a run of samples sits about the gauge, in whole meters.
    """

    east: list[int]
    """
    How far east of the gauge each sample sits.
    """

    north: list[int]
    """
    How far north of the gauge each sample sits.
    """


class Painted(Spots):
    """
    The samples of one product, each beside the color it is painted.
    """

    step: list[int]
    """
    The step of the color scale each sample's value falls in, from 0 at
    `Products.SPAN` below the middle of its level's scale to `Products.STEPS`
    at that far above it. No value is written, since the AVISO license keeps
    a Level 3 value off the site and out of the repository.
    """


class Product(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One product the fetch keeps, beside its samples around the gauge.
    """

    grid: int
    """
    The spacing in meters of the product's grid.
    """

    level: Level
    """
    The level the product is of.
    """

    name: str
    """
    The product's name, such as `Level 2 Expert`.
    """

    part: float
    """
    The mean size in megabytes of the parts the store holds.
    """

    reach: int
    """
    The distance in meters from a gauge the fetch keeps samples within.
    """

    samples: Painted
    """
    The samples around the gauge, as far out as the widget draws.
    """

    served: str
    """
    The service the fetch asks for the product.
    """

    @property
    def row(self) -> list[str]:
        """
        Writes the product as a row of the table under The Passes Kept.
        """
        return [
            self.name,
            f"*{self.served}*",
            self.spelled(self.grid),
            self.spelled(self.reach),
            f"*About {self.part} MB*"
        ]

    @staticmethod
    def spelled(meters: int) -> str:
        """
        Writes a distance in kilometers from a kilometer up, and in meters
        below it.
        """
        return f"{meters / 1000:g} km" if meters >= 1000 else f"{meters} m"


class Products(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The three products the fetch keeps, beside the samples each holds around
    the gauge `STATION` names on the pass `drawn` takes there, whose Level
    3 file was read through AVISO's service and whose two Level 2 files
    through PO.DAAC's.

    A Level 2 sample is drawn at the height above the ellipsoid the default
    settings name, over a surface they keep, the Unsmoothed ones where the
    band of the height is one they admit and the Expert ones in any band.
    A Level 3 sample is drawn at `ssha_unfiltered`, where `quality_flag` is
    one `GOOD` names.
    """

    NARROWEST: ClassVar[tuple[int, int]] = (4_000, 3_200)
    """
    The narrowest map the widget draws, a phone's, west to east and south to
    north, in meters, with the gauge at its middle, which every wider map
    holds.
    """

    SERVED: ClassVar[dict[Level, str]] = {
        Level.L2 : "PO.DAAC's OPeNDAP service",
        Level.L3 : "AVISO's DAP2 service"
    }
    """
    The service the fetch asks for each level, as the page names it.
    """

    SPAN: ClassVar[float] = 0.6
    """
    How far in meters either side of the middle of a level's scale the colors
    run, the same height of water under both levels.
    """

    STATION: ClassVar[str] = "NWLON_8418150"
    """
    The Portland gauge, whose pass the page draws.
    """

    STEPS: ClassVar[int] = 10
    """
    How many steps of color the scale counts past its first.
    """

    VIEW: ClassVar[tuple[int, int]] = (10_000, 5_000)
    """
    The widest map the widget draws, west to east and south to north, in
    meters, with the gauge at its middle.
    """

    cross: list[float]
    """
    How far east and north of the gauge one meter across the swath reaches.
    """

    cycle: int
    """
    The cycle of the pass.
    """

    gauge: str
    """
    The gauge's name.
    """

    lone: Spots
    """
    The Level 2 Unsmoothed samples more than half a grid step from every
    Level 3 sample drawn.
    """

    middle: float
    """
    The middle of the Level 2 scale in meters above the ellipsoid, the median
    of every Level 2 Unsmoothed sample the pass holds within `Example.RADIUS`
    of the gauge, whereas the Level 3 scale's middle is zero.
    """

    number: int
    """
    The number of the pass.
    """

    products: list[Product]
    """
    The products, Level 2 before Level 3.
    """

    @property
    def document(self) -> dict[str, object]:
        """
        Gathers the products and the samples the way the page's widget reads
        them.

        Returns:
            Every field beside the span, the steps, and the widest and
            narrowest views the widget draws its colors and its maps by.
        """
        return {
            **self.model_dump(mode="json"),
            "narrowest" : self.NARROWEST,
            "span"      : self.SPAN,
            "steps"     : self.STEPS,
            "view"      : self.VIEW
        }

    @property
    def table(self) -> str:
        """
        Writes the products as the table under The Passes Kept, beneath the
        sentence captioning it.
        """
        rows = Table(
            headers = ["Product", "Served By", "Grid", "Reach", "A Part"],
            rows    = [product.row for product in self.products]
        )

        return (
            "Each product the fetch reads, its grid, its reach, and the size of a part "
            f"in megabytes, the mean of the parts the store holds.\n\n{rows}"
        )

    @classmethod
    def drawn(cls, catalog: Catalog | None = None) -> Self | None:
        """
        Draws the products out of the store, each one's samples out of
        the samples table, on the gauge's pass nearest the median of its
        heights, as `Example.ranked` ranks them, among the passes on which
        every product holds a sample within `NARROWEST`, its edge included.

        Args:
            catalog: The gauges, or nothing to take the catalog the package
                     ships.

        Returns:
            The products, or `None` where the store holds no part of one of
            them or no pass at the gauge holding a sample of each on the
            map, as in a clone that has fetched none or fetched Level 2
            alone.
        """
        catalog = catalog or Catalog.shipped()
        config  = PipelineConfig()
        table   = Samples.over(catalog, config)
        l2, l3  = (
            {
                expression.meta.output_name(): expression
                for expression in SampleSchema.selected(config, level)
            }
            for level in (Level.L2, Level.L3)
        )
        fetches = (
            (table.expert, l2["height_ellipsoid"], l2["surface"]),
            (table.unsmoothed, l2["height_ellipsoid"], l2["surface"] & l2["quality"]),
            (table.level3, "ssha_unfiltered", l3["quality"])
        )

        if not all(fetch.passes for fetch, _, _ in fetches):
            return None

        station = catalog.rated.filter(col(KEY) == cls.STATION)
        ranked  = Example.ranked(catalog, station).collect(engine="streaming")
        around  = (
            table.near(Example.RADIUS, station, table.tables)
                 .join(ranked.lazy(), how="semi", on=Example.KEYS)
                 .sort("time", "cross_track_distance")
                 .collect(engine="streaming")
        )
        candidates = {
            fetch: around.filter(fetch.rows, kept).select(
                *Example.KEYS,
                "east",
                "north",
                value = value
            ).drop_nulls()
            for fetch, value, kept in fetches
        }
        grids = {fetch: Variant.SPACING // fetch.variant.stride for fetch in candidates}
        shown = reduce(
            lambda passes, frame: passes.join(
                frame.filter(cls.reaching(cls.NARROWEST)),
                how            = "semi",
                maintain_order = "left",
                on             = Example.KEYS
            ),
            candidates.values(),
            ranked
        )

        if shown.is_empty():
            return None

        pictured = (
            Example.held(catalog, shown.head(1).lazy(), station)
                   .document(catalog, cls.STATION)
        )
        held = {
            fetch: frame.filter(
                cycle_number = pictured["cycle"],
                pass_number  = pictured["number"]
            ).select("east", "north", "value")
            for fetch, frame in candidates.items()
        }
        middle = held[table.unsmoothed]["value"].median()
        spots  = held[table.unsmoothed].select("east", "north")
        away   = KDTree(held[table.level3].select("east", "north")).query(spots)[0]
        fine   = grids[table.unsmoothed]

        return cls(
            cross  = pictured["grid"]["cross"],
            cycle  = pictured["cycle"],
            gauge  = pictured["gauge"],
            middle = round(middle, 4),
            number = pictured["number"],
            lone   = Spots(
                **(
                    cls.viewed(spots.filter(away > fine / 2), fine)
                       .to_dict(as_series=False)
                )
            ),
            products = [
                Product(
                    grid  = grids[fetch],
                    level = fetch.level,
                    name  = fetch.kind,
                    part  = round(
                        fmean(path.stat().st_size for path in fetch.passes) / 1e6,
                        1
                    ),
                    reach   = fetch.reach.meters,
                    samples = Painted(
                        **cls.viewed(
                            frame.select(
                                "east",
                                "north",
                                step = cls.stepped(
                                    col("value")
                                    - (middle if fetch.level is Level.L2 else 0)
                                )
                            ),
                            grids[fetch]
                        ).to_dict(as_series=False)
                    ),
                    served = cls.SERVED[fetch.level]
                )
                for fetch, frame in held.items()
            ]
        )

    @staticmethod
    def reaching(view: tuple[int, int], slack: int = 0) -> list[Expr]:
        """
        Keeps the samples within `slack` meters of a map spanning `view`
        meters west to east and south to north around the gauge.
        """
        return [
            col(axis).abs() <= span / 2 + slack
            for axis, span in zip(("east", "north"), view, strict=True)
        ]

    @classmethod
    def stepped(cls, off: Expr) -> Expr:
        """
        Reads the step of the color scale a value `off` meters from the
        middle of its level's scale falls in, a half step rounding up.
        """
        share = (off / (2 * cls.SPAN) + 0.5).clip(0, 1)

        return (share * cls.STEPS + 0.5).floor().cast(Int64)

    @classmethod
    def viewed(cls, frame: DataFrame, grid: int) -> DataFrame:
        """
        Keeps the samples of `frame` within `grid` meters of the widest map
        the widget draws, so a cell reaching into the map from past its edge
        is drawn, with each place in whole meters.
        """
        return (
            frame.filter(cls.reaching(cls.VIEW, grid))
                 .with_columns(col("east", "north").round().cast(Int64))
        )
