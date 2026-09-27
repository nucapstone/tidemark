"""
Holds the typed record of the project's palette beside the one palette it
declares, which `Palette.shipped()` returns, together with the `Roles` every
surface reads it through. A figure reads that palette directly, and the task
behind `docs:render` writes it out as the file the site under `docs/` reads
and as the stylesheet both coverage reports take, so a color and the role it
plays are each declared once and no surface keeps a copy of its own.
"""

from pydantic import BaseModel, Field, StringConstraints, computed_field, model_validator
from typing   import Annotated, Literal, Self

type Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9a-f]{6}$")]


class Mix(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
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


class Pair(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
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

    share: int = Field(gt=0, lt=100)
    """
    The percentage of the mix that the end color takes in the oklch color
    space, so a larger share moves the color further toward black or white.
    """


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
            | {f"{color}-shown": pair for color, pair in self.shown.items()}
            | {f"{color}-text": pair for color, pair in self.text.items()}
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
    Every color the project sets, on a figure and on the site alike.
    """

    hues: dict[str, Hex]
    """
    The brand color, its complements, and the state colors, each by name.
    """

    neutrals: dict[str, Hex]
    """
    The grounds, the grid, and the muted text, each by the role it plays.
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
        return [self.hues[name] for name in self.series]

    @computed_field
    @property
    def colors(self) -> dict[str, str]:
        """
        Gathers every color by name, a ramp step under its color's name
        joined to its own by a hyphen, as in `toronto-deep`. The dump
        carries it, so the site reads this one naming of a step rather than
        working the same rule out again in TypeScript.
        """
        steps = {
            f"{color}-{name}": step.hex
            for color, ramp in self.ramps.items()
            for name, step in ramp.items()
        }
        return self.hues | self.neutrals | steps

    @model_validator(mode="after")
    def ramps_mix_from_declared_colors(self) -> Self:
        """
        Raises where a ramp is filed under a name no hue and no neutral
        carries, since its steps would then mix from a color the palette
        does not hold.
        """
        if unknown := self.ramps.keys() - self.hues.keys() - self.neutrals.keys():
            raise ValueError(f"no color is named {', '.join(sorted(unknown))}")
        return self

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
        if unknown := roles.referenced - self.colors.keys():
            raise ValueError(f"no color is named {', '.join(sorted(unknown))}")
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
        if unknown := set(self.series) - self.hues.keys():
            raise ValueError(f"no hue is named {', '.join(sorted(unknown))}")
        return self

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares the project's palette, the one place a color is written
        down. Each ramp step carries its color beside the mix that produces
        it, and the site's suite holds the two together.
        """
        return cls(
            hues = {
                "apricot"   : "#e8876f",
                "cashmere"  : "#e3c3a3",
                "celadon"   : "#8cc5a3",
                "chambray"  : "#7db3e0",
                "eureka"    : "#e8c840",
                "seacaller" : "#4b8488",
                "toronto"   : "#5069ad",
                "ube"       : "#8a80cb"
            },
            neutrals = {
                "dark"   : "#1a1a1a",
                "grid"   : "#535353",
                "ground" : "#f2f1ee",
                "muted"  : "#999999"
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
