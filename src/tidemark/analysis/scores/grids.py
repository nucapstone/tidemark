"""
Holds `Grid`, the choices a sweep of the height varies, each with its values
in the order the default pick reads them, simplest first, and the widest
radius a setting reads with no transfer, which `grid.toml` in the `tables`
folder beside this module writes down before any sweep runs, for the sweep
`tidemark run sweep` computes.
"""

from collections.abc     import Iterator
from functools           import cache
from importlib.resources import files
from itertools           import product
from json                import dumps, loads as parsed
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

    @property
    def reach_m(self) -> Meters:
        """
        Gives the widest radius any value of the choices sets, the distance
        from a gauge within which the run of a sweep keeps samples.
        """
        return max(
            value["radius_m"]
            for choice in self.choices
            for value in choice.values
            if "radius_m" in value
        )

    def settings(
        self,
        base: PipelineConfig
    ) -> Iterator[tuple[tuple[int, ...], PipelineConfig]]:
        """
        Combines one value of every choice into each setting the sweep
        scores, laid over `base`, leaving out each combination the
        settings themselves refuse, such as a coast distance reaching
        the radius, and each reading a radius wider than `plain_radius_m`
        with no transfer. A transfer sets the head of every gauge
        `PipelineConfig.scored_gauges` names, in place of any `base` sets,
        on the setting its other values lay out, which is checked once for
        every transfer.

        Returns:
            Each setting beside the place of each value it takes in its
            choice's list, in the order of `choices`.
        """
        dumped = base.model_dump()

        @cache
        def laid(overrides: str) -> PipelineConfig | None:
            """
            Lays the settings `overrides` writes as JSON over `base`, or
            none where the settings refuse them.
            """
            try:
                return PipelineConfig.model_validate(dumped | parsed(overrides))
            except ValidationError:
                return None

        for places in product(*(range(len(choice.values)) for choice in self.choices)):
            overrides = {
                key: value
                for choice, place in zip(self.choices, places, strict=True)
                for key, value in choice.values[place].items()
            }
            source = overrides.pop("transfer", None)

            if (
                source is None
                and overrides.get("radius_m", base.radius_m) > self.plain_radius_m
            ):
                continue

            if (setting := laid(dumps(overrides, sort_keys=True))) is None:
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
