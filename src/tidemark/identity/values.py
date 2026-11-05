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
from functools           import cached_property, reduce
from importlib.resources import files
from math                import ceil
from operator            import or_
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

    property: str
    """
    The custom property the site sets the face through, the default
    theme's own for the words and the code, and the site's for its display
    face.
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
    how much a half swath covers, how much a coin lifts as it turns, the
    size a key draws each mark at, how small a window opens from, and how
    strongly each tinted band takes its color.
    """

    dashes: frozendict[str, str] = frozendict(
        bench     = "2 3",
        branch    = "3 4",
        datum     = "8 5",
        dotted    = "1.5 3.5",
        fetching  = "0.035 0.025",
        gap       = "2 2.5",
        gapped    = "4 4",
        guide     = "3 3",
        here      = "1 1",
        light     = "4 3",
        hollow    = "2.6 2.2",
        retired   = "3 2.5",
        ring      = "100",
        rule      = "1 2",
        track     = "2 7",
        travel    = "7 5",
        unfetched = "0.02 0.025",
        unknown   = "5 4",
        waterline = "3 5",
        whole     = "1"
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

    lifted: float = Field(default=1.05, gt=1)
    """
    How large a coin stands against its own size as it lifts to turn over,
    such as a teammate's coin on the front page.
    """

    mark: PositiveInt = 18
    """
    The size in pixels a key of marks draws each mark at, the square each
    mark's glyph is drawn in, which the room a card on the ring map leaves
    the key reads as well.
    """

    opened: float = Field(default=0.96, gt=0, lt=1)
    """
    How large a window stands against its own size as it starts to open,
    such as the second window of the install's terminal.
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

    frame: str = (
        "0 0 0 var(--tm-stroke-1) color-mix(in srgb, var(--tm-cashmere-text) "
        "var(--tm-share-50), transparent)"
    )
    """
    The ring Two Ways to Establish z draws around its switch's thumb and the
    water's grip, the sand's words half washed out.
    """

    grasp: str = "0 0 0 var(--tm-stroke-1\\.5) var(--tm-cashmere-text), var(--tm-lift)"
    """
    The ring and the lift the water's grip takes while a pointer or the
    focus rests on it.
    """

    groove: str = "inset 0 0 0 var(--tm-stroke-1) var(--tm-rule)"
    """
    The edge sunk into the track a switch between two ways slides along.
    """

    hairline: str = "var(--tm-stroke-1) solid var(--tm-rule)"
    """
    The edge a frame draws.
    """

    handle: str = "0 0 0 var(--tm-stroke-2) var(--tm-page)"
    """
    The ring of the page's ground that parts a grip's handle from what it
    stands over.
    """

    handled: str = (
        "0 0 0 var(--tm-stroke-2) var(--tm-page), "
        "0 0 0 var(--tm-stroke-3\\.5) var(--tm-link)"
    )
    """
    The ring of the page's ground and the ring in the link a grip's handle
    takes while the keyboard's focus stands on it.
    """

    highlighted: str = (
        "0 0 0 var(--tm-stroke-2) "
        "color-mix(in srgb, var(--tm-hue) var(--tm-share-17), transparent)"
    )
    """
    The wash the roles' marker lays just past the edges of words it lies
    behind, as a highlighter lays it, in the hue the widget hands it.
    """

    knob: str = (
        "0 0 0 var(--tm-stroke-1) var(--tm-rule), "
        "0 6px 16px -6px rgb(0 0 0 / 0.55)"
    )
    """
    The ring and the shadow the knob on the roles' seam casts.
    """

    knobbed: str = (
        "0 0 0 var(--tm-stroke-2) var(--tm-quiet), "
        "0 8px 18px -6px rgb(0 0 0 / 0.55)"
    )
    """
    The ring and the shadow the knob on the roles' seam casts while the
    pointer rests on the pages, a drag holds it, or the keyboard's focus
    stands on it.
    """

    knotted: str = (
        "0 0 0 var(--tm-stroke-2) var(--vp-c-bg), "
        "0 0 0 var(--tm-stroke-3\\.5) var(--vp-c-text-1)"
    )
    """
    The ring of the page's ground and the ring in the ink the knot on the
    palette's bar takes, which sets it apart from the rule it stands on.
    """

    lift: str = "0 18px 38px -22px rgb(0 0 0 / 0.55)"
    """
    The shadow a surface raised over the page casts, a card, a menu, or the
    command line.
    """

    looked: str = (
        "0 0 0 var(--tm-stroke-2) var(--tm-raised), "
        "0 0 0 var(--tm-stroke-3\\.5) var(--tm-apricot-shown)"
    )
    """
    The ring of the raised ground and the ring in Apricot a look on the
    calendar takes while its pass is lit.
    """

    marked: str = (
        "inset 0 0 0 var(--tm-flood) "
        "color-mix(in srgb, var(--tm-hue) var(--tm-share-14), transparent)"
    )
    """
    The faint wash the roles' marker lays across a surface, in the hue the
    widget hands it.
    """

    miniature: str = "0 6px 16px -12px rgb(0 0 0 / 0.5)"
    """
    The shadow a card drawn small casts on a page drawn small, such as the
    card on the roles' page.
    """

    pane: str = "0 0 0 var(--tm-stroke-1) var(--tm-rule), var(--tm-lift)"
    """
    The edge and the shadow a window drawn on the page casts, such as the
    install's terminal.
    """

    parted: str = "0 0 0 var(--tm-stroke-1) rgb(0 0 0 / 0.22)"
    """
    The faint ring that sets the roles' seam apart from both pages.
    """

    picked: str = (
        "0 var(--tm-space-2) var(--tm-space-8) calc(-1 * var(--tm-space-4)) "
        "color-mix(in srgb, var(--tm-ink) var(--tm-share-40), "
        "transparent), "
        "inset 0 0 0 var(--tm-stroke-1\\.5) var(--tm-hue)"
    )
    """
    The shadow and the ring an entry a reader picks casts, the ring drawn in
    the entry's own hue, such as the code the flag scale shows.
    """

    railed: str = (
        "inset var(--tm-stroke-2) 0 0 var(--tm-link), "
        "0 0 0 var(--tm-stroke-1) var(--tm-rule), var(--tm-lift)"
    )
    """
    The rule down a command line's left edge in the link, the ring around
    it, and the shadow it casts as a surface raised over the page.
    """

    refused: str = (
        "inset var(--tm-stroke-2) 0 0 var(--vp-c-danger-1), "
        "0 0 0 var(--tm-stroke-1) color-mix(in srgb, var(--vp-c-danger-1) "
        "var(--tm-share-45), var(--tm-rule)), var(--tm-lift)"
    )
    """
    The rule, the ring, and the shadow of a command line holding a name it
    refuses, the rule and the ring in the default theme's danger red.
    """

    rim: str = "inset 0 0 0 var(--tm-stroke-1\\.5) currentColor"
    """
    The edge each bar of an upright gauge draws inside itself in its own
    length's hue.
    """

    rise: str = "0 10px 22px -16px rgb(0 0 0 / 0.5)"
    """
    The shadow a tile casts while it lifts under the pointer.
    """

    ruled: str = (
        "0 0 0 var(--tm-stroke-1) var(--tm-hue), "
        "inset 0 0 0 var(--tm-stroke-1) var(--tm-hue)"
    )
    """
    The roles' marker laid along a rule at full strength, either side of
    it, in the hue the widget hands it.
    """

    seam: str = (
        "inset calc(-1 * var(--tm-stroke-1)) 0 0 "
        "color-mix(in srgb, var(--tm-rule) var(--tm-share-70), transparent)"
    )
    """
    The seam a band of a run's strip draws along its right edge against the
    band after it.
    """

    sighted: str = (
        "0 0 0 var(--tm-stroke-1\\.5) var(--vp-c-bg), "
        "0 0 0 var(--tm-stroke-3) var(--vp-c-text-1)"
    )
    """
    The ring of the page's ground and the ring in the ink a gauge in focus
    takes along the Station Catalog's row.
    """

    spotlight: str = "0 0 0 var(--tm-flood) rgb(0 0 0 / 0.34)"
    """
    The shadow a spotlight casts over everything around the part it holds.
    """

    stone: str = (
        "0 var(--tm-space-2) var(--tm-space-6) calc(-1 * var(--tm-space-2)) "
        "color-mix(in srgb, var(--tm-ink) var(--tm-share-35), transparent), "
        "inset 0 0 0 var(--tm-stroke-1) color-mix(in srgb, var(--tm-link) "
        "var(--tm-share-45), var(--tm-rule))"
    )
    """
    The shadow and the ring the step a fresh clone shows casts on its track,
    the ring drawn in the link half washed into the rule.
    """

    stuck: str = (
        "0 var(--tm-space-12) var(--tm-space-24) calc(-1 * var(--tm-space-20)) "
        "rgb(0 0 0 / 0.55), 0 var(--tm-stroke-1) 0 var(--tm-rule)"
    )
    """
    The shadow a bar casts once it has stuck beneath the site's own bars as
    the drawing beneath it scrolls past, over the rule along its foot, such
    as the fetch's lanes' bar of the key and the strip.
    """

    tagged: str = (
        "0 var(--tm-space-10) var(--tm-space-22) calc(-1 * var(--tm-space-16)) "
        "rgb(0 0 0 / 0.55)"
    )
    """
    The shadow the card naming a place or a distance on the ring map casts
    over the coast.
    """

    tread: str = "0 var(--tm-stroke-2) 0 0 var(--tm-hue-ink)"
    """
    The shadow the track a fresh clone sets its steps on sinks into.
    """

    trough: str = (
        "inset 0 var(--tm-space-1) var(--tm-space-2) "
        "color-mix(in srgb, var(--tm-ink) var(--tm-share-14), transparent)"
    )
    """
    The line a blank of the command line treads on while the keyboard's
    focus stands on it, drawn in the ink of the subcommand's hue.
    """

    turn: str = (
        "0 0 0 var(--tm-stroke-1) var(--tm-rule), 0 8px 18px -12px rgb(0 0 0 / 0.55)"
    )
    """
    The ring and the shadow a round button stepping through a run casts,
    such as the turns either side of the table promises' rule of steps.
    """

    turned: str = (
        "0 0 0 var(--tm-stroke-1\\.5) var(--tm-link), "
        "0 8px 18px -12px rgb(0 0 0 / 0.55)"
    )
    """
    The ring and the shadow a round button stepping through a run casts
    while the pointer rests on it, the ring drawn in the link.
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
        property  = "--vp-font-family-mono",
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
        property  = "--vp-font-family-base",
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
        property  = "--tm-font-display",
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

    breakpoints: Scale
    """
    The widths in rems at which the page around a widget lays itself out
    anew, VitePress's own, read by a width query as the window's width.
    """

    containers: Scale
    """
    The widths in pixels at which a widget lays itself out anew, read by a
    container query as the width of the box the widget sits in.
    """

    ems: Annotated[Scale, Scaled("em", "em")]
    """
    The lengths in ems a mark sized to the words around it takes, such as
    the swatch a hex opens on, which grows and shrinks with its words.
    """

    enlargements: Annotated[Scale, Scaled("scale", "%")]
    """
    The sizes in percent a mark takes about its own center, such as a grip a
    pointer reaches, a number a phone's plate would shrink past reading, or
    the half size an icon grows from.
    """

    leadings: Annotated[Scale, Scaled("leading", "")]
    """
    The line heights words are set at, as multiples of their size.
    """

    opacities: Annotated[Spacing, Scaled("opacity", "%")]
    """
    The opacities in percent a mark or a wash stands at, such as each mark the
    strip's key names but the entry a reader points at, or the sea in a drawing.
    """

    radii: Annotated[Scale, Scaled("radius", "px")]
    """
    The radii in pixels a corner is rounded to.
    """

    shares: Annotated[Scale, Scaled("share", "%")]
    """
    The shares of its color a mix lays over the ground or the clear beneath
    it, every mix taken in sRGB.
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

    trackings: Annotated[Spacing, Scaled("tracking", "em")]
    """
    The letter spacings words are set at, as shares of their size, which a
    tighter setting takes as a negative step.
    """

    weights: Annotated[Scale, Scaled("weight", "")]
    """
    The weights words are set at.
    """

    contents: frozendict[str, str] = frozendict(
        aim    = "'\\203A'",
        away   = "' \\2197'",
        caret  = "'\\25BE'",
        check  = "'\\2713'",
        onward = "' \\2192'",
        opens  = "'\\2192' / ''",
        swap   = "'\\21C4'"
    )
    """
    The words a widget sets after or before its own, under what each
    marks, meaning the pointer ahead of the row a reader points at, the
    arrow after a link that leads away from the site, the caret after a
    blank that opens a list, the check ahead of a row a reader picked, the
    arrow after a link that leads on to another of the site's pages, the
    arrow ending a link to the page a section of the front page opens on,
    which a screen reader passes over, and the arrows after a flag a reader
    turns on and off.
    """

    durations: Durations = Field(default_factory=Durations)
    """
    How long each kind of motion runs.
    """

    faces: Faces = Field(default_factory=Faces, exclude=True)
    """
    The faces whose custom properties Tailwind's font utilities read.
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

    grids: frozendict[str, str] = frozendict(
        banded   = "auto 1fr",
        bar      = "var(--tm-space-64) minmax(0, 1fr) var(--tm-space-64)",
        cabinet  = "max-content minmax(0, 1fr) max-content",
        cards    = "repeat(auto-fit, minmax(var(--tm-space-176), 1fr))",
        compact  = "minmax(0, 1.45fr) minmax(0, 1fr)",
        counted  = "repeat(var(--tm-count), minmax(0, 1fr))",
        cycle    = "minmax(0, 3fr) minmax(0, 2fr)",
        faced    = "var(--tm-space-92) minmax(0, 1fr)",
        facts    = "var(--tm-space-80) minmax(0, 1fr)",
        gathered = "var(--tm-space-17\\.6) minmax(0, 1fr)",
        glyph    = "var(--tm-space-28) minmax(0, 1fr)",
        hexed    = "var(--tm-space-24) 1fr var(--tm-space-16)",
        index    = (
            "minmax(0, 1.25fr) minmax(0, 1fr) repeat(var(--tm-count), "
            "var(--tm-space-54))"
        ),
        indexed  = "minmax(0, 1fr) repeat(var(--tm-count), var(--tm-space-44))",
        ledger   = "var(--tm-space-152) minmax(0, 1fr)",
        mark     = "auto minmax(0, 1fr)",
        numeral  = "var(--tm-space-92\\.8) minmax(0, 1fr)",
        paired   = "repeat(2, max-content)",
        passes   = "var(--tm-space-56) minmax(0, 1fr) var(--tm-space-52)",
        picker   = "var(--tm-space-70) minmax(0, 1fr)",
        plate    = "var(--tm-space-168) minmax(0, 1fr) auto",
        plated   = "var(--tm-space-96) minmax(0, 1fr)",
        question = "var(--tm-space-16) minmax(0, 1fr) var(--tm-space-54\\.4)",
        ring     = "var(--tm-schedule-side) minmax(0, 1fr)",
        settings = "repeat(auto-fit, minmax(calc(8 * var(--tm-space-24)), 1fr))",
        shut     = "0fr",
        sampled  = "var(--tm-space-40) var(--tm-space-48) minmax(0, 1fr) auto",
        shelf    =
            "repeat(2, minmax(0, 1fr)) var(--tm-space-10) repeat(2, minmax(0, 1fr))",
        step     = "var(--tm-space-16) minmax(0, 1fr)",
        struck   = "1fr",
        swatched = "var(--tm-space-30) 1fr",
        tile     = "minmax(0, 1fr) auto",
        tray     = "repeat(auto-fill, minmax(min(100%, var(--tm-space-168)), 1fr))",
        week     = "var(--tm-space-36) repeat(7, minmax(0, 1fr))",
        weekly   = "var(--tm-space-24) repeat(7, minmax(0, 1fr))",
        titled   = "var(--tm-space-24) var(--tm-space-16) 1fr",
        welled   = "var(--tm-space-72) minmax(0, 1fr)"
    )
    """
    Each set of tracks a grid lays its items in, across or down, that no
    count of equal tracks gives, under what it lays out, meaning a card's
    band over its words, which take the rest of its height, a title bar
    holding its title between two ends of one width, a rail of cards as many
    abreast as stand at the 176-pixel spacing step, a compact card setting
    its chart a little wider than the column beside it, as many equal
    columns as the count a widget hands its grid, a drawing taking three
    parts of its row beside the card telling it taking two, a glyph beside
    the words it heads, an index of tables setting what a table is and what
    one of its rows is beside a narrow column for each of the count of keys
    it marks, the same index on a narrow column with the second of those
    dropped, a ledger setting each place's head in one column of a single
    width beside its columns, a card leading with a mark beside the words
    the mark heads, a count beside the heading it counts against, the
    palette's card setting its swatch beside its words, the swatch's name
    above room for its color and its hex at its foot, two columns each as
    wide as what it holds, such as the chips of a side of a fresh clone
    standing in an arc, a plate setting the drawing of a row beside its
    words and a count, the palette's rows setting each row's name beside its
    bands, the same plate on a narrow column with the count beneath, a
    question of the fetch's lanes setting its icon beside its words and its
    two answers, a row of settings that takes as many columns as its width
    holds, each at least eight times the 24-pixel spacing step wide, the
    places a fresh clone keeps its data in, two for each side either side of
    a narrow gutter, a step of the fetch's lanes setting its icon beside its
    words, a line of a role's card setting its scheme's name, the role drawn
    small, the color it takes, and its contrast, a swatch spanning a key's
    row beside the words it keys, a tile whose words take what its own
    switch leaves them, the palette's card setting its name over its mix
    over its meters, a gauge's card setting each fact's label beside its
    value, the calendar's year and the year a week opens in beside its seven
    days, the same calendar narrowed, the ring map's list beside its coast,
    a pass's row setting its number beside its bar and its distance, a count
    of pass numbers beside the places it covers, a tile setting its well
    beside its words on a phone, the sandbox's cabinet setting each word and
    label beside its values and a drawer's pull, a drawer's tray shut to no
    height and drawn out to what it holds, and that tray's pictures as many
    abreast as stand at the 168-pixel spacing step.
    """

    grows: frozendict[str, str] = frozendict(
        ask = "clamp(27.2px, 4vw, 41.6px)",
        sum = "clamp(38.4px, 7vw, 64px)"
    )
    """
    Each type size that grows with the window between two sizes, under the
    words it sets, meaning the question the front page asks over the two
    ways and the sum the background page states.
    """

    measures: frozendict[str, str] = frozendict(
        {
            "ask-words"           : "40ch",
            "beneath"             : "calc(100% + var(--tm-space-10))",
            "bleed"               : "calc(50% - 50vw)",
            "calendar-day"        : "42px",
            "calendar-day-narrow" : "38px",
            "calendar-gap"        : "2px",
            "calendar-gap-narrow" : "1px",
            "chart-key"           : "4.6%",
            "depths-rise"         : "min(384px, 40vh)",
            "flood"               : "999px",
            "hero-said"           : "clamp(17.6px, 2.2vw, 24px)",
            "hero-text"           : "clamp(18.4px, 2.2vw, 25.6px)",
            "hero-words"          : "30ch",
            "lead"                : "min(100%, 480px)",
            "letter"              : "calc(50% + 13px)",
            "letter-near"         : "calc(50% + 10px)",
            "line"                : "1lh",
            "line-hang"           : "calc(var(--tm-space-24) + 2ch)",
            "line-turn"           : "2ch",
            "orbit"               : "min(100%, 560px)",
            "ring-key"            : "12.8px",
            "schedule-chip" : "calc(var(--tm-schedule-side) - 2 * var(--tm-space-14))",
            "schedule-side" : "256px",
            "sea"           : "min(42%, 236px)",
            "station-card"  : "min(320px, calc(100vw - 24px))",
            "step-card"     : "min(344px, calc(100vw - 24px))",
            "three-lines"   : "calc(3lh + var(--tm-space-8))",
            "two-lines"     : "calc(2lh + var(--tm-space-4))",
            "under-bar"     : "calc(var(--vp-nav-height) + var(--tm-space-10))",
            "window"        : "100vw",
            "wordmark"      : "min(512px, 86%)"
        }
    )
    """
    Each length a widget lays itself out by that grows with the window or
    its words rather than standing at a step of a scale, under what it
    measures, meaning how wide the front page's question runs, how far below
    the foot of the box it hangs from a readout stands, how tall the
    calendar's days stand and how far apart, in a wide calendar and in a
    narrow one, how far up the gauge map's key stands from its foot, clear
    of the rail, the margin that carries a band out to the window's edges,
    how high the water at the foot of the front page rises, which the page
    ends as far past its last words as, how far a shadow spreads to cover
    the whole of the part it lies across or the page around it, the size of
    the front page's tagline and of the words beneath it, how wide those
    words run, how far past its swatch's middle a length's letter stands in
    a key and on a phone, how tall one line of words stands, which the hint
    of First Soundings' window keeps while it is empty and the steps of the
    ring map's key stand at, how far a line of the command line hangs its
    turned rows in past the gutter, how far its first row reaches back out
    over the hang, how wide the card naming the section the orbit last read
    stands, how wide the orbit is drawn wherever its column has room, how
    far the ring map's key stands in from the map's corner, which a card
    naming a place keeps clear of as well, how wide the chip naming a
    schedule widget's gauge stands inside the column the ring map sets
    beside its coast and its padding, how wide that column stands, how wide
    the Station Catalog's key stands on the sea of its chart, how wide a
    gauge's card stands and a step's card, each short of the window by a
    margin either side on a phone, the room of three lines and of two that a
    reading of the Station Catalog's foot keeps, with the gaps between them,
    how far down the window a part that stays in view stands, just beneath
    the bar, the window's width, and how wide the wordmark stands.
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

    counted: ClassVar[dict[str, str]] = {
        "max-width-narrow" : "--tm-narrow-widest",
        "max-width-wide"   : "--tm-wide-widest"
    }
    """
    The lengths a widget hands the parts it draws as a count of pixels
    through a custom property of its own, under the theme variable of
    Tailwind's each maps onto, meaning the widest the box of a widget that
    places each of its parts itself grows in a wide column and in a narrow
    one, each read as that many of the one-pixel spacing step.
    """

    defaults: ClassVar[dict[str, str]] = {
        "color-vp-border"  : "--vp-input-border-color",
        "color-vp-code"    : "--vp-code-block-bg",
        "color-vp-danger"  : "--vp-c-danger-1",
        "color-vp-inline"  : "--vp-code-bg",
        "color-vp-inverse" : "--vp-c-neutral-inverse",
        "color-vp-switch"  : "--vp-input-switch-bg-color",
        "shadow-vp-1"      : "--vp-shadow-1"
    }
    """
    The default theme's own values a widget reads where it takes the look
    of one of the default theme's own parts, such as its danger red, which
    marks a name the analysis graph does not declare since the palette
    declares no red of its own, or the ground of its inline code, under the
    theme variable of Tailwind's each maps onto.
    """

    handed: ClassVar[dict[str, str]] = {
        "aspect-drawn"          : "--tm-aspect",
        "aspect-narrow"         : "--tm-narrow-aspect",
        "aspect-wide"           : "--tm-wide-aspect",
        "background-image-band" : "--tm-band",
        "color-accent"          : "--tr-accent",
        "color-cite-band"       : "--tm-cite-band",
        "color-cite-wash"       : "--tm-cite-wash",
        "color-disk-face"       : "--tr-disk-face",
        "color-disk-inner"      : "--tr-disk-inner",
        "color-disk-stamp"      : "--tr-disk-stamp",
        "color-hue"             : "--tm-hue",
        "color-hue-base"        : "--tm-hue-base",
        "color-hue-ink"         : "--tm-hue-ink",
        "color-hue-pocket"      : "--tm-hue-pocket",
        "color-hue-text"        : "--tm-hue-text",
        "grid-column-spanned"   : "--tm-span",
        "grid-row-placed"       : "--tm-row",
        "height-narrow"         : "--tm-narrow-down",
        "height-wide"           : "--tm-wide-down",
        "inset-narrow-left"     : "--tm-narrow-left",
        "inset-narrow-top"      : "--tm-narrow-top",
        "inset-portion"         : "--tm-portion",
        "inset-wide-left"       : "--tm-wide-left",
        "inset-wide-top"        : "--tm-wide-top",
        "scale-narrow"          : "--tm-narrow-scale",
        "scale-wide"            : "--tm-wide-scale",
        "translate-along"       : "--tm-along",
        "translate-narrow-x"    : "--tm-narrow-x",
        "translate-narrow-y"    : "--tm-narrow-y",
        "translate-wide-x"      : "--tm-wide-x",
        "translate-wide-y"      : "--tm-wide-y",
        "width-narrow"          : "--tm-narrow-across",
        "width-portion"         : "--tm-portion",
        "width-wide"            : "--tm-wide-across"
    }
    """
    The values a widget hands the parts it draws through a custom property
    of its own, under the theme variable of Tailwind's each maps onto,
    meaning the shape a drawing holds where its box takes its own height,
    the band of hues a group of entries runs through, the accent a drawing
    paints its marks in, which the words beside it take, the two washes the
    citation's hue lays beneath a name, the three inks of a benchmark disk,
    the hue an entry of a widget is drawn in, beside the palette color that
    hue is shown from and that color's step for words where the entry takes
    all three, the ink and the pocket a widget mixes from that hue for its
    words and for a folder it opens, how many columns of a grid a group
    spans, the row a part is placed in, the share of a bar a part fills or
    stands past, how far along a bar a part stands, such as a tick on the
    palette's bar, and, for a widget that places each of its parts itself
    once in a wide column and once in a narrow one, the shape its box takes,
    where each part rests inside it and how wide and high it stands there,
    and how far each part moves across and down from there and the scale it
    stands at.
    """

    keywords: ClassVar[dict[str, str]] = {
        "color-black" : "black",
        "color-water" : (
            "light-dark(color-mix(in srgb, var(--tm-toronto) var(--tm-share-9), "
            "var(--tm-page)), color-mix(in srgb, var(--tm-toronto) "
            "var(--tm-share-22), var(--tm-page)))"
        ),
        "color-white"    : "white",
        "ease-in"        : "ease-in",
        "ease-steady"    : "linear",
        "font-system"    : "system-ui, -apple-system, 'Segoe UI', sans-serif",
        "leading-normal" : "normal",
        "radius-icon"    : "22%",
        "radius-pill"    : "calc(infinity * 1px)"
    }
    """
    Each keyword a widget sets in place of a step, declared under the name
    of the theme variable of Tailwind's it takes, meaning the black a drawn
    window's chrome is shaded toward, the water a map lays under its coast,
    Toronto washed into the page, which the words set on a map take as their
    halo, the white the palette's bar runs to from it, the curve a part
    leaving the ring map speeds away along, the curve a part runs along at
    one speed, such as a lane's dot fading and the run's bar filling, the
    reader's own interface face, which a browser sets its chrome in, the
    line height a face sets its words at by its own measure, the share of
    its side an app's icon rounds its corners by, and the corners of a
    pill, rounded past half of any box.
    """

    spanned: ClassVar[dict[str, str]] = {
        name: length
        for width in ("", "-narrow")
        for name, length in (
            (
                f"height-weeks{width}",
                f"calc(var(--tm-count) * (var(--tm-calendar-day{width}) "
                f"+ var(--tm-calendar-gap{width})) - var(--tm-calendar-gap{width}))"
            ),
            (
                f"translate-slid{width}",
                f"calc(var(--tm-slid) * -1 * (var(--tm-calendar-day{width}) "
                f"+ var(--tm-calendar-gap{width})))"
            )
        )
    }
    """
    The lengths a widget works out from the count of rows it hands its parts
    through `--tm-count` and the share of a row they have still to slide
    through `--tm-slid`, under the theme variable of Tailwind's each maps
    onto, meaning how tall the calendar's weeks stand, its days and the gaps
    between them, and how far they slide while its window glides, in a wide
    calendar and in a narrow one, each written into the theme as its value.
    """

    themed: ClassVar[dict[str, str]] = {
        "border-width"   : "stroke",
        "font-weight"    : "weight",
        "leading"        : "leading",
        "opacity"        : "opacity",
        "outline-offset" : "space",
        "outline-width"  : "stroke",
        "radius"         : "radius",
        "ring-width"     : "stroke",
        "scale"          : "scale",
        "share"          : "share",
        "spacing"        : "space",
        "spacing-em"     : "em",
        "stroke-width"   : "stroke",
        "text"           : "text",
        "text-decoration-thickness": "stroke",
        "text-em"               : "em",
        "text-underline-offset" : "space",
        "tracking"              : "tracking"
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
    def families(self) -> list[dict[str, str]]:
        """
        Writes each family of custom properties the site declares on its
        root, under its names after `--tm-`, meaning each palette color and
        role as `Palette.properties` writes it, each scale's steps, each
        surface, each keyword, every parameter of the shape language, each
        type size that shrinks with its box, the size of a formula, the
        glide and the sine, each measure of the pennant a citation flies its
        number on, and each duration and pause.
        """
        shapes = self.shapes
        return [
            self.palette.properties,
            {
                f"{scale}-{value:g}": f"{value:g}{unit}"
                for scale, (unit, steps) in self.scales.items()
                for value in steps
            },
            dict(self.surfaces),
            {f"content-{name}": words for name, words in self.contents.items()},
            dict(self.grows),
            dict(self.keywords),
            dict(self.measures),
            {f"dash-{name}": dash for name, dash in shapes.dashes.items()},
            {f"fit-{name}": fit.written for name, fit in self.fits.items()},
            {f"tint-{name}": f"{share}%" for name, share in shapes.tints.items()},
            {
                "formula"  : f"{self.formula:g}em",
                "grown"    : f"{shapes.grown:g}",
                "half"     : f"{shapes.half:g}",
                "key-mark" : f"{shapes.mark}px",
                "lifted"   : f"{shapes.lifted:g}",
                "opened"   : f"{shapes.opened:g}"
            },
            self.eased,
            {f"pennant-{name}": value for name, value in self.pennant.written.items()},
            {f"time-{name}": f"{ms}ms" for name, ms in self.durations},
            {f"pause-{name}": f"{ms}ms" for name, ms in self.pauses}
        ]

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
        every default and maps each of Tailwind's theme variables onto
        the custom property holding its value, inline so a utility reads
        that property itself, the bare border, outline, and ring among
        them, which take the hairline's stroke, the bare transition, which
        runs for the fade's duration along the glide, and each mark's
        weight, under a name no color takes. Each face, each of the default
        theme's values a widget takes, and each value a widget hands its
        parts map onto the property that sets it, and a count of pixels a
        widget hands is read as that many of the one-pixel step. A width
        or container query reads no custom property, so each breakpoint and
        each container width is written as its value, and so are each grid's
        columns and each shadow reading a value a widget hands, such as a
        count or a hue, which a property on the root would resolve before
        the widget sets it.
        """
        scales = self.scales
        timed  = dict(self.durations)
        mapped = (
            {f"color-{name}": name for name in self.palette.properties}
            | {f"content-{name}": f"content-{name}" for name in self.contents}
            | {key: key for key in self.keywords}
            | {f"dash-{name}": f"dash-{name}" for name in self.shapes.dashes}
            | {f"spacing-{name}": name for name in self.measures}
            | {f"text-{name}": name for name in self.grows}
            | {"text-formula": "formula"}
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
            | {f"--font-{kind}": f"var({face.property})" for kind, face in self.faces}
            | {
                f"--{key}": f"var({name})"
                for key, name in (self.defaults | self.handed).items()
            }
            | {
                f"--{key}": f"calc(var({name}) * var(--tm-space-1))"
                for key, name in self.counted.items()
            }
            | {f"--{key}": length for key, length in self.spanned.items()}
            | {f"--breakpoint-{width:g}": f"{width:g}rem" for width in self.breakpoints}
            | {f"--container-{width:g}": f"{width:g}px" for width in self.containers}
            | {
                f"--grid-template-{axis}-{name}": tracks
                for name, tracks in self.grids.items()
                for axis in ("columns", "rows")
            }
            | {
                f"--shadow-{name}": shadow
                if any(f"var({held})" in shadow for held in self.handed.values())
                else f"var(--tm-{name})"
                for name, shadow in self.surfaces.shadows.items()
            }
        )
        return ruled(declared, "@theme inline")

    @computed_field
    @property
    def below(self) -> dict[str, str]:
        """
        Writes the width query that holds beneath each breakpoint, under the
        breakpoint's width in rems, which a widget's script reads where its
        classes read the `max-*` variant of the same step.
        """
        return {f"{width:g}": f"(width < {width:g}rem)" for width in self.breakpoints}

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
        root, from each of `families`. The dump carries it, so a committed
        drawing declares the values its rules read.
        """
        return reduce(or_, self.families)

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares every design value the project sets beside its palette, the
        one place each is written down.
        """
        return cls(
            breakpoints = [40, 48, 60, 80],
            containers  = [380, 460, 480, 520, 600, 640, 660, 784, 832],
            ems         = [
                0.04, 0.05, 0.1, 0.2, 0.22, 0.24, 0.28, 0.3,
                0.32, 0.35, 0.4, 0.5, 0.6, 0.62, 0.66, 0.75,
                0.84, 0.92, 1.2, 1.5, 4.5, 5, 34
            ],
            enlargements = [15, 40, 50, 100, 108, 110, 125, 130, 170, 180],
            leadings     = [
                1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35,
                1.38, 1.4, 1.45, 1.5, 1.55, 1.6, 1.75
            ],
            opacities = [
                0, 7, 8, 10, 12, 13, 15, 16,
                17, 18, 20, 22, 25, 26, 28, 30,
                32, 35, 38, 40, 45, 50, 55, 60,
                62, 70, 75, 80, 85, 90, 100
            ],
            radii  = [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 16, 18, 20],
            shares = [
                4, 5, 6, 7, 8, 9, 10, 11,
                12, 14, 15, 16, 17, 18, 20, 22,
                24, 26, 30, 32, 34, 35, 36,
                38, 40, 42, 45, 48, 50, 52,
                55, 58, 60, 70, 72, 78, 90
            ],
            sizes = [
                8, 8.32, 8.5, 8.8, 8.96, 9.5, 9.6, 9.8,
                9.92, 10, 10.24, 10.5, 11, 11.2, 11.5, 11.52,
                11.8, 11.84, 12, 12.16, 12.48, 12.5, 12.8, 13,
                13.12, 13.4, 13.5, 13.6, 13.76, 14, 14.08, 14.4,
                14.5, 14.72, 15, 15.2, 15.68, 16, 17,
                18, 18.56, 19, 19.2, 19.5, 20, 21,
                24, 25, 26, 27, 30, 32, 46
            ],
            spaces = [
                0, 0.5, 0.8, 1, 1.4, 1.5, 1.6, 1.8,
                1.92, 2, 2.2, 2.4, 3, 3.2, 3.5, 3.52,
                4, 4.5, 4.8, 5, 5.5, 5.6, 6, 6.4,
                7, 7.2, 8, 8.8, 9, 9.6, 10, 10.4,
                11, 11.2, 12, 12.5, 12.8, 13, 13.6, 14,
                14.4, 15, 15.2, 16, 17, 17.6, 18, 19,
                19.6, 20, 21, 22, 22.4, 24, 25, 25.6,
                26, 27, 28, 28.8, 30, 31, 32, 34,
                35.2, 36, 38, 40, 42, 43, 44, 45,
                46, 48, 48.6, 49, 50, 52, 53.6, 54,
                54.4, 56, 57, 58, 62.4, 64, 66, 68,
                70, 72, 73, 74, 76, 78, 80,
                84, 88, 92, 92.8, 96, 104, 112,
                121, 128, 140, 144, 150, 152, 160,
                168, 170, 176, 204, 240, 304, 368,
                480, 544, 688, 704, 736, 912, 1280
            ],
            strokes = [
                0.75, 0.9, 1, 1.1, 1.15, 1.2, 1.25, 1.3,
                1.4, 1.5, 1.6, 1.7, 1.75, 1.8, 2, 2.2,
                2.25, 2.3, 2.4, 2.5, 2.6, 2.75, 2.8, 3,
                3.25, 3.5, 4, 4.5, 5, 5.5, 8, 9
            ],
            trackings = [0, 0.01, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12],
            weights   = [300, 400, 500, 600, 700, 760, 800]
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
