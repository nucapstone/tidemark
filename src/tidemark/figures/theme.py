"""
Holds the style every chart the site embeds shares, gathered on `Theme`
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
from pydantic                import BaseModel, Field, HttpUrl, computed_field
from typing import Literal

from tidemark.identity.schemas import Palette


class Chrome(BaseModel, extra="forbid", frozen=True):
    """
    The width of each mark the site's drawings set, in points on a chart
    one plate wide, which is one unit on a drawing. Each field is named for
    the mark `docs/.vitepress/lib/shared/drawing/paint.ts` declares the same
    width on, meaning the rail an axis stands on, the ring a marker draws,
    the short and the long tick of the ladder, and the trace a line draws.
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


class Face(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One face the site and the charts set, as a chart and a page name it and
    as the site loads it from its Fontsource package.
    """

    entries: list[str]
    """
    Each stylesheet of the package the site imports, one per axis and style
    it sets, named as the package names the file.
    """

    fallback: Literal["mono", "serif"]
    """
    The stack of the reader's own faces the site sets while the face loads,
    named as `paint.ts` names it.
    """

    family: str
    """
    The family a chart and a page name the face by.
    """

    font: str
    """
    The file the package ships the face as, under `fonts/` in a directory
    of the family's own beside its license, which a chart registers and the
    site's preview cards set their words in.
    """

    package: str
    """
    The Fontsource package the site loads the face from.
    """

    preloaded: bool
    """
    Whether a page sets the face above the fold, where the site preloads
    the latin file of its first entry.
    """

    sets: str
    """
    What the face sets on the site and on a chart.
    """

    specimen: HttpUrl
    """
    The page that shows the face whole.
    """

    @property
    def file(self) -> Path:
        """
        Finds the file `font` names under the package's `fonts/`.
        """
        return files("tidemark.figures") / "fonts" / self.font

    @property
    def variable(self) -> bool:
        """
        Tells whether the package serves the face as a variable font, as
        each package under `@fontsource-variable` does.
        """
        return self.package.startswith("@fontsource-variable/")

    @computed_field
    @property
    def css(self) -> str:
        """
        Names the family as the site's stylesheet does, a face its package
        serves as a variable font carrying `Variable` after its name, as in
        `Literata Variable`.
        """
        return f"{self.family} Variable" if self.variable else self.family

    @computed_field
    @property
    def listing(self) -> str:
        """
        Links the page Fontsource keeps for the face, named after its
        package without the package's scope. The dump carries it, so the
        site links the page without naming it again.
        """
        return f"https://fontsource.org/fonts/{self.package.rpartition('/')[2]}"


class Faces(BaseModel, extra="forbid", frozen=True):
    """
    The face the site and a chart set each kind of text in, meaning the
    numerals a chart's ticks and a page's code carry, the words of a page
    and of a chart's axis labels and legend, and their titles, each a face
    the package ships under `fonts/` for the charts.
    """

    numerals: Face = Face(
        entries   = ["wght.css"],
        fallback  = "mono",
        family    = "JetBrains Mono",
        font      = "jetbrainsmono/JetBrainsMono-Regular.ttf",
        package   = "@fontsource-variable/jetbrains-mono",
        preloaded = False,
        sets      = "Code, and a chart's tick values",
        specimen  = "https://www.jetbrains.com/lp/mono/"
    )

    text: Face = Face(
        entries   = ["opsz.css", "opsz-italic.css"],
        fallback  = "serif",
        family    = "Literata",
        font      = "literata/Literata-Regular.ttf",
        package   = "@fontsource-variable/literata",
        preloaded = True,
        sets      = "Body text, and a chart's axis labels and legend",
        specimen  = "https://fonts.google.com/specimen/Literata"
    )

    title: Face = Face(
        entries   = ["400.css"],
        fallback  = "serif",
        family    = "Young Serif",
        font      = "youngserif/YoungSerif-Regular.ttf",
        package   = "@fontsource/young-serif",
        preloaded = True,
        sets      = "Display text, titles, and the wordmark",
        specimen  = "https://fonts.google.com/specimen/Young+Serif"
    )

    @property
    def ordered(self) -> list[Face]:
        """
        Gathers each face in `order`.
        """
        return [getattr(self, kind) for kind in self.order]

    @staticmethod
    def fonts() -> list[Path]:
        """
        Lists the file of each face the package ships under `fonts/`, as
        each face names it.

        Returns:
            The file of each face, sorted by path.
        """
        return sorted(face.file for face in Faces().ordered)

    @computed_field
    @property
    def order(self) -> list[Literal["numerals", "text", "title"]]:
        """
        Lists each kind of face in the order a page sets the faces out,
        from the titles down to the numerals. The dump carries it as a list,
        which keeps this order where the file sorts a dictionary's keys.
        """
        return ["title", "text", "numerals"]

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
        dark  = self.palette.shades["dark"]
        ink   = dark["ink"]
        ticks = {
            "color"         : self.shown("cashmere"),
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
                "axes.edgecolor"    : self.shown("muted"),
                "axes.facecolor"    : dark["page"],
                "axes.grid"         : True,
                "axes.labelcolor"   : ink,
                "axes.labelsize"    : "large",
                "axes.linewidth"    : self.chrome.rail,
                "axes.prop_cycle"   : cycler(color=self.palette.series_hexes),
                "axes.spines.right" : False,
                "axes.spines.top"   : False,
                "axes.titlesize"    : "x-large",
                "figure.constrained_layout.use": True,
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
                "patch.edgecolor"       : ink,
                "text.color"            : ink,
                "font.family"           : [self.faces.text.family],
                **{
                    f"{axis}tick.{key}": value
                    for axis in "xy"
                    for key, value in ticks.items()
                },
                **{
                    f"boxplot.{part}": ink
                    for part in (
                        "boxprops.color", "capprops.color", "flierprops.color",
                        "flierprops.markeredgecolor", "whiskerprops.color"
                    )
                }
            }
        )

    def shown(self, color: str) -> str:
        """
        Looks up the hex the dark scheme shows a mark of `color` in, the
        ramp step that reads as a mark on the chart's ground.
        """
        return self.palette.shade(self.palette.token(color, "shown"), "dark")
