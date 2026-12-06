"""
Holds `HeldOut`, which scores each setting of the height at the anchors
`PipelineConfig.scored_anchors` names, each anchor held out in turn and
its residuals read against the network offset the other anchors set, as
**[Comparing SWOT With a Gauge](https://tidemark.fyi/methods/comparison)**
states the score, for the sweep `tidemark run` computes.
"""

from collections.abc import Sequence
from functools       import cached_property
from numpy           import arange, full, nan, nanmean, nanmedian, nanstd, ndarray, sqrt
from numpy.random    import Generator, default_rng
from polars          import DataFrame, Int64, Series, col, concat, lit
from pydantic        import BaseModel, InstanceOf

from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.analysis.scores.frames    import AnchorGroup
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
        medians = self.medians
        offsets = (
            medians.join(medians.rename({KEY: OTHER}), on="setting", suffix="_other")
                   .filter(col(KEY) != col(OTHER))
                   .group_by("setting", KEY)
                   .agg(offset=col("residual_other").median())
        )

        return self.anchors.join(offsets, on=["setting", KEY]).with_columns(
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
        Chooses a setting for each anchor held out on every other anchor, as
        `chose` sets out.
        """
        return self.chose(self.config.scored_anchors)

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
                      .sort("setting")
            )["setting"]
        )

    @cached_property
    def departures(self) -> DataFrame:
        """
        Reads every scored gauge's residuals under each setting `covered`
        keeps against a network offset, each anchor's against the offset
        the other anchors set as `anchored` reads it, and each gauge
        `spread_gauges` names against the median of every anchor's median
        residual, which an error in that gauge's survey leaves alone.

        Returns:
            One row per pass at each anchor and each gauge scored apart,
            beside `departure`, its residual less the offset, in meters.
        """
        offsets = self.medians.group_by("setting").agg(offset=col("residual").median())
        spreads = self.residuals.filter(
            col(KEY).is_in(self.config.spread_gauges),
            col("setting").is_in(self.covered.implode())
        ).join(offsets, on="setting")

        return concat(
            [
                self.anchored,
                spreads.with_columns(departure=col("residual") - col("offset"))
            ],
            how = "diagonal"
        )

    @cached_property
    def grouped(self) -> DataFrame:
        """
        Sets the setting chosen for each anchor within its own group, the
        open-coast anchors `open_anchors` names or the tidal-river anchors
        `river_anchors` names, beside the setting chosen on every other
        anchor, each scored at the anchor held out.

        Returns:
            One row per anchor, its `group`, the group's `setting` and the
            `rms` it scores, the network's `network_setting` and the
            `network_rms` it scores, in meters, and whether the group's
            setting scores better.
        """
        network = self.chosen.select(
            KEY,
            network_rms     = "rms",
            network_setting = "setting"
        )

        return (
            concat(
                [
                    self.chose(members).select(KEY, "rms", "setting").with_columns(
                        group = lit(group)
                    )
                    for group, members in (
                        (AnchorGroup.OPEN, self.config.open_anchors),
                        (AnchorGroup.RIVER, self.config.river_anchors)
                    )
                ]
            )
            .join(network, on=KEY)
            .with_columns(improves=col("rms") < col("network_rms"))
            .sort(KEY)
        )

    @cached_property
    def medians(self) -> DataFrame:
        """
        Takes each anchor's median residual under each setting, the value
        each other anchor's network offset reads.
        """
        return self.anchors.group_by("setting", KEY).agg(col("residual").median())

    @cached_property
    def parts(self) -> dict[tuple[int, str], DataFrame]:
        """
        Splits `departures` by setting and gauge, so each standard error
        reads its own rows without a pass over every setting's.
        """
        return self.departures.partition_by("setting", KEY, as_dict=True)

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
        survey leaves alone since it moves only their mean, beside its
        median departure from the network offset as its datum and the passes
        they rest on.

        Returns:
            One row per setting and gauge, its spread and its datum in
            meters.
        """
        return (
            self.departures.filter(col(KEY).is_in(self.config.spread_gauges))
                .group_by("setting", KEY)
                .agg(
                    datum  = col("departure").median(),
                    passes = col("residual").len().cast(Int64),
                    spread = col("residual").std()
                )
                .sort("setting", KEY)
        )

    def chose(self, among: Sequence[str]) -> DataFrame:
        """
        Chooses a setting for each anchor of `among` held out on the
        other anchors of `among` alone, the setting whose root-mean-square
        departure across them is least, each of them read against the median
        of the median residuals of every anchor left once both it and the
        one held out are set aside, then scores that setting at the anchor
        held out, so no residual of an anchor reaches the choice its own
        score reads.

        Args:
            among: The anchors each choice reads, at least two of those
                   `scored_anchors` names.

        Returns:
            One row per anchor of `among`, naming the setting chosen
            without it, the root-mean-square departure that setting scored
            across the others, and the score it takes at the anchor held
            out, in meters.
        """
        medians = self.medians
        rest    = (
            DataFrame({"held": among})
            .join(medians, how="cross")
            .filter(col(KEY) != col("held"), col(KEY).is_in(among))
            .join(medians.rename({KEY: OTHER}), on="setting", suffix="_other")
            .filter(col(OTHER) != col(KEY), col(OTHER) != col("held"))
            .group_by("held", "setting", KEY)
            .agg(offset=col("residual_other").median())
        )
        trained = (
            rest.join(self.anchors, on=["setting", KEY])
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

    def drawn(self, departures: DataFrame, rng: Generator) -> ndarray:
        """
        Resamples the tracks of `departures`, each pass number at each
        gauge, whole with replacement `resamples` times, each track counted
        by the passes it holds.

        Args:
            departures: One row per pass, its gauge's key, `pass_number`,
                        and `departure`.
            rng: The generator drawing the tracks.

        Returns:
            One row per resample holding the departures of every track it
            drew, padded with NaN past the passes of each.
        """
        tracks = (
            (
                departures.group_by(KEY, "pass_number")
                          .agg("departure")
                          .sort(KEY, "pass_number")
            )["departure"]
        )
        lengths = tracks.list.len().to_numpy()

        # (tracks, most passes), each track's departures padded with NaN
        padded = full((tracks.len(), lengths.max()), nan)
        padded[arange(lengths.max()) < lengths[:, None]] = tracks.explode().to_numpy()

        return padded[
            rng.integers(tracks.len(), size=(self.config.resamples, tracks.len()))
        ].reshape(self.config.resamples, -1)

    def error(
        self,
        setting : int,
        station : str | None = None,
        *,
        datum   : bool = False
    ) -> float:
        """
        Measures the standard error of one setting's score at one gauge, or
        across every anchor where `station` is none, as the pass-counted,
        track-clustered standard error the comparison states, resampling
        whole tracks as `drawn` does from a generator seeded with
        `seed`, the setting, and the gauge's key. An anchor's score is
        its root-mean-square departure from the network offset, a gauge
        `spread_gauges` names is scored by the standard deviation of
        its residuals, and under `datum` either is scored by its median
        departure.

        Returns:
            The standard deviation of the score over `resamples` draws, in
            meters.
        """
        stations = self.config.scored_anchors if station is None else (station,)
        drawn    = self.drawn(
            concat(
                [self.parts[setting, one] for one in stations if (
                    setting, one
                ) in self.parts]
            ),
            default_rng([self.config.seed, setting, *(station or "").encode()])
        )

        if datum:
            scores = nanmedian(drawn, axis=1)
        elif station in self.config.spread_gauges:
            scores = nanstd(drawn, axis=1, ddof=1)
        else:
            scores = sqrt(nanmean(drawn**2, axis=1))

        return float(scores.std(ddof=1))
