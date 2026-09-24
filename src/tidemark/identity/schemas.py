"""
Holds the typed record of the project's palette beside the one palette it
declares, which `Palette.shipped()` returns. A figure reads that palette
directly, and the task behind `docs:render` writes it out as the file the
site under `docs/` reads, so a color is declared once and neither side keeps
a copy of its own.
"""

from pydantic import BaseModel, Field, StringConstraints, computed_field, model_validator
from typing   import Annotated, Literal, Self

type Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9a-f]{6}$")]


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
        Returns every color by name, a ramp step under its color's name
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
        Returns the project's palette, the one place a color is written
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
                "apricot"  : {"ink": Step(hex="#bb6c58", share=15, toward="black")},
                "cashmere" : {"ink": Step(hex="#7f6c59", share=35, toward="black")},
                "celadon"  : {"ink": Step(hex="#4c6d59", share=35, toward="black")},

                "ube": {
                    "ink"  : Step(hex="#5a5387", share=26, toward="black"),
                    "lift" : Step(hex="#9e97d5", share=18, toward="white")
                },

                "dark": {
                    "lift" : Step(hex="#232323", share=5, toward="white"),
                    "sink" : Step(hex="#0e0e0e", share=25, toward="black")
                },

                "ground"    : {"lift": Step(hex="#f8f8f6", share=50, toward="white")},
                "muted"     : {"ink": Step(hex="#848484", share=10, toward="black")},
                "seacaller" : {"lift": Step(hex="#78a2a5", share=25, toward="white")},

                "toronto": {
                    "deep"  : Step(hex="#37497b", share=22, toward="black"),
                    "mid"   : Step(hex="#7c91c4", share=27, toward="white"),
                    "night" : Step(hex="#1f2a4b", share=45, toward="black"),
                    "pale"  : Step(hex="#9babd3", share=45, toward="white")
                }
            },
            series = ["toronto", "cashmere", "celadon", "ube", "chambray", "seacaller"]
        )
