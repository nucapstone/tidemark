"""
Holds the look every chart the site embeds shares, gathered on `Theme`
from three records of its own, meaning the palette's colors and series, the
`Faces` a chart sets its words in, and the `Chrome` the site's drawings set
for their axis lines, ticks, line weight, and markers. A figure is drawn
under it through `Chart` in `tidemark.figures.charts`, and every color comes
from `Palette.shipped()`, so no hex is written here.

The faces are Young Serif, Literata, and JetBrains Mono, each shipped under
`fonts/` beside its SIL Open Font License, so a chart renders in them on
any machine.
"""

from functools               import cache
from importlib.resources     import files
from matplotlib              import RcParams, cycler
from matplotlib.font_manager import fontManager
from pathlib                 import Path
from pydantic                import BaseModel, Field

from tidemark.identity.schemas import Palette


class Chrome(BaseModel, extra="forbid", frozen=True):
    """
    The width of each mark the site's drawings set, in points on a chart one
    plate wide, which is one unit on a drawing. Each field is named for the
    mark `docs/.vitepress/lib/shared/paint.ts` declares the same width on,
    meaning the rail an axis stands on, the ring a marker draws, the short
    and the long tick of the ladder, and the trace a line draws.
    """

    rail     : float = 1.0
    ring     : float = 1.5
    tick     : float = 0.75
    tick_top : float = 1.0
    trace    : float = 2.5

    @property
    def marks(self) -> dict[str, float]:
        """
        Renames each field for the mark `paint.ts` declares its width on, an
        underscore written as a hyphen, which is how `repo:audit` holds the
        two together.

        Returns:
            Each width under its mark's name, as in `tick-top`.
        """
        return {name.replace("_", "-"): width for name, width in self}


class Faces(BaseModel, extra="forbid", frozen=True):
    """
    The family a chart sets each kind of text in, meaning the numerals its
    ticks carry, the words of its axis labels and legend, and its title,
    each a face the package ships under `fonts/`.
    """

    numerals : str = "JetBrains Mono"
    text     : str = "Literata"
    title    : str = "Young Serif"

    @staticmethod
    def fonts() -> list[Path]:
        """
        Lists each face the package ships under `fonts/`, one directory per
        family beside that family's license.

        Returns:
            The file of each face, sorted by path.
        """
        return sorted((files("tidemark.figures") / "fonts").glob("*/*.ttf"))

    @staticmethod
    @cache
    def register():
        """
        Adds each face under `fonts/` to matplotlib's list of fonts, once
        per process, then moves them ahead of every font the machine has
        installed, since matplotlib takes the first of two faces that match
        a family equally well. A chart therefore draws in the shipped face
        even where the machine carries another copy of the same family.
        """
        shipped = [str(path) for path in Faces.fonts()]
        for path in shipped:
            fontManager.addfont(path)
        fontManager.ttflist.sort(key=lambda entry: entry.fname not in shipped)


class Theme(BaseModel, extra="forbid", frozen=True):
    """
    The settings every chart the site embeds is drawn under, gathered from
    the chrome, the faces, and the palette it is given, on a figure `plate`
    points wide and tall, the width of a drawing's plate.
    """

    chrome  : Chrome              = Field(default_factory=Chrome)
    faces   : Faces               = Field(default_factory=Faces)
    palette : Palette             = Field(default_factory=Palette.shipped)
    plate   : tuple[float, float] = (960.0, 540.0)

    @property
    def params(self) -> RcParams:
        """
        Registers the faces the package ships, then gathers the theme into
        the rcParams matplotlib reads, which `RcParams` checks key by key
        as it is built. A chart takes the roles the dark scheme gives the
        site's page, its ink, and its quiet text, and the chrome the site's
        drawings set, meaning:

        - The rails, each axis line on the left and the bottom in the muted
          gray the dark scheme shows a mark in, with the values they label in
          its quiet text
        - The ladder of ticks in the sand the dark scheme shows, pointing in
          toward the chart, a long tick at each labeled value and short ones
          between
        - The trace, every line with round ends
        - The open ring, every marker unfilled, except that a scatter's
          rings take the trace's width, since matplotlib draws a scatter's
          edges at the line width
        - The ink on every line matplotlib would otherwise draw in black,
          meaning a boxplot's box, whiskers, caps, and fliers and a patch's
          edge

        Every text takes the text face unless `Chart.label` sets it
        otherwise, which is how the axis labels and the legend read.

        Returns:
            The settings a chart is drawn under, as `rc_context` takes them.
        """
        self.faces.register()
        dark  = self.palette.scheme("dark")
        ticks = {
            "color"         : dark["cashmere-shown"],
            "direction"     : "in",
            "labelcolor"    : dark["quiet"],
            "major.size"    : 7,
            "major.width"   : self.chrome.tick_top,
            "minor.size"    : 4,
            "minor.visible" : True,
            "minor.width"   : self.chrome.tick
        }

        return RcParams(
            {
                "axes.edgecolor"           : dark["muted-shown"],
                "axes.facecolor"           : dark["page"],
                "axes.grid"                : True,
                "axes.labelcolor"          : dark["ink"],
                "axes.labelsize"           : "large",
                "axes.linewidth"           : self.chrome.rail,
                "axes.prop_cycle"          : cycler(color=self.palette.cycle),
                "axes.spines.right"        : False,
                "axes.spines.top"          : False,
                "axes.titlesize"           : "x-large",
                "boxplot.boxprops.color"   : dark["ink"],
                "boxplot.capprops.color"   : dark["ink"],
                "boxplot.flierprops.color" : dark["ink"],
                "boxplot.flierprops.markeredgecolor" : dark["ink"],
                "boxplot.whiskerprops.color"         : dark["ink"],
                "figure.constrained_layout.use"      : True,
                "figure.dpi"            : 150,
                "figure.facecolor"      : dark["page"],
                "figure.figsize"        : [side / 72 for side in self.plate],
                "font.size"             : 16,
                "grid.color"            : self.palette.colors["grid"],
                "grid.linestyle"        : ":",
                "legend.frameon"        : False,
                "lines.linewidth"       : self.chrome.trace,
                "lines.markeredgewidth" : self.chrome.ring,
                "lines.solid_capstyle"  : "round",
                "markers.fillstyle"     : "none",
                "patch.edgecolor"       : dark["ink"],
                "text.color"            : dark["ink"],
                "font.family"           : [self.faces.text],
                **{f"{axis}tick.{key}": value for axis in "xy" for key, value in ticks.items()}
            }
        )
