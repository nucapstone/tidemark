"""
Holds `Gaps`, how far the tide's reading misses across gaps of each length
`gap_hours` names, measured from the stretches `TidePair.trials` hides at
the anchors, and the error it sets on each reading the tide gives across a
gap, for the `pairings` step in `tidemark.analysis.matchup.steps` to read.
"""

from collections.abc import Iterable
from numpy           import interp
from polars          import DataFrame, Float64, Int64, Series, String, col, concat, lit, when
from pydantic        import BaseModel
from typing          import Self

from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.tides.frames     import GapFrame, GapSchema
from tidemark.analysis.tides.readings   import TidePair
from tidemark.sources.gauges.frames     import KEY


class Gaps(BaseModel, extra="forbid", frozen=True):
    """
    The miss of the tide's reading across each length of stretch hidden at
    the anchors.

    Constructing one validates the table against `GapSchema`.
    """

    frame: GapFrame

    def errored(self, read: DataFrame) -> DataFrame:
        """
        Sets beside each of `read`, the tide's readings at the passes, the
        error of its reading, the root-mean-square miss `frame` gives across
        a gap as long as its `gap_minutes`, interpolated linearly between
        the measured gaps, the miss across the shortest for a shorter gap,
        and empty past the longest or where no anchor was measured.

        Returns:
            The readings beside `tide_error`.
        """
        measured = self.frame.sort("gap_minutes")
        gaps     = read["gap_minutes"]

        if measured.is_empty():
            return read.with_columns(tide_error=lit(None, Float64))

        return read.with_columns(
            tide_error = when(gaps <= measured["gap_minutes"].max()).then(
                Series(
                    interp(
                        gaps.to_numpy(),
                        measured["gap_minutes"].to_numpy(),
                        measured["rmsd"].to_numpy()
                    )
                )
            )
        )

    @classmethod
    def measured(cls, trials: Iterable[DataFrame]) -> Self:
        """
        Summarizes the stretches hidden at every anchor by their length.

        Args:
            trials: The stretches hidden at each anchor, as
                    `TidePair.trials` gives them beside the anchor's key.
        """
        return cls(
            frame = (
                concat(
                    [
                        TidePair.untried.with_columns(lit(None, String).alias(KEY)),
                        *trials
                    ],
                    how = "diagonal_relaxed"
                )
                .group_by("gap_hours")
                .agg(
                    anchors     = col(KEY).n_unique().cast(Int64),
                    gap_minutes = col("gap_minutes").mean(),
                    line_rmsd   = rms(col("line_miss")),
                    rmsd        = rms(col("miss")),
                    trials      = col("miss").len().cast(Int64)
                )
                .select(GapSchema.columns())
                .sort("gap_hours")
            )
        )
