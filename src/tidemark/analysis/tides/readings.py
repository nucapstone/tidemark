"""
Holds `TidePair`, which fits one gauge's tide from the readings its pairing
screens and reads the gauge at each pass's instant as the predicted tide
plus the residual interpolated across the gap, and which hides readings
across gaps of known lengths to measure how far such a reading misses, for
the steps in `tidemark.analysis.matchup.steps` to gather across every gauge.
"""

from collections.abc import Iterable
from functools       import cached_property
from numpy           import concatenate, flatnonzero, full, inf, searchsorted
from numpy.random    import Generator
from polars          import DataFrame, Float64, col, lit, min_horizontal, when
from pydantic        import BaseModel
from typing          import ClassVar

from tidemark.analysis.matchup.pairing import Pairing, interpolated
from tidemark.analysis.tides.fits      import Tide
from tidemark.analysis.tides.frames    import READ


class TidePair(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One gauge's pairing beside the latitude its tide is fit at and whether
    its sensor reads a dry bed at low tide.
    """

    latitude: float
    """
    The gauge's latitude in degrees north, which sets the fit's nodal
    corrections.
    """

    pairing: Pairing
    """
    The gauge's series beside the passes over it, whose screened readings
    the fit reads.
    """

    dry: bool = False
    """
    Whether the gauge's sensor reads the bed rather than the water at low
    tide, as `dry_beds` names such a gauge.
    """

    untried: ClassVar[DataFrame] = DataFrame(
        schema = dict.fromkeys(
            ["gap_hours", "gap_minutes", "line_miss", "miss"],
            Float64
        )
    )
    """
    The columns `trials` returns, holding no stretch.
    """

    @cached_property
    def floor(self) -> float:
        """
        Reads the level a dry bed sets on the gauge, the 95th percentile of
        its lowest screened reading on each day, or negative infinity where
        the gauge reads no dry bed, so every reading clears it.
        """
        if not self.dry:
            return -inf

        return (
            (
                self.pairing.screened.group_by(col("time").dt.date())
                    .agg(col("navd88_meters").min())
            )["navd88_meters"]
            .quantile(0.95)
        )

    @property
    def read(self) -> DataFrame:
        """
        Reads the gauge at each pass's instant from its tide, whatever the
        gap between the readings on either side, as the predicted tide plus
        the residual interpolated linearly in time between those readings,
        the residual being each reading less the tide predicted at its own
        instant.

        Returns:
            Each pass holding a reading on both sides, under its keys and
            instant, beside the gap between the readings, the tide, the
            reading from it, and the minutes from the nearest predicted
            high water, the reading left empty where the tide or either
            reading beside the pass reaches no higher than `floor`, and none
            of the last three where no tide was fit.
        """
        bracketed = self.pairing.bracketed

        if bracketed.is_empty() or (tide := self.tide) is None:
            return bracketed.with_columns(
                lit(None, Float64).alias(name) for name in READ
            )

        level = col("tide_navd88") + interpolated(
            after  = "residual_after",
            before = "residual_before"
        )

        return bracketed.with_columns(
            high_water_minutes = tide.phased(bracketed["time"]),
            residual_after  = col("level_after") - tide.predicted(bracketed["after"]),
            residual_before = col("level_before") - tide.predicted(bracketed["before"]),
            tide_navd88     = tide.predicted(bracketed["time"])
        ).with_columns(
            tide_level_navd88 = when(
                min_horizontal(
                    "level_after",
                    "level_before",
                    "tide_navd88"
                ) > self.floor
            ).then(level)
        )

    @cached_property
    def readings(self) -> DataFrame:
        """
        Reads the screened readings the fit takes, `time` beside
        `navd88_meters`, leaving out each one at or below `floor`.
        """
        return self.pairing.screened.select("time", "navd88_meters").filter(
            col("navd88_meters") > self.floor
        )

    @cached_property
    def tide(self) -> Tide | None:
        """
        Fits the gauge's tide from `readings`, or `None` where the hourly
        values `hourly_means` takes of them span less than `Tide.shortest`.
        """
        return Tide.solved(
            latitude = self.latitude,
            readings = self.readings,
            station  = self.pairing.station
        )

    def trials(self, count: int, gaps: Iterable[float], rng: Generator) -> DataFrame:
        """
        Hides the readings across `count` stretches of each length in
        `gaps`, centered at instants drawn uniformly over the readings, and
        reads one hidden reading of each, drawn uniformly among them, from
        the readings left on either side, both from the tide as `read` does
        and along the straight line between the two.

        Args:
            count : The stretches of each length to hide.
            gaps  : The length of each stretch in hours.
            rng   : The generator the instants and the hidden readings are
                    drawn from.

        Returns:
            One row per stretch holding a hidden reading, the stretch's
            length in hours under `gap_hours`, the minutes between the
            readings left on either side, and how far the tide's reading
            and the straight line's miss the hidden reading, in meters.
        """
        if self.tide is None:
            return self.untried

        times   = self.readings["time"]
        seconds = (times.dt.epoch("us") / 1e6).to_numpy()
        heights = self.readings["navd88_meters"].to_numpy()
        drawn   = []

        for hours in gaps:
            if (half := hours * 1800) * 2 >= seconds[-1] - seconds[0]:
                continue

            centers = rng.uniform(seconds[0] + half, seconds[-1] - half, count)
            before  = searchsorted(seconds, centers - half, side="right") - 1
            after   = searchsorted(seconds, centers + half)
            kept    = flatnonzero(
                (before >= 0) & (after < seconds.size) & (after - before > 1)
            )
            before, after = before[kept], after[kept]
            hidden        = rng.integers(before + 1, after)
            drawn.append((full(kept.size, hours), before, after, hidden))

        if not drawn:
            return self.untried

        hours, before, after, hidden = map(concatenate, zip(*drawn, strict=True))
        indices   = concatenate([before, after, hidden])
        residuals = heights[indices] - self.tide.predicted(
            times.gather(indices)
        ).to_numpy()
        stretches = before.size

        return (
            DataFrame(
                {
                    "after"           : times.gather(after),
                    "before"          : times.gather(before),
                    "gap_hours"       : hours,
                    "level_after"     : heights[after],
                    "level_before"    : heights[before],
                    "level_hidden"    : heights[hidden],
                    "residual_after"  : residuals[stretches : 2 * stretches],
                    "residual_before" : residuals[:stretches],
                    "residual_hidden" : residuals[2 * stretches :],
                    "time"            : times.gather(hidden)
                }
            )
            .select(
                "gap_hours",
                gap_minutes = (col("after") - col("before")).dt.total_minutes(
                    fractional = True
                ),
                line_miss = col("level_hidden")
                - interpolated(after="level_after", before="level_before"),
                miss = col("residual_hidden")
                - interpolated(after="residual_after", before="residual_before")
            )
        )
