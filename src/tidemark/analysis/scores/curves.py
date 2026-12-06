"""
Holds `Curves`, which draws the two learning curves of the setting a sweep
picks, the network's datum error against the passes and against the days
of record each anchor holds, and finds where each enters one standard error
of its value on the full record, for the `learning` step `tidemark run
learning` computes.
"""

from functools    import cached_property
from numpy        import arange, full, isfinite, nan, nanmedian, sqrt
from numpy.random import default_rng
from polars       import DataFrame, Int64, col, concat, int_range, lit
from pydantic     import BaseModel, InstanceOf

from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.scores.heldout   import HeldOut
from tidemark.sources.gauges.frames     import KEY

AXES = ("days", "passes")
"""
The record each curve counts, the days since an anchor's first pass and
its passes in the order of their instants.
"""


class Curves(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The residuals of every setting a sweep scores, the instant of each pass,
    and the setting the curves read.
    """

    held: HeldOut
    """
    The residuals of every setting and the settings that score them.
    """

    instants: InstanceOf[DataFrame]
    """
    One row per pass at each gauge, its keys beside `time`, its instant.
    """

    setting: int
    """
    The setting the curves read, by its place among the settings.
    """

    @cached_property
    def departures(self) -> DataFrame:
        """
        Reads each anchor's departures under `setting` in the order of
        their instants, beside the count of passes up to each and the whole
        days since the anchor's first pass, counting that pass's day as
        the first.
        """
        return (
            self.held.anchored.filter(setting=self.setting)
                .join(self.instants, on=[KEY, "cycle_number", "pass_number"])
                .sort(KEY, "time")
                .with_columns(
                    days = (col("time") - (
                        col("time").min()
                                   .over(KEY)
                    )).dt.total_days() + 1,
                    passes = int_range(1, col("time").len() + 1).over(KEY)
                )
                .select(KEY, "days", "departure", "pass_number", "passes")
        )

    @cached_property
    def frame(self) -> DataFrame:
        """
        Draws both curves, the network's datum error, the root-mean-square
        across the anchors of each one's median departure, and the
        root-mean-square departure beside it, over the record up to each
        count, a count past an anchor's whole record reading all of it.

        Returns:
            One row per axis and count, its `datum` and `rms` in meters,
            the `margin`, the datum on the full record plus its standard
            error, and whether the curve stays within the margin from that
            count on.
        """
        departures = self.departures
        curves     = []

        for axis in AXES:
            cut = (
                DataFrame({"count": range(1, departures[axis].max() + 1)})
                .cast(Int64)
                .join(departures, how="cross")
                .filter(col(axis) <= col("count"))
            )
            curves.append(
                (
                    cut.group_by("count", KEY)
                       .agg(col("departure").median())
                       .group_by("count")
                       .agg(datum=rms(col("departure")))
                       .join(
                           cut.group_by("count").agg(rms=rms(col("departure"))),
                           on = "count"
                       )
                       .with_columns(axis=lit(axis))
                )
            )

        return (
            concat(curves)
            .sort("axis", "count")
            .with_columns(margin=lit(self.margin))
            .with_columns(
                within = (
                    (col("datum") > col("margin"))
                    .cum_sum(reverse=True)
                    .over("axis")
                ) == 0
            )
            .select("axis", "count", "datum", "margin", "rms", "within")
        )

    @cached_property
    def margin(self) -> float:
        """
        Reads the datum error on every anchor's full record plus its
        standard error, resampling whole tracks at each anchor with
        replacement `resamples` times from a generator seeded with `seed`
        and `setting`, each track counted by the passes it holds.
        """
        config = self.held.config
        rng    = default_rng([config.seed, self.setting])
        tracks = (
            self.departures.group_by(KEY, "pass_number")
                .agg("departure")
                .sort(KEY, "pass_number")
                .partition_by(KEY)
        )
        medians = []

        for frame in tracks:
            lengths = frame["departure"].list.len().to_numpy()

            # (tracks, most passes), each track's departures padded with NaN
            padded = full((frame.height, lengths.max()), nan)
            padded[arange(lengths.max()) < lengths[:, None]] = (
                frame["departure"]
                .explode()
                .to_numpy()
            )
            drawn = padded[
                rng.integers(frame.height, size=(config.resamples, frame.height))
            ].reshape(config.resamples, -1)
            medians.append(nanmedian(drawn, axis=1))

        scores  = sqrt(sum(median**2 for median in medians) / len(medians))
        current = self.departures.group_by(KEY).agg(col("departure").median())

        return float(
            sqrt((current["departure"] ** 2).mean()) + scores[isfinite(scores)].std(
                ddof = 1
            )
        )
