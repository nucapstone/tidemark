"""
Holds `HeldOut`, which scores each setting of the height at the anchors
`PipelineConfig.scored_anchors` names, each anchor held out in turn and
its residuals read against the network offset the other anchors set, as
**[Comparing SWOT With a Gauge](https://tidemark.fyi/methods/comparison)**
states the score, for the sweep `tidemark run sweep` computes.
"""

from collections.abc import Sequence
from functools       import cached_property
from numpy           import arange, full, nan, nanmedian, ndarray, sqrt
from numpy.random    import Generator, default_rng
from polars          import DataFrame, Float64, Int64, Series, String, col, concat, lit
from pydantic        import BaseModel, InstanceOf

from tidemark.analysis.matchup.measures import rms
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.analysis.scores.frames    import GaugeGroup, Measure
from tidemark.sources.gauges.frames     import KEY

OTHER = f"{KEY}_other"
"""
The column naming each other anchor beside the anchor held out.
"""

SUMS = ["passes", "total", "squares"]
"""
The columns `HeldOut.tracks` sums each track into, in the order
`HeldOut.resampled` reads them.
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

    sites: frozendict[str, str]
    """
    The place each gauge `spread_gauges` names sits, as the station catalog
    names it, so the sensors sharing one place are held out together.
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
    def best(self) -> int:
        """
        Names the setting whose network score is least among those `covered`
        keeps.
        """
        return self.network.sort("rms", "setting")["setting"][0]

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
    def errors(self) -> DataFrame:
        """
        Measures the standard error of each setting's score at each scored
        gauge and across every anchor at once, each as `resampled` measures
        it, leaving out a gauge `spread_gauges` names holding a single pass,
        which has no spread.

        Returns:
            One row per setting and gauge, and one per setting whose gauge
            is empty for every anchor at once, its `error` in meters.
        """
        tracks = self.tracks.filter(
            (col("passes").sum().over("setting", KEY) > 1)
            | col(KEY).is_in(self.config.scored_anchors)
        )
        network = tracks.filter(
            col(KEY).is_in(self.config.scored_anchors)
        ).with_columns(
            lit(None, String).alias(KEY)
        )

        stacked = concat([tracks, network]).with_row_index()
        sums    = stacked.select(SUMS).to_numpy()

        return DataFrame(
            [
                {
                    "error"   : self.resampled(setting, station, sums[first:last]),
                    "setting" : setting,
                    KEY       : station
                }
                for setting, station, first, last in (
                    stacked.group_by("setting", KEY, maintain_order=True)
                           .agg(col("index").first(), last=col("index").last() + 1)
                           .iter_rows()
                )
            ],
            schema = {"error": Float64, "setting": Int64, KEY: String}
        )

    @cached_property
    def grouped(self) -> DataFrame:
        """
        Sets, for each anchor `open_anchors` names held out, the setting
        whose root-mean-square departure across the other open-coast anchors
        is least beside the setting chosen on every other anchor, and, for
        each site of the gauges `spread_gauges` names held out with every
        gauge there, the setting whose spread across the other sites is
        least beside the setting `best` names, each scored at each gauge
        held out by the measure its group is chosen by.

        The spread across several gauges is their pooled standard deviation,
        the root of their variances each weighted by its passes less one.

        Returns:
            One row per gauge, its `group`, the group's `setting` and the
            `score` it takes, the network's `network_setting` and the
            `network_score` it takes, in meters, the `measure` both read,
            and whether the group's setting scores better.
        """
        coast = (
            self.chose(self.config.open_anchors)
                .select(KEY, "setting", score="rms")
                .join(
                    self.chosen.select(
                        KEY,
                        network_score   = "rms",
                        network_setting = "setting"
                    ),
                    on = KEY
                )
                .with_columns(group=lit(GaugeGroup.OPEN), measure=lit(Measure.RMS))
        )
        degrees = col("passes") - 1
        spreads = self.spreads.with_columns(site=col(KEY).replace_strict(self.sites))
        trained = (
            spreads.join(spreads.select(held="site").unique(), how="cross")
                   .filter(col("site") != col("held"))
                   .group_by("held", "setting")
                   .agg(
                       trained = (
                           (degrees * col("spread") ** 2).sum() / degrees.sum()
                       ).sqrt()
                   )
                   .sort("held", "trained", "setting")
                   .unique("held", keep="first")
        )
        river = (
            spreads.join(
                trained,
                left_on  = ["site", "setting"],
                right_on = ["held", "setting"]
            )
                   .select(KEY, "setting", score="spread")
                   .join(
                       spreads.filter(setting=self.best).select(
                           KEY,
                           network_score   = "spread",
                           network_setting = "setting"
                       ),
                       on = KEY
                   )
                   .with_columns(
                       group   = lit(GaugeGroup.RIVER),
                       measure = lit(Measure.SPREAD)
                   )
        )

        return (
            concat([coast, river], how="diagonal")
            .with_columns(improves=col("score") < col("network_score"))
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
    def network(self) -> DataFrame:
        """
        Narrows `scores` to the network score of each setting, its
        root-mean-square departure across every anchor at once.
        """
        return self.scores.filter(col(KEY).is_null())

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
        offset and its standard error as `errors` measures it, beside the
        mean departure and its standard deviation, which Fan and colleagues
        report beside the root-mean-square since a wider radius grew the
        mean offset faster than the scatter, the median departure as the
        anchor's datum, and the passes each rests on.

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

        return (
            concat(
                [
                    anchored.group_by("setting", KEY).agg(**summary),
                    anchored.group_by("setting").agg(**summary)
                ],
                how = "diagonal"
            )
            .join(self.errors, nulls_equal=True, on=["setting", KEY])
            .sort("setting", KEY, nulls_last=True)
        )

    @cached_property
    def spreads(self) -> DataFrame:
        """
        Scores each setting at each gauge `spread_gauges` names by the
        standard deviation of its residuals, which an error in the gauge's
        survey leaves alone since it moves only their mean, beside its
        standard error as `errors` measures it, its median departure from
        the network offset as its datum, and the passes they rest on.

        Returns:
            One row per setting and gauge, its spread, its standard error,
            and its datum in meters.
        """
        return (
            self.departures.filter(col(KEY).is_in(self.config.spread_gauges))
                .group_by("setting", KEY)
                .agg(
                    datum  = col("departure").median(),
                    passes = col("residual").len().cast(Int64),
                    spread = col("residual").std()
                )
                .join(self.errors, how="left", on=["setting", KEY])
                .sort("setting", KEY)
        )

    @cached_property
    def tracks(self) -> DataFrame:
        """
        Sums each track's departures, each pass number at each scored gauge
        under each setting, which every resample `resampled` draws holds
        whole.

        Returns:
            One row per setting, gauge, and track, in that order, its
            `passes`, the `total` of its departures, and the sum of their
            `squares`.
        """
        departure = col("departure")

        return (
            self.departures.group_by("setting", KEY, "pass_number")
                .agg(
                    passes  = departure.len(),
                    squares = (departure**2).sum(),
                    total   = departure.sum()
                )
                .sort("setting", KEY, "pass_number")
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
        whole tracks as `resampled` does, and under `datum` the standard
        error of the median departure, resampling them as `drawn` does from
        the generator `seeded` gives.

        Returns:
            The standard deviation of the score over `resamples` draws, in
            meters.
        """
        stations = self.config.scored_anchors if station is None else (station,)

        if not datum:
            return self.resampled(
                setting,
                station,
                (
                    self.tracks.filter(col(KEY).is_in(stations), setting=setting)
                        .select(SUMS)
                        .to_numpy()
                )
            )

        drawn = self.drawn(
            concat(
                [self.parts[setting, one] for one in stations if (
                    setting, one
                ) in self.parts]
            ),
            self.seeded(setting, station)
        )

        return float(nanmedian(drawn, axis=1).std(ddof=1))

    def resampled(self, setting: int, station: str | None, sums: ndarray) -> float:
        """
        Resamples the tracks `sums` holds whole with replacement `resamples`
        times from the generator `seeded` gives, each track counted by the
        passes it holds, and measures the spread of the score across the
        draws. An anchor's score, and the network's where `station` is none,
        is its root-mean-square departure, and a gauge `spread_gauges` names
        is scored by the standard deviation of its departures, each worked
        out from the tracks' sums.

        Args:
            setting: The setting the tracks hold the departures of.
            station: The gauge the tracks sit at, none for every anchor.
            sums: One row per track in the order `tracks` sets, its `SUMS`.

        Returns:
            The standard deviation of the score over the draws, in meters.
        """
        passes, total, squares = sums.T
        drawn = self.seeded(setting, station).integers(
            len(sums),
            size = (self.config.resamples, len(sums))
        )
        count = passes[drawn].sum(axis=1)

        if station in self.config.spread_gauges:
            scores = sqrt(
                (squares[drawn].sum(axis=1) - total[drawn].sum(axis=1) ** 2 / count)
                / (count - 1)
            )
        else:
            scores = sqrt(squares[drawn].sum(axis=1) / count)

        return float(scores.std(ddof=1))

    def seeded(self, setting: int, station: str | None) -> Generator:
        """
        Seeds the generator drawing the resamples of one setting's score
        at one gauge, or across every anchor where `station` is none, with
        `seed`, the setting, and the gauge's key, so each score draws the
        same resamples on every run.
        """
        return default_rng([self.config.seed, setting, *(station or "").encode()])
