"""
Holds each known change that can move SWOT's difference from a gauge in
one step, meaning a switch in how SWOT's passes were processed, read from
the samples, and a change to a gauge's sensor, which `changes.toml` in
the `tables` folder beside this module records. `Changes.jumps` measures
the jump each makes in the samples paired with a gauge's level, which the
`measurements` step gathers and `tidemark measure` ships.
"""

from collections.abc     import Iterator
from enum                import StrEnum, auto
from importlib.resources import files
from itertools           import pairwise
from numpy               import (
    argsort, array, diff, flatnonzero, full, int64, ndarray, percentile, searchsorted, split, unique, where, zeros
)
from numpy.random import Generator, default_rng
from polars       import DataFrame, Expr, Int64, col, lit, struct
from pydantic     import BaseModel
from tomllib      import loads
from typing       import Self

from tidemark.analysis.pipeline.config import Days, Level, PipelineConfig, Span
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.frames      import Orbit

PASS = struct("cycle_number", "pass_number")
"""
The pass a sample comes from, the unit each resample draws whole.
"""


class Kind(StrEnum):
    """
    Names what a change changed, `TEMPORALITY` for a switch between the
    passes reprocessed and those processed as they arrived, `VERSION` for
    a new version of the Level 3 product, whose Level 2 version sits in the
    same `crid` as its temporality, and `SENSOR` for a change to a gauge's
    sensor.
    """

    SENSOR      = auto()
    TEMPORALITY = auto()
    VERSION     = auto()

    @property
    def columns(self) -> dict[Level, str]:
        """
        Names the column of the samples each level's processing change of
        this kind is read from, none for a sensor change.
        """
        match self:
            case Kind.SENSOR      : return {}
            case Kind.TEMPORALITY : return dict.fromkeys(Level, "temporality")
            case Kind.VERSION     : return {Level.L3: "baseline"}


class Change(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One change that can move SWOT's difference from a gauge in one step,
    beside the days it spans.
    """

    days: Days
    """
    The first and the last day the change spans, both taken whole and left
    out of either window around it.
    """

    kind: Kind
    """
    What the change changed.
    """

    name: str
    """
    What the change was, such as `reproc to forward` for a processing
    switch or `Both sensors raised` for a sensor change.
    """

    level: Level | None = None
    """
    The level whose passes a processing change touches, none for a sensor
    change, which touches every level.
    """

    stations: tuple[str, ...] = ()
    """
    The key of each gauge a sensor change touches, none for a processing
    change, which touches every gauge.
    """

    def jumps(
        self,
        config  : PipelineConfig,
        samples : DataFrame
    ) -> list[dict[str, object]]:
        """
        Measures the jump the change makes in the differences of `samples`
        through `measured`, for each product and correction, at each
        gauge it touches and, for a processing change, across every gauge
        together, since a change on the satellite's side moves every gauge
        alike.

        Args:
            config: The settings naming the window, the fewest passes on
                    either side, the resamples, and the seed.
            samples: The paired samples, one row per sample, each holding
                     its gauge, product, correction, pass, instant,
                     baseline, temporality, and difference less its gauge's
                     median.

        Returns:
            One row per gauge, or across the gauges with no gauge named,
            and per product and correction, holding enough passes on both
            sides of the change.
        """
        touched = samples.filter(
            col("level") == self.level if self.level else col(KEY).is_in(self.stations)
        )
        scopes = [
            *([] if self.stations else [(None, touched)]),
            *(
                (station, frame)
                for (station,), frame in touched.partition_by(KEY, as_dict=True).items()
            )
        ]

        return [
            {
                "change" : self.name,
                "end"    : self.days.end,
                "kind"   : self.kind,
                "start"  : self.days.start,
                KEY      : station,
                **dict(zip(("level", "file", "corrected"), keys, strict=True)),
                **row
            }
            for station, frame in scopes
            for keys, product in frame.partition_by(
                "level",
                "file",
                "corrected",
                as_dict = True
            ).items()
            if (
                row := self.measured(
                    config  = config,
                    product = product,
                    random  = default_rng(
                        [config.seed, *f"{self.name}{station}{keys}".encode()]
                    )
                )
            )
        ]

    def measured(
        self,
        config  : PipelineConfig,
        product : DataFrame,
        random  : Generator
    ) -> dict[str, object] | None:
        """
        Measures the jump the change makes in the differences of one product
        and correction at one gauge or across the gauges, as the median
        difference over the window after the change less the median over the
        window before it.

        The two windows are equally long, the one before ending on the
        span's first day and the one after starting on the day after its
        last. Each holds `jump_cycles` repeats of the 21-day orbit, or as
        many whole repeats as the samples on the shorter side span, so each
        track is crossed about as often on either side. The interval holds
        the middle 95% of the jumps `resamples` resamples of whole passes
        on each side give, since most of a pass's error varies slowly across
        long distances, as Hay and colleagues found of SWOT's errors against
        GNSS buoys in Bass Strait.

        Args:
            config: The settings naming the window, the fewest passes on
                    either side, and the resamples.
            product: The samples of the product and correction.
            random: The generator the resamples draw from.

        Returns:
            The window's days, the passes and the samples on each side, and
            the jump and its interval in meters, or `None` where either side
            holds no whole repeat or fewer than `min_passes` passes.
        """
        first, after = self.days.instants
        before       = product.filter(col("time") < first)
        later        = product.filter(col("time") >= after)

        if before.is_empty() or later.is_empty():
            return None

        repeats = min(
            config.jump_cycles,
            (first - before["time"].min()) // Orbit.REPEAT,
            (later["time"].max() - after) // Orbit.REPEAT
        )
        window = repeats * Orbit.REPEAT
        sides  = (
            before.filter(col("time") >= first - window),
            later.filter(col("time") < after + window)
        )
        passes = [side.select(PASS.n_unique()).item() for side in sides]

        if not repeats or min(passes) < config.min_passes:
            return None

        prior, posterior = (resampled(config.resamples, random, side) for side in sides)
        low, high        = percentile(posterior - prior, [2.5, 97.5])

        return {
            "after"  : passes[1],
            "before" : passes[0],
            "days"   : window.days,
            "high"   : float(high),
            "jump" : sides[1]["difference"].median() - sides[0]["difference"].median(),
            "low"  : float(low),
            "samples_after"  : sides[1].height,
            "samples_before" : sides[0].height
        }

    @classmethod
    def switched(cls, samples: DataFrame) -> Iterator[Self]:
        """
        Reads each processing change the samples of each level hold, one
        between each value of a column `Kind.columns` names and the next
        value it takes in time, spanning the days from the last sample of
        the one to the first of the other, or the days the two overlap.
        """
        for kind in Kind:
            for level, column in kind.columns.items():
                held = (
                    samples.filter(col("level") == level)
                           .group_by(column)
                           .agg(first=col("time").min(), last=col("time").max())
                           .drop_nulls(column)
                           .sort("first")
                )

                for older, newer in pairwise(held.iter_rows(named=True)):
                    yield cls(
                        days = Span(
                            *sorted((older["last"].date(), newer["first"].date()))
                        ),
                        kind  = kind,
                        level = level,
                        name  = f"{older[column]} to {newer[column]}"
                    )


class Changes(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every known change, as `changes.toml` records the sensor changes, beside
    the processing changes the samples hold once `read` reads them.
    """

    changes: list[Change]
    """
    One entry per change.
    """

    @property
    def era(self) -> Expr:
        """
        Counts the sensor changes touching each row's gauge that the row's
        day falls after, so the days between two changes share one era.
        """
        return sum(
            (
                (
                    col(KEY).is_in(change.stations)
                    & (col("time").dt.date() > change.days.end)
                ).cast(Int64)
                for change in self.changes
                if change.kind == Kind.SENSOR
            ),
            lit(0, Int64)
        )

    def jumps(
        self,
        config  : PipelineConfig,
        samples : DataFrame
    ) -> list[dict[str, object]]:
        """
        Measures the jump each change makes in the differences of `samples`,
        as `Change.jumps` measures it.
        """
        return [row for change in self.changes for row in change.jumps(config, samples)]

    @classmethod
    def read(cls, samples: DataFrame) -> Self:
        """
        Reads the sensor changes the package ships in `changes.toml` beside
        each processing change `samples` hold, as `Change.switched` reads
        them.
        """
        return cls(changes=[*Change.switched(samples), *cls.shipped().changes])

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the sensor changes the package ships in `changes.toml`.
        """
        path = files("tidemark.analysis.matchup") / "tables" / "changes.toml"

        return cls.model_validate(loads(path.read_text()))

    def touching(self, *stations: str) -> list[Change]:
        """
        Picks each sensor change that touches any of `stations`, in the
        order the changes are held.
        """
        return [
            change
            for change in self.changes
            if change.kind == Kind.SENSOR and set(change.stations) & set(stations)
        ]


def lower_bound(
    counts      : ndarray,
    high        : ndarray,
    low         : ndarray,
    pass_values : list[ndarray],
    target      : ndarray,
    unique_vals : ndarray
) -> ndarray:
    """
    Finds, for each resample row in `counts`, the smallest index in
    `unique_vals` whose cumulative sample weight across all passes reaches
    `target`.
    """
    while (low < high).any():
        mid    = (low + high) // 2
        probe  = unique_vals[mid]
        weight = zeros(len(probe), dtype=int64)

        for index, values in enumerate(pass_values):
            weight += counts[:, index] * searchsorted(values, probe, side="right")

        reached = weight >= target
        high    = where(reached, mid, high)
        low     = where(reached, low, mid + 1)

    return low


def resampled(draws: int, random: Generator, side: DataFrame) -> ndarray:
    """
    Draws `draws` resamples of the passes of `side`, each pass drawn whole
    with replacement, and takes the median difference of each resample.

    Each resample weighs every sample by the times its pass is drawn, so
    the median is the middle of the sorted differences by cumulative weight,
    averaging the two middle values where the weight splits evenly between
    them, which reads the plain median when every weight is one.

    Returns:
        One median per resample.
    """
    ordered = side.sort("difference")
    values  = ordered["difference"].to_numpy()
    codes   = (
        ordered.select(PASS.rank("dense") - 1)
               .to_series()
               .to_numpy()
    )
    passes = int(codes.max()) + 1
    order  = argsort(codes, kind="stable")
    groups = split(values[order], flatnonzero(diff(codes[order])) + 1)
    levels = unique(values)
    counts = random.multinomial(passes, [1 / passes] * passes, size=draws)
    totals = counts @ array([len(group) for group in groups], dtype=int64)
    last   = len(levels) - 1
    low    = lower_bound(
        counts      = counts,
        high        = full(draws, last, dtype=int64),
        low         = zeros(draws, dtype=int64),
        pass_values = groups,
        target      = (totals + 1) // 2,
        unique_vals = levels
    )
    upper = low.copy()
    even  = flatnonzero(totals % 2 == 0)

    if len(even):
        probe  = levels[low[even]]
        weight = zeros(len(even), dtype=int64)

        for index, group in enumerate(groups):
            weight += counts[even, index] * searchsorted(group, probe, side="right")

        split_rows = even[weight == totals[even] // 2]

        if len(split_rows):
            upper[split_rows] = lower_bound(
                counts      = counts[split_rows],
                high        = full(len(split_rows), last, dtype=int64),
                low         = low[split_rows] + 1,
                pass_values = groups,
                target      = totals[split_rows] // 2 + 1,
                unique_vals = levels
            )

    return (levels[low].astype(float) + levels[upper].astype(float)) / 2
