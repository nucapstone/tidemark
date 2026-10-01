"""
Holds the network map, which sets every gauge the station catalog carries
on the coast the site draws, beneath the half swaths of each pass that
covers a gauge and beside the gauge's passes per cycle, in the Mercator
projection the site's own maps take, and which `tidemark draw` writes under
`docs/pages/figures/`.
"""

from math            import sqrt
from matplotlib.axes import Axes
from matplotlib.collections import PathCollection, PolyCollection
from matplotlib.lines       import Line2D
from matplotlib.patches     import Patch
from matplotlib.ticker      import MultipleLocator
from polars                 import DataFrame
from pydantic               import BaseModel, Field
from typing                 import Self

from tidemark.figures.charts    import Chart
from tidemark.figures.placement import Placement
from tidemark.figures.schemas   import Coastline
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import KEY
from tidemark.geodesy.sphere    import from_mercator, to_mercator
from tidemark.swot.schedule     import Schedule


class NetworkMap(BaseModel, extra="forbid", frozen=True):
    """
    The network map, drawn from the station catalog, the pass schedule, and
    the coastline into `chart`, with each gauge's mark `size` square points
    in area, at which a mark stays legible once the page scales the plate
    down.
    """

    catalog   : Catalog
    coastline : Coastline
    schedule  : Schedule
    chart     : Chart = Field(default_factory=lambda: Chart(name="network_map.png"))
    size      : float = 70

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

    @property
    def swath(self) -> str:
        """
        Looks up the hue each half swath takes, the apricot every pass takes
        on the site.
        """
        return self.chart.theme.shown("apricot")

    def draw(self):
        """
        Draws the map into `chart`, which writes it under
        `docs/pages/figures/`.
        """
        with self.chart.drawn() as (_, axes):
            self.plot(axes)

    def fill(self, axes: Axes):
        """
        Fills the land in the palette's grid gray and each half swath as a
        translucent band in `swath`, neither of which widens the frame the
        gauges set.
        """
        axes.add_collection(
            PolyCollection(
                self.coastline.root,
                alpha = 0.55,
                color = self.chart.theme.palette.colors["grid"]
            ),
            autolim = False
        )
        axes.add_collection(
            PolyCollection(self.schedule.swaths, alpha=0.09, facecolor=self.swath),
            autolim = False
        )

    def key(self, axes: Axes, marks: list[PathCollection]):
        """
        Keys a half swath, each operator's `marks`, and the shape each
        standing takes, in the muted gray, in the corner of the axes over
        the open sea.
        """
        axes.legend(
            handles = [
                Patch(alpha=0.4, color=self.swath, label="A half swath"),
                *marks,
                *(
                    Line2D(
                        [],
                        [],
                        color           = self.chart.theme.shown("muted"),
                        label           = label,
                        linestyle       = "none",
                        marker          = marker,
                        markeredgewidth = self.chart.theme.chrome.trace,
                        markersize      = sqrt(self.size)
                    )
                    for marker, label in (
                        ("P", "Vertical reference established"),
                        ("o", "No vertical reference established")
                    )
                )
            ],
            loc = "lower right"
        )

    def label(self, axes: Axes, marks: list[PathCollection]):
        """
        Writes each gauge's passes per cycle beside it, once for gauges that
        share a position and a count, clear of the key and of every mark in
        `marks`, with the theme's leader back to a gauge whose count stands
        nearer another.
        """
        placement = Placement.around(axes, self.chart.theme.leader, marks)

        for longitude, latitude, count in self.counted.iter_rows():
            placement.place((longitude, latitude), f"{count:.1f}")

    def mark(self, axes: Axes) -> list[PathCollection]:
        """
        Marks each gauge in the next hue of the chart's series for its
        operator and standing, as a cross where an agency has established
        its vertical reference and a ring where none has.

        Returns:
            The marks of each operator and standing, in the order the key
            lists them.
        """
        return [
            axes.scatter(
                "longitude",
                "latitude",
                data   = operated,
                label  = operator,
                marker = "P" if anchor else "o",
                s      = self.size
            )
            for (operator, anchor), operated in self.gauges.partition_by(
                "operator",
                "anchor",
                as_dict        = True,
                maintain_order = True
            ).items()
        ]

    def plot(self, axes: Axes):
        """
        Draws the map on `axes`, projecting it, filling the land and the
        half swaths, marking and keying the gauges, titling it, and then
        labeling each gauge's passes per cycle.
        """
        self.project(axes)
        self.fill(axes)
        marks = self.mark(axes)
        self.key(axes, marks)
        self.chart.label(axes, title="How Many Passes per Cycle Cover Each Gauge")
        self.label(axes, marks)

    def project(self, axes: Axes):
        """
        Sets `axes` in the Mercator projection, framed to the gauges'
        spread with its sides kept to scale, and rules it in whole degrees
        of longitude west and half degrees of latitude north, with no grid
        across the land.
        """
        axes.set_yscale("function", functions=(to_mercator, from_mercator))
        axes.margins(0.06)
        axes.set_aspect("equal", adjustable="datalim")
        axes.grid(False)
        axes.xaxis.set_major_locator(MultipleLocator(1))
        axes.xaxis.set_major_formatter(lambda longitude, _: f"{-longitude:g}°W")
        axes.yaxis.set_major_locator(MultipleLocator(0.5))
        axes.yaxis.set_major_formatter("{x:g}°N")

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
