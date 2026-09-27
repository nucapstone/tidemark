"""
Holds the project's palette, which `Palette.shipped()` declares, with the
`Color` and `Emblem` records it files each color and each mark under, the
`Roles` every surface reads it through, and the `Report` holding what the
two coverage reports draw beyond those roles. A figure reads the palette
directly, and `docs:render` writes it out for the site, as the tables of
the identity page, and as the stylesheet both coverage reports take, so each
color and the role it plays are declared once.
"""

from abc                 import abstractmethod
from collections         import Counter
from collections.abc     import Collection
from importlib.resources import read_text
from pydantic            import BaseModel, Field, StringConstraints, computed_field, model_validator
from re     import findall
from typing import Annotated, Literal, Self

type Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9a-f]{6}$")]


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


class Emblem(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One of the marks the project sets, a file of outlined paths that depends
    on no font the reader's machine holds.
    """

    carries: str
    """
    What the emblem draws.
    """

    colors: list[str]
    """
    The palette colors the emblem's fills take, each named as
    `Palette.colors` names it.
    """

    surface: str
    """
    Where the emblem appears.
    """

    def hexes(self, colors: dict[str, str]) -> set[str]:
        """
        Looks up the hex of each color the emblem's fills take in `colors`,
        which holds every palette color under its name.
        """
        return {colors[color] for color in self.colors}


class Role(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The value one CSS custom property, such as `--tm-rule`, holds under each
    color scheme.
    """

    @abstractmethod
    def shades(self, palette: Palette) -> tuple[str, str]:
        """
        Reads the value the role takes under each scheme out of `palette`.

        Returns:
            The light scheme's value, then the dark scheme's.
        """

    def switched(self, palette: Palette) -> str:
        """
        Writes the role as its custom property holds it, one value where
        both schemes agree and a `light-dark()` naming the light scheme's
        value first where they differ.
        """
        light, dark = self.shades(palette)
        return light if light == dark else f"light-dark({light}, {dark})"

    @abstractmethod
    def written(self, palette: Palette) -> tuple[str, str]:
        """
        Writes the color the role takes under each scheme as the identity
        page sets it, each color written the way `Palette.written` writes
        it.

        Returns:
            The light scheme's cell, then the dark scheme's.
        """


class Step(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One step of a ramp, a darker or lighter form of the color the ramp is
    filed under, held as the color itself beside the mix that produces it.
    """

    hex: Hex
    """
    The color of the step, which is what a figure and the site both read, so
    neither one computes a mix of its own.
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

    share: int = Field(gt=0, lt=100)
    """
    The percentage of the mix that the end color takes in the oklch color
    space, so a larger share moves the color further toward black or white.
    """

    def expression(self, base: str) -> str:
        """
        Writes the CSS that derives the step from `base`, a mix toward black
        or white in the oklch color space, taken through a relative color
        that scales its chroma where the step keeps less than all of it.

        Returns:
            That expression, as a stylesheet or a design tool reads it.
        """
        mix = f"color-mix(in oklch, {base}, {self.toward} {self.share}%)"
        if self.chroma == 1:
            return mix
        return f"oklch(from {mix} l calc(c * {self.chroma:g}) h)"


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

    dark: int = Field(gt=0, lt=100)
    """
    The percentage of the color that shows on the dark ground.
    """

    light: int = Field(gt=0, lt=100)
    """
    The percentage of the color that shows on the light ground.
    """

    def shades(self, palette: Palette) -> tuple[str, str]:
        """
        Writes the color each scheme lays as a `color-mix()` with
        `transparent` at that scheme's share, so whatever sits beneath shows
        through the rest.

        Returns:
            The light scheme's mix, then the dark scheme's.
        """
        return tuple(
            f"color-mix(in srgb, {color} {share}%, transparent)"
            for color, share in (
                (palette.shade(self.color, "light"), self.light),
                (palette.shade(self.color, "dark"), self.dark)
            )
        )

    def written(self, palette: Palette) -> tuple[str, str]:
        """
        Writes the color beside the share of it each scheme lays over the
        ground.

        Returns:
            The light scheme's cell, then the dark scheme's.
        """
        return tuple(
            f"{palette.written(self.color, scheme)} at {share}%"
            for scheme, share in (("light", self.light), ("dark", self.dark))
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

    def shades(self, palette: Palette) -> tuple[str, str]:
        """
        Looks up the color each scheme names.

        Returns:
            The light scheme's color, then the dark scheme's.
        """
        return palette.colors[self.light], palette.colors[self.dark]

    def written(self, palette: Palette) -> tuple[str, str]:
        """
        Writes the color each scheme names.

        Returns:
            The light scheme's cell, then the dark scheme's.
        """
        return palette.written(self.light), palette.written(self.dark)


class Report(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What a coverage report draws beyond the roles every surface shares,
    written out as the stylesheet both reports take.
    """

    faces: dict[str, str]
    """
    The type stack each report sets its prose and its code in, under the
    name its custom property takes.
    """

    mixes: dict[str, Mix]
    """
    The wash each level of coverage lays over a marked line, the wash a
    skipped or excluded line takes, and the fill on a missed statement.
    """

    pairs: dict[str, Pair]
    """
    The color each level of coverage is marked in, the ink on a solid mark,
    and the color of a string in the report's code.
    """

    palette: Palette = Field(default_factory=lambda: Palette.shipped())
    """
    The palette every role the report draws takes its colors from.
    """

    @property
    def roles(self) -> dict[str, Role]:
        """
        Gathers every role the report can draw under each role's name,
        meaning the `Roles` every surface shares and the colors only this
        report draws.
        """
        shared = self.palette.roles
        return shared.pairs | self.pairs | self.mixes | shared.translucent

    @property
    def stylesheet(self) -> str:
        """
        Writes out the stylesheet both coverage reports take, a `:root`
        block declaring each entry of `roles` and `faces` that the rules in
        `reports.css` read, followed by those rules.
        """
        rules   = read_text("tidemark.identity", "reports.css")
        read    = set(findall(r"var\(--tm-([a-z-]+)\)", rules))
        written = {
            name: role.switched(self.palette) for name, role in self.roles.items()
        }
        declared = {
            name: value for name, value in (written | self.faces).items() if name in read
        }
        width = max(map(len, declared))
        return (
            ":root {\n  color-scheme: light dark;\n\n"
            + "".join(
                f"  --tm-{name:<{width}} : {value};\n"
                for name, value in sorted(declared.items())
            )
            + "}\n\n"
            + rules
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
                "missed-fill" : Mix(color="apricot", dark=50, light=50),
                "skipped"     : Mix(color="muted", dark=20, light=30)
            },
            pairs = {level: Pair(dark=hue, light=hue) for level, hue in levels.items()} | {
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

    deep: Pair
    """
    The deeper link, which a hovered link and a link on a tinted ground take.
    """

    elevated: Pair
    """
    A surface floating above the page, such as a card or a menu.
    """

    ink: Pair
    """
    Body text.
    """

    link: Pair
    """
    A link at rest.
    """

    page: Pair
    """
    The page's own ground.
    """

    quiet: Pair
    """
    Text set back from the body, such as a caption, a comment, or a line
    number.
    """

    raised: Pair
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
    The surface each widget on the front page lays over the water, which
    lets the water show through beneath its words and marks.
    """

    shown: dict[str, Pair]
    """
    The step of each color that reads as a mark on each scheme's own ground,
    at the 3:1 contrast WCAG asks of a mark, filed under the color's name.
    """

    sunken: Pair
    """
    A surface set below the page, such as the sidebar.
    """

    text: dict[str, Pair]
    """
    The step of each color that reads as words on each scheme's own ground,
    at the 4.5:1 contrast WCAG asks of text, filed under the color's name.
    """

    @property
    def referenced(self) -> set[str]:
        """
        Collects every palette color the roles refer to, meaning each color
        a pair takes under either scheme, each color a shown or text step
        is filed under, and each color a mix lays that is not a role holding
        one color per scheme.
        """
        return (
            self.shown.keys()
            | self.text.keys()
            | {mix.color for mix in self.translucent.values()} - self.pairs.keys()
            | {color for pair in self.pairs.values() for color in (
                pair.dark, pair.light
            )}
        )

    @computed_field
    @property
    def pairs(self) -> dict[str, Pair]:
        """
        Gathers every role holding one color per scheme under the name its
        custom property takes, a shown or a text step under its color's
        name joined by a hyphen to `shown` or `text`, as in `celadon-shown`.
        The dump carries it, so the site reads this one naming rather than
        working the same rule out again in TypeScript.
        """
        return (
            {name: value for name, value in self if isinstance(value, Pair)}
            | {Palette.token(color, "shown"): pair for color, pair in self.shown.items()}
            | {Palette.token(color, "text"): pair for color, pair in self.text.items()}
        )

    @computed_field
    @property
    def translucent(self) -> dict[str, Mix]:
        """
        Gathers every role laid over whatever sits beneath it at a share
        of its strength, under the name its custom property takes. The dump
        carries it, so the site writes each one without naming them again
        in TypeScript.
        """
        return {name: value for name, value in self if isinstance(value, Mix)}


class Palette(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every color the project sets, on a figure, on the site, on a label, and
    in each mark.
    """

    emblems: dict[str, Emblem]
    """
    Each mark the project sets, under the path of its file.
    """

    hues: dict[str, Color]
    """
    The brand color, its complements, and the state colors, each by name.
    """

    labels: dict[str, Color]
    """
    The hues only a label wears, each by name.
    """

    neutrals: dict[str, Color]
    """
    The grounds, the grid, and the muted text, each under a token naming what it colors.
    """

    ramps: dict[str, dict[str, Step]]
    """
    The darker and lighter steps of a hue or a neutral, filed under that
    color's name and then under each step's own.
    """

    roles: Roles
    """
    The color each role takes under each scheme, every one of them a color
    this palette holds.
    """

    series: list[str]
    """
    The hues a chart colors its series with, each by name and in the order a
    chart takes them.
    """

    @property
    def cycle(self) -> list[str]:
        """
        Looks up the hex of each hue the series names.

        Returns:
            The series' colors in the order a chart takes them.
        """
        return [self.colors[name] for name in self.series]

    @property
    def declared(self) -> dict[str, Color]:
        """
        Gathers every color the palette declares rather than mixes, meaning
        each hue, each label hue, and each neutral, under the name it is
        filed by.
        """
        return self.hues | self.labels | self.neutrals

    @property
    def derived(self) -> dict[str, Step]:
        """
        Gathers every ramp step under the token `token` gives it.
        """
        return {
            self.token(color, name): step
            for color, ramp in self.ramps.items()
            for name, step in ramp.items()
        }

    @property
    def expressions(self) -> dict[str, str]:
        """
        Writes each ramp step as the CSS that derives it from its color.

        Returns:
            Each step's expression under the name `colors` gives the step.
        """
        return {
            self.token(color, name): step.expression(self.colors[color])
            for color, ramp in self.ramps.items()
            for name, step in ramp.items()
        }

    @property
    def fills(self) -> dict[str, set[str]]:
        """
        Resolves the colors each emblem's fills take to the hexes the
        palette holds for them.

        Returns:
            Each emblem's hexes under the path of its file.
        """
        return {path: emblem.hexes(self.colors) for path, emblem in self.emblems.items()}

    @property
    def names(self) -> dict[str, str]:
        """
        Names each color the way a page does, in title case whatever case
        its declaration writes, a declared color by the name a neutral goes
        by and otherwise by its token, as in Titan White, and a ramp step by
        its color's name beside its own, as in Toronto Night.
        """
        declared = {key: color.called(key) for key, color in self.declared.items()}
        named    = declared | {
            self.token(color, name): f"{declared[color]} {name}"
            for color, ramp in self.ramps.items()
            for name in ramp
        }
        return {token: name.title() for token, name in named.items()}

    @computed_field
    @property
    def colors(self) -> dict[str, str]:
        """
        Gathers every color under its name, a ramp step under the token
        `token` gives it. The dump carries it, so the site reads this one
        naming of a step rather than working the same rule out again in
        TypeScript.
        """
        return {name: color.hex for name, color in self.declared.items()} | {
            token: step.hex for token, step in self.derived.items()
        }

    @model_validator(mode="after")
    def colors_are_declared_once(self) -> Self:
        """
        Raises where two colors share a name, which `colors` would keep only
        one of, or share a hex, which the site's swatches would name after
        one of them alone.
        """
        named = [*self.hues, *self.labels, *self.neutrals, *self.derived]
        for kind, counted in [("name", named), ("hex", self.colors.values())]:
            if shared := sorted(
                value for value, n in Counter(counted).items() if n > 1
            ):
                raise ValueError(
                    f"more than one color takes the {kind} {', '.join(shared)}"
                )
        return self

    @model_validator(mode="after")
    def emblems_take_declared_colors(self) -> Self:
        """
        Raises where an emblem names a color the palette does not hold.
        """
        self.require(
            known = self.colors,
            names = {color for mark in self.emblems.values() for color in mark.colors}
        )
        return self

    @model_validator(mode="after")
    def ramps_mix_from_declared_colors(self) -> Self:
        """
        Raises where a ramp is filed under a name no hue and no neutral
        carries, since its steps would then mix from a color the palette
        does not hold.
        """
        self.require(known=self.hues.keys() | self.neutrals.keys(), names=self.ramps)
        return self

    @staticmethod
    def require(*, known: Collection[str], names: Collection[str], kind: str = "color"):
        """
        Raises where any of `names` is one `known` does not hold, naming
        each such name.

        Args:
            known : The names the palette holds.
            names : The names one part of the palette reads.
            kind  : What each name in `known` names, which the error
                    reports.
        """
        if unknown := set(names) - set(known):
            raise ValueError(f"no {kind} is named {', '.join(sorted(unknown))}")

    @model_validator(mode="after")
    def roles_take_declared_colors(self) -> Self:
        """
        Raises where a role names a color the palette does not hold, where
        a mix names neither such a color nor a role holding one color per
        scheme, where a shown or text step is filed under an unknown color,
        or where a role takes a name a color already carries, since its
        custom property would then replace that color's.
        """
        roles = self.roles
        self.require(known=self.colors, names=roles.referenced)
        if taken := {*roles.pairs, *roles.translucent} & self.colors.keys():
            raise ValueError(f"a color is already named {', '.join(sorted(taken))}")
        return self

    def scheme(self, name: Literal["dark", "light"]) -> dict[str, str]:
        """
        Resolves every role holding one color per scheme to the color it
        takes under the scheme `name` names.

        Returns:
            Each role's hex under the name its custom property takes.
        """
        return {
            role: self.colors[getattr(
                pair,
                name
            )] for role, pair in self.roles.pairs.items()
        }

    @model_validator(mode="after")
    def series_take_declared_hues(self) -> Self:
        """
        Raises where `series` names a color that is not a hue, a neutral
        among them.
        """
        self.require(kind="hue", known=self.hues, names=self.series)
        return self

    def shade(self, name: str, scheme: Literal["dark", "light"]) -> str:
        """
        Looks up the hex a palette color, or a role holding one color per
        scheme, takes under `scheme`.
        """
        return (self.colors | self.scheme(scheme))[name]

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares the project's palette, the one place a color is written
        down. Each ramp step carries its color beside the mix that produces
        it, and the site's suite holds the two together.
        """
        return cls(
            hues = {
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

                "seacaller": Color(
                    hex     = "#4b8488",
                    purpose = "The deep teal, a chart series, and the moment a reading "
                    "is taken in every drawing"
                ),

                "toronto": Color(
                    hex     = "#5069ad",
                    purpose = "The lead color, on the monogram, the buttons, and "
                    "the badges under both schemes, and on a link under the "
                    "light one"
                ),

                "ube": Color(
                    hex     = "#8a80cb",
                    purpose = "The violet below the lead, a chart series, the sensor's "
                    "height in every drawing, and a cited study on every page"
                )
            },
            labels = {
                "darkest-forest": Color(
                    hex     = "#233112",
                    purpose = "The forest night behind the sparkles, which appears on "
                    "a label alone"
                ),

                "heath": Color(
                    hex     = "#c08597",
                    purpose = "The shell's pink, which appears on a label alone"
                ),

                "titan-white": Color(
                    hex     = "#e6e6ff",
                    purpose = "The white of a sail, which appears on a label alone"
                )
            },
            emblems = {
                "docs/assets/logo.svg": Emblem(
                    carries = "The monogram alone",
                    colors  = ["toronto"],
                    surface = "The navigation bar of every page, where it stands for "
                    "the site's name"
                ),

                "docs/assets/title.svg": Emblem(
                    carries = "The name, with the monogram standing in for its m",
                    colors  = ["toronto", "toronto-haze"],
                    surface = "The front page and the README, and the benchmark disk "
                    "the team is stamped on, which sets it in the disk's own tones"
                ),

                "docs/public/favicon.svg": Emblem(
                    carries = "The monogram centered in a square",
                    colors  = ["toronto"],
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
                    purpose = "GMRI's warm white, the light ground, and body text on "
                    "the dark ground"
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
                    "ink"  : Step(hex="#bb6c58", share=15, toward="black"),
                    "deep" : Step(hex="#8a4e3f", share=32, toward="black")
                },

                "cashmere": {
                    "ink"  : Step(hex="#7f6c59", share=35, toward="black"),
                    "deep" : Step(hex="#5c4e40", share=48, toward="black")
                },

                "celadon": {
                    "ink"  : Step(hex="#4c6d59", share=35, toward="black"),
                    "deep" : Step(hex="#364f40", share=48, toward="black")
                },

                "ube": {
                    "ink"  : Step(hex="#5a5387", share=26, toward="black"),
                    "lift" : Step(hex="#9e97d5", share=18, toward="white")
                },

                "dark": {
                    "lift" : Step(hex="#232323", share=5, toward="white"),
                    "sink" : Step(hex="#0e0e0e", share=25, toward="black")
                },

                "ground": {"lift": Step(hex="#f8f8f6", share=50, toward="white")},

                "muted": {
                    "ink"  : Step(hex="#848484", share=10, toward="black"),
                    "lift" : Step(hex="#a3a3a3", share=10, toward="white")
                },

                "seacaller": {"lift": Step(hex="#78a2a5", share=25, toward="white")},

                "toronto": {
                    "deep"  : Step(hex="#37497b", share=22, toward="black"),
                    "haze"  : Step(
                        chroma = 0.5,
                        hex    = "#8792ac",
                        share  = 27,
                        toward = "white"
                    ),
                    "mid"   : Step(hex="#7c91c4", share=27, toward="white"),
                    "night" : Step(hex="#1f2a4b", share=45, toward="black"),
                    "pale"  : Step(hex="#9babd3", share=45, toward="white")
                }
            },
            roles = Roles(
                deep     = Pair(dark="toronto-pale", light="toronto-deep"),
                elevated = Pair(dark="dark-lift", light="ground"),
                ink      = Pair(dark="ground", light="dark"),
                link     = Pair(dark="toronto-mid", light="toronto"),
                page     = Pair(dark="dark", light="ground"),
                quiet    = Pair(dark="muted-lift", light="grid"),
                raised   = Pair(dark="dark-lift", light="ground-lift"),
                rule     = Mix(color="muted", dark=30, light=40),
                sheer    = Mix(color="raised", dark=75, light=75),
                sunken   = Pair(dark="dark-sink", light="ground-lift"),
                shown    = {
                    "apricot"   : Pair(dark="apricot", light="apricot-ink"),
                    "cashmere"  : Pair(dark="cashmere", light="cashmere-ink"),
                    "celadon"   : Pair(dark="celadon", light="celadon-ink"),
                    "muted"     : Pair(dark="muted", light="muted-ink"),
                    "seacaller" : Pair(dark="seacaller-lift", light="seacaller"),
                    "toronto"   : Pair(dark="toronto-mid", light="toronto-deep"),
                    "ube"       : Pair(dark="ube-lift", light="ube-ink")
                },
                text = {
                    "apricot"  : Pair(dark="apricot", light="apricot-deep"),
                    "cashmere" : Pair(dark="cashmere", light="cashmere-deep"),
                    "celadon"  : Pair(dark="celadon", light="celadon-deep"),
                    "ube"      : Pair(dark="ube-lift", light="ube-ink")
                }
            ),
            series = ["toronto", "cashmere", "celadon", "ube", "chambray", "seacaller"]
        )

    @staticmethod
    def token(color: str, step: str) -> str:
        """
        Joins a ramp step's name to its color's by a hyphen, as in
        `toronto-deep`, the one naming of a step every other name reads.
        """
        return f"{color}-{step}"

    def written(self, name: str, scheme: Literal["dark", "light"] = "light") -> str:
        """
        Writes one color as the identity page names it, its token beside its
        hex, each in a code span, where the site sets a swatch beside the
        hex. A role holding one color per scheme writes the color it takes
        under `scheme`.
        """
        return f"`{name}` `{self.shade(name, scheme)}`"
