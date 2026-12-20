"""
Holds the project's palette, which `Palette.shipped()` declares, with the
`Color` and `Emblem` records it files each color and each mark under, the
`Roles` every surface reads it through, the `Report` holding what the two
coverage reports draw beyond those roles, and the `Terminal` styles every
`tidemark` command prints in. `docs:render` writes it out for the site, as
the tables of the identity page, and as the stylesheet both coverage reports
take, so each color and the role it plays are declared once.
"""

from abc                 import abstractmethod
from collections.abc     import Callable, Collection
from importlib.resources import read_text
from more_itertools      import duplicates_everseen
from pathlib             import PurePath
from pydantic            import (
    BaseModel, Field, PositiveInt, SerializeAsAny, StringConstraints, computed_field, model_validator
)
from re           import findall
from rich.console import Console
from rich.style   import Style
from rich.theme   import Theme
from typing       import Annotated, Any, ClassVar, Literal, Self

# `DIGITS` holds the six lowercase hex digits a color is written in, which a
# label's color takes bare. `SCHEMES` lists each scheme a role carries a value
# for, the light one first as `light-dark()` takes them.
type Hex     = Annotated[str, StringConstraints(pattern=f"^#{DIGITS}$")]
type Percent = Annotated[int, Field(gt=0, lt=100)]
type Scheme  = Literal["dark", "light"]
DIGITS       = "[0-9a-f]{6}"
SCHEMES: tuple[Scheme, ...] = ("light", "dark")


def channels(color: str) -> tuple[float, ...]:
    """
    Reads a color written as a hex, such as `#5069ad`, as its red, green,
    and blue channels, each running from 0 to 1.
    """
    return tuple(channel / 255 for channel in bytes.fromhex(color.removeprefix("#")))


def contrast(first: tuple[float, ...], second: tuple[float, ...]) -> float:
    """
    Measures the contrast ratio WCAG 2.2 defines between two sRGB colors,
    the lighter one's relative luminance over the darker one's, each raised
    by 0.05.
    """
    lighter, darker = sorted((luminance(first), luminance(second)), reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


def luminance(color: tuple[float, ...]) -> float:
    """
    Measures the relative luminance WCAG 2.2 defines for an sRGB color whose
    channels run from 0 to 1.
    """
    red, green, blue = (
        channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4
        for channel in color
    )
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


class Color(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One color the palette declares, beside what it is for and, for a color
    the palette files under a token other than its name, the name it goes
    by.
    """

    hex: Hex
    """
    The color itself, which every surface reads.
    """

    purpose: str
    """
    What the color marks on the site, on a figure, or on a label.
    """

    name: str | None = None
    """
    The name the color goes by where the palette files it under a token
    other than that name, which a color filed under its own name leaves
    unset.
    """

    def called(self, token: str) -> str:
        """
        Reads the name a page gives the color, the name it goes by where it
        has one and otherwise `token`, the key the palette files it under,
        written as words.
        """
        return self.name or token.replace("-", " ")


class Sizing(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The sizes the identity page shows one mark at, in CSS pixels along the
    one side that sizes the mark, the other side following from the file's
    own box.
    """

    least: PositiveInt
    """
    The smallest size a reader can set the mark to.
    """

    most: PositiveInt
    """
    The largest size a reader can set the mark to.
    """

    shown: PositiveInt
    """
    The size the mark rests at until a reader resizes it.
    """

    side: Literal["height", "width"]
    """
    The side a size measures, the height of a mark set in a line beside
    words and the width of one standing alone across a page.
    """

    @model_validator(mode="after")
    def shown_within_its_range(self) -> Self:
        """
        Raises where the size the mark rests at falls outside the sizes a
        reader can set it to.
        """
        if not self.least <= self.shown <= self.most:
            raise ValueError(
                f"a mark shown at {self.shown} px falls outside "
                f"{self.least} to {self.most} px"
            )
        return self


class Emblem(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One of the marks the project sets, a file of outlined paths that depends
    on no font the reader's machine holds.
    """

    carries: str
    """
    What the emblem draws.
    """

    fills: frozendict[str, str]
    """
    The palette color each part of the emblem's file takes, under the class
    the part paints in, each color named as `Palette.colors` names it.
    """

    size: Sizing
    """
    The sizes the identity page shows the emblem at, along the side that
    sizes it.
    """

    surface: str
    """
    Where the emblem appears.
    """

    dark: frozendict[str, str] = frozendict()
    """
    The palette color a part of the emblem's file takes in place of its fill
    under a dark color scheme, under the class the part paints in.
    """

    gradient: str | None = None
    """
    The class a linear gradient fills where the emblem paints its stops
    instead of flat fills, left unset for flat marks.
    """

    @property
    def colors(self) -> list[str]:
        """
        Gathers the palette colors the emblem's fills take under either
        scheme, each once and in alphabetical order.
        """
        return sorted({*self.fills.values(), *self.dark.values()})

    def sheet(self, colors: dict[str, str]) -> str:
        """
        Writes the stylesheet the emblem's file opens on, filling each class
        with the hex `colors` holds for its fill, and with its dark fill's
        under a dark color scheme where it takes one. Where `gradient` names
        a painted class, each entry in `fills` and `dark` colors a gradient
        stop instead and that class fills from `#g`.
        """
        prop        = "stop-color" if self.gradient else "fill"
        light, dark = (
            "".join(
                f".{name}{{{prop}:{colors[fills[name]]}}}" for name in sorted(fills)
            )
            for fills in (self.fills, self.dark)
        )
        return (
            (f".{self.gradient}{{fill:url(#g)}}" if self.gradient else "")
            + light
            + (f"@media (prefers-color-scheme:dark){{{dark}}}" if dark else "")
        )


class Ink(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The style one part of what a command prints takes in the terminal, in
    the terminal's own ink unless it names a palette color.
    """

    bold: bool = False
    """
    Whether the part is set in bold.
    """

    color: str | None = None
    """
    The palette color the part is drawn in, named as `Palette.colors` names
    it, or none for the terminal's own ink.
    """

    dim: bool = False
    """
    Whether the terminal dims the part, which a terminal draws by blending
    its color toward the background.
    """

    def style(self, palette: Palette) -> Style:
        """
        Writes the part as a Rich style, its color read from `palette`,
        leaving unset whatever the part does not turn on.
        """
        return Style(
            bold  = self.bold or None,
            color = palette.colors[self.color] if self.color else None,
            dim   = self.dim or None
        )


class Role(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The value one CSS custom property, such as `--tm-rule`, holds under each
    color scheme.
    """

    def cell(self, palette: Palette, scheme: Scheme) -> str:
        """
        Writes the color the role takes under `scheme` as the identity page
        sets it, each color written the way `Palette.written` writes it.
        """
        return self.under(palette.written, scheme)

    def switched(self, color: Callable[[str, Scheme], str]) -> str:
        """
        Writes the role as its custom property holds it, each color it
        names written by `color`, one value where both schemes agree and
        a `light-dark()` naming the light scheme's value first where they
        differ.
        """
        light, dark = (self.under(color, scheme) for scheme in SCHEMES)
        return light if light == dark else f"light-dark({light}, {dark})"

    @abstractmethod
    def under(self, color: Callable[[str, Scheme], str], scheme: Scheme) -> str:
        """
        Writes the value the role takes under `scheme`, each color it names
        written by `color` from the color's name and the scheme.
        """

    def written(self, palette: Palette) -> tuple[str, ...]:
        """
        Writes the cell the identity page sets for the role under each
        scheme, the light scheme's first.
        """
        return tuple(self.cell(palette, scheme) for scheme in SCHEMES)


class RampStep(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One ramp step, a darker or lighter form of the color its ramp is filed
    under, held as the color itself beside the mix that produces it.
    """

    hex: Hex
    """
    The color of the ramp step, which the site reads as written rather
    than computing a mix of its own.
    """

    share: Percent
    """
    The percentage of the mix that the end color takes in the oklch color
    space, so a larger share moves the color further toward black or white.
    """

    toward: Literal["black", "white"]
    """
    The end of the mix, where black darkens the color and white lightens it.
    """

    chroma: float = Field(default=1, gt=0, le=1)
    """
    The factor the mix's own chroma is scaled by in the oklch color space,
    where 1 keeps it whole and 0.5 grays it halfway.
    """

    @property
    def along(self) -> float:
        """
        Places the ramp step on a rule running from black through its color
        to white, as the percentage of the way from black, half its share of
        the way from the rule's middle toward the end it mixes toward.
        """
        return 50 + self.share / 2 * (1 if self.toward == "white" else -1)

    @property
    def recipe(self) -> str:
        """
        Writes the mix in words, the share of black or white it takes beside
        the part of the mix's chroma the ramp step keeps where it keeps less
        than all of it, as in `27% toward white · 50% chroma`.
        """
        mix = f"{self.share}% toward {self.toward}"
        return mix if self.chroma == 1 else f"{mix} · {self.chroma:.0%} chroma"

    def expression(self, base: str) -> str:
        """
        Writes the CSS that derives the ramp step from `base`, a mix toward
        black or white in the oklch color space, taken through a relative
        color that scales its chroma where the ramp step keeps less than all
        of it.

        Returns:
            That expression, as a stylesheet or a design tool reads it.
        """
        mix = f"color-mix(in oklch, {base}, {self.toward} {self.share}%)"
        if self.chroma == 1:
            return mix
        return f"oklch(from {mix} l calc(c * {self.chroma:g}) h)"


class Rung(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One ramp step beside the color it mixes from and its own name, which
    `Palette.ramp_steps` files under the ramp step's token.
    """

    color: str
    """
    The hue or neutral the ramp is filed under.
    """

    name: str
    """
    The ramp step's own name, as in `deep`.
    """

    step: RampStep
    """
    The ramp step itself.
    """


class Group(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One row of colors the identity page sets out together, under the caption
    the row takes.
    """

    colors: list[str]
    """
    The colors in the row, each by name, in the order the row takes them.
    """

    label: str
    """
    The caption the row takes.
    """


class Meaning(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one role colors, as one sentence under the role's name.
    """

    role: str
    """
    The role, under the name its custom property takes, as in `celadon-text`.
    """

    says: str
    """
    What the role colors, as one sentence on one line.
    """

    color: str | None = None
    """
    The color a shown or a text ramp step is filed under, which a named
    role leaves unset.
    """


class Mix(Role):
    """
    One color laid over whatever sits beneath it at a share of its strength
    each scheme sets, which is how a rule reads the same on any ground and
    how a surface lets what lies behind it show through.
    """

    color: str
    """
    The color laid over the ground, named as `Palette.colors` names it, or
    a role holding one color per scheme, named as `Roles.pairs` names it,
    which lays that role's color under each scheme.
    """

    dark: Percent
    """
    The percentage of the color that shows on the dark ground.
    """

    light: Percent
    """
    The percentage of the color that shows on the light ground.
    """

    def cell(self, palette: Palette, scheme: Scheme) -> str:
        """
        Writes the color beside the share of it the scheme lays over the
        ground.
        """
        return f"{palette.written(self.color, scheme)} at {getattr(self, scheme)}%"

    def under(self, color: Callable[[str, Scheme], str], scheme: Scheme) -> str:
        """
        Writes the color the scheme lays as a `color-mix()` with
        `transparent` at that scheme's share, so whatever sits beneath shows
        through the rest.
        """
        return (
            f"color-mix(in srgb, {color(self.color, scheme)} {getattr(self, scheme)}%, "
            "transparent)"
        )


class Pair(Role):
    """
    The color one role takes under each scheme, each named as
    `Palette.colors` names it.
    """

    dark: str
    """
    The color the role takes on the dark ground.
    """

    light: str
    """
    The color the role takes on the light ground.
    """

    def under(self, color: Callable[[str, Scheme], str], scheme: Scheme) -> str:
        """
        Writes the color the scheme names.
        """
        return color(getattr(self, scheme), scheme)


class Ground(Pair):
    """
    A role holding the surface words and marks sit on, such as the page or
    a card.
    """

    kind: Literal["ground"] = "ground"
    """
    The kind of role, which the dump carries so the site tells the kinds
    apart.
    """


class Mark(Pair):
    """
    A role holding a color that reads as a line, a pin, or a fill on each
    scheme's own ground, at the contrast `Palette.contrasts` asks of a mark.
    """

    kind: Literal["mark"] = "mark"
    """
    The kind of role, which the dump carries so the site tells the kinds
    apart.
    """

    sets: ClassVar[str] = "A pin, a trace, or another shape set in"
    """
    What a page sets in a color's shown ramp step, which the ramp step's
    meaning closes on the color's name.
    """


class Text(Pair):
    """
    A role holding a color that reads as words on every ground, at the
    contrast `Palette.contrasts` asks of text.
    """

    kind: Literal["text"] = "text"
    """
    The kind of role, which the dump carries so the site tells the kinds
    apart.
    """

    sets: ClassVar[str] = "Words set in"
    """
    What a page sets in a color's text ramp step, which the ramp step's
    meaning closes on the color's name.
    """


class Report(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What a coverage report draws beyond the roles every surface shares,
    written out as the stylesheet both reports take.
    """

    faces: frozendict[str, str]
    """
    The type stack each report sets its prose and its code in, under the
    name its custom property takes.
    """

    mixes: frozendict[str, Mix]
    """
    The wash each level of coverage lays over a marked line, the wash a
    skipped or excluded line takes, and the fill on a missed statement.
    """

    pairs: frozendict[str, Pair]
    """
    The color each level of coverage is marked in, the ink on a solid mark,
    and the color of a string in the report's code.
    """

    palette: Palette = Field(default_factory=lambda: Palette.shipped())
    """
    The palette every role the report draws takes its colors from.
    """

    @property
    def declared(self) -> dict[str, str]:
        """
        Writes the value of each custom property `reads` names, a role's
        against the palette's hexes and a face's as its stack.
        """
        written = {
            name: role.switched(self.palette.shade)
            for name, role in self.roles.items()
        }
        return {
            name: value
            for name, value in (written | self.faces).items()
            if name in self.reads
        }

    @property
    def reads(self) -> set[str]:
        """
        Collects the name of every custom property the rules in
        `reports.css` read.
        """
        return set(findall(r"var\(--tm-([a-z-]+)\)", self.rules))

    @property
    def roles(self) -> dict[str, Role]:
        """
        Gathers every role the report can draw under each role's name,
        meaning the `Roles` every surface shares and the colors only this
        report draws.
        """
        return self.palette.roles.every | self.pairs | self.mixes

    @property
    def rules(self) -> str:
        """
        Reads the rules both coverage reports take out of `reports.css`.
        """
        return read_text(
            "tidemark.site.identity",
            "styles",
            "reports.css",
            encoding = "utf-8"
        )

    @property
    def stylesheet(self) -> str:
        """
        Writes out the stylesheet both coverage reports take, a `:root`
        block holding `declared`, followed by `rules`.
        """
        declared = self.declared
        width    = max(map(len, declared))
        return (
            ":root {\n  color-scheme: light dark;\n\n"
            + "".join(
                f"  --tm-{name:<{width}} : {value};\n"
                for name, value in sorted(declared.items())
            )
            + "}\n\n"
            + self.rules
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Builds the report both coverage reports take, marking a covered line
        in celadon, a partial one in eureka, and a missed one in apricot,
        the colors the palette gives success, a warning, and a critical
        state.
        """
        levels = {"covered": "celadon", "missed": "apricot", "partial": "eureka"}
        return cls(
            faces = {
                "mono" : "SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                "sans" : (
                    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, '
                    '"Helvetica Neue", sans-serif'
                )
            },
            mixes = {
                f"{level}-wash": Mix(color=hue, dark=15, light=25)
                for level, hue in levels.items()
            } | {
                "missed-fill" : Mix(color=levels["missed"], dark=50, light=50),
                "skipped"     : Mix(color="muted", dark=20, light=30)
            },
            pairs = {level: Pair(
                dark  = hue,
                light = hue
            ) for level, hue in levels.items()} | {
                "on-mark" : Pair(dark="dark", light="dark"),
                "string"  : Pair(dark="chambray", light="toronto-deep")
            }
        )


class Roles(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The color each role a surface draws takes under each scheme, which the
    site's tokens, the drawings, the charts, and the coverage reports all
    read, so no surface decides a role for itself.
    """

    cite: Text
    """
    The hue a citation takes, meaning the staff its numbers fly on, the
    cloth beneath them, and the fill a number takes while the pointer rests
    on it or a reader jumps to its entry, beside the label and the staff a
    list of sources flies from and the arrow back to the citation a reader
    followed.
    """

    deep: Text
    """
    The color a link takes while the pointer rests on it, and the color of
    a link on a tinted ground.
    """

    elevated: Ground
    """
    A surface floating above the page, such as a card or a menu.
    """

    ink: Text
    """
    Body text.
    """

    link: Text
    """
    A link at rest.
    """

    page: Ground
    """
    The page's own ground.
    """

    quiet: Text
    """
    Text set back from the body, such as a caption, a comment, or a line
    number.
    """

    raised: Ground
    """
    A surface set one step off the page, such as a header band or a card's
    face.
    """

    rule: Mix
    """
    A line dividing one part of a page from the next.
    """

    sheer: Mix
    """
    The surface each widget and the list of sources on the front page lay
    over the water, which lets the water show through beneath their words
    and marks.
    """

    shown: frozendict[str, Mark]
    """
    The ramp step of each color that reads as a mark on each scheme's own
    ground, filed under the color's name.
    """

    sunken: Ground
    """
    A surface set below the page, such as the sidebar.
    """

    text: frozendict[str, Text]
    """
    The ramp step of each color that reads as words on every ground, filed
    under the color's name.
    """

    tint: Mix
    """
    The link's color laid thin behind a tip, a badge, or a highlighted line.
    """

    @property
    def every(self) -> dict[str, Role]:
        """
        Gathers every role under the name its custom property takes, those
        holding one color per scheme and those laid over what sits beneath
        them.
        """
        return self.pairs | self.translucent

    @property
    def named(self) -> dict[str, Role]:
        """
        Gathers each field holding one role under the field's name, leaving
        out the shown and text ramp steps filed under their colors.
        """
        return {name: value for name, value in self if isinstance(value, Role)}

    @property
    def paged(self) -> dict[str, Any]:
        """
        Dumps the roles the site's theme reads on every page in place of
        the palette, meaning the pair each role holding one color per scheme
        takes and the ramp step each color's marks read.
        """
        return self.model_dump(include={"pairs", "shown"})

    @property
    def referenced(self) -> set[str]:
        """
        Collects every palette color the roles refer to, meaning each color
        a pair takes under either scheme, each color a shown or text ramp
        step is filed under, and each color a mix lays that is not a role
        holding one color per scheme.
        """
        return (
            self.shown.keys()
            | self.text.keys()
            | {mix.color for mix in self.translucent.values()} - self.pairs.keys()
            | {*(pair.dark, pair.light) for pair in self.pairs.values()}
        )

    @property
    def stepped(self) -> dict[str, tuple[str, Mark | Text]]:
        """
        Gathers each color's shown and then its text ramp step under the
        name its custom property takes, the color's name joined by a hyphen
        to `shown` or `text`, as in `celadon-shown`, beside the color each
        is filed under.
        """
        steps: dict[str, dict[str, Mark] | dict[str, Text]] = {
            "shown" : self.shown,
            "text"  : self.text
        }
        return {
            Palette.token(color, kind): (color, pair)
            for kind, pairs in steps.items()
            for color, pair in pairs.items()
        }

    @computed_field
    @property
    def pairs(self) -> dict[str, SerializeAsAny[Pair]]:
        """
        Gathers every role holding one color per scheme under the name its
        custom property takes, a shown or a text ramp step under the name
        `stepped` gives it. The dump carries it, so the site reads this
        one naming.
        """
        named = {name: role for name, role in self.named.items() if isinstance(
            role,
            Pair
        )}
        return named | {name: pair for name, (_, pair) in self.stepped.items()}

    @computed_field
    @property
    def translucent(self) -> dict[str, Mix]:
        """
        Gathers every role laid over whatever sits beneath it at a share
        of its strength, under the name its custom property takes. The dump
        carries it, so the site writes each one.
        """
        return {name: role for name, role in self.named.items() if isinstance(
            role,
            Mix
        )}

    @computed_field
    @property
    def worded(self) -> dict[str, str]:
        """
        Names the role each color's text ramp step takes, under the color's
        name, so the site sets a word in a color's text ramp step by this
        name.
        """
        return {color: Palette.token(color, "text") for color in self.text}


class Palette(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every color the project sets, on a figure, on the site, on a label, and
    in each mark.
    """

    contrasts: frozendict[Literal["mark", "text"], float]
    """
    The least contrast WCAG asks of a mark and of text against the ground
    beneath it, under the kind of role each applies to.
    """

    panes: ClassVar[str] = "docs/assets/start"
    """
    The folder each pane of the README's Where to Start is filed under,
    named for its word.
    """

    emblems: frozendict[str, Emblem]
    """
    Each mark the project sets, under the path of its file.
    """

    hues: frozendict[str, Color]
    """
    The brand color, its complements, and the state colors, each by name.
    """

    labels: frozendict[str, Color]
    """
    The hues only a label wears, each by name.
    """

    neutrals: frozendict[str, Color]
    """
    The grounds, the grid, and the muted text, each under a token naming what it colors.
    """

    ramps: frozendict[str, frozendict[str, RampStep]]
    """
    The darker and lighter ramp steps of a hue or a neutral, filed under
    that color's name and then under each ramp step's own.
    """

    roles: Roles
    """
    The color each role takes under each scheme, every one of them a color
    this palette holds.
    """

    seasonal: list[str]
    """
    The hues the site sets only through the month a seasonal touch shows,
    each by name.
    """

    series: list[str]
    """
    The hues a chart colors its series with, each by name and in the order a
    chart takes them.
    """

    @property
    def carried(self) -> dict[str, set[str]]:
        """
        Resolves the colors each emblem's fills take under either scheme to
        the hexes the palette holds for them, which each file carries.

        Returns:
            Each emblem's hexes under the path of its file.
        """
        return {
            path: {self.colors[color] for color in emblem.colors}
            for path, emblem in self.emblems.items()
        }

    @property
    def declared(self) -> dict[str, Color]:
        """
        Gathers every color the site and the marks set that the palette
        declares rather than mixes, meaning each hue and each neutral,
        under the name it is filed by. A hue only a label wears stays under
        `labels` alone.
        """
        return self.hues | self.neutrals

    @property
    def properties(self) -> dict[str, str]:
        """
        Writes the value of every custom property the site declares
        on its root, each color's hex and each role's value written
        against the properties of the colors and roles it names, as in
        `var(--tm-toronto)`.
        """
        return self.colors | {
            name: role.switched(lambda color, _: f"var(--tm-{color})")
            for name, role in self.roles.every.items()
        }

    @property
    def purposes(self) -> dict[str, str]:
        """
        Gathers what each declared color is for under its name, as its
        declaration writes it.
        """
        return {name: color.purpose for name, color in self.declared.items()}

    @property
    def wearable(self) -> set[str]:
        """
        Gathers every hex a label may wear, meaning each color the palette
        sets and each hue it keeps for a label alone.
        """
        return {*self.colors.values(), *(hue.hex for hue in self.labels.values())}

    @computed_field
    @property
    def along(self) -> dict[str, float]:
        """
        Places each color on a rule running from black through its own color
        to white, as the percentage of the way from black, where a declared
        color stands halfway and a ramp step stands half its share of the
        way from its color toward the end it mixes toward.
        """
        return dict.fromkeys(self.declared, 50.0) | {
            token: rung.step.along for token, rung in self.ramp_steps.items()
        }

    @computed_field
    @property
    def colors(self) -> dict[str, str]:
        """
        Gathers every color under its name, a ramp step under the token
        `token` gives it. The dump carries it, so the site reads this one
        naming of a ramp step.
        """
        return {name: color.hex for name, color in self.declared.items()} | {
            token: rung.step.hex for token, rung in self.ramp_steps.items()
        }

    @model_validator(mode="after")
    def emblems_take_declared_colors(self) -> Self:
        """
        Raises where an emblem names a color the palette does not hold.
        """
        self.require(
            known = self.colors,
            names = {*mark.colors for mark in self.emblems.values()}
        )
        return self

    @computed_field
    @property
    def expressions(self) -> dict[str, str]:
        """
        Writes each ramp step as the CSS that derives it from its color.

        Returns:
            Each ramp step's expression under the name `colors` gives it.
        """
        return {
            token: rung.step.expression(self.colors[rung.color])
            for token, rung in self.ramp_steps.items()
        }

    @computed_field
    @property
    def groups(self) -> list[Group]:
        """
        Sets the declared colors out in the rows the identity page shows
        them in, meaning the series hues in the order a chart takes them,
        the state hues that neither the series nor the seasonal hues
        hold, the seasonal hues, and the neutrals from the lightest to the
        darkest. The dump carries it as a list, which keeps this order where
        the file sorts a dictionary's keys.
        """
        return [
            Group(colors=self.series, label="Series hues"),
            Group(
                colors = [hue for hue in self.hues if hue not in {
                    *self.series,
                    *self.seasonal
                }],
                label = "State hues"
            ),
            Group(colors=self.seasonal, label="Seasonal hues"),
            Group(
                colors = sorted(
                    self.neutrals,
                    key = lambda name: -self.luminance_of(name)
                ),
                label = "Neutrals"
            )
        ]

    @computed_field
    @property
    def inks(self) -> dict[str, str]:
        """
        Names, for each color under its name, whichever of body text's two
        colors reads on it with the more contrast, the light scheme's where
        the two read alike, so a word set on a swatch of the color stays
        legible.
        """
        ink = self.roles.ink
        return {
            name: max(
                (ink.light, ink.dark),
                key = lambda word: contrast(channels(hex), channels(self.colors[word]))
            )
            for name, hex in self.colors.items()
        }

    @computed_field
    @property
    def ladders(self) -> dict[str, list[str]]:
        """
        Lists each declared color beside its ramp steps, from the darkest
        to the lightest, under the color's name, which is the order a reader
        meets a color's shades in.
        """
        return {
            name: sorted(
                [name, *(self.token(name, step) for step in self.ramps.get(name, {}))],
                key = self.luminance_of
            )
            for name in self.declared
        }

    @model_validator(mode="after")
    def listed_hues_are_declared(self) -> Self:
        """
        Raises where `series` or `seasonal` names a color that is not a hue,
        a neutral among them.
        """
        self.require(kind="hue", known=self.hues, names=[*self.series, *self.seasonal])
        return self

    def luminance_of(self, name: str) -> float:
        """
        Measures the relative luminance WCAG 2.2 defines for the color the
        palette files under `name`.
        """
        return luminance(channels(self.colors[name]))

    @computed_field
    @property
    def meanings(self) -> list[Meaning]:
        """
        Says what each role colors, in the order the identity page lists
        the roles, meaning each named role as its field's description writes
        it on one line, then each color's shown and text ramp steps as the
        phrase their kind declares closed on the color's name, as in `Words
        set in Celadon.` The dump carries it as a list, which keeps this
        order where the file sorts a dictionary's keys.
        """
        described = Roles.model_fields
        return [
            *(
                Meaning(
                    role = name,
                    says = " ".join(str(described[name].description).split())
                )
                for name in self.roles.named
            ),
            *(
                Meaning(
                    color = color,
                    role  = name,
                    says  = f"{pair.sets} {self.names[color]}."
                )
                for name, (color, pair) in self.roles.stepped.items()
            )
        ]

    @computed_field
    @property
    def names(self) -> dict[str, str]:
        """
        Names each color the way a page does, in title case whatever case
        its declaration writes, a declared color by the name a neutral goes
        by and otherwise by its token, as in Mid Gray, and a ramp step by
        its color's name beside its own, as in Toronto Night.
        """
        declared = {key: color.called(key) for key, color in self.declared.items()}
        named    = declared | {
            token: f"{declared[rung.color]} {rung.name}"
            for token, rung in self.ramp_steps.items()
        }
        return {token: name.title() for token, name in named.items()}

    @model_validator(mode="after")
    def names_are_taken_once(self) -> Self:
        """
        Raises where two colors or roles share a name, which `colors` would
        keep only one of and whose custom properties would replace each
        other, or where two colors share a hex, which the site's swatches
        would name after one of them alone.
        """
        named = [
            *self.hues,
            *self.labels,
            *self.neutrals,
            *self.ramp_steps,
            *self.roles.every
        ]
        for owners, kind, values in [
            ("color or role", "name", named),
            (
                "color", "hex",
                [*self.colors.values(), *(hue.hex for hue in self.labels.values())]
            )
        ]:
            if shared := sorted(set(duplicates_everseen(values))):
                raise ValueError(
                    f"more than one {owners} takes the {kind} {', '.join(shared)}"
                )
        return self

    @computed_field
    @property
    def ramp_steps(self) -> dict[str, Rung]:
        """
        Gathers every ramp step under the token `token` gives it, beside the
        color it is filed under and its own name. The dump carries it, so
        the site reads a ramp step's color and name.
        """
        return {
            self.token(color, name): Rung(color=color, name=name, step=step)
            for color, ramp in self.ramps.items()
            for name, step in ramp.items()
        }

    @model_validator(mode="after")
    def ramps_mix_from_declared_colors(self) -> Self:
        """
        Raises where a ramp is filed under a name no hue and no neutral
        carries, since each ramp step in it would then mix from a color the
        palette does not hold.
        """
        self.require(known=self.hues.keys() | self.neutrals.keys(), names=self.ramps)
        return self

    @computed_field
    @property
    def recipes(self) -> dict[str, str]:
        """
        Writes how each color is made, a declared color as declared and a
        ramp step as its mix in the words `RampStep.recipe` writes.
        """
        return dict.fromkeys(self.declared, "As declared") | {
            token: rung.step.recipe for token, rung in self.ramp_steps.items()
        }

    @staticmethod
    def require(*, known: Collection[str], names: Collection[str], kind: str = "color"):
        """
        Raises where any of `names` is one `known` does not hold, naming
        each such name.

        Args:
            known: The names the palette holds.
            names: The names one part of the palette reads.
            kind: What each name in `known` names, which the error reports.
        """
        if unknown := set(names) - set(known):
            raise ValueError(f"no {kind} is named {', '.join(sorted(unknown))}")

    @model_validator(mode="after")
    def roles_take_declared_colors(self) -> Self:
        """
        Raises where a role names a color the palette does not hold, where
        a mix names neither such a color nor a role holding one color per
        scheme, or where a shown or text ramp step is filed under an unknown
        color.
        """
        self.require(known=self.colors, names=self.roles.referenced)
        return self

    @computed_field
    @property
    def schemes(self) -> list[Scheme]:
        """
        Lists each scheme a role holds a value for, the light one first. The
        dump carries it, since the file sorts a dictionary's keys and only a
        list keeps this order for the site.
        """
        return list(SCHEMES)

    @computed_field
    @property
    def scoped(self) -> dict[Scheme, dict[str, str]]:
        """
        Writes the value every role's custom property takes under each
        scheme alone, against the properties of the colors and roles it
        names, so a part of a page drawn under one scheme, whichever scheme
        the site shows, declares each role for itself. The dump carries it,
        so the site declares a role under one scheme.
        """
        return {
            scheme: {
                name: role.under(lambda color, _: f"var(--tm-{color})", scheme)
                for name, role in self.roles.every.items()
            }
            for scheme in SCHEMES
        }

    def shade(self, name: str, scheme: Scheme | None = None) -> str:
        """
        Looks up the hex a palette color takes, or the one a role holding
        one color per scheme takes under `scheme`, raising `KeyError` on a
        role named without a scheme.
        """
        if scheme is None or name in self.colors:
            return self.colors[name]
        return self.roles.pairs[name].under(self.shade, scheme)

    @computed_field
    @property
    def shades(self) -> dict[Scheme, dict[str, str]]:
        """
        Resolves every role holding one color per scheme to the hex it takes
        under each scheme, under the name its custom property takes. The
        dump carries it, so the site looks a role's color up.
        """
        return {
            scheme: {role: self.shade(role, scheme) for role in self.roles.pairs}
            for scheme in SCHEMES
        }

    def sheet(self, path: str) -> str:
        """
        Writes the stylesheet the mark filed under `path` opens on, in the
        palette's own colors.
        """
        return self.emblems[path].sheet(self.colors)

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares the project's palette, the one place a color is written
        down. Each ramp step carries its color beside the mix that produces
        it.
        """
        return cls(
            contrasts = {"mark": 3, "text": 4.5},
            hues      = {
                "apricot": Color(
                    hex     = "#e8876f",
                    purpose = "The critical state, and the water's height above the "
                    "datum and the pass in every drawing"
                ),

                "cashmere": Color(
                    hex     = "#e3c3a3",
                    purpose = "The second color and the sand, on fills and washes "
                    "under either scheme, on words under the dark one alone, and on "
                    "the datum and the shore in every drawing"
                ),

                "celadon": Color(
                    hex     = "#8cc5a3",
                    purpose = "The cool complement and the success state, and the "
                    "gauge and the distance it reads in every drawing"
                ),

                "chambray": Color(
                    hex     = "#7db3e0",
                    purpose = "A cool accent and a chart series"
                ),

                "eureka": Color(
                    hex     = "#e8c840",
                    purpose = "The warning state, on a line a coverage report finds "
                    "partly covered"
                ),

                "heath": Color(
                    hex     = "#c08597",
                    purpose = "The shell's pink the docs label wears, and a chart "
                    "series"
                ),

                "october": Color(
                    hex     = "#c67533",
                    purpose = "The pumpkin of the jack-o'-lanterns floating on the "
                    "front page's strip through October"
                ),

                "seacaller": Color(
                    hex     = "#4b8488",
                    purpose = "The deep teal, a chart series, and the moment a reading "
                    "is taken in every drawing"
                ),

                "toronto": Color(
                    hex     = "#5069ad",
                    purpose = "The lead color, on the t+m symbol in the logo, on the "
                    "title's monogram and its water, on the favicon's t+m symbol under "
                    "the light scheme, on the touch icon's square, on the buttons and "
                    "the badges under both schemes, and on a link under the light one"
                ),

                "ube": Color(
                    hex     = "#8a80cb",
                    purpose = "The violet below the lead, a chart series, the sensor's "
                    "height in every drawing, and a citation on every page"
                )
            },
            labels = {
                "darkest-forest": Color(
                    hex     = "#233112",
                    purpose = "The forest night behind the sparkles"
                ),

                "titan-white": Color(
                    hex     = "#e6e6ff",
                    purpose = "The white of a sail"
                )
            },
            emblems = {
                "docs/assets/identity/logo.svg": Emblem(
                    carries = "The t+m symbol alone, its ink centered in the file, "
                    "washed diagonally from Toronto Deep into Toronto, and from "
                    "Toronto Mid into Toronto Pale under a dark color scheme",
                    dark     = {"s": "toronto-pale", "t": "toronto-mid"},
                    fills    = {"s": "toronto", "t": "toronto-deep"},
                    gradient = "m",
                    size     = Sizing(
                        least = 14,
                        most  = 56,
                        shown = 22,
                        side  = "height"
                    ),
                    surface = "The navigation bar of every page, where it stands for "
                    "the site's name"
                ),

                **{
                    f"{cls.panes}/{word}.svg": Emblem(
                        carries = f"The word {word.capitalize()} centered across a "
                        "filled pane on the waterline every pane of Where to "
                        "Start shares, above the short dashes its light breaks "
                        "into",
                        dark = {
                            "g" : "toronto-pale",
                            "h" : "toronto-pale",
                            "k" : "toronto-night",
                            "r" : "toronto-mid",
                            "w" : "ground"
                        },
                        fills = {
                            "g" : "toronto-pale",
                            "h" : "toronto",
                            "k" : "ground",
                            "r" : "toronto",
                            "w" : "toronto-deep"
                        },
                        size = Sizing(
                            least = 120,
                            most  = 260,
                            shown = 260,
                            side  = "width"
                        ),
                        surface = "The README's Where to Start, linking its page"
                    )
                    for word in ("understand", "check", "run")
                },

                "docs/assets/identity/title.svg": Emblem(
                    carries = "The name with the monogram as its m, the monogram on a "
                    "fine horizon along the foot of its letters above the short dashes "
                    "its light breaks into on the water, with pale glints among them",
                    fills = {
                        "g" : "toronto-pale",
                        "h" : "toronto",
                        "m" : "toronto",
                        "r" : "toronto",
                        "w" : "toronto-haze"
                    },
                    size = Sizing(
                        least = 120,
                        most  = 460,
                        shown = 320,
                        side  = "width"
                    ),
                    surface = "The front page, the README, and the base preview card"
                ),

                "docs/assets/identity/touch.svg": Emblem(
                    carries = "The t+m symbol alone in Cararra, centered on a square "
                    "of Toronto that a phone rounds",
                    fills = {"k": "toronto", "m": "ground"},
                    size  = Sizing(
                        least = 20,
                        most  = 180,
                        shown = 32,
                        side  = "height"
                    ),
                    surface = "The home screen of a phone the site is added to and a "
                    "browser's favorites, as the apple-touch-icon.png the build draws "
                    "from it at 180 pixels"
                ),

                "docs/public/favicon.svg": Emblem(
                    carries = "The t+m symbol alone, centered in a square, in Toronto "
                    "Pale under a dark color scheme",
                    dark  = {"m": "toronto-pale"},
                    fills = {"m": "toronto"},
                    size  = Sizing(
                        least = 12,
                        most  = 64,
                        shown = 16,
                        side  = "height"
                    ),
                    surface = "The browser tab"
                )
            },
            neutrals = {
                "dark": Color(
                    hex     = "#1a1a1a",
                    name    = "Near Black",
                    purpose = "The dark ground on the site and on every chart, and "
                    "body text on the light ground"
                ),

                "grid": Color(
                    hex     = "#535353",
                    name    = "Emperor",
                    purpose = "GMRI's dark gray, for the grid of every chart and quiet "
                    "text on the light ground"
                ),

                "ground": Color(
                    hex     = "#f2f1ee",
                    name    = "Cararra",
                    purpose = "GMRI's warm white, the light ground, body text on the "
                    "dark ground, and the touch icon's t+m symbol"
                ),

                "muted": Color(
                    hex     = "#999999",
                    name    = "Mid Gray",
                    purpose = "The rule dividing a page, a mark on the dark ground, "
                    "and the base of quiet text there"
                )
            },
            ramps = {
                "apricot": {
                    "ink"  : RampStep(hex="#bb6c58", share=15, toward="black"),
                    "deep" : RampStep(hex="#8a4e3f", share=32, toward="black")
                },

                "cashmere": {
                    "ink"  : RampStep(hex="#7f6c59", share=35, toward="black"),
                    "deep" : RampStep(hex="#5c4e40", share=48, toward="black")
                },

                "celadon": {
                    "mid"  : RampStep(hex="#638d74", share=22, toward="black"),
                    "ink"  : RampStep(hex="#4c6d59", share=35, toward="black"),
                    "deep" : RampStep(hex="#364f40", share=48, toward="black")
                },

                "october": {"lift": RampStep(hex="#d08a56", share=15, toward="white")},

                "ube": {
                    "ink"  : RampStep(hex="#5a5387", share=26, toward="black"),
                    "lift" : RampStep(hex="#9e97d5", share=18, toward="white")
                },

                "dark": {
                    "lift" : RampStep(hex="#232323", share=5, toward="white"),
                    "sink" : RampStep(hex="#0e0e0e", share=25, toward="black")
                },

                "ground": {"lift": RampStep(hex="#f8f8f6", share=50, toward="white")},

                "muted": {
                    "ink"  : RampStep(hex="#848484", share=10, toward="black"),
                    "lift" : RampStep(hex="#a5a5a5", share=12, toward="white")
                },

                "seacaller": {
                    "lift": RampStep(hex="#78a2a5", share=25, toward="white")
                },

                "toronto": {
                    "deep"  : RampStep(hex="#37497b", share=22, toward="black"),
                    "haze"  : RampStep(
                        chroma = 0.5,
                        hex    = "#8792ac",
                        share  = 27,
                        toward = "white"
                    ),
                    "mid"   : RampStep(hex="#7c91c4", share=27, toward="white"),
                    "night" : RampStep(hex="#1f2a4b", share=45, toward="black"),
                    "pale"  : RampStep(hex="#9babd3", share=45, toward="white")
                }
            },
            roles = Roles(
                cite     = Text(dark="ube-lift", light="ube-ink"),
                deep     = Text(dark="toronto-pale", light="toronto-deep"),
                elevated = Ground(dark="dark-lift", light="ground"),
                ink      = Text(dark="ground", light="dark"),
                link     = Text(dark="toronto-pale", light="toronto-deep"),
                page     = Ground(dark="dark", light="ground"),
                quiet    = Text(dark="muted-lift", light="grid"),
                raised   = Ground(dark="dark-lift", light="ground-lift"),
                rule     = Mix(color="muted", dark=30, light=40),
                sheer    = Mix(color="raised", dark=75, light=75),
                sunken   = Ground(dark="dark-sink", light="ground-lift"),
                tint     = Mix(color="link", dark=16, light=14),
                shown    = {
                    "apricot"   : Mark(dark="apricot", light="apricot-ink"),
                    "cashmere"  : Mark(dark="cashmere", light="cashmere-ink"),
                    "celadon"   : Mark(dark="celadon", light="celadon-ink"),
                    "muted"     : Mark(dark="muted", light="muted-ink"),
                    "october"   : Mark(dark="october", light="october"),
                    "seacaller" : Mark(dark="seacaller-lift", light="seacaller"),
                    "toronto"   : Mark(dark="toronto-mid", light="toronto-deep"),
                    "ube"       : Mark(dark="ube-lift", light="ube-ink")
                },
                text = {
                    "apricot"  : Text(dark="apricot", light="apricot-deep"),
                    "cashmere" : Text(dark="cashmere", light="cashmere-deep"),
                    "celadon"  : Text(dark="celadon", light="celadon-deep"),
                    "ube"      : Text(dark="ube-lift", light="ube-ink")
                }
            ),
            seasonal = ["october"],
            series   = [
                "toronto", "cashmere", "celadon", "ube",
                "chambray", "seacaller", "heath"
            ]
        )

    @staticmethod
    def token(color: str, step: str) -> str:
        """
        Joins a ramp step's name to its color's by a hyphen, as in
        `toronto-deep`, the one naming of a ramp step every other name
        reads.
        """
        return f"{color}-{step}"

    @computed_field
    @property
    def uses(self) -> dict[str, list[str]]:
        """
        Lists where the palette sets each color, under the color's name,
        meaning each role that takes it under a scheme, or under both where
        the role takes it under each, each translucent role that lays it,
        through the role it lays where it lays one, each mark whose fills
        take it, and each place in the series, where a color nothing sets
        takes an empty list.
        """
        roles = self.roles

        def taken(*, dark: str, light: str, role: str) -> list[tuple[str, str]]:
            """
            Pairs each color `role` takes with where it takes it, under both
            schemes where the two are one color.
            """
            if light == dark:
                return [(light, f"{role} · both")]
            return [(light, f"{role} · light"), (dark, f"{role} · dark")]

        def laid(name: str, scheme: Scheme) -> str:
            """
            Names the color a translucent role lays under `scheme`, the
            color of the role it lays where it lays one.
            """
            return name if name in self.colors else getattr(roles.pairs[name], scheme)

        held = [
            *(
                *taken(dark=pair.dark, light=pair.light, role=role)
                for role, pair in roles.pairs.items()
            ),
            *(
                *taken(
                    dark  = laid(mix.color, "dark"),
                    light = laid(mix.color, "light"),
                    role  = role
                )
                for role, mix in roles.translucent.items()
            ),
            *(
                (color, PurePath(path).name)
                for path, emblem in self.emblems.items()
                for color in emblem.colors
            ),
            *((color, f"series {place}") for place, color in enumerate(
                self.series,
                start = 1
            ))
        ]
        return {
            name: [use for color, use in held if color == name]
            for name in self.colors
        }

    def written(self, name: str, scheme: Scheme | None = None) -> str:
        """
        Writes one color as the identity page names it, its token beside its
        hex, each in a code span, where the site sets a swatch beside the
        hex. A role holding one color per scheme writes the color it takes
        under `scheme`.
        """
        return f"`{name}` `{self.shade(name, scheme)}`"


class Terminal(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The style each part of what a `tidemark` command prints takes in the
    terminal, which both consoles the app builds read as one Rich theme.
    Words stay in the terminal's own ink but for a status word, whose color
    names its kind, and a column's name, which is Toronto.
    """

    styles: frozendict[str, Ink]
    """
    The style of each part, under the name a line sets it by, which is
    Rich's own name where a column or a prompt Rich ships sets it.
    """

    palette: Palette = Field(default_factory=Palette.shipped)
    """
    The palette each color is read from.
    """

    @property
    def theme(self) -> Theme:
        """
        Gathers every style into the Rich theme both consoles print in, each
        color read from the palette.
        """
        return Theme(
            {name: ink.style(self.palette) for name, ink in self.styles.items()}
        )

    def console(self, **settings: Any) -> Console:
        """
        Builds a console in `theme` that prints a message as written,
        reading no markup, highlighting nothing, and replacing no emoji
        code, so a bracket or a word between colons in what a service
        answered stays in the line.

        Args:
            settings: Whatever else the console takes, such as `stderr`.
        """
        return Console(
            emoji     = False,
            highlight = False,
            markup    = False,
            theme     = self.theme,
            **settings
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares the terminal's styles. Each kind of status word is bold in
        a color of its own: a step under way in Toronto, a finished step in
        Seacaller, a step that found nothing new in the muted ink, the Read
        and Next lines in Ube, a notice in the cashmere ink, and a failure
        in the apricot ink, the last two also coloring the stripe beside
        their line. A column's name is bold Toronto over a rule in the muted
        ink, and the bed still ahead of the water is the dimmed muted ink.
        Rich's elapsed column, whose own style is yellow, prints the time
        a step has taken in the terminal's own ink, as Rich's prompt prints
        its choices, its default, and the line refusing an answer, in place
        of its own bold magenta, bold cyan, and red.
        """
        return cls(
            styles = {
                "bed"              : Ink(color="muted-ink", dim=True),
                "failure"          : Ink(bold=True, color="apricot-ink"),
                "finished"         : Ink(bold=True, color="seacaller"),
                "guide"            : Ink(bold=True, color="ube"),
                "head"             : Ink(bold=True, color="toronto"),
                "notice"           : Ink(bold=True, color="cashmere-ink"),
                "progress.elapsed" : Ink(),
                "prompt.choices"   : Ink(),
                "prompt.default"   : Ink(),
                "prompt.invalid"   : Ink(),
                "rule"             : Ink(color="muted-ink"),
                "unchanged"        : Ink(bold=True, color="muted-ink"),
                "underway"         : Ink(bold=True, color="toronto")
            }
        )

    @model_validator(mode="after")
    def styles_take_palette_colors(self) -> Self:
        """
        Raises where a style names a color the palette does not hold.
        """
        Palette.require(
            known = self.palette.colors,
            names = {ink.color for ink in self.styles.values() if ink.color}
        )
        return self
