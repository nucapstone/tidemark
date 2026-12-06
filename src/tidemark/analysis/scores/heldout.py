"""
Holds `HeldOut`, which scores each setting of the height at the anchors
`PipelineConfig.scored_anchors` names, each anchor held out in turn and
its residuals read against the network offset the other anchors set, as
**[Comparing SWOT With a Gauge](https://tidemark.fyi/methods/comparison)**
states the score, for the sweep `tidemark run` computes.
"""

from functools    import cached_property
from numpy        import sqrt
from numpy.random import default_rng
from polars       import DataFrame, Float64, Int64, Series, col, concat
from pydantic     import BaseModel, InstanceOf

from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.sources.gauges.frames     import KEY

OTHER = f"{KEY}_other"
"""
The column naming each other anchor beside the anchor held out.
"""


class HeldOut(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The residuals of every setting at every gauge, one row per pass, and the
    settings naming the anchors and the bootstrap that scores them.
    """

    config: PipelineConfig
    """
    The settings naming the anchors, the gauges scored apart, the share of
    the default's passes a setting keeps, the resamples, and the seed.
    """

    default: int
    """
    The setting `config` itself names, by its place among the settings.
    """

    residuals: InstanceOf[DataFrame]
    """
    One row per pass at each gauge under each setting, its `setting`, its
    gauge's key, `cycle_number`, `pass_number`, and `residual`, the height
    less the gauge's level in meters.
    """

    @cached_property
    def anchored(self) -> DataFrame:
        """
        Reads each anchor's residuals under each setting against the network
        offset of that setting, the median of the median residuals of every
        other anchor, so an error the anchor held out shares with none of
        the others stays in its score.

        Returns:
            The rows at the anchors, each beside `offset` and `departure`,
            its residual less the offset, in meters.
        """
        anchors, medians = self.anchors, self.medians
        offsets          = (
            medians.join(medians.rename({KEY: OTHER}), on="setting", suffix="_other")
                   .filter(col(KEY) != col(OTHER))
                   .group_by("setting", KEY)
                   .agg(offset=col("residual_other").median())
        )

        return anchors.join(offsets, on=["setting", KEY]).with_columns(
            departure = col("residual") - col("offset")
        )

    @cached_property
    def anchors(self) -> DataFrame:
        """
        Narrows the residuals to the anchors `scored_anchors` names under
        each setting `covered` keeps.
        """
        return self.residuals.filter(
            col(KEY).is_in(self.config.scored_anchors),
            col("setting").is_in(self.covered.implode())
        )

    @cached_property
    def chosen(self) -> DataFrame:
        """
        Chooses a setting for each anchor held out on the other anchors
        alone, the setting whose root-mean-square departure across them is
        least, each of them read against the median of the median residuals
        of the anchors left once both it and the one held out are set aside,
        then scores that setting at the anchor held out, so no residual of
        an anchor reaches the choice its own score reads.

        Returns:
            One row per anchor, naming the setting chosen without it, the
            root-mean-square departure that setting scored across the
            others, and the score it takes at the anchor held out, in
            meters.
        """
        anchors, medians = self.anchors, self.medians
        rest             = (
            DataFrame({"held": self.config.scored_anchors})
            .join(medians, how="cross")
            .filter(col(KEY) != col("held"))
            .join(medians.rename({KEY: OTHER}), on="setting", suffix="_other")
            .filter(col(OTHER) != col(KEY), col(OTHER) != col("held"))
            .group_by("held", "setting", KEY)
            .agg(offset=col("residual_other").median())
        )
        trained = (
            rest.join(anchors, on=["setting", KEY])
                .group_by("held", "setting")
                .agg(trained=rms(col("residual") - col("offset")))
                .sort("held", "trained", "setting")
                .unique("held", keep="first")
        )

        return (
            trained.join(
                self.scores.drop_nulls(KEY),
                left_on  = ["held", "setting"],
                right_on = [KEY, "setting"]
            )
            .rename({"held": KEY})
            .sort(KEY)
        )

    @cached_property
    def covered(self) -> Series:
        """
        Names each setting keeping, at every anchor `scored_anchors` names
        and every gauge `spread_gauges` names, at least `min_pass_share` of
        the passes the default setting keeps there.
        """
        gauges = [*self.config.scored_anchors, *self.config.spread_gauges]
        counts = self.residuals.filter(col(KEY).is_in(gauges)).group_by(
            "setting",
            KEY
        ).len()
        floors = counts.filter(setting=self.default).select(
            KEY,
            floor = col("len") * self.config.min_pass_share
        )

        return (
            (
                counts.join(floors, on=KEY)
                      .group_by("setting")
                      .agg((col("len") >= col("floor")).sum() == floors.height)
                      .filter("len")
            )["setting"]
                  .sort()
        )

    @cached_property
    def medians(self) -> DataFrame:
        """
        Takes each anchor's median residual under each setting, the value
        each other anchor's network offset reads.
        """
        return self.anchors.group_by("setting", KEY).agg(col("residual").median())

    @cached_property
    def scores(self) -> DataFrame:
        """
        Scores each setting at each anchor held out, and across every
        anchor at once, by the root-mean-square departure from the network
        offset beside the mean departure, its standard deviation, the median
        departure as the anchor's datum, and the passes each rests on, the
        figures Fan and colleagues report beside the root-mean-square since
        a wider radius grew the mean offset faster than the scatter.

        Returns:
            One row per setting and anchor, and one per setting whose gauge
            is empty for every anchor at once, each in meters.
        """
        departure = col("departure")
        summary   = {
            "datum"     : departure.median(),
            "deviation" : departure.std(),
            "mean"      : departure.mean(),
            "passes"    : departure.len().cast(Int64),
            "rms"       : rms(departure)
        }
        anchored = self.anchored

        return concat(
            [
                anchored.group_by("setting", KEY).agg(**summary),
                anchored.group_by("setting").agg(**summary)
            ],
            how = "diagonal"
        ).sort("setting", KEY, nulls_last=True)

    @cached_property
    def spreads(self) -> DataFrame:
        """
        Scores each setting at each gauge `spread_gauges` names by the
        standard deviation of its residuals, which an error in the gauge's
        survey leaves alone since it moves only their mean, beside the
        passes it rests on.

        Returns:
            One row per setting and gauge, its spread in meters.
        """
        return (
            self.residuals.filter(
                col(KEY).is_in(self.config.spread_gauges),
                col("setting").is_in(self.covered.implode())
            )
                .group_by("setting", KEY)
                .agg(
                    passes = col("residual").len().cast(Int64),
                    spread = col("residual").std()
                )
                .sort("setting", KEY)
        )

    def error(self, setting: int, station: str | None = None) -> float:
        """
        Measures the standard error of one setting's score at one gauge, or
        across every anchor where `station` is none, as the pass-counted,
        track-clustered standard error the comparison states, resampling
        whole tracks with replacement, each track at each gauge counted
        by the passes it holds, from a generator seeded with `seed`,
        the setting, and the gauge's key. An anchor's score is its
        root-mean-square departure from the network offset, and a gauge
        `spread_gauges` names is scored by the standard deviation of its
        residuals.

        Returns:
            The standard deviation of the score over `resamples` draws, in
            meters.
        """
        spread = station in self.config.spread_gauges
        value  = col("residual" if spread else "departure")
        rows   = (self.residuals if spread else self.anchored).filter(
            col("setting") == setting
        )

        if station is not None:
            rows = rows.filter(col(KEY) == station)

        # (resamples, tracks) indices of the tracks each resample draws
        tracks = rows.group_by(KEY, "pass_number").agg(
            passes  = value.len().cast(Float64),
            squares = value.pow(2).sum(),
            sums    = value.sum()
        ).sort(KEY, "pass_number")
        drawn = default_rng(
            [self.config.seed, setting, *(station or "").encode()]
        ).integers(
            tracks.height,
            size = (self.config.resamples, tracks.height)
        )
        passes, squares, sums = (
            tracks[name].to_numpy()[drawn].sum(axis=1)
            for name in ("passes", "squares", "sums")
        )
        scores = (
            sqrt((squares - sums**2 / passes) / (passes - 1))
            if spread
            else sqrt(squares / passes)
        )

        return float(scores.std(ddof=1))
