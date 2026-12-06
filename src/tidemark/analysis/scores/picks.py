"""
Holds `Pick`, which picks the setting of the height a sweep keeps as the
default, the cheapest setting whose network score sits within one standard
error of the best and that leaves no scored gauge's score or datum worse
than the current default's beyond its own standard error, and names each
choice whose values never leave that margin, and finds the smallest radius
each gauge scored apart takes, for the `pick` and `radii` steps `tidemark
run` computes where a run names them.
"""

from functools import cached_property
from json      import dumps
from polars    import DataFrame, Series, col, concat, when
from pydantic  import BaseModel

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.scores.grids    import Grid
from tidemark.analysis.scores.heldout  import HeldOut
from tidemark.sources.gauges.frames    import KEY


class Pick(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The grid a sweep varied and the scores of each setting it reduced.
    """

    grid: Grid
    """
    The choices the sweep varied, each with its values simplest first.
    """

    held: HeldOut
    """
    The residuals of every setting and the settings that score them.
    """

    @property
    def best(self) -> int:
        """
        Names the setting whose network score is least among those
        `HeldOut.covered` keeps.
        """
        return self.network.sort("rms", "setting")["setting"][0]

    @cached_property
    def chosen(self) -> int:
        """
        Picks the cheapest setting within `margin` that `harmless` passes,
        cheapest meaning the setting taking the earliest value of the first
        choice the grid lists, and so on through its choices, each listed
        with its values simplest first.

        Raises:
            ValueError: Where no setting within the margin passes
                        `harmless`.
        """
        within = (
            self.network.filter(col("rms") <= self.margin)
                .join(self.places, on="setting")
                .sort([choice.name for choice in self.grid.choices])
        )

        for setting in within["setting"]:
            if self.harmless(setting):
                return setting

        raise ValueError(
            "no setting within one standard error of the best leaves every scored "
            "gauge as the default does"
        )

    @cached_property
    def fixed(self) -> list[str]:
        """
        Names each choice whose every value, the chosen setting's other
        choices held, gives a covered setting within `margin`, so a later
        sweep can leave it at its simplest value.
        """
        scored = self.network.join(self.places, on="setting")

        return [
            choice.name
            for choice in self.grid.choices
            if scored.filter(
                col("rms") <= self.margin,
                **{
                    name: place
                    for name, place in self.taken.items()
                    if name != choice.name
                }
            ).height == len(choice.values)
        ]

    @property
    def frame(self) -> DataFrame:
        """
        Sets out the chosen setting one choice to a row.

        Returns:
            Each choice's name, the place and the settings of the value the
            chosen setting takes, and whether the choice is fixed, beside
            the chosen setting, its network score, the best setting's
            score, and the margin, each score in meters.
        """
        scores = dict(self.network.select("setting", "rms").iter_rows())

        return DataFrame(
            [
                {
                    "best_rms" : scores[self.best],
                    "choice"   : choice.name,
                    "fixed"    : choice.name in self.fixed,
                    "margin"   : self.margin,
                    "place"    : self.taken[choice.name],
                    "rms"      : scores[self.chosen],
                    "setting"  : self.chosen,
                    "value"    : dumps(
                        choice.values[self.taken[choice.name]],
                        sort_keys = True
                    )
                }
                for choice in self.grid.choices
            ]
        )

    @cached_property
    def gaps(self) -> DataFrame:
        """
        Reads how far each setting's score at each scored gauge sits above
        the default's, the root-mean-square departure at each anchor, the
        spread at each gauge `spread_gauges` names, and the datum at both,
        read by its size, since a datum is worse the further it sits from
        zero on either side.

        Returns:
            One row per setting, gauge, and score, its `gap` in meters,
            negative where the setting scores better.
        """
        held  = self.held
        index = ["setting", KEY]
        rows  = concat(
            [
                held.scores.drop_nulls(KEY).unpivot(["datum", "rms"], index=index),
                held.spreads.unpivot(["datum", "spread"], index=index)
            ]
        ).with_columns(
            when(col("variable") == "datum").then(col("value").abs()).otherwise("value")
        )

        return rows.join(
            rows.filter(setting=held.default).drop("setting"),
            on     = [KEY, "variable"],
            suffix = "_default"
        ).select(*index, "variable", gap=col("value") - col("value_default"))

    @cached_property
    def margin(self) -> float:
        """
        Reads the margin a setting's network score sits within, the best
        score plus its standard error.
        """
        best = self.best

        return self.network.filter(setting=best)["rms"].item() + self.held.error(best)

    @cached_property
    def network(self) -> DataFrame:
        """
        Narrows `HeldOut.scores` to the network score of each setting, its
        root-mean-square departure across every anchor at once.
        """
        return self.held.scores.filter(col(KEY).is_null())

    @cached_property
    def places(self) -> DataFrame:
        """
        Places each setting the grid yields, one column per choice holding
        the place of the value it takes.
        """
        return DataFrame(
            [
                {"setting": setting} | {
                    choice.name: place
                    for choice, place in zip(self.grid.choices, places, strict=True)
                }
                for setting, (places, _) in enumerate(self.settings)
            ]
        )

    @cached_property
    def radii(self) -> DataFrame:
        """
        Finds, at each gauge `spread_gauges` names on its own, the smallest
        radius among the settings whose spread sits within one standard
        error of the least spread there, and the setting of least spread at
        that radius.

        Returns:
            One row per gauge, its `radius_m`, that setting and its spread,
            the least spread, and the margin, each spread in meters.
        """
        held  = self.held
        radii = DataFrame(
            [
                {"radius_m": chosen.radius_m, "setting": setting}
                for setting, (_, chosen) in enumerate(self.settings)
            ]
        )
        best = held.spreads.sort("spread", "setting").unique(KEY, keep="first")
        bars = best.select(
            KEY,
            best_spread = "spread",
            margin      = col("spread") + Series(
                [held.error(setting, station) for setting, station in (
                    best.select("setting", KEY)
                        .iter_rows()
                )]
            )
        )

        return (
            held.spreads.join(bars, on=KEY)
                .filter(col("spread") <= col("margin"))
                .join(radii, on="setting")
                .sort(KEY, "radius_m", "spread", "setting")
                .unique(KEY, keep="first", maintain_order=True)
                .select(KEY, "best_spread", "margin", "radius_m", "setting", "spread")
        )

    @cached_property
    def settings(self) -> list[tuple[tuple[int, ...], PipelineConfig]]:
        """
        Lays out each setting the grid yields over the settings `held`
        scores, beside the place of each value it takes, as `Grid.settings`
        sets out.
        """
        return list(self.grid.settings(self.held.config))

    @cached_property
    def taken(self) -> dict[str, int]:
        """
        Places the value the chosen setting takes in each choice, by the
        choice's name.
        """
        return (
            self.places.filter(setting=self.chosen)
                .drop("setting")
                .row(0, named=True)
        )

    def harmless(self, setting: int) -> bool:
        """
        Tells whether `setting` leaves every anchor's score, every spread
        gauge's spread, and each one's datum no worse than the default's
        beyond the standard error of its own there, the rule the comparison
        holds every correction to.
        """
        return all(
            gap <= self.held.error(setting, station, datum=variable == "datum")
            for station, variable, gap in self.gaps.filter(
                col("gap") > 0,
                setting = setting
            )
            .select(KEY, "variable", "gap")
            .iter_rows()
        )
