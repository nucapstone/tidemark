"""
Holds `Grid`, the choices a sweep of the height varies, each with its values
in the order the default pick reads them, simplest first, which `grid.toml`
in the `tables` folder beside this module writes down before any sweep runs,
for the sweep `tidemark run sweep` computes.
"""

from collections.abc     import Iterator
from importlib.resources import files
from itertools           import product
from pydantic            import BaseModel, ValidationError
from tomllib             import loads
from typing              import Self

from tidemark.analysis.pipeline.config import PipelineConfig


class Choice(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One choice a sweep varies.
    """

    name: str
    """
    The word the choice is known by.
    """

    reason: str
    """
    Where the values come from.
    """

    values: list[dict[str, object]]
    """
    Each value the choice takes, as the settings it overrides, simplest
    first.
    """


class Grid(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every choice a sweep varies.
    """

    choices: list[Choice]
    """
    The choices, in the order the default pick breaks a tie by.
    """

    def settings(
        self,
        base: PipelineConfig
    ) -> Iterator[tuple[tuple[int, ...], PipelineConfig]]:
        """
        Combines one value of every choice into each setting the sweep
        scores, laid over `base`, leaving out each combination the settings
        themselves refuse, such as a coast distance reaching the radius.

        Returns:
            Each setting beside the place of each value it takes in its
            choice's list, in the order of `choices`.
        """
        for places in product(*(range(len(choice.values)) for choice in self.choices)):
            overrides = {
                key: value
                for choice, place in zip(self.choices, places, strict=True)
                for key, value in choice.values[place].items()
            }

            try:
                yield places, PipelineConfig.model_validate(
                    base.model_dump() | overrides
                )
            except ValidationError:
                continue

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the grid the package ships in `grid.toml`.
        """
        return cls.model_validate(
            loads(
                (files("tidemark.analysis.scores") / "tables" / "grid.toml").read_text()
            )
        )
