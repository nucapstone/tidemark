"""
Holds `Grid`, the choices a sweep of the height varies, each with its values
in the order the default pick reads them, simplest first, the widest radius
a setting reads with no transfer, and the choices a setting with a transfer
varies, which `grid.toml` in the `tables` folder beside this module writes
down before any sweep runs, for the sweep `tidemark run sweep` computes.
"""

from collections.abc     import Iterator
from importlib.resources import files
from itertools           import product
from pydantic            import BaseModel, ValidationError
from tomllib             import loads
from typing              import Self

from tidemark.analysis.pipeline.config import Head, Meters, PipelineConfig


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
    Each value the choice takes, as the settings it overrides or as
    `transfer`, the source `Grid.settings` reads the head of every gauge a
    sweep scores from, simplest first.
    """


class Grid(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every choice a sweep varies.
    """

    choices: list[Choice]
    """
    The choices, in the order the default pick breaks a tie by.
    """

    plain_radius_m: Meters
    """
    The widest radius a setting reads with no transfer, since a radius
    wider than it reaches water whose tide differs from the gauge's.
    """

    transferred: list[str]
    """
    The choices a setting with a transfer varies, the transfer's among
    them, each other choice held at the value the base settings take.
    """

    def settings(
        self,
        base: PipelineConfig
    ) -> Iterator[tuple[tuple[int, ...], PipelineConfig]]:
        """
        Combines one value of every choice into each setting the sweep
        scores, laid over `base`, leaving out each combination the settings
        themselves refuse, such as a coast distance reaching the radius,
        each reading a radius wider than `plain_radius_m` with no transfer,
        and each with a transfer whose value of a choice `transferred`
        leaves out differs from the one `base` takes. A transfer sets the
        head of every gauge `PipelineConfig.scored_gauges` names, in place
        of any `base` sets.

        Returns:
            Each setting beside the place of each value it takes in its
            choice's list, in the order of `choices`.
        """
        dumped = base.model_dump()

        for places in product(*(range(len(choice.values)) for choice in self.choices)):
            taken     = list(zip(self.choices, places, strict=True))
            overrides = {
                key: value
                for choice, place in taken
                for key, value in choice.values[place].items()
            }
            source = overrides.pop("transfer", None)

            if source is None:
                if overrides.get("radius_m", base.radius_m) > self.plain_radius_m:
                    continue
            elif any(
                dumped[key] != value
                for choice, place in taken
                if choice.name not in self.transferred
                for key, value in choice.values[place].items()
            ):
                continue

            try:
                setting = PipelineConfig.model_validate(dumped | overrides)
            except ValidationError:
                continue

            yield places, setting if source is None else setting.model_copy(
                update = {
                    "heads": setting.heads | dict.fromkeys(
                        setting.scored_gauges,
                        Head(source=source)
                    )
                }
            )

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

    def transfer(self, places: tuple[int, ...]) -> str:
        """
        Names the transfer the setting taking `places` reads, as its value
        of the choice holding `transfer` names it, or `none`.
        """
        return next(
            (
                value["transfer"]
                for choice, place in zip(self.choices, places, strict=True)
                if "transfer" in (value := choice.values[place])
            ),
            "none"
        )
