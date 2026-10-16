"""
Draws the marks above the water, each the monogram lit on a window of the
section cards' night, inside the halo risen round it and above the shimmer
it breaks into on the water. `Marks` holds what every mark is drawn from,
where `Tile` lays out the logo, the favicon, and the touch icon, `Strip` the
title, and `Marks.risen` the monogram, its horizon, and its shimmer alone,
which the section cards set in their own night. `docs:render` writes each
file.
"""

from collections         import defaultdict
from functools           import cache, cached_property, reduce
from importlib.resources import read_text
from math                import exp
from operator            import or_
from pathlib             import PurePath
from pydantic            import BaseModel, ConfigDict, Field, PositiveFloat
from random              import Random
from typing              import ClassVar, Self
from uharfbuzz           import Blob, Buffer, Face, Font, shape
from xml.etree.ElementTree import Element, SubElement, fromstring, tostring

from tidemark.figures.theme    import Faces
from tidemark.identity.schemas import Palette
from tidemark.identity.shapes  import REACH, Shape, tenths

SVG = "http://www.w3.org/2000/svg"


class Halo(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The fine ring of the section cards' halo, risen round the light and cut
    off at the horizon.
    """

    radius: PositiveFloat = 0.733
    """
    How far the ring stands from its middle, in the monogram's widths.
    """

    rise: PositiveFloat = 0.32
    """
    How far the ring's middle stands above the horizon, in the monogram's
    heights.
    """

    weight: PositiveFloat = 0.02
    """
    How wide the ring is drawn, in the monogram's heights.
    """

    def ring(
        self,
        *,
        horizon : float,
        middle  : float,
        tall    : float,
        wide    : float,
        thick   : float = 1
    ) -> Shape:
        """
        Draws the ring round a monogram `wide` across and `tall` high whose
        middle stands at `middle` on the horizon at `horizon`, `thick` times
        as wide as the ring is drawn.
        """
        return Shape.ring(
            radius = self.radius * wide,
            weight = self.weight * tall * thick,
            x      = middle,
            y      = horizon - self.rise * tall
        ).above(horizon)


class Monogram(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    The monogram, a lowercase serif m whose three stems end in wave crests,
    as the outline `monogram.svg` holds with the gaps the tracing left
    between its strokes cut out, in its own units from the top left of its
    box.
    """

    outline: Shape

    @property
    def ratio(self) -> float:
        """
        Measures how many times wider than tall the monogram stands.
        """
        return self.outline.wide / self.outline.tall

    def placed(self, *, foot: float, left: float, wide: float) -> Shape:
        """
        Sets the monogram `wide` across with its left edge at `left` and its
        foot at `foot`.
        """
        scale = wide / self.outline.wide
        return self.outline.moved(scale, left, foot - self.outline.tall * scale)

    @classmethod
    @cache
    def shipped(cls) -> Self:
        """
        Reads the monogram the package ships beside this module, once per
        process.
        """
        drawn = fromstring(read_text("tidemark.identity", "monogram.svg"))
        return cls(outline=Shape.read(drawn.find(f"{{{SVG}}}path").get("d")))


class Shimmer(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The light's reflection broken into streaks on the water beneath the
    monogram, as the section cards draw it, laid row by row from `seed` in
    sixty-eighths of the monogram's height, the pixels a section card sets
    it at, each row fainter as it falls and its streaks reaching wider. Its
    defaults are the shimmer every mark larger than the favicon takes.
    """

    bright: PositiveFloat = 1.15
    """
    How much more opaque each streak is than on a section card.
    """

    coarse: PositiveFloat = 1.6
    """
    How much thicker and further apart the streaks stand than on a section
    card, for a mark set smaller.
    """

    deep: PositiveFloat = 0.62
    """
    How far below the horizon the streaks run, in the monogram's heights.
    """

    full: PositiveFloat = 2.1
    """
    How far below the horizon the streaks fade out by, in the monogram's
    heights, which is the water beneath a section card's horizon.
    """

    reach: PositiveFloat = 0.9
    """
    How far the streaks reach either side of the light, as a share of a
    spread of 22 sixty-eighths of the monogram's height at the horizon,
    widening by 210 more by `full` below it.
    """

    seed: int = 23
    """
    The seed the streaks are laid from.
    """

    def streaks(
        self,
        *,
        horizon : float,
        middle  : float,
        tall    : float
    ) -> dict[float, Shape]:
        """
        Lays the streaks beneath a monogram `tall` high standing on the
        horizon at `horizon` with its middle at `middle`, each streak a
        pill whose opacity falls with its depth and with its distance from
        the light.

        Returns:
            The streaks of each opacity, rounded to a tenth before the
            brightness scales it, joined into one shape under that opacity.
        """
        laid  = Random(self.seed)
        unit  = tall / 68
        grain = unit * self.coarse
        below = self.deep * tall
        held  = defaultdict[float, Shape](Shape)
        y     = 4 * grain
        while y < below:
            depth  = y / (self.full * tall)
            spread = (22 + 210 * depth) * self.reach * unit
            for _ in range(1 + int(laid.random() * (2 + 2 * depth))):
                off    = (laid.random() - 0.5) * 2 * spread
                across = (6 + laid.random() * 40) * (0.45 + 1.1 * depth) * unit * (
                    0.6 + 0.4 * self.coarse
                )
                opacity = (
                    (0.82 * (1 - depth) ** 1.25 + 0.04)
                    * exp(-1.7 * (off / spread) ** 2)
                    * (1 - (y / below) ** 3)
                )
                thick = (0.9 + 2.4 * (1 - depth) * (0.4 + laid.random())) * grain
                if opacity >= 0.05:
                    left = middle + off - across / 2
                    held[round(min(0.95, opacity) * 10) / 10] |= Shape.pill(
                        left  = left,
                        right = left + across,
                        tall  = thick,
                        top   = horizon + y
                    )
            y += (3 + 6 * depth * (0.5 + laid.random())) * grain
        lit = defaultdict[float, Shape](Shape)
        for step in sorted(held, reverse=True):
            lit[min(1.0, step * self.bright)] |= held[step]
        return lit


class Wordmark(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    The name set in Young Serif with the monogram standing in for its m,
    scaled to the height of the face's own m with its stems standing where
    the face sets that m's against the e and the a, so the letters after it
    move left by the difference between the two spans. The monogram is cut
    at the middle of its stems into a half drawn beneath the e and a half
    drawn over the a, each reaching `lap` of its height past the cut.

    `letters` holds each letter's outline beside the move that sets it,
    every letter but the m, in the order the name runs.
    """

    bands: ClassVar[int] = 240
    """
    How many columns a glyph's box is cut into to find its stems.
    """

    fill: ClassVar[float] = 0.5
    """
    How much of a glyph's height a column's ink covers to count as a stem.
    """

    lap: ClassVar[float] = 0.02
    """
    How far each half of the monogram reaches past the cut, in its height.
    """

    name: ClassVar[str] = "Tidemark"
    """
    The name the title sets.
    """

    size: ClassVar[float] = 200
    """
    The type size the name is set at, in the title's units.
    """

    after   : Shape
    before  : Shape
    letters : list[tuple[Shape, float]]

    @property
    def inked(self) -> Shape:
        """
        Joins the monogram's halves and every letter where the name sets it.
        """
        return reduce(
            or_,
            (letter.moved(1, moved, 0) for letter, moved in self.letters),
            self.mark
        )

    @property
    def mark(self) -> Shape:
        """
        Joins the monogram's two halves.
        """
        return self.before | self.after

    @classmethod
    def glyphs(cls) -> list[Shape]:
        """
        Shapes the name in Young Serif through HarfBuzz at `size`, one
        outline per glyph where the face sets it, turned the right way up
        for a file whose y runs down the page.
        """
        font   = Font(Face(Blob.from_file_path(Faces().title.file)))
        scale  = cls.size / font.face.upem
        queued = Buffer()
        queued.add_str(cls.name)
        queued.guess_segment_properties()
        shape(font, queued)
        glyphs = []
        x      = 0.0
        for info, position in zip(
            queued.glyph_infos,
            queued.glyph_positions,
            strict = True
        ):
            outline = Shape()
            font.draw_glyph_with_pen(info.codepoint, outline.path.getPen())
            glyphs.append(
                outline.moved(
                    scale,
                    (x + position.x_offset) * scale,
                    -position.y_offset * scale,
                    -scale
                )
            )
            x += position.x_advance
        return glyphs

    @classmethod
    @cache
    def set(cls) -> Self:
        """
        Sets the name at `size`, fitting the monogram into the face's own
        m by measuring each stem span by the columns of `bands` whose ink
        covers `fill` of the glyph's height, once per process.
        """
        glyphs     = cls.glyphs()
        at         = cls.name.index("m")
        face       = glyphs[at]
        start, end = face.columns(cls.bands, cls.fill)
        monogram   = Monogram.shipped()
        native     = face.tall / monogram.outline.tall
        stem, stop = monogram.outline.columns(cls.bands, cls.fill)
        placed     = monogram.placed(
            foot = face.bounds[3],
            left = start - stem * native,
            wide = monogram.outline.wide * native
        )
        split  = start + (stop - stem) / 2 * native
        lapped = face.tall * cls.lap
        shift  = end - start - (stop - stem) * native
        return cls(
            after = placed & Shape.band(
                bottom = REACH,
                left   = split - lapped,
                right  = REACH,
                top    = -REACH
            ),
            before = placed & Shape.band(
                bottom = REACH,
                left   = -REACH,
                right  = split + lapped,
                top    = -REACH
            ),
            letters = [
                (glyph, -shift if index > at else 0.0)
                for index, glyph in enumerate(glyphs)
                if index != at
            ]
        )


class Lit(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    One window of the section cards' night `across` wide and `down` tall
    from its top left, its corners rounded `radius`, holding the monogram
    lit as `mark` on the horizon at `horizon`, drawn as `line`, inside
    `halo` where one rises, the shimmer beneath it, and the light's glow
    on the water. `offset` is how far the outlines a caller lights in the
    window move to stand where the window draws them.
    """

    across  : float
    down    : float
    halo    : Halo | None
    horizon : float
    line    : Shape
    mark    : Shape
    radius  : float
    shimmer : Shimmer
    offset  : tuple[float, float] = (0.0, 0.0)

    def defined(self, *, hexes: dict[str, str], into: Element, scope: str):
        """
        Writes what the window's layers point at into `into`, meaning the
        clip, the sky's and the water's gradients, the light's glow, and
        the blur, each named under `scope` and colored from `hexes`, the hex
        each class takes.
        """
        defs = SubElement(into, "defs")
        SubElement(
            SubElement(defs, "clipPath", id=f"{scope}-clip"),
            "rect",
            height = tenths(self.down),
            rx     = tenths(self.radius),
            width  = tenths(self.across)
        )
        for name, top, bottom, stops in (
            ("sky", 0, self.horizon, (("s", 0.35), ("d", 0.85))),
            ("water", self.horizon, self.down, (("s", 0.9), ("s", 0.2)))
        ):
            fade = SubElement(
                defs,
                "linearGradient",
                gradientUnits = "userSpaceOnUse",
                id            = f"{scope}-{name}",
                x1            = "0",
                x2            = "0",
                y1            = tenths(top),
                y2            = tenths(bottom)
            )
            for offset, (color, opacity) in enumerate(stops):
                SubElement(
                    fade,
                    "stop",
                    {
                        "offset"       : str(offset),
                        "stop-color"   : hexes[color],
                        "stop-opacity" : str(opacity)
                    }
                )
        glow = SubElement(
            defs,
            "radialGradient",
            cx            = tenths(self.mark.middle),
            cy            = tenths(self.horizon),
            gradientUnits = "userSpaceOnUse",
            id            = f"{scope}-glow",
            r             = tenths(self.mark.wide * 1.1)
        )
        for offset, opacity in ((0, 0.5), (0.45, 0.14), (1, 0)):
            SubElement(
                glow,
                "stop",
                {
                    "offset"       : str(offset),
                    "stop-color"   : hexes["g"],
                    "stop-opacity" : str(opacity)
                }
            )
        SubElement(
            SubElement(
                defs,
                "filter",
                {"color-interpolation-filters": "sRGB"},
                height = "220%",
                id     = f"{scope}-blur",
                width  = "220%",
                x      = "-60%",
                y      = "-60%"
            ),
            "feGaussianBlur",
            stdDeviation = tenths(self.mark.tall * 0.08)
        )

    def drawn(self, *, hexes: dict[str, str], into: Element, scope: str) -> Element:
        """
        Draws the window into `into` from the bottom layer up, the near
        black, the sky, the water, and the glow, then the halo, the horizon,
        the shimmer, and the blurred light of the monogram, over what
        `defined` writes under `scope` in the colors of `hexes`.

        Returns:
            The group clipped to the window, which the caller draws the lit
            monogram into.
        """
        self.defined(hexes=hexes, into=into, scope=scope)
        window = SubElement(into, "g", {"clip-path": f"url(#{scope}-clip)"})
        SubElement(
            window,
            "rect",
            {"class": "k"},
            height = tenths(self.down),
            width  = tenths(self.across)
        )
        for name, top, bottom in (
            ("sky", 0, self.horizon),
            ("water", self.horizon, self.down),
            ("glow", 0, self.down)
        ):
            SubElement(
                window,
                "rect",
                {"class": "n", "fill": f"url(#{scope}-{name})"},
                height = tenths(bottom - top),
                width  = tenths(self.across),
                y      = tenths(top)
            )
        if self.halo:
            for thick, attributes in (
                (2, {"fill-opacity": "0.8", "filter": f"url(#{scope}-blur)"}),
                (1, {"fill-opacity": "0.75"})
            ):
                ring = self.halo.ring(
                    horizon = self.horizon,
                    middle  = self.mark.middle,
                    tall    = self.mark.tall,
                    thick   = thick,
                    wide    = self.mark.wide
                )
                SubElement(window, "path", {"class": "o", "d": ring.d, **attributes})
        SubElement(
            window,
            "path",
            {"class": "h", "d": self.line.d, "fill-opacity": "0.9"}
        )
        streaked(
            into    = window,
            streaks = self.shimmer.streaks(
                horizon = self.horizon,
                middle  = self.mark.middle,
                tall    = self.mark.tall
            )
        )
        SubElement(
            window,
            "path",
            {
                "class"        : "g",
                "d"            : self.mark.d,
                "fill-opacity" : "0.9",
                "filter"       : f"url(#{scope}-blur)"
            }
        )
        return window


class Water(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Where the monogram stands on the water, meaning how far its foot dips
    below the horizon, the horizon the title and the section cards draw as a
    line thinning to a point at either end, and the halo risen round it.
    """

    flat: PositiveFloat = 0.012
    """
    How far the horizon runs above and below its line where it crosses a
    tile from edge to edge, in the monogram's heights.
    """

    halo: Halo = Halo()
    """
    The ring risen round the light.
    """

    reach: PositiveFloat = 0.2
    """
    How far the horizon runs past either side of the monogram, in its
    widths.
    """

    sunk: PositiveFloat = 0.035
    """
    How far the monogram's foot dips below the horizon, in its heights.
    """

    weight: PositiveFloat = 0.035
    """
    How thick the horizon is drawn at its middle, in the monogram's heights.
    """

    def line(
        self,
        *,
        left  : float,
        right : float,
        tall  : float,
        y     : float
    ) -> Shape:
        """
        Draws the horizon at `y` from `left` to `right` beneath a monogram
        `tall` high, thinning to a point at either end.
        """
        return Shape.lens(
            left   = left,
            right  = right,
            weight = self.weight * tall,
            y      = y
        )


class Strip(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The title as one strip of the night, the name across it lit in the
    cards' tones with the monogram as its m, inside the halo and above the
    shimmer.
    """

    bottom: PositiveFloat
    """
    How far the strip runs past the shimmer's foot, in the title's units.
    """

    radius: PositiveFloat
    """
    How far the strip's corners are rounded, in the title's units.
    """

    shimmer: Shimmer
    """
    The streaks the light breaks into beneath the monogram.
    """

    side: PositiveFloat
    """
    How far the strip runs past the name's ink either side, in the title's
    units.
    """

    top: PositiveFloat
    """
    How far the strip runs above the name's ink, which leaves the halo
    room, in the title's units.
    """

    trail: PositiveFloat
    """
    How far the horizon runs past the name's ink either side, in the
    title's units.
    """

    def lit(self, water: Water, word: Wordmark) -> Lit:
        """
        Lays the strip out round `word` from the strip's own top left, its
        horizon a line thinning to a point past either end of the name.
        """
        left, top, right, _ = word.inked.bounds
        tall                = word.mark.tall
        x       = left - self.side
        y       = top - self.top
        horizon = word.mark.bounds[3] - water.sunk * tall - y
        return Lit(
            across  = right + self.side - x,
            down    = horizon + self.shimmer.deep * tall + self.bottom,
            halo    = water.halo,
            horizon = horizon,
            line    = water.line(
                left  = self.side - self.trail,
                right = right - x + self.trail,
                tall  = tall,
                y     = horizon
            ),
            mark    = word.mark.moved(1, -x, -y),
            offset  = (-x, -y),
            radius  = self.radius,
            shimmer = self.shimmer
        )


class Tile(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A mark set as one window of the night, the logo, the favicon, or the
    touch icon.
    """

    across: PositiveFloat
    """
    How wide the window stands, in the file's units.
    """

    down: PositiveFloat
    """
    How tall the window stands, in the file's units.
    """

    halo: bool
    """
    Whether the halo rises round the light, which the smallest mark leaves
    out.
    """

    horizon: PositiveFloat
    """
    How far down the window the horizon runs, as a share of its height.
    """

    mark: PositiveFloat
    """
    How wide the monogram is lit, in the file's units.
    """

    radius: float
    """
    How far the window's corners are rounded, in the file's units, none
    where the square is rounded by the phone that sets it.
    """

    shimmer: Shimmer
    """
    The streaks the light breaks into beneath it, cut to what holds at the
    size the mark is set at.
    """

    def lit(self, monogram: Monogram, water: Water) -> Lit:
        """
        Lays the window out, the monogram lit across its middle with its
        foot on the horizon, and the horizon running from edge to edge.
        """
        horizon = self.down * self.horizon
        tall    = self.mark / monogram.ratio
        return Lit(
            across  = self.across,
            down    = self.down,
            halo    = water.halo if self.halo else None,
            horizon = horizon,
            line    = Shape.band(
                bottom = horizon + tall * water.flat,
                left   = 0,
                right  = self.across,
                top    = horizon - tall * water.flat
            ),
            mark = monogram.placed(
                foot = horizon + water.sunk * tall,
                left = (self.across - self.mark) / 2,
                wide = self.mark
            ),
            radius  = self.radius,
            shimmer = self.shimmer
        )


class Marks(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    Everything a mark is drawn from, meaning the monogram, the palette
    whose colors each mark's classes take, the water the monogram stands on,
    the window each tile lays out, the strip the title is set on, and the
    shimmer the section cards set beneath their light, which `docs:render`
    writes as each file.
    """

    model_config = ConfigDict(ignored_types=(cached_property,))

    title: ClassVar[str] = "docs/assets/title.svg"
    """
    The path the palette files the title under, which `file` sets on the
    strip.
    """

    card     : Shimmer  = Shimmer(bright=1, coarse=1, deep=2.1)
    monogram : Monogram = Field(default_factory=Monogram.shipped)
    palette  : Palette  = Field(default_factory=Palette.shipped)
    strip    : Strip    = Strip(
        bottom  = 18,
        radius  = 28,
        shimmer = Shimmer(),
        side    = 64,
        top     = 96,
        trail   = 30
    )
    tiles: dict[str, Tile] = {
        "docs/assets/logo.svg": Tile(
            across  = 120,
            down    = 64,
            halo    = True,
            horizon = 0.6,
            mark    = 66,
            radius  = 12,
            shimmer = Shimmer()
        ),

        "docs/assets/touch.svg": Tile(
            across  = 180,
            down    = 180,
            halo    = True,
            horizon = 0.6,
            mark    = 101,
            radius  = 0,
            shimmer = Shimmer()
        ),

        "docs/public/favicon.svg": Tile(
            across  = 32,
            down    = 32,
            halo    = False,
            horizon = 0.62,
            mark    = 25,
            radius  = 7,
            shimmer = Shimmer(bright=1.5, coarse=3.6, seed=35)
        )
    }
    water: Water = Water()

    @cached_property
    def risen(self) -> str:
        """
        Draws the monogram as the title sets it, on its horizon, a line
        running a fifth of its width past either side, with the shimmer
        beneath it as far as a section card's water runs. The file's zero
        stands at the monogram's middle on the horizon, so a card scales the
        file by the monogram's width in `title.json` and stands that zero on
        its own horizon.
        """
        monogram = Wordmark.set().mark
        tall     = monogram.tall
        mark     = monogram.moved(
            1,
            -monogram.middle,
            -(monogram.bounds[3] - self.water.sunk * tall)
        )
        reach   = (0.5 + self.water.reach) * monogram.wide
        streaks = self.card.streaks(horizon=0, middle=0, tall=tall)
        edge    = max(
            reach,
            *(abs(side) for shape in streaks.values() for side in shape.bounds[::2])
        )
        foot = max(shape.bounds[3] for shape in streaks.values())
        root = Element(
            "svg",
            viewBox = " ".join(
                map(tenths, (-edge, mark.bounds[1], 2 * edge, foot - mark.bounds[1]))
            ),
            xmlns = SVG
        )
        SubElement(
            root,
            "style"
        ).text = f".h,.m,.r{{fill:{self.palette.colors['toronto']}}}"
        SubElement(
            root,
            "path",
            {
                "class" : "h",
                "d"     : self.water.line(
                    left  = -reach,
                    right = reach,
                    tall  = tall,
                    y     = 0
                ).d
            }
        )
        streaked(root, streaks)
        SubElement(root, "path", {"class": "m", "d": mark.d})
        return f"{tostring(root, encoding='unicode')}\n"

    def file(self, path: str) -> str:
        """
        Draws the mark the palette files under `path`, the title on its
        strip and every other mark on its tile. A path naming neither raises
        `KeyError`.
        """
        if path == self.title:
            word = Wordmark.set()
            lit  = self.strip.lit(self.water, word)
            x, y = lit.offset
            return self.written(
                inked = [
                    ("m", word.before.moved(1, x, y), None),
                    *(("w", letter, (moved + x, y)) for letter, moved in word.letters),
                    ("m", word.after.moved(1, x, y), None)
                ],
                lit  = lit,
                path = path
            )
        lit = self.tiles[path].lit(self.monogram, self.water)
        return self.written(inked=[("m", lit.mark, None)], lit=lit, path=path)

    def written(
        self,
        *,
        inked : list[tuple[str, Shape, tuple[float, float] | None]],
        lit   : Lit,
        path  : str
    ) -> str:
        """
        Writes one mark's file, its sheet coloring each class the drawing
        paints in the palette color its emblem's fills name, and the window
        drawn beneath what `inked` lights, each a class beside its outline
        and the translation that moves it, where the outline needs one. The
        window's gradients and its blur are named for the file.
        """
        hexes = self.palette.emblems[path].painted(self.palette.colors)
        root  = Element(
            "svg",
            viewBox = f"0 0 {tenths(lit.across)} {tenths(lit.down)}",
            xmlns   = SVG
        )
        window = lit.drawn(hexes=hexes, into=root, scope=PurePath(path).stem)
        for name, outline, moved in inked:
            placed = {} if moved is None else {
                "transform": f"translate({tenths(moved[0])} {tenths(moved[1])})"
            }
            SubElement(window, "path", {"class": name, "d": outline.d, **placed})
        painted    = {element.get("class") for element in root.iter()}
        sheet      = Element("style")
        sheet.text = "".join(
            f".{name}{{fill:{hexed}}}"
            for name, hexed in sorted(hexes.items())
            if name in painted
        )
        root.insert(0, sheet)
        return f"{tostring(root, encoding='unicode')}\n"


def streaked(into: Element, streaks: dict[float, Shape]):
    """
    Writes each of `streaks` into `into` as one path at its opacity.
    """
    for opacity, shape in streaks.items():
        SubElement(
            into,
            "path",
            {"class": "r", "d": shape.d, "fill-opacity": f"{opacity:.2f}"}
        )
