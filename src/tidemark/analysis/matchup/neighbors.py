"""
Holds each gauge the comparison of SWOT with the gauges sets beside a
neighboring gauge, which `neighbors.toml` in the `tables` folder beside this
module records, and the hourly levels of the two over the days the gauge's
passes span, which the `hourly` step gathers and `tidemark compare` ships.
"""

from collections.abc     import Mapping
from importlib.resources import files
from polars              import DataFrame, Float64, col, lit, when
from pydantic            import AwareDatetime, BaseModel, model_validator
from tomllib             import loads
from typing              import Self

from tidemark.analysis.matchup.pairing import Pairing
from tidemark.sources.gauges.frames    import Instant, KEY
from tidemark.sources.gauges.series    import GaugeSeries


class Neighbor(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge set beside the neighbor whose level its own is read against.
    """

    neighbor: str
    """
    The key the station catalog files the neighbor under.
    """

    reason: str
    """
    Why the neighbor stands beside the gauge.
    """

    station: str
    """
    The key the station catalog files the gauge under.
    """

    hourly: bool = False
    """
    Whether the site draws every hour of the gauge's level against the
    neighbor's.
    """

    settled: AwareDatetime | None = None
    """
    The instant of the last reading QARTOD's tests fail as the level
    stepped, the readings from `shifted` up to it all failing, or `None`
    where it holds one level throughout.
    """

    shifted: AwareDatetime | None = None
    """
    The instant the gauge's published level stepped, splitting its record
    in two, or `None` where it holds one level throughout.
    """

    def leveled(
        self,
        passes         : DataFrame,
        series         : Mapping[str, GaugeSeries],
        window_minutes : int
    ) -> DataFrame:
        """
        Sets the gauge's hourly level beside the neighbor's over the days
        the gauge's `passes` span, each the mean of the readings in the hour
        that `Pairing.screened` keeps, over the hours both series hold.

        Args:
            passes: The gauge's rows of the pairs table.
            series: Each gauge's series under its key.
            window_minutes: The most minutes apart the readings around a
                            pass may sit.

        Returns:
            One row per hour, holding the gauge's key, the neighbor's, the
            hour's first instant, and the two levels in meters on NAVD 88.
        """
        def hourly(level: str, station: str) -> DataFrame:
            screened = Pairing(
                passes         = passes,
                series         = series[station],
                window_minutes = window_minutes
            ).screened

            return (
                screened.select(col("time").cast(Instant), "navd88_meters")
                        .sort("time")
                        .group_by_dynamic("time", every="1h")
                        .agg(col("navd88_meters").mean().alias(level))
            )

        return (
            hourly("level_navd88", self.station)
            .join(hourly("neighbor_navd88", self.neighbor), on="time")
            .with_columns(
                col(Float64).round(4),
                neighbor = lit(self.neighbor),
                station  = lit(self.station)
            )
        )

    def offset(
        self,
        passes         : DataFrame,
        series         : Mapping[str, GaugeSeries],
        window_minutes : int
    ) -> float:
        """
        Measures how far the gauge's level moved against the neighbor's
        across the step, the mean of the hourly level less the neighbor's
        after `settled` less the mean before `shifted`, leaving out the
        hours between them, where `leveled` sets the levels.

        Args:
            passes: The gauge's rows of the pairs table.
            series: Each gauge's series under its key.
            window_minutes: The most minutes apart the readings around a
                            pass may sit.

        Returns:
            The offset in meters, which added to the readings before
            `shifted` levels them onto the level after the step.
        """
        gap    = col("level_navd88") - col("neighbor_navd88")
        levels = self.leveled(passes, series, window_minutes)

        return levels.select(
            gap.filter(col("time") >= self.settled).mean()
            - gap.filter(col("time") < self.shifted).mean()
        ).item()

    @model_validator(mode="after")
    def the_step_settles_after_it_shifts(self) -> Self:
        """
        Raises where the entry names one of `shifted` and `settled` without
        the other, or names a `settled` instant no later than `shifted`.
        """
        if (self.shifted is None) != (self.settled is None) or (
            self.shifted and self.settled <= self.shifted
        ):
            raise ValueError(
                f"{self.station} names a step shifting at {self.shifted} and "
                f"settling at {self.settled}, so one is missing or out of order"
            )

        return self


class Neighbors(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every gauge the comparison sets beside a neighbor, as `neighbors.toml`
    records them.
    """

    neighbors: list[Neighbor]
    """
    One entry per gauge.
    """

    @property
    def drawn(self) -> list[str]:
        """
        Lists the key of each gauge whose every hour the site draws.
        """
        return [entry.station for entry in self.neighbors if entry.hourly]

    @property
    def frame(self) -> DataFrame:
        """
        Lays the entries out as a table, one row per gauge, holding the
        `station` key, the `neighbor`, and the instant its level `shifted`.
        """
        return DataFrame(
            [entry.model_dump(
                exclude = {"hourly", "reason", "settled"}
            ) for entry in self.neighbors],
            schema = {"neighbor": str, "shifted": Instant, KEY: str}
        )

    @property
    def steady(self) -> list[str]:
        """
        Lists the key of each gauge set beside its neighbor at one height,
        meaning its level never stepped and the site draws none of its
        hours.
        """
        return [
            entry.station for entry in self.neighbors
            if not (entry.hourly or entry.shifted)
        ]

    @property
    def stepped(self) -> list[str]:
        """
        Lists the key of each gauge whose published level stepped.
        """
        return [entry.station for entry in self.neighbors if entry.shifted]

    def offsets(
        self,
        heights        : DataFrame,
        series         : Mapping[str, GaugeSeries],
        window_minutes : int
    ) -> dict[str, tuple[AwareDatetime, float]]:
        """
        Measures the step of each gauge whose level stepped and whose
        passes and series, and its neighbor's series, are held.

        Args:
            heights: Each pass at each gauge, holding its key and instant.
            series: Each fetched gauge's series under its key.
            window_minutes: The most minutes apart the readings around a
                            pass may sit.

        Returns:
            The instant each gauge's level `shifted` and its `offset`, under
            its key.
        """
        passes = heights.partition_by(KEY, as_dict=True, include_key=False)

        return {
            entry.station: (
                entry.shifted,
                entry.offset(passes[(entry.station,)], series, window_minutes)
            )
            for entry in self.neighbors
            if entry.shifted
            and (entry.station,) in passes
            and {entry.neighbor, entry.station} <= series.keys()
        }

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the entries the package ships in `neighbors.toml`.
        """
        path = files("tidemark.analysis.matchup") / "tables" / "neighbors.toml"

        return cls.model_validate(loads(path.read_text()))

    def sided(self, frame: DataFrame) -> DataFrame:
        """
        Sets each row of `frame` at a gauge beside its neighbor, keeping the
        rows at the gauges the entries name.

        Args:
            frame: Rows holding a gauge's key and an instant under `time`.

        Returns:
            The rows beside the neighbor's key, the instant the gauge's level
            `shifted`, and the `side` of its record each falls on, `before`
            or `after` that instant, or `whole` where the level never
            stepped.
        """
        return frame.join(self.frame, on=KEY).with_columns(
            side = (
                when(col("shifted").is_null())
                .then(lit("whole"))
                .when(col("time") < col("shifted"))
                .then(lit("before"))
                .otherwise(lit("after"))
            )
        )

