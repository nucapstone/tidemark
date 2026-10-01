"""
Holds the network map, which sets every gauge the station catalog carries on
the coast the site draws, beneath the half swaths of each pass that covers
a gauge and beside the gauge's passes per cycle, and which `tidemark draw`
writes under `docs/pages/figures/`. `Coastline` holds the shore the map
reads from the site, and the map is drawn in the Mercator projection the
site's own maps take.
"""

from collections.abc import Iterable
from math            import sqrt
from matplotlib.axes import Axes
from matplotlib.collections import PathCollection, PolyCollection
from matplotlib.patches     import Patch
from matplotlib.ticker      import MultipleLocator
from matplotlib.transforms  import Bbox
from numpy    import arcsin, arctanh, degrees, hypot, ndarray, radians, sin, tanh
from pathlib  import Path
from polars   import DataFrame
from pydantic import BaseModel, RootModel
from typing   import Self

from tidemark.figures.charts import Chart
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY
from tidemark.storage.store  import Store
from tidemark.swot.schedule  import Schedule


class Coastline(RootModel[list[list[tuple[float, float]]]], frozen=True):
    """
    The land around the Gulf of Maine as the site draws it, one ring of
    longitude and latitude pairs for the mainland and one for each island,
    which `docs/.vitepress/lib/data/coastline.json` holds for every map the
    site draws.
    """

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the file under the repository root the site draws its maps
        from.
        """
        return Store.repository() / "docs/.vitepress/lib/data/coastline.json"

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the coastline the site draws its maps on.
        """
        return cls.model_validate_json(cls.destination().read_bytes())


class NetworkMap(BaseModel, extra="forbid", frozen=True):
    """
    The network map, drawn from the station catalog, the pass schedule, and
    the coastline into `chart`.
    """

    catalog   : Catalog
    coastline : Coastline
    schedule  : Schedule
    chart     : Chart = Chart(name="network_map.png")

    @property
    def counted(self) -> DataFrame:
        """
        Lists each position a gauge stands at beside its passes per cycle,
        once for gauges sharing both, from west to east.
        """
        return self.gauges.select(
            "longitude",
            "latitude",
            "passes_per_cycle"
        ).unique().sort("longitude", "latitude")

    @property
    def gauges(self) -> DataFrame:
        """
        Pairs each gauge the catalog carries with its counts, grouped by
        operator and running from west to east within each.
        """
        return self.catalog.stations.join(self.schedule.counts, on=KEY).sort(
            "operator",
            "longitude"
        )

    def draw(self):
        """
        Draws the map into `chart`, which writes it under
        `docs/pages/figures/`.
        """
        with self.chart.drawn() as (_, axes):
            self.plot(axes)

    def label(self, axes: Axes, marks: Iterable[PathCollection]):
        """
        Writes each gauge's passes per cycle beside it, once for gauges that
        share a position and a count.

        Each count stands at the first place around the gauge where its
        text stays inside the axes and overlaps neither the key, a mark in
        `marks`, nor a count already written, trying six places beside the
        gauge before six further out. Of those places it takes the first
        whose center lies nearer its own gauge than any other, then the
        first of any, and stands above and to the right of the gauge where
        no place is free.
        """
        figure = axes.get_figure()
        figure.draw_without_rendering()
        frame  = axes.get_window_extent()
        stands = axes.transData.transform(
            self.gauges.select("longitude", "latitude").to_numpy()
        )
        written = [axes.get_legend().get_window_extent()] + [
            Bbox.from_extents(x, y, x, y).padded(reach)
            for mark in marks
            # A mark of `s` square points is sqrt(s) points wide, each dpi / 72 pixels.
            for reach in [sqrt(mark.get_sizes()[0]) * figure.dpi / 144]
            for x, y in axes.transData.transform(mark.get_offsets())
        ]
        places = [
            (
                (distance * across, distance * up),
                {-1: "right", 0: "center", 1: "left"}[across],
                "bottom" if up > 0 else "top"
            )
            for distance in (0.5, 1.5)
            for across, up in (
                (1, 0.4),
                (1, -0.4),
                (-1, 0.4),
                (-1, -0.4),
                (0, 1),
                (0, -1)
            )
        ]

        # Matplotlib moves no label clear of another, so each place is tried in turn.
        for longitude, latitude, count in self.counted.iter_rows():
            own   = axes.transData.transform((longitude, latitude))
            tried = [
                axes.annotate(
                    f"{count:.1f}",
                    (longitude, latitude),
                    ha         = across,
                    in_layout  = False,
                    textcoords = "offset fontsize",
                    va         = up,
                    xytext     = offset
                )
                for offset, across, up in places
            ]
            # Each count keeps a point clear of the next, which is dpi / 72 pixels.
            boxes = [text.get_window_extent().padded(figure.dpi / 72) for text in tried]
            free  = [
                index
                for index, box in enumerate(boxes)
                if frame.count_contains(box.corners()) == 4
                and not any(box.overlaps(other) for other in written)
            ]
            kept = next(
                (
                    index
                    for index in free
                    for center in [boxes[index].get_points().mean(axis=0)]
                    if hypot(*own - center) <= hypot(*(stands - center).T).min()
                ),
                next(iter(free), 0)
            )

            for index, text in enumerate(tried):
                if index != kept:
                    text.remove()
            written.append(boxes[kept])

    def plot(self, axes: Axes):
        """
        Draws the map on `axes` in the Mercator projection, framed to the
        gauges' spread, meaning:

        - The land in the palette's grid gray
        - Each half swath as a translucent band in the apricot every pass
          takes on the site
        - Each gauge in the next hue of the chart's series for its operator,
          as a cross where an agency has established its vertical reference
          and a ring where none has

        `label` then writes each gauge's passes per cycle.
        """
        apricot = self.chart.theme.shown("apricot")

        axes.set_yscale("function", functions=(to_mercator, from_mercator))
        axes.add_collection(
            PolyCollection(
                self.coastline.root,
                alpha = 0.55,
                color = self.chart.theme.palette.colors["grid"]
            ),
            autolim = False
        )
        axes.add_collection(
            PolyCollection(self.schedule.swaths, alpha=0.09, facecolor=apricot),
            autolim = False
        )
        # At 70 square points a mark stays legible once the page scales the plate down.
        marks = [
            axes.scatter(
                "longitude",
                "latitude",
                data   = operated,
                label  = operator,
                marker = "P" if anchor else "o",
                s      = 70
            )
            for (operator, anchor), operated in self.gauges.partition_by(
                "operator",
                "anchor",
                as_dict        = True,
                maintain_order = True
            ).items()
        ]

        axes.margins(0.06)
        axes.set_aspect("equal", adjustable="datalim")
        axes.grid(False)
        axes.xaxis.set_major_locator(MultipleLocator(1))
        axes.xaxis.set_major_formatter(lambda longitude, _: f"{-longitude:g}°W")
        axes.yaxis.set_major_locator(MultipleLocator(0.5))
        axes.yaxis.set_major_formatter("{x:g}°N")
        axes.legend(
            handles = [Patch(alpha=0.4, color=apricot, label="A half swath"), *marks],
            loc     = "lower right"
        )
        self.chart.label(axes, title="How Often a Pass Covers Each Gauge")
        self.label(axes, marks)

    @classmethod
    def shipped(cls) -> Self:
        """
        Gathers the station catalog, the pass schedule, and the coastline
        the repository ships.
        """
        return cls(
            catalog   = Catalog.shipped(),
            coastline = Coastline.shipped(),
            schedule  = Schedule.shipped()
        )


def from_mercator(ordinate: ndarray) -> ndarray:
    """
    Recovers the latitude in degrees that `to_mercator` stretched to each
    `ordinate`.
    """
    return degrees(arcsin(tanh(radians(ordinate))))


def to_mercator(latitude: ndarray) -> ndarray:
    """
    Stretches each latitude in degrees as the Mercator projection spaces
    the parallels, through equation (7-2) of Snyder's `Map Projections: A
    Working Manual`, USGS Professional Paper 1395, written as the arctanh
    of the latitude's sine, one of the forms the manual gives beside it. The
    stretch is in degrees, so a degree of it spans as much of the map as a
    degree of longitude.
    """
    return degrees(arctanh(sin(radians(latitude))))
