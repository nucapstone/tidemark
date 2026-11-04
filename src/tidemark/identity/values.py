"""
Holds `Values`, every design value the site reads beside the palette's
colors, which `Values.shipped()` declares: the type sizes, the spacing
steps, the radii, the stroke weights, the surfaces, the glide and every
duration and pause, the parameters of the shape language, and the measures
of the pennant a citation flies its number on. `docs:render` writes them
out for the site as custom properties, as a manifest the site imports, and
as the theme Tailwind builds its utilities from, so each value is declared
once. Beside them, `Faces` names the `Face` each kind of text takes, each
shipped under `fonts/` beside its SIL Open Font License.
"""

from collections.abc     import Mapping
from fontTools.ttLib     import TTFont
from functools           import cached_property
from importlib.resources import files
from math                import ceil
from pathlib             import Path
from pydantic            import (
    AfterValidator, BaseModel, Field, HttpUrl, NonNegativeFloat, NonNegativeInt, PositiveFloat,
    PositiveInt, computed_field, model_validator
)
from typing import Annotated, ClassVar, Literal, NamedTuple, Self

from tidemark.identity.schemas import Palette, Percent

type Ascending[T] = Annotated[list[T], Field(min_length=1), AfterValidator(ascending)]
type Scale        = Ascending[PositiveInt | PositiveFloat]
type Spacing      = Ascending[NonNegativeInt | NonNegativeFloat]


class Durations(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How long each kind of motion on the site runs, in milliseconds, which a
    reader who prefers reduced motion takes as one millisecond each.
    """

    arrive: PositiveInt = 380
    """
    How long each field a visual's stamp opens on takes to fade and rise
    into place.
    """

    compute: PositiveInt = 720
    """
    How long each step a run of the analysis graph reaches computes, while
    a ring runs once round its box.
    """

    enter: PositiveInt = 300
    """
    How long a widget's new layer fades in over where it trades one layer
    for another.
    """

    fade: PositiveInt = 200
    """
    How long a panel, a step of the analysis graph, a card's edge, a mark or
    a tile the splash strip's key dims, or the wash on the source a reader
    jumps to in a page's list of sources and the fill on its arrow back to
    the citation followed take to fade.
    """

    fill: PositiveInt = 700
    """
    How long water takes to rise through a key panel, uncovering the words
    beneath it.
    """

    hover: PositiveInt = 150
    """
    How long a citation mark, a gauge's seat, or a pager's dot takes to take
    its color under the pointer, as the number of the entry a reader jumps to
    takes its fill.
    """

    lag: PositiveInt = 60
    """
    How much later a widget's new layer starts to fade in than its old one
    starts to fade out, so the old words clear before the new ones settle.
    """

    lead: PositiveInt = 220
    """
    How long the benchmark disk on a visual's stamp turns before the first
    field the stamp opens on starts to arrive.
    """

    miss: PositiveInt = 1300
    """
    How long the miss on the orbit a missing address shows takes to draw in
    on its mark.
    """

    move: PositiveInt = 180
    """
    How long a card, a gauge, or a key's name takes to move or grow into
    place.
    """

    pulse: PositiveInt = 1100
    """
    How long a reading's ring on the orbit a missing address shows takes to
    spread from its station.
    """

    rise: PositiveInt = 450
    """
    How long water takes to rise from a link's underline to the top of its
    words, or of a button, under the pointer or the focus, and to drain away
    once the reader leaves it.
    """

    settle: PositiveInt = 480
    """
    How long a value a widget shows, such as a meter's fill and the ratio it
    reads, takes to glide to its new place.
    """

    shake: PositiveInt = 320
    """
    How long a name the analysis graph does not declare shakes on its
    command line.
    """

    stagger: PositiveInt = 120
    """
    How much later each field a visual's stamp opens on starts to arrive
    than the one before it, and each specimen a sandbox drawer holds than
    the one beside it.
    """

    travel: PositiveInt = 900
    """
    How long the dashes along a lit path of the analysis graph take to
    travel the path once, over and over.
    """

    turn: PositiveInt = 620
    """
    How long the benchmark disk on a visual's stamp takes to turn over, and
    a drawer of the sandbox takes to draw out or slide shut.
    """

    type: PositiveInt = 28
    """
    How long the analysis graph's command line takes to type each letter of
    a step's name.
    """

    zoom: PositiveInt = 680
    """
    How long the ring map takes to zoom in on a picked gauge and back out to
    the whole network, and a coin of the front page's team takes to come
    out from behind the badge, to turn over, or to set a mark at its middle.
    """


class Face(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One face the site sets, as a page names it and as the site loads it from
    its Fontsource package.
    """

    entries: list[str]
    """
    Each stylesheet of the package the site imports, one per axis and style
    it sets, named as the package names the file.
    """

    fallback: Literal["mono", "serif"]
    """
    The stack of the reader's own faces the site sets while the face loads,
    named as `faces.ts` names it.
    """

    family: str
    """
    The family a page names the face by.
    """

    font: str
    """
    The file the package ships the face as, under `fonts/` in a directory
    of the family's own beside its license, which the site's preview cards
    set their words in and the title traces its letters from.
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
    What the face sets on the site.
    """

    specimen: HttpUrl
    """
    The page that shows the face whole.
    """

    @property
    def cap(self) -> float:
        """
        Measures how tall the face's capitals stand above the baseline, as a
        share of its em, the cap height the face declares.
        """
        outlines = self.outlines
        return outlines["OS/2"].sCapHeight / outlines["head"].unitsPerEm

    @property
    def figure(self) -> float:
        """
        Measures how far each figure advances, as a share of the face's em,
        the advance of its zero, which every tabular figure shares.
        """
        return self.advance("0")

    @property
    def file(self) -> Path:
        """
        Finds the file `font` names under the package's `fonts/`.
        """
        return files("tidemark.identity") / "fonts" / self.font

    @cached_property
    def outlines(self) -> TTFont:
        """
        Opens `file` as fontTools reads a face, its metrics and its glyphs.
        """
        return TTFont(self.file)

    @property
    def variable(self) -> bool:
        """
        Tells whether the package serves the face as a variable font, as
        each package under `@fontsource-variable` does.
        """
        return self.package.startswith("@fontsource-variable/")

    def advance(self, character: str) -> float:
        """
        Measures how far `character` advances, as a share of the face's em.
        """
        outlines = self.outlines
        glyph    = outlines.getBestCmap()[ord(character)]
        return outlines["hmtx"][glyph][0] / outlines["head"].unitsPerEm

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


class Fit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A type size words stand at where the box they sit in leaves them room,
    shrinking with the box's width below that, so they stay on one line.
    """

    share: PositiveFloat
    """
    The hundredths of the box's width the words shrink to.
    """

    size: PositiveInt | PositiveFloat
    """
    The declared type size in pixels the words stand at.
    """

    @property
    def written(self) -> str:
        """
        Writes the size as a stylesheet reads it, the declared type size's
        custom property capped at the share of the box's width.
        """
        return f"min(var(--tm-text-{escaped(f'{self.size:g}')}), {self.share:g}cqi)"


class Pauses(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How long the site waits before it acts, in milliseconds, which a reader
    who prefers reduced motion keeps whole, since a wait moves nothing.
    """

    aim: PositiveInt = 450
    """
    How long the pointer rests on a rung of First Soundings it crosses on
    its way to the window beside the staff before the rung raises the
    water, so a sweep across the rungs toward the window leaves the lit
    one lit.
    """

    beat: PositiveInt = 150
    """
    How long each leg of a long move on the front page's team, a coin's
    turn, or a mark's glide waits after the leg holding it sets off, so the
    part eases out rather than leaping at the glide's first speed.
    """

    deal: PositiveInt = 70
    """
    How long each coin of a trio on the front page's team waits after the
    one before it, as the trio comes out from behind the badge nearest coin
    first or goes back behind it farthest coin first.
    """

    fold: PositiveInt = 700
    """
    How long the front page's team waits once the pointer leaves it before
    it folds back to the badge alone.
    """

    glossary: PositiveInt = 250
    """
    How long a glossary card stays up once the reader leaves it, so a
    pointer crossing the gap onto the card keeps it open.
    """

    grace: PositiveInt = 240
    """
    How long a visual's stamp stays open once the pointer leaves it, so a
    pointer slipping off its edge and back keeps it open.
    """

    hold: PositiveInt = 200
    """
    How long the pointer rests on a party's coin on the front page's team
    before the coin is held, on a mark of a turned coin before the mark
    glides to the coin's middle, or on a visual's stamp before it opens, so
    a pointer crossing any of them turns, moves, and opens nothing.
    """

    key: PositiveInt = 150
    """
    How long the pointer rests on a key's row before its panel opens, so a
    pointer crossing the key opens nothing.
    """

    land: PositiveInt = 460
    """
    How long a coin held on the front page's team takes to turn over before
    the marks on its back answer the pointer, so a coin turning under a
    resting pointer lights none of them on the way.
    """

    link: PositiveInt = 200
    """
    How long the pointer rests on a link or a button before water rises
    through it, so a pointer crossing a line of links fills none of them.
    """

    reach: PositiveInt = 160
    """
    How long a place, a step, or a column a reader points at in one of the
    data pages' widgets, or a party or a mark on the front page's team,
    stays shown once the pointer leaves it, so a pointer crossing the gap
    onto the next never flips the widget back.
    """

    run: PositiveInt = 1800
    """
    How long a run of the analysis graph holds its last step before the
    graph comes back to rest.
    """

    side: PositiveInt = 90
    """
    How long the pointer rests on a side of the front page's team badge, or
    on a name the badge carries, before that side's trio comes out, so a
    pointer crossing the badge opens nothing.
    """

    station: PositiveInt = 200
    """
    How long a gauge's card stays up once the reader leaves it.
    """

    step: PositiveInt = 200
    """
    How long a step's card on the analysis graph stays up once the reader
    leaves it.
    """

    swap: PositiveInt = 190
    """
    How long a trio coming out on the front page's team waits for the other
    trio to go back behind the badge.
    """

    tile: PositiveInt = 90
    """
    How long an entry of a key set out in tiles stays lit once the pointer
    leaves it, so a pointer crossing the gap onto the next tile never
    lights the whole drawing between them.
    """


class Scaled(NamedTuple):
    """
    The name the custom properties of the scale a field holds open on,
    beside the unit each of its steps takes.
    """

    name : str
    unit : str


class Shapes(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The parameters of the shape language every drawing and widget shares,
    meaning the dashes its lines break into, how much a reached gauge grows,
    how much a half swath covers, the size a key draws each mark at, and how
    strongly each tinted band takes its color.
    """

    dashes: frozendict[str, str] = frozendict(
        bench   = "2 3",
        datum   = "8 5",
        dotted  = "1.5 3.5",
        gap     = "2 2.5",
        track   = "2 7",
        unknown = "5 4"
    )
    """
    Each dash pattern a line breaks into, as the dash and the gap it
    repeats, under the mark it was drawn for.
    """

    grown: PositiveFloat = 1.32
    """
    How much a gauge grows about its own center as a reader reaches it,
    which the gauge map's pins and the network cycle's held gauge take
    alike.
    """

    half: float = Field(default=0.2, gt=0, lt=1)
    """
    How much of what lies beneath it a half swath covers, so one to four
    laid over one another cover 20, 36, 49, and 59% of the water.
    """

    mark: PositiveInt = 18
    """
    The size in pixels a key of marks draws each mark at, the square each
    mark's glyph is drawn in, which the room a card on the ring map leaves
    the key reads as well.
    """

    tints: frozendict[str, Percent] = frozendict(
        band  = 24,
        card  = 16,
        cloth = 30,
        land  = 38,
        track = 28
    )
    """
    How much of its color a tinted band lays over the ground beneath it,
    under the shape it tints, meaning a survey's band, a card's band, the
    cloth of the pennant a run of citations flies on, the land beneath the
    shore, and a switch's track once it stands on.
    """

    weights: frozendict[str, PositiveInt | PositiveFloat] = frozendict(
        {
            "rail"     : 1,
            "ring"     : 1.5,
            "tick"     : 0.75,
            "tick-top" : 1,
            "trace"    : 2.5
        }
    )
    """
    The stroke weight in pixels each mark a drawing draws takes, under the
    mark's name, meaning the rail an axis stands on, the ring a marker
    draws, the short and the long tick of the ladder, and the trace a line
    draws.
    """


class Surfaces(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The edges and the shadows a surface on the site is drawn with.
    """

    hairline: str = "var(--tm-stroke-1) solid var(--tm-rule)"
    """
    The edge a frame draws.
    """

    lift: str = "0 18px 38px -22px rgb(0 0 0 / 0.55)"
    """
    The shadow a surface raised over the page casts, a card, a menu, or the
    command line.
    """

    rise: str = "0 10px 22px -16px rgb(0 0 0 / 0.5)"
    """
    The shadow a tile casts while it lifts under the pointer.
    """

    well: str = (
        "inset 0 2px 5px -3px rgb(0 0 0 / 0.5), inset 0 var(--tm-stroke-1) 0 0 "
        "var(--tm-rule)"
    )
    """
    The shadow a card's foot sinks into.
    """

    @property
    def shadows(self) -> dict[str, str]:
        """
        Gathers each surface drawn as a shadow, under its name.
        """
        return self.model_dump(exclude={"hairline"})


class Faces(BaseModel, extra="forbid", frozen=True):
    """
    The face the site sets each kind of text in, meaning the numerals a
    page's code carries, the words of a page, and its titles, each a face
    the package ships under `fonts/`.
    """

    numerals: Face = Face(
        entries   = ["wght.css"],
        fallback  = "mono",
        family    = "JetBrains Mono",
        font      = "jetbrainsmono/JetBrainsMono-Regular.ttf",
        package   = "@fontsource-variable/jetbrains-mono",
        preloaded = False,
        sets      = "Code",
        specimen  = "https://www.jetbrains.com/lp/mono/"
    )

    text: Face = Face(
        entries   = ["opsz.css", "opsz-italic.css"],
        fallback  = "serif",
        family    = "Literata",
        font      = "literata/Literata-Regular.ttf",
        package   = "@fontsource-variable/literata",
        preloaded = True,
        sets      = "Body text",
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

    @computed_field
    @property
    def order(self) -> list[Literal["numerals", "text", "title"]]:
        """
        Lists each kind of face in the order a page sets the faces out,
        from the titles down to the numerals. The dump carries it as a list,
        which keeps this order where the file sorts a dictionary's keys.
        """
        return ["title", "text", "numerals"]


class Pennant(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The measures of the pennant the numbers of a run of citations, the
    number of each entry in the list of sources, and each source beneath a
    drawing fly on, a staff of the citation's hue standing beside the words
    and a cloth at its head holding each number on a panel of its own, every
    panel cut to a swallowtail. Each measure is a whole number of pixels,
    one size wherever a pennant stands, so the pennant's outline lands on
    whole pixels once its corner does, while a panel in a sentence takes
    the width of its own figures, which the face sets by a part of a pixel
    at `size`.
    """

    caption: PositiveInt = 23
    """
    How tall the pennant each source beneath a drawing flies stands, its
    number and its name set on its cloth, which its staff spans.
    """

    cut: PositiveInt = 5
    """
    How deep the swallowtail is cut into the fly of each panel.
    """

    figures: PositiveInt = 2
    """
    How many figures wide the number on each entry's pennant in the list of
    sources stands, so a number of one figure and one of two share one width.
    """

    gap: PositiveInt = 3
    """
    The room between the pennant and the word or the mark on either side of
    it.
    """

    height: PositiveInt = 16
    """
    How tall the staff of a run in a sentence stands, from its foot on the
    words' baseline to its head at the cloth's top.
    """

    hoist: PositiveInt = 13
    """
    How tall the cloth hangs from the staff's head, its number set in its
    middle by the face's cap height.
    """

    pad: PositiveInt = 5
    """
    The room on either side of a number on its panel.
    """

    size: PositiveInt = 8
    """
    The size a number on a pennant is set at.
    """

    staff: PositiveInt = 2
    """
    How wide the staff stands.
    """

    @property
    def advance(self) -> float:
        """
        Measures how far each figure advances at `size`, in pixels.
        """
        return self.face.figure * self.size

    @property
    def cap(self) -> float:
        """
        Measures how tall the face's capitals stand at `size`, in pixels,
        the height its figures rise to from the baseline.
        """
        return self.face.cap * self.size

    @cached_property
    def face(self) -> Face:
        """
        Names the face the numbers are set in, read once for the pennant.
        """
        return Faces().numerals

    @property
    def hang(self) -> float:
        """
        Measures how far the cloth of an entry's pennant in the list of
        sources hangs below the entry's baseline, in pixels, where its
        number stands on that baseline, half what the cloth's hoist leaves
        beyond the `cap` of its figures.
        """
        return (self.hoist - self.cap) / 2

    @property
    def lengths(self) -> dict[str, float]:
        """
        Gathers every length the pennant is drawn at, in pixels, under its
        name, beside the panel and the room of an entry's pennant.
        """
        return self.model_dump(exclude={"figures"}) | {
            "panel" : self.panel,
            "room"  : self.room
        }

    @property
    def panel(self) -> float:
        """
        Measures how wide the panel of an entry's pennant in the list of
        sources stands, `figures` of the face's figures at `size` between
        its pads, then its swallowtail, rounded up to a whole pixel so every
        entry's words start on one.
        """
        return ceil(2 * self.pad + self.figures * self.advance + self.cut)

    @property
    def room(self) -> float:
        """
        Measures the room an entry's pennant in the list of sources takes
        ahead of the entry's words, from its staff through its panel to the
        gap after it.
        """
        return self.staff + self.panel + self.gap

    @property
    def written(self) -> dict[str, str]:
        """
        Writes each measure as a stylesheet reads it under its name,
        every length in pixels beside the panel and the room of an entry's
        pennant, then how far below the top of a panel the cap line of
        its number sits, at the cloth's height and at a caption's, which a
        stylesheet works out from the face's own cap height in the number's
        place, and the width a source's number and name beneath a drawing
        take, their own rounded up to a whole pixel, beside the swallowtail
        each panel is cut to and the outline of each panel after the first
        in a run, its hoist pointed to sit in the notch of the panel before
        it.
        """
        cut = f"{self.cut}px"
        fly = f"100% 0, calc(100% - {cut}) 50%, 100% 100%"
        return {name: f"{value:g}px" for name, value in self.lengths.items()} | {
            "caption-inset" : f"calc(({self.caption}px - 1cap) / 2)",
            "inset"         : f"calc(({self.hoist}px - 1cap) / 2)",
            "pieced"        : f"polygon({cut} 0, {fly}, {cut} 100%, 0 50%)",
            "swallowtail"   : f"polygon(0 0, {fly}, 0 100%)",
            "whole"         : "calc-size(max-content, round(up, size, 1px))"
        }

    @model_validator(mode="after")
    def flies_above_baseline(self) -> Self:
        """
        Raises where the cloth of a run in a sentence would hang to the
        words' baseline or below it, since the staff stands from that
        baseline to the cloth's top.
        """
        if self.hoist >= self.height:
            raise ValueError(
                f"a {self.hoist} px cloth outgrows a {self.height} px staff"
            )
        return self

    @model_validator(mode="after")
    def hangs_below_baseline(self) -> Self:
        """
        Raises where the cloth of an entry's pennant in the list of sources
        would stand no taller than the cap height of its figures, which
        would leave its foot on or above the entry's baseline, so the staff
        spanning the cloth would stop short of that baseline.
        """
        if self.hang <= 0:
            raise ValueError(
                f"a {self.hoist} px cloth stands no taller than the "
                f"{self.cap:g} px cap of its figures"
            )
        return self


class Values(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every design value the site reads beside the palette's colors, each
    scale's steps named for the values they hold.
    """

    containers: Scale
    """
    The widths in pixels at which a widget lays itself out anew, read by a
    container query as the width of the box the widget sits in.
    """

    leadings: Annotated[Scale, Scaled("leading", "")]
    """
    The line heights words are set at, as multiples of their size.
    """

    radii: Annotated[Scale, Scaled("radius", "px")]
    """
    The radii in pixels a corner is rounded to.
    """

    sizes: Annotated[Scale, Scaled("text", "px")]
    """
    The type sizes in pixels words are set at.
    """

    spaces: Annotated[Spacing, Scaled("space", "px")]
    """
    The spacing steps in pixels that set a gap, a padding, a margin, an
    offset, or a box's size, the first of them none at all.
    """

    strokes: Annotated[Scale, Scaled("stroke", "px")]
    """
    The stroke weights in pixels a line is drawn at, whether a mark's
    stroke, a border, an outline, or a ring.
    """

    durations: Durations = Field(default_factory=Durations)
    """
    How long each kind of motion runs.
    """

    fits: frozendict[str, Fit] = frozendict(sample=Fit(share=4.6, size=27))
    """
    Each type size that shrinks with the box it sits in, under the words it
    sets, meaning the sample the identity page sets in each face, which
    shrinks below the card's width at which the widest face sets it on one
    line.
    """

    formula: PositiveFloat = 1.21
    """
    How large KaTeX sets a formula beside the words around it, as a multiple
    of their size, which a length's letter set among words takes so it
    matches the same letter inside a formula.
    """

    glide: tuple[float, float, float, float] = (0.32, 0.72, 0, 1)
    """
    The site's glide, the four points of the cubic Bézier every transition
    and every value a widget eases between follows.
    """

    palette: Palette = Field(default_factory=Palette.shipped, exclude=True)
    """
    The palette whose colors and roles the site's custom properties and
    Tailwind's color utilities read.
    """

    pauses: Pauses = Field(default_factory=Pauses)
    """
    How long the site waits before it acts.
    """

    pennant: Pennant = Field(default_factory=Pennant)
    """
    The measures of the pennant a run of citations, each entry in the list
    of sources, and each source beneath a drawing fly their numbers on.
    """

    shapes: Shapes = Field(default_factory=Shapes)
    """
    The parameters of the shape language.
    """

    sine: tuple[float, float, float, float] = (0.37, 0, 0.63, 1)
    """
    The half cosine a calm reveal eases along, as the four points of the
    cubic Bézier closest to the `easeSinInOut` curve `d3-ease` draws with,
    which a visual's stamp and the sandbox's drawers follow.
    """

    surfaces: Surfaces = Field(default_factory=Surfaces)
    """
    The edges and the shadows a surface is drawn with.
    """

    themed: ClassVar[dict[str, str]] = {
        "border-width"   : "stroke",
        "leading"        : "leading",
        "outline-offset" : "space",
        "outline-width"  : "stroke",
        "radius"         : "radius",
        "ring-width"     : "stroke",
        "spacing"        : "space",
        "stroke-width"   : "stroke",
        "text"           : "text"
    }
    """
    The scale each of Tailwind's theme namespaces reads its steps from.
    """

    @property
    def eased(self) -> dict[str, str]:
        """
        Writes the glide and the sine as the timing function a stylesheet
        reads, under each curve's name.
        """
        return {
            name: f"cubic-bezier({', '.join(f'{point:g}' for point in curve)})"
            for name, curve in (("glide", self.glide), ("sine", self.sine))
        }

    @property
    def scales(self) -> dict[str, tuple[str, list[float]]]:
        """
        Gathers each scale's unit and steps under the name its custom
        properties open on, as the field holding the scale declares it.
        """
        return {
            scaled.name: (scaled.unit, getattr(self, field))
            for field, info in type(self).model_fields.items()
            for scaled in info.metadata
            if isinstance(scaled, Scaled)
        }

    @property
    def stylesheet(self) -> str:
        """
        Writes the stylesheet declaring every custom property in
        `properties` on the root, then each duration as one millisecond
        for a reader who prefers reduced motion, so each transition a sheet
        times from them lands at once whatever selector sets it, while every
        pause holds.
        """
        declared = {f"--tm-{name}": value for name, value in self.properties.items()}
        reduced  = {f"--tm-time-{name}": "1ms" for name, _ in self.durations}
        return (
            ruled(declared, ":root")
            + "\n@media (prefers-reduced-motion: reduce) {\n"
            + ruled(reduced, ":root", depth=1)
            + "}\n"
        )

    @property
    def tailwind(self) -> str:
        """
        Writes the theme Tailwind builds its utilities from, which clears
        every default and maps each of Tailwind's theme variables onto the
        custom property holding its value, inline so a utility reads that
        property itself, the bare border, outline, and ring among them,
        which take the hairline's stroke, the bare transition, which runs
        for the fade's duration along the glide, and each mark's weight,
        under a name no color takes. A container query reads no custom
        property, so each container width is written as its value.
        """
        scales = self.scales
        timed  = dict(self.durations)
        mapped = (
            {f"color-{name}": name for name in self.palette.properties}
            | {f"dash-{name}": f"dash-{name}" for name in self.shapes.dashes}
            | dict.fromkeys(
                ["default-border-width", "default-outline-width", "default-ring-width"],
                "stroke-1"
            )
            | {"default-transition-duration": "time-fade"}
            | dict.fromkeys(
                ["default-transition-timing-function", "ease-glide"],
                "glide"
            )
            | {"ease-sine": "sine"}
            | {f"shadow-{name}": name for name in self.surfaces.shadows}
            | {
                f"stroke-width-mark-{mark}": f"stroke-{weight:g}"
                for mark, weight in self.shapes.weights.items()
            }
            | {f"text-fit-{name}": f"fit-{name}" for name in self.fits}
            | {f"tint-{name}": f"tint-{name}" for name in self.shapes.tints}
            | {f"transition-duration-{name}": f"time-{name}" for name in timed}
            | {
                f"{key}-{value:g}": f"{scale}-{value:g}"
                for key, scale in self.themed.items()
                for value in scales[scale][1]
            }
        )
        declared = (
            {"--*": "initial"}
            | {f"--{key}": f"var(--tm-{escaped(name)})" for key, name in mapped.items()}
            | {f"--container-{width:g}": f"{width:g}px" for width in self.containers}
        )
        return ruled(declared, "@theme inline")

    @model_validator(mode="after")
    def fits_declared_sizes(self) -> Self:
        """
        Raises where a type size that shrinks with its box stands at a size
        `sizes` does not declare, whose custom property it would read.
        """
        if loose := {fit.size for fit in self.fits.values()} - set(self.sizes):
            raise ValueError(f"no declared type size holds {sorted(loose)}")
        return self

    @computed_field
    @property
    def properties(self) -> dict[str, str]:
        """
        Writes the value of every custom property the site declares on its
        root, under its name after `--tm-`, meaning each palette color and
        role as `Palette.properties` writes it, each scale's steps, each
        surface, every parameter of the shape language, each type size that
        shrinks with its box, the size of a formula, the glide and the sine,
        each measure of the pennant a citation flies its number on, and
        each duration and pause. The dump carries it, so a committed drawing
        declares the values its rules read.
        """
        shapes = self.shapes
        return (
            self.palette.properties
            | {
                f"{scale}-{value:g}": f"{value:g}{unit}"
                for scale, (unit, steps) in self.scales.items()
                for value in steps
            }
            | dict(self.surfaces)
            | {f"dash-{name}": dash for name, dash in shapes.dashes.items()}
            | {f"fit-{name}": fit.written for name, fit in self.fits.items()}
            | {f"tint-{name}": f"{share}%" for name, share in shapes.tints.items()}
            | {
                "formula"  : f"{self.formula:g}em",
                "grown"    : f"{shapes.grown:g}",
                "half"     : f"{shapes.half:g}",
                "key-mark" : f"{shapes.mark}px"
            }
            | self.eased
            | {f"pennant-{name}": value for name, value in self.pennant.written.items()}
            | {f"time-{name}": f"{ms}ms" for name, ms in self.durations}
            | {f"pause-{name}": f"{ms}ms" for name, ms in self.pauses}
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares every design value the project sets beside its palette, the
        one place each is written down.
        """
        return cls(
            containers = [460],
            leadings   = [1, 1.05, 1.25, 1.4, 1.55],
            radii      = [1, 2, 3, 4, 5, 6, 8, 10, 12],
            sizes      = [11, 11.5, 12, 13, 14, 15, 16, 20, 21, 24, 27],
            spaces     = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 20, 24, 28],
            strokes    = [
                0.75, 0.9, 1, 1.15, 1.2, 1.25,
                1.3, 1.5, 1.6, 1.75, 2, 2.25,
                2.4, 2.5, 3, 3.25, 4, 9
            ]
        )

    @model_validator(mode="after")
    def weighs_declared_strokes(self) -> Self:
        """
        Raises where a mark's weight is a stroke `strokes` does not declare,
        whose custom property its utility would read.
        """
        if loose := set(self.shapes.weights.values()) - set(self.strokes):
            raise ValueError(f"no declared stroke holds {sorted(loose)}")
        return self


def ascending(steps: list[float]) -> list[float]:
    """
    Raises where `steps` fall out of ascending order or repeat a value,
    since two steps holding one value would take one name.
    """
    if steps != sorted(set(steps)):
        raise ValueError(f"the steps {steps} do not ascend once each")
    return steps


def escaped(name: str) -> str:
    """
    Writes `name` as a custom property's name holds it, each point escaped,
    since a scale's step is named for the value it holds, as in `1.75`.
    """
    return name.replace(".", r"\.")


def ruled(declared: Mapping[str, str], selector: str, depth: int = 0) -> str:
    """
    Writes a rule under `selector` declaring each property in `declared`
    beside its value, nested `depth` levels deep, each name's points
    escaped.
    """
    indent = "  " * depth
    lines  = "".join(
        f"{indent}  {escaped(name)}: {value};\n" for name, value in declared.items()
    )
    return f"{indent}{selector} {{\n{lines}{indent}}}\n"
