"""
Holds the look every chart the site embeds shares, meaning the dark
ground, the site's own faces, the palette's series as the colors
a chart takes in turn, and the axis lines, ticks, line weight,
and markers the site's drawings set. A figure builder draws inside
`matplotlib.rc_context(Theme().params)`, and every color comes from
`Palette.shipped()`, so no hex is written here.

The faces are Young Serif, Literata, and JetBrains Mono, each shipped under
`fonts/` beside its SIL Open Font License, so a chart renders in them on
any machine.
"""

from functools               import cache
from importlib.resources     import files
from matplotlib              import RcParams, cycler
from matplotlib.font_manager import fontManager
from pydantic                import BaseModel, Field

from tidemark.identity.schemas import Palette


class Theme(BaseModel, extra="forbid", frozen=True):
    """
    The settings every chart the site embeds is drawn under, read from the
    palette the theme is given.
    """

    palette: Palette = Field(default_factory=Palette.shipped)

    @property
    def params(self) -> RcParams:
        """
        Returns the theme as the rcParams matplotlib reads, which `RcParams`
        checks key by key as it is built, once the faces the package ships
        are registered. A chart takes the site's dark ground and the chrome
        the site's drawings set, meaning:

        - The rails, each axis line one point wide in the muted gray
        - The ladder of ticks in Cashmere, the drawings' sand, pointing in
          toward the chart, a long tick at each labeled value and short ones
          between
        - The trace, every line two and a half points wide with round ends
        - The open ring, every marker unfilled with an edge one and a half
          points wide, except that a scatter's rings take the trace's width,
          since matplotlib draws a scatter's edges at the line width
        - The light ground on every line matplotlib would otherwise draw in
          black, meaning a boxplot's box, whiskers, caps, and fliers and a
          patch's edge

        The figure is 960 points wide, the width of a drawing's plate, so
        a point on a chart draws as one unit does on a drawing, and each
        width above is the one `docs/.vitepress/lib/shared/paint.ts` gives
        the same mark, which `repo:audit` holds each of them to. Every text
        takes Literata unless `label` sets it otherwise, which is how the
        axis labels and the legend read, whereas `label` sets the title
        in Young Serif and the tick values in JetBrains Mono, the theme's
        monospace.
        """
        register()
        colors = self.palette.colors
        ticks  = {
            "color"         : colors["cashmere"],
            "direction"     : "in",
            "labelcolor"    : colors["muted"],
            "major.size"    : 7,
            "major.width"   : 1,
            "minor.size"    : 4,
            "minor.visible" : True,
            "minor.width"   : 0.75
        }

        return RcParams(
            {
                "axes.edgecolor"           : colors["muted"],
                "axes.facecolor"           : colors["dark"],
                "axes.grid"                : True,
                "axes.labelcolor"          : colors["ground"],
                "axes.labelsize"           : "large",
                "axes.linewidth"           : 1,
                "axes.prop_cycle"          : cycler(color=self.palette.cycle),
                "axes.spines.right"        : False,
                "axes.spines.top"          : False,
                "axes.titlesize"           : "x-large",
                "boxplot.boxprops.color"   : colors["ground"],
                "boxplot.capprops.color"   : colors["ground"],
                "boxplot.flierprops.color" : colors["ground"],
                "boxplot.flierprops.markeredgecolor" : colors["ground"],
                "boxplot.whiskerprops.color"         : colors["ground"],
                "figure.constrained_layout.use"      : True,
                "figure.dpi"            : 150,
                "figure.facecolor"      : colors["dark"],
                "font.family"           : "serif",
                "font.size"             : 16,
                "grid.color"            : colors["grid"],
                "grid.linestyle"        : ":",
                "legend.frameon"        : False,
                "lines.linewidth"       : 2.5,
                "lines.markeredgewidth" : 1.5,
                "lines.solid_capstyle"  : "round",
                "markers.fillstyle"     : "none",
                "patch.edgecolor"       : colors["ground"],
                "text.color"            : colors["ground"],
                "figure.figsize"        : (960 / 72, 540 / 72),
                "font.monospace"        : ["JetBrains Mono"],
                "font.serif"            : ["Literata"],
                **{f"{axis}tick.{key}": value for axis in "xy" for key, value in ticks.items()}
            }
        )


@cache
def register():
    """
    Adds each face under `fonts/` to matplotlib's list of fonts, once per
    process, so a chart finds Young Serif, Literata, and JetBrains Mono by
    name whatever the machine has installed.
    """
    for path in sorted((files("tidemark.figures") / "fonts").glob("*/*.ttf")):
        fontManager.addfont(path)
