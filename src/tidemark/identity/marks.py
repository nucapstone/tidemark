"""
Draws the marks above the water, every mark but the favicon standing the
monogram on a fine horizon above the streaks its light breaks into, which
`Water` declares once for every mark and for the section cards alike.
`Marks` holds what every mark is drawn from, where `Tile` lays out the logo,
the touch icon, and the favicon, `Masthead` the title, and `Marks.risen` the
monogram, its horizon, and its streaks alone, which the section cards set in
their own night. `docs:render` writes each file.
"""

from collections         import defaultdict
from functools           import cache, cached_property, reduce
from importlib.resources import read_text
from math                import exp
from operator            import or_
from pydantic            import BaseModel, Field, NonNegativeFloat, PositiveFloat, PositiveInt
from random              import Random
from typing              import ClassVar, Self
from uharfbuzz           import Blob, Buffer, Face, Font, shape
from xml.etree.ElementTree import Element, SubElement, fromstring, tostring

from tidemark.figures.theme    import Faces
from tidemark.identity.schemas import Palette
from tidemark.identity.shapes  import REACH, Shape, tenths

SVG = "http://www.w3.org/2000/svg"


class Cut(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How much of the water one mark keeps at the size it is set at, its
    lengths in the mark's own units.
    """

    gap: NonNegativeFloat = 0
    """
    How far each row stands at least below the line above it, the
    horizon's or the row's.
    """

    least: NonNegativeFloat = 0
    """
    How thick the horizon and each row are drawn at least.
    """

    rows: PositiveInt | None = None
    """
    How many rows the mark keeps from the horizon down, every row the water
    holds where none is set.
    """


class Lit(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    The monogram where one mark sets it, `mark`, standing on its horizon
    `line` above the `streaks` its light breaks into on the water, each
    streak under its opacity, the brightest first.
    """

    line    : Shape
    mark    : Shape
    streaks : dict[float, Shape]

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        """
        Measures the box the monogram, its horizon, and its streaks fill
        together, as its left, top, right, and bottom.
        """
        return reduce(or_, (self.line, self.mark, *self.streaks.values())).bounds

    def drawn(self, into: Element):
        """
        Writes the horizon into `into` in the class `h`, then each opacity's
        streaks in the class `r`, beneath where the monogram is drawn.
        """
        SubElement(
            into,
            "path",
            {"class": "h", "d": self.line.d, "fill-opacity": "0.9"}
        )
        for opacity, streaks in self.streaks.items():
            SubElement(
                into,
                "path",
                {"class": "r", "d": streaks.d, "fill-opacity": f"{opacity:.2f}"}
            )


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


class Row(BaseModel, extra="forbid", frozen=True):
    """
    One row of the water, its place among the rows from the horizon down,
    the top of its band, how thick the band is drawn, and how opaque its
    light stands.
    """

    index   : int
    opacity : float
    thick   : float
    top     : float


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


class Drawing(BaseModel, extra="forbid", frozen=True, arbitrary_types_allowed=True):
    """
    One mark's file `across` wide and `down` tall from `left` and `top`,
    filled in the class `k` where `back` is set, holding the water `lit`
    lays beneath the monogram where the mark keeps it, and over it each
    outline of `inked` in its class, moved by the translation beside it
    where it needs one.
    """

    across : float
    down   : float
    inked  : list[tuple[str, Shape, tuple[float, float] | None]]
    back   : bool       = False
    left   : float      = 0
    lit    : Lit | None = None
    top    : float      = 0

    def drawn(self, sheet: str) -> str:
        """
        Writes the file, opening on `sheet` and drawing its elements from
        the bottom layer up, the ground where it is filled, the water, and
        the outlines it inks.
        """
        root = Element(
            "svg",
            viewBox = " ".join(
                map(tenths, (self.left, self.top, self.across, self.down))
            ),
            xmlns = SVG
        )
        SubElement(root, "style").text = sheet
        if self.back:
            SubElement(
                root,
                "rect",
                {"class": "k"},
                height = tenths(self.down),
                width  = tenths(self.across)
            )
        if self.lit:
            self.lit.drawn(root)
        for name, outline, moved in self.inked:
            placed = {} if moved is None else {
                "transform": f"translate({tenths(moved[0])} {tenths(moved[1])})"
            }
            SubElement(root, "path", {"class": name, "d": outline.d, **placed})
        return f"{tostring(root, encoding='unicode')}\n"


class Ripples(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The light's reflection broken into streaks on the water beneath the
    monogram, laid in rows below the horizon, each row fainter than the one
    above it, reaching wider, and broken into one to five streaks, measured
    in the monogram's heights down the page and its widths across it.
    """

    count: PositiveInt = 12
    """
    How many rows the water holds.
    """

    fade: PositiveFloat = 1.3
    """
    How steeply the rows fade as they fall.
    """

    first: PositiveFloat = 0.08
    """
    How far below the horizon the first row's top stands.
    """

    reach: PositiveFloat = 0.42
    """
    How far the first row reaches either side of the light.
    """

    seed: int = 23
    """
    The seed each row's streaks are laid from, one draw per row, so a row
    lies alike in every mark that keeps it.
    """

    spread: PositiveFloat = 0.07
    """
    How much further each row reaches either side than the row above it.
    """

    step: PositiveFloat = 0.075
    """
    How far apart the tops of the first two rows stand.
    """

    thick: PositiveFloat = 0.04
    """
    How thick the first row is drawn.
    """

    thin: PositiveFloat = 0.0025
    """
    How much thinner each row is drawn than the row above it.
    """

    widen: PositiveFloat = 0.02
    """
    How much further apart each pair of rows stands than the pair above it.
    """

    def laid(
        self,
        *,
        below   : float,
        cut     : Cut,
        horizon : float,
        mark    : Shape
    ) -> dict[float, Shape]:
        """
        Lays the streaks of every row `cut` keeps beneath `mark`, standing
        on the horizon at `horizon` whose line reaches down to `below`, each
        streak fading with its distance from the light.

        Returns:
            The streaks of each opacity, rounded to a twentieth and joined
            into one shape, the brightest first.
        """
        held = defaultdict[float, Shape](Shape)
        for row in self.rows(
            below   = below,
            cut     = cut,
            horizon = horizon,
            tall    = mark.tall
        ):
            reach = (self.reach + self.spread * row.index) * mark.wide
            for start, across in self.spans(reach, row):
                off = (start + across / 2) / reach
                if (lit := round(row.opacity * exp(-1.5 * off**2) * 20) / 20) >= 0.1:
                    held[lit] |= Shape.pill(
                        left  = mark.middle + start,
                        right = mark.middle + start + across,
                        tall  = row.thick,
                        top   = row.top
                    )
        return dict(sorted(held.items(), reverse=True))

    def rows(
        self,
        *,
        below   : float,
        cut     : Cut,
        horizon : float,
        tall    : float
    ) -> list[Row]:
        """
        Places each row `cut` keeps beneath a monogram `tall` high standing
        on the horizon at `horizon` whose line reaches down to `below`, each
        row's top where the water sets it or `cut.gap` below the line above
        it, whichever is lower.
        """
        placed = []
        bottom = below
        depth  = self.first
        for index in range(self.count)[: cut.rows]:
            thick = max((self.thick - self.thin * index) * tall, cut.least)
            top   = max(horizon + depth * tall, bottom + cut.gap)
            placed.append(
                Row(
                    index   = index,
                    opacity = 0.86 * (1 - index / self.count) ** self.fade + 0.1,
                    thick   = thick,
                    top     = top
                )
            )
            bottom = top + thick
            depth += self.step + self.widen * index
        return placed

    def spans(self, reach: float, row: Row) -> list[tuple[float, float]]:
        """
        Breaks `row`, reaching `reach` either side of the light, into as
        many as five streaks drawn from its own seed, the first row and any
        other drawn as one streak running across the middle four fifths of
        its reach.

        Returns:
            Each streak's start beside its length, measured across from the
            light.
        """
        seeded = Random(self.seed * 101 + row.index)
        pieces = min(5, 1 + int(seeded.random() * (1.5 + 0.5 * row.index)))
        if not row.index or pieces == 1:
            return [(-0.8 * reach, 1.6 * reach)]
        slot  = 2 * reach / pieces
        shift = (seeded.random() - 0.5) * 0.15 * slot - reach
        spans = []
        for piece in range(pieces):
            across = slot * (0.4 + 0.5 * seeded.random())
            spans.append(
                (shift + piece * slot + (slot - across) * seeded.random(), across)
            )
        return spans


class Water(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The water the monogram stands on, declared once for every mark and for
    the section cards, meaning how far the monogram's foot dips below the
    horizon, the horizon drawn as a fine line, and the ripples its light
    breaks into beneath it.
    """

    reach: PositiveFloat = 0.2
    """
    How far the horizon runs past either side of the monogram, in its
    widths, where it thins to a point.
    """

    ripples: Ripples = Ripples()
    """
    The streaks the light breaks into beneath the horizon.
    """

    sunk: PositiveFloat = 0.035
    """
    How far the monogram's foot dips below the horizon, in its heights.
    """

    weight: PositiveFloat = 0.035
    """
    How thick the horizon is drawn, in the monogram's heights.
    """

    def lit(
        self,
        *,
        cut  : Cut,
        mark : Shape,
        edge : tuple[float, float] | None = None
    ) -> Lit:
        """
        Lays the water beneath `mark` as much of it as `cut` keeps, the
        horizon running `reach` past either side of the monogram and
        thinning to a point, or flat from one to the other of `edge` where a
        mark sets its horizon from edge to edge.
        """
        y     = mark.bounds[3] - self.sunk * mark.tall
        thick = max(self.weight * mark.tall, cut.least)
        line  = Shape.band(
            bottom = y + thick / 2,
            left   = edge[0],
            right  = edge[1],
            top    = y - thick / 2
        ) if edge else Shape.lens(
            left   = mark.bounds[0] - self.reach * mark.wide,
            right  = mark.bounds[2] + self.reach * mark.wide,
            weight = thick,
            y      = y
        )
        return Lit(
            line    = line,
            mark    = mark,
            streaks = self.ripples.laid(
                below   = y + thick / 2,
                cut     = cut,
                horizon = y,
                mark    = mark
            )
        )


class Masthead(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The title's layout, the name set with the monogram as its m on its
    horizon above the water.
    """

    cut: Cut
    """
    How much of the water the title keeps.
    """

    margin: PositiveFloat
    """
    How far the name's ink stands inside the file's top, left, and right
    edges, and the water's foot inside its bottom edge, in the title's
    units.
    """

    def drawing(self, water: Water) -> Drawing:
        """
        Lays the title out round the name `Wordmark` sets, its monogram's
        two halves drawn where they stand above `water` and each letter
        moved into place by one translation.
        """
        word                = Wordmark.set()
        left, top, right, _ = word.inked.bounds
        x   = self.margin - left
        y   = self.margin - top
        lit = water.lit(cut=self.cut, mark=word.mark.moved(1, x, y))
        return Drawing(
            across = right - left + 2 * self.margin,
            down   = lit.bounds[3] + self.margin,
            inked  = [
                ("m", word.before.moved(1, x, y), None),
                *(("w", letter, (moved + x, y)) for letter, moved in word.letters),
                ("m", word.after.moved(1, x, y), None)
            ],
            lit = lit
        )


class Tile(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A mark set on its own, the logo, the touch icon, or the favicon, the
    monogram's ink centered in it across and down.
    """

    across: PositiveFloat
    """
    How wide the mark stands, in the file's units.
    """

    down: PositiveFloat
    """
    How tall the mark stands, in the file's units.
    """

    mark: PositiveFloat
    """
    How wide the monogram is set, in the file's units.
    """

    back: bool = False
    """
    Whether the mark is filled in the class `k`, as a square a phone rounds.
    """

    cut: Cut | None = None
    """
    How much of the water the mark keeps, the monogram alone where none is
    set.
    """

    edge: bool = False
    """
    Whether the horizon runs flat from edge to edge, rather than thinning
    to a point past either side of the monogram.
    """

    def drawing(self, water: Water) -> Drawing:
        """
        Lays the mark out, the monogram `mark` wide with its ink centered in
        the mark and `water` beneath it where the mark keeps one.
        """
        monogram = Monogram.shipped()
        placed   = monogram.placed(
            foot = (self.down + self.mark / monogram.ratio) / 2,
            left = (self.across - self.mark) / 2,
            wide = self.mark
        )
        return Drawing(
            across = self.across,
            back   = self.back,
            down   = self.down,
            inked  = [("m", placed, None)],
            lit    = None if self.cut is None else water.lit(
                cut  = self.cut,
                edge = (0, self.across) if self.edge else None,
                mark = placed
            )
        )


class Marks(BaseModel, extra="forbid", frozen=True):
    """
    Everything a mark is drawn from, meaning the palette whose colors
    each mark's classes take, the water the monogram stands on, each tile,
    the title, and how much of the water the section cards keep, which
    `docs:render` writes as each file.
    """

    title: ClassVar[str] = "docs/assets/title.svg"
    """
    The path the palette files the title under, which `file` lays out on
    the masthead.
    """

    card     : Cut             = Cut()
    masthead : Masthead        = Masthead(cut=Cut(gap=5, least=4, rows=4), margin=24)
    palette  : Palette         = Field(default_factory=Palette.shipped)
    tiles    : dict[str, Tile] = {
        "docs/assets/logo.svg": Tile(
            across = 144,
            cut    = Cut(gap=2.4, least=2.2, rows=4),
            down   = 84,
            mark   = 100
        ),

        "docs/assets/touch.svg": Tile(
            across = 180,
            back   = True,
            cut    = Cut(gap=5.5, least=3.2, rows=4),
            down   = 180,
            edge   = True,
            mark   = 112
        ),

        "docs/public/favicon.svg": Tile(across=32, down=32, mark=30)
    }
    water: Water = Water()

    @cached_property
    def risen(self) -> str:
        """
        Draws the monogram as the title sets it, on its horizon above every
        row of the water the section cards keep. The file's zero stands at
        the monogram's middle on the horizon, so a card scales the file by
        the monogram's width in `title.json` and stands that zero on its
        own horizon.
        """
        monogram = Wordmark.set().mark
        lit      = self.water.lit(
            cut  = self.card,
            mark = monogram.moved(
                1,
                -monogram.middle,
                self.water.sunk * monogram.tall - monogram.bounds[3]
            )
        )
        left, top, right, bottom = lit.bounds
        edge = max(-left, right)
        return Drawing(
            across = 2 * edge,
            down   = bottom - top,
            inked  = [("m", lit.mark, None)],
            left   = -edge,
            lit    = lit,
            top    = top
        ).drawn(f".h,.m,.r{{fill:{self.palette.colors['toronto']}}}")

    def file(self, path: str) -> str:
        """
        Draws the mark the palette files under `path`, the title laid out on
        the masthead and every other mark on its tile, opening on the sheet
        its emblem colors it with. A path naming neither raises `KeyError`.
        """
        layout = self.masthead if path == self.title else self.tiles[path]
        return layout.drawing(self.water).drawn(
            self.palette.emblems[path].sheet(self.palette.colors)
        )
