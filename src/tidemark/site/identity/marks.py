"""
Draws the marks, the title standing the monogram on a fine horizon above
the dashes its light breaks into, which `Water` declares once for the title
and the section cards alike, and the logo, the touch icon, and the favicon
each setting the standalone t+m symbol alone. `Marks` holds what every mark
is drawn from, where `Masthead` lays out the title, `Tile` each mark set on
its own, `Marks.risen` the t+m symbol, its horizon, and its dashes alone,
which the section cards set in their own night, and `Marks.stamped` the name
with the monogram alone, which the team's disk stamps. `docs:render` writes
each file.
"""

from collections         import defaultdict
from collections.abc     import Iterator
from functools           import cache, cached_property, partial, reduce
from importlib.resources import read_text
from math                import ceil, exp
from operator            import or_
from pathlib             import PurePath
from pydantic            import BaseModel, Field, InstanceOf, PositiveFloat, PositiveInt
from typing              import ClassVar, Self
from uharfbuzz           import Blob, Buffer, Face, Font, shape
from xml.etree.ElementTree import Element, SubElement, fromstring, tostring

from tidemark.site.identity.schemas import Palette
from tidemark.site.identity.shapes  import REACH, Shape, tenths
from tidemark.site.identity.values  import Faces

SVG = "http://www.w3.org/2000/svg"


class Cut(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How much of the water one mark keeps at the size it is shown at, its
    lengths in the pixels it is shown at, so each dash stands on whole
    pixels there.
    """

    depth: PositiveFloat
    """
    How far below the horizon the mark's water reaches.
    """

    shown: PositiveFloat
    """
    How many pixels the monogram spans where the mark is shown.
    """

    footed: bool = False
    """
    Whether the horizon runs beneath the monogram's foot, along the foot of
    the letters set beside it, where otherwise the monogram's foot dips
    below it.
    """

    least: PositiveInt = 1
    """
    How many pixels thick the horizon and each dash are drawn at least.
    """

    def pixel(self, mark: Shape) -> float:
        """
        Measures how many of `mark`'s units one pixel spans where the cut
        shows it.
        """
        return mark.wide / self.shown


class Gradient(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A linear gradient written into a drawing's `<defs>` under `#g`, running
    from `start` to `end` in user space across each `(class, offset)` pair
    in `stops`.
    """

    end: tuple[float, float]
    """
    Where the gradient ends, as its `x2` and `y2` in the file's own units.
    """

    start: tuple[float, float]
    """
    Where the gradient starts, as its `x1` and `y1` in the file's own units.
    """

    stops: tuple[tuple[str, str], ...]
    """
    Each stop as its CSS class beside its offset along the gradient.
    """

    def drawn(self, into: Element):
        """
        Writes `<defs><linearGradient id="g" ...>` and its `<stop>` elements
        into `into`.
        """
        line = SubElement(
            SubElement(into, "defs"),
            "linearGradient",
            {
                "gradientUnits" : "userSpaceOnUse",
                "id"            : "g",
                "x1"            : tenths(self.start[0]),
                "x2"            : tenths(self.end[0]),
                "y1"            : tenths(self.start[1]),
                "y2"            : tenths(self.end[1])
            }
        )
        for name, offset in self.stops:
            SubElement(line, "stop", {"class": name, "offset": offset})


class Lit(BaseModel, extra="forbid", frozen=True):
    """
    The monogram where one mark sets it, `mark`, standing on its horizon
    `line` above the water its light breaks into, each class of dash the
    water draws, such as `r` for the streaks and `g` for the glints, under
    its opacities, the brightest first.
    """

    dashes : frozendict[str, frozendict[float, InstanceOf[Shape]]]
    line   : InstanceOf[Shape]
    mark   : InstanceOf[Shape]

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        """
        Measures the box the monogram, its horizon, and its dashes fill
        together, as its left, top, right, and bottom.
        """
        held = [*kept.values() for kept in self.dashes.values()]
        return reduce(or_, (self.line, self.mark, *held)).bounds

    def drawn(self, into: Element):
        """
        Writes the horizon into `into` in the class `h`, then each class's
        dashes under each opacity, beneath where the monogram is drawn.
        """
        SubElement(
            into,
            "path",
            {"class": "h", "d": self.line.d, "fill-opacity": "0.9"}
        )
        for kind, kept in self.dashes.items():
            for opacity, shape in kept.items():
                SubElement(
                    into,
                    "path",
                    {"class": kind, "d": shape.d, "fill-opacity": f"{opacity:.2f}"}
                )


class Monogram(BaseModel, extra="forbid", frozen=True):
    """
    The monogram, a lowercase serif m whose three stems end in wave crests,
    as the outline `monogram.svg` holds with the gaps the tracing left
    between its strokes cut out, in its own units from the top left of its
    box.
    """

    outline: InstanceOf[Shape]

    @property
    def ratio(self) -> float:
        """
        Measures how many times wider than tall the monogram stands.
        """
        return self.outline.wide / self.outline.tall

    @classmethod
    @cache
    def loaded(cls, drawing: str) -> Self:
        """
        Reads one outline the package ships under `drawings/` beside this
        module, once per process.
        """
        drawn = fromstring(
            read_text(
                "tidemark.site.identity",
                "drawings",
                drawing,
                encoding = "utf-8"
            )
        )
        return cls(outline=Shape.read(drawn.find(f"{{{SVG}}}path").get("d")))

    def placed(self, *, foot: float, left: float, wide: float) -> Shape:
        """
        Sets the monogram `wide` across with its left edge at `left` and its
        foot at `foot`.
        """
        scale = wide / self.outline.wide
        return self.outline.moved(scale, left, foot - self.outline.tall * scale)

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the m monogram the package ships beside this module, once
        per process.
        """
        return cls.loaded("monogram.svg")

    @classmethod
    def symbol(cls) -> Self:
        """
        Reads the standalone t+m symbol the package ships beside this
        module, once per process.
        """
        return cls.loaded("symbol.svg")


def outlined(size: float, text: str) -> list[Shape]:
    """
    Shapes `text` in Young Serif through HarfBuzz at the type size `size`,
    one outline per glyph where the face sets it on a baseline at zero,
    turned the right way up for a file whose y runs down the page.
    """
    font   = Font(Face(Blob.from_file_path(Faces().title.file)))
    scale  = size / font.face.upem
    queued = Buffer()
    queued.add_str(text)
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


class Wordmark(BaseModel, extra="forbid", frozen=True):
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

    after   : InstanceOf[Shape]
    before  : InstanceOf[Shape]
    letters : list[tuple[InstanceOf[Shape], float]]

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
    @cache
    def set(cls) -> Self:
        """
        Sets the name at `size`, fitting the monogram into the face's own
        m by measuring each stem span by the columns of `bands` whose ink
        covers `fill` of the glyph's height, once per process.
        """
        glyphs     = outlined(cls.size, cls.name)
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


class Drawing(BaseModel, extra="forbid", frozen=True):
    """
    One mark's file `across` wide and `down` tall from `left` and `top`,
    filled in the class `k` where `back` is set, its corners rounded by
    `corner`, carrying `gradient` in `<defs>` where set, holding the water
    `lit` lays beneath the monogram where the mark keeps it, and over it
    each outline of `inked` in its class, moved by the translation beside it
    where it needs one.
    """

    across   : float
    down     : float
    inked    : list[tuple[str, InstanceOf[Shape], tuple[float, float] | None]]
    back     : bool            = False
    corner   : float           = 0
    gradient : Gradient | None = None
    left     : float           = 0
    lit      : Lit | None      = None
    top      : float           = 0

    def drawn(self, sheet: str) -> str:
        """
        Writes the file, opening on `sheet` and drawing its elements from
        the bottom layer up, any gradient definitions, the ground where it
        is filled, the water, and the outlines it inks.
        """
        root = Element(
            "svg",
            viewBox = " ".join(
                map(tenths, (self.left, self.top, self.across, self.down))
            ),
            xmlns = SVG
        )
        SubElement(root, "style").text = sheet
        if self.gradient:
            self.gradient.drawn(root)
        if self.back:
            SubElement(
                root,
                "rect",
                {"class": "k", **({"rx": tenths(self.corner)} if self.corner else {})},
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


def lcg(seed: int) -> Iterator[float]:
    """
    Draws numbers in [0, 1) as d3-random's `randomLcg` draws them from the
    same whole-number seed.
    """
    state = abs(seed)
    while True:
        state = (0x19660D * state + 0x3C6EF35F) % 2**32
        yield state / 2**32


class Shimmer(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The light's reflection broken into short dashes on the water beneath
    the monogram, seen as a surface receding to the horizon, with short,
    thin ticks packed close under it opening into longer, thicker dashes
    set further apart toward the viewer. A dash at the foot of `card` runs
    `recede` times as long as one at the horizon, and the rows there stand
    `open` times as far apart, each mark keeping as much of that recession
    as its cut's depth holds and the section cards all of it. The dashes
    fall inside a path that widens from `narrow` of the monogram's width
    either side at the horizon to `reach` at the foot of `card`, brightest
    down the middle and fading toward the viewer, with pale glints among the
    upper rows. Every length is in the pixels `card` shows the monogram at,
    and each mark draws them at its own size on whole pixels.
    """

    card: Cut = Cut(depth=144, shown=150)
    """
    How much of the water the section cards keep, every row of it, at the
    size each length here is measured at, its depth where the recession
    ends.
    """

    first: PositiveFloat = 3
    """
    How far apart the first two rows stand.
    """

    long: PositiveFloat = 6
    """
    How long a dash at the horizon runs on average.
    """

    narrow: PositiveFloat = 0.22
    """
    How far the path reaches either side of the monogram's middle at the
    horizon, in its widths.
    """

    open: PositiveFloat = 5
    """
    How many times further apart the rows stand at the foot of `card` than
    under the horizon.
    """

    reach: PositiveFloat = 1.1
    """
    How far the path reaches either side of the monogram's middle at the
    foot of `card`, in its widths.
    """

    recede: PositiveFloat = 6
    """
    How many times longer a dash runs at the foot of `card` than under the
    horizon.
    """

    seed: int = 128
    """
    The seed every draw falls from.
    """

    thicken: PositiveFloat = 0.4
    """
    How much of its growth in length a dash's thickness takes.
    """

    def laid(
        self,
        *,
        below   : float,
        cut     : Cut,
        horizon : float,
        mark    : Shape
    ) -> dict[str, dict[float, Shape]]:
        """
        Lays the dashes of every row `cut` keeps beneath `mark`, standing
        on the horizon at `horizon` whose line reaches down to `below`, the
        first row a pixel clear of the line.

        Returns:
            The streaks under `r` and the glints under `g`, each opacity's
            dashes joined into one shape, the brightest first.
        """
        px   = cut.pixel(mark)
        size = cut.shown / self.card.shown
        draw = partial(next, lcg(self.seed))
        held = {kind: defaultdict[float, Shape](Shape) for kind in ("r", "g")}

        def on(value: float) -> float:
            """
            Rounds `value` to the nearest whole pixel of the mark.
            """
            return round(value / px) * px

        def dash(
            *,
            across : float,
            kind   : str,
            lit    : float,
            off    : float,
            thick  : int,
            top    : float
        ):
            """
            Joins a dash `across` pixels long, centered `off` pixels from
            the monogram's middle, into the shapes of its `kind` at its
            opacity `lit`, `thick` pixels tall from `top`, with its ends on
            whole pixels.
            """
            held[kind][round(lit, 2)] |= Shape.band(
                bottom = top + thick * px,
                left   = on(mark.middle + (off - across / 2) * px),
                right  = on(mark.middle + (off + across / 2) * px),
                top    = top
            )

        top = (ceil(below / px) + 1) * px
        while True:
            fall  = (top - horizon) / px
            t     = fall / size / self.card.depth
            grow  = self.recede**t
            thick = max(cut.least, round(size * (1 + self.thicken * (grow - 1))))
            if fall + thick > cut.depth:
                break
            reach = (self.narrow + (self.reach - self.narrow) * t) * cut.shown
            for _ in range(1 + int(draw() * (4 - 2.5 * t))):
                off = (draw() - 0.5) * 2 * reach
                dash(
                    across = max(self.long * size * grow * (0.5 + draw()), 3 * thick),
                    kind   = "r",
                    lit    = (0.85 - 0.5 * t) * exp(-1.4 * (off / reach) ** 2),
                    off    = off,
                    thick  = thick,
                    top    = top
                )
            if t < 0.45 and draw() < 0.6:
                off = (draw() - 0.5) * 0.8 * reach
                dash(
                    across = max(
                        self.long * size * grow * (0.4 + 0.4 * draw()),
                        2 * thick
                    ),
                    kind  = "g",
                    lit   = 0.95 - 1.2 * t,
                    off   = off,
                    thick = thick,
                    top   = top
                )
            top += max(thick + 1, round(self.first * size * self.open**t)) * px
        return {kind: dict(sorted(held[kind].items(), reverse=True)) for kind in held}


class Tile(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A mark set on its own, the logo, the touch icon, or the favicon, the
    standalone t+m symbol alone with its ink centered in it across and down.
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

    gradient: Gradient | None = None
    """
    The linear gradient written into `<defs>` where the mark paints its
    symbol with a gradient instead of a flat fill.
    """

    @property
    def drawing(self) -> Drawing:
        """
        Lays the mark out, the standalone t+m symbol `mark` wide with its
        ink centered in the mark.
        """
        symbol = Monogram.symbol()
        return Drawing(
            across   = self.across,
            back     = self.back,
            down     = self.down,
            gradient = self.gradient,
            inked    = [
                (
                    "m",
                    symbol.placed(
                        foot = (self.down + self.mark / symbol.ratio) / 2,
                        left = (self.across - self.mark) / 2,
                        wide = self.mark
                    ),
                    None
                )
            ]
        )


class Water(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The water the monogram stands on, declared once for the title and for
    the section cards, meaning how far the monogram's foot dips below the
    horizon where a cut leaves `footed` unset, the horizon drawn as a fine
    line, and the dashes its light breaks into beneath it.
    """

    reach: PositiveFloat = 0.2
    """
    How far the horizon runs past either side of the monogram, in its
    widths, where it thins to a point.
    """

    shimmer: Shimmer = Shimmer()
    """
    The dashes the light breaks into beneath the horizon.
    """

    sunk: PositiveFloat = 0.035
    """
    How far the monogram's foot dips below the horizon where a cut leaves
    `footed` unset, in its heights.
    """

    weight: PositiveFloat = 0.035
    """
    How thick the horizon is drawn, in the monogram's heights.
    """

    def lit(self, *, cut: Cut, mark: Shape) -> Lit:
        """
        Lays the water beneath `mark` as much of it as `cut` keeps, the
        horizon running `reach` past either side of the monogram and
        thinning to a point, where the monogram's foot dips below it, or
        with its top along that foot where `cut` is footed.
        """
        thick = max(self.weight * mark.tall, cut.least * cut.pixel(mark))
        foot  = mark.bounds[3]
        y     = foot + thick / 2 if cut.footed else foot - self.sunk * mark.tall
        return Lit(
            line = Shape.lens(
                left   = mark.bounds[0] - self.reach * mark.wide,
                right  = mark.bounds[2] + self.reach * mark.wide,
                weight = thick,
                y      = y
            ),
            mark   = mark,
            dashes = self.shimmer.laid(
                below   = y + thick / 2,
                cut     = cut,
                horizon = y,
                mark    = mark
            )
        )


class Masthead(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The title's layout, the name set with the monogram as its m, its horizon
    running along the foot of the letters above the water.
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

    def drawing(self, water: Water | None) -> Drawing:
        """
        Lays the title out round the name `Wordmark` sets, its monogram's
        two halves drawn where they stand above `water`, or alone where no
        water is given, and each letter moved into place by one translation.
        """
        word = Wordmark.set()
        left, top, right, bottom = word.inked.bounds
        x   = self.margin - left
        y   = self.margin - top
        lit = water.lit(cut=self.cut, mark=word.mark.moved(1, x, y)) if water else None
        return Drawing(
            across = right - left + 2 * self.margin,
            down   = (lit.bounds[3] if lit else bottom + y) + self.margin,
            inked  = [
                ("m", word.before.moved(1, x, y), None),
                *(("w", letter, (moved + x, y)) for letter, moved in word.letters),
                ("m", word.after.moved(1, x, y), None)
            ],
            lit = lit
        )


class Start(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The panes of the README's Where to Start, each a word set in Young Serif
    and centered across a filled pane, standing on a waterline drawn at the
    same height in every pane above the dashes its light breaks into, so the
    panes set side by side read as one stretch of water.
    """

    across: PositiveFloat = 260
    """
    How wide each pane stands, in the file's units, one to a pixel where
    the README shows it.
    """

    corner: PositiveFloat = 10
    """
    How far each corner of a pane is rounded.
    """

    cut: Cut = Cut(depth=36, shown=120)
    """
    How much of the water each pane keeps, the dashes spreading as they
    would beneath a monogram `shown` pixels across.
    """

    down: PositiveFloat = 116
    """
    How tall each pane stands.
    """

    rise: PositiveFloat = 5
    """
    How far above the waterline each word's baseline stands.
    """

    size: PositiveFloat = 34
    """
    The type size each word is set at.
    """

    waterline: PositiveFloat = 70
    """
    How far down each pane the waterline runs.
    """

    weight: PositiveFloat = 2
    """
    How thick the waterline is drawn at its middle, thinning to a point at
    either edge of the pane.
    """

    def drawing(self, path: str, water: Water) -> Drawing:
        """
        Lays out the pane filed under `path`, its word the file's name
        capitalized and centered across the pane on its baseline `rise`
        above the waterline, and beneath the waterline the dashes `water`
        lays, centered under the pane's middle.
        """
        word   = reduce(or_, outlined(self.size, PurePath(path).stem.capitalize()))
        middle = self.across / 2
        spread = Shape.band(
            bottom = self.waterline,
            left   = middle - self.cut.shown / 2,
            right  = middle + self.cut.shown / 2,
            top    = self.waterline - self.size
        )
        return Drawing(
            across = self.across,
            back   = True,
            corner = self.corner,
            down   = self.down,
            inked  = [
                (
                    "w",
                    word.moved(
                        1,
                        middle - word.middle,
                        self.waterline - self.rise
                    ),
                    None
                )
            ],
            lit = Lit(
                dashes = water.shimmer.laid(
                    below   = self.waterline + self.weight / 2,
                    cut     = self.cut,
                    horizon = self.waterline,
                    mark    = spread
                ),
                line = Shape.lens(
                    left   = 0,
                    right  = self.across,
                    weight = self.weight,
                    y      = self.waterline
                ),
                mark = spread
            )
        )


class Marks(BaseModel, extra="forbid", frozen=True):
    """
    Everything a mark is drawn from, meaning the palette whose colors each
    mark's classes take, the water the title and the section cards stand
    the monogram on, each tile, and the title, which `docs:render` writes as
    each file.
    """

    title: ClassVar[str] = "docs/assets/identity/title.svg"
    """
    The path the palette files the title under, which `file` lays out on
    the masthead.
    """

    masthead: Masthead = Masthead(
        cut = Cut(
            depth  = 18,
            footed = True,
            least  = 2,
            shown  = 117.2
        ),
        margin = 24
    )
    palette : Palette               = Field(default_factory=Palette.shipped)
    start   : Start                 = Start()
    tiles   : frozendict[str, Tile] = frozendict(
        {
            "docs/assets/identity/logo.svg"  : Tile(
                across   = 260,
                down     = 144,
                gradient = Gradient(
                    end   = (142, 122.2),
                    start = (46, 10.2),
                    stops = (("t", "0%"), ("s", "100%"))
                ),
                mark = 211.7
            ),
            "docs/assets/identity/touch.svg" : Tile(
                across = 180,
                back   = True,
                down   = 180,
                mark   = 146.6
            ),
            "docs/public/favicon.svg"        : Tile(across=32, down=32, mark=30)
        }
    )
    water: Water = Water()

    @cached_property
    def panes(self) -> list[str]:
        """
        Lists the path of each pane of Where to Start the palette files, in
        the order the README sets them.
        """
        return [
            path
            for path in self.palette.emblems
            if PurePath(path).parent == PurePath(self.palette.panes)
        ]

    @cached_property
    def risen(self) -> str:
        """
        Draws the standalone t+m symbol at the width the title sets its
        monogram at, on its horizon above every row of the water the section
        cards keep. The file's zero stands at the symbol's middle on the
        horizon, so a card scales the file by the monogram's width in
        `title.json` and stands that zero on its own horizon.
        """
        symbol = Monogram.symbol().placed(
            foot = 0,
            left = 0,
            wide = Wordmark.set().mark.wide
        )
        lit = self.water.lit(
            cut  = self.water.shimmer.card,
            mark = symbol.moved(
                1,
                -symbol.middle,
                self.water.sunk * symbol.tall - symbol.bounds[3]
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
        ).drawn(
            f".h,.m,.r{{fill:{self.palette.colors['toronto']}}}"
            f".g{{fill:{self.palette.colors['toronto-pale']}}}"
        )

    @cached_property
    def stamped(self) -> str:
        """
        Draws the title as the team's disk stamps it, the name with the
        monogram alone as its m and no water beneath it.
        """
        return self.masthead.drawing(None).drawn(self.palette.sheet(self.title))

    def file(self, path: str) -> str:
        """
        Draws the mark the palette files under `path`, the title laid out on
        the masthead, a pane of Where to Start on its word, and every other
        mark on its tile, opening on the sheet its emblem colors it with. A
        path naming none of them raises `KeyError`.
        """
        if path == self.title:
            drawing = self.masthead.drawing(self.water)
        elif path in self.panes:
            drawing = self.start.drawing(path, self.water)
        else:
            drawing = self.tiles[path].drawing
        return drawing.drawn(self.palette.sheet(path))
