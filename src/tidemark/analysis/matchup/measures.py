"""
Holds `Measure`, which pairs every SWOT sample near one gauge with the
gauge's level at the sample's instant and measures how far each product's
height above the mean sea surface departs from that level once the gauge's
median comes out, for the steps in `tidemark.analysis.matchup.steps` to
gather across every gauge, beside `summarized`, the summary both tables the
steps ship take, and `screened`, the screen every step reading a gauge's
passes sets its outlying passes aside by.
"""

from collections.abc import Iterable, Iterator
from contextlib      import contextmanager
from functools       import cached_property
from pathlib         import Path
from polars          import Categorical, DataFrame, Expr, Float32, LazyFrame, col, concat, concat_list, corr, cov, lit
from polars          import scan_parquet, struct
from pydantic        import BaseModel, InstanceOf
from statistics      import NormalDist
from tempfile        import TemporaryDirectory
from typing          import Self

from tidemark.analysis.matchup.pairing import Pairing, headed
from tidemark.analysis.pipeline.config import Height, Level, PipelineConfig
from tidemark.sources.gauges.frames    import KEY, StationFrame
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.gauges.series    import GaugeSeries
from tidemark.sources.storage.store    import Snapshot
from tidemark.sources.swot.corrections import CRUST, Correction
from tidemark.sources.swot.frames      import GOOD, Temporality
from tidemark.sources.swot.samples     import Samples

CENTERED = col("difference") - (
    col("difference")
    .median()
    .over("level", "file", "corrected")
)
"""
Each difference less the median of its product and correction.
"""


class Measure(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The SWOT samples near one gauge the lab keeps, read lazily, beside the
    gauge's series.
    """

    config: PipelineConfig
    """
    The settings naming the window between two readings and the fewest
    samples and passes a summary rests on.
    """

    near: InstanceOf[LazyFrame]
    """
    Every sample within `radius_m` of the gauge, one row each, holding its
    height above the mean sea surface twice, without its product's last
    correction and with it, as `corrections` reads each level.
    """

    series: GaugeSeries
    """
    The gauge's series.
    """

    heads: InstanceOf[DataFrame] | None = None
    """
    The head of each pass at the gauge, which `Pairing.leveled` adds to the
    gauge's level, where `PipelineConfig.heads` names one for the gauge.
    """

    @cached_property
    def differences(self) -> DataFrame | None:
        """
        Pairs each sample with the gauge's level at the sample's instant
        through `Pairing.leveled`, plus its pass's head where `heads` holds
        the gauge's, and takes the level from the sample's height above
        the mean sea surface, then the median of that difference for each
        product and correction at the gauge, so the gauge's datum and the
        mean sea surface's offset from it both come out.

        Returns:
            One row per sample and correction whose readings on either side
            sit within `config.window_minutes` of each other and that sits as
            far out to sea as `PipelineConfig.seaward` keeps, holding the
            sample's product, band, pass, and conditions beside the level
            and the difference in meters, ordered by time and then by every
            other column, or `None` where no sample pairs.
        """
        if (passes := self.near.collect(engine="streaming")).is_empty():
            return None

        paired = (
            Pairing(
                heads          = self.heads,
                passes         = passes,
                series         = self.series,
                window_minutes = self.config.window_minutes
            )
            .leveled.drop("gauge_navd88")
            .filter(self.config.seaward(col("coast")))
        )

        if paired.is_empty():
            return None

        # Rows tied on `time` come in any order, and `corr` and `cov` sum in row order.
        ordered = (
            paired.sort(
                "time",
                *paired.drop("time", "corrected", "above").columns,
                col("above").list.first(),
                col("above").list.last()
            )
            .explode("corrected", "above")
            .with_columns(difference=col("above") - col("level_navd88"))
            .drop_nulls("difference")
        )

        if ordered.is_empty():
            return None

        return ordered.with_columns(difference=CENTERED.cast(Float32)).drop("above")

    @property
    def summaries(self) -> tuple[DataFrame, DataFrame] | None:
        """
        Summarizes the gauge's differences for each product, correction,
        and quality band, beside the slope and the correlation of each
        difference against the gauge's level, which Lichtman and colleagues
        found the difference from a gauge scales with. It also keeps the
        samples whose band `GOOD` names for the spreads across the gauges,
        each less the median of those samples of its product and correction,
        with each name and baseline cast to a category.

        Returns:
            The summary and the kept differences, or `None` where no sample
            pairs with the gauge's level.
        """
        if (frame := self.differences) is None:
            return None

        difference, level = col("difference"), col("level_navd88")

        return (
            summarized(
                config      = self.config,
                frame       = frame,
                keys        = ["level", "file", "corrected", "band"],
                correlation = corr(difference, level),
                slope       = cov(difference, level) / level.var()
            ).with_columns(station=lit(self.series.station)),
            frame.filter(col("band").is_in(GOOD))
            .with_columns(difference=CENTERED)
            .select(
                col("level", "file", "baseline", "temporality", KEY).cast(Categorical),
                "corrected",
                "cycle_number",
                "pass_number",
                "difference",
                "cross_track",
                "coast",
                col("nearest_minutes").cast(Float32),
                "waves",
                "time"
            )
        )

    @classmethod
    def at(
        cls,
        config   : PipelineConfig,
        gauge    : GaugeSeries,
        heads    : DataFrame,
        screened : DataFrame,
        table    : Samples,
        written  : LazyFrame
    ) -> Self:
        """
        Sets the samples of `written` near `gauge` beside its series and the
        head `heads` holds for each of its passes, if any, each sample read
        once at each level, without the level's last correction and with it,
        as `corrections` reads it, less the samples of each level of a pass
        `screened` sets aside at the gauge on that level.
        """
        near   = written.filter(col(KEY) == gauge.station)
        levels = {
            Level.L2 : near.filter(table.expert.rows | table.unsmoothed.rows),
            Level.L3 : table.carrying(
                ["cycle_number", "pass_number"],
                near,
                "load_tide_fes",
                "pole_tide",
                "swh_karin"
            )
        }

        return cls(
            config = config,
            heads  = headed(config, heads, gauge.station),
            near   = concat(
                [
                    level.select(corrections(config.height, name))
                    for name, level in levels.items()
                ]
            ).join(
                (
                    screened.lazy()
                            .filter(col(KEY) == gauge.station)
                            .drop(KEY)
                ),
                how = "anti",
                on  = ["cycle_number", "pass_number", "level"]
            ),
            series = gauge
        )

    @classmethod
    @contextmanager
    def over(
        cls,
        config   : PipelineConfig,
        heads    : DataFrame,
        ratings  : Ratings,
        samples  : Snapshot[Samples],
        screened : DataFrame,
        series   : Iterable[Snapshot[GaugeSeries]],
        stations : StationFrame
    ) -> Iterator[Iterator[Self]]:
        """
        Sets each gauge's samples beside its series, one for each gauge the
        lab keeps whose series `tidemark fetch gauges` has kept, leaving
        out the samples of each pass the screen sets aside at that gauge and
        reading no gauge's samples until a caller reads its `differences`.

        One streaming scan of the samples table first writes every sample
        within `radius_m` of those gauges to one Parquet file, holding each
        gauge's key and the columns `corrections` reads, which the block's
        end removes. Each gauge then reads its own rows of that file on the
        streaming engine, so a caller reading the gauges one at a time holds
        one gauge's samples at once.

        Args:
            config: The settings naming the radius and the window.
            heads: The head of each pass at each gauge
                   `PipelineConfig.heads` names.
            ratings: The lab's rating of each gauge.
            samples: The snapshot of the samples table.
            screened: Each pass the screen sets aside, under its gauge, its
                      cycle, its pass, and the level its height was read
                      from.
            series: The snapshot of each gauge's series.
            stations: Every gauge the catalog holds.
        """
        table = samples.record
        kept  = [
            snapshot.record
            for snapshot in series
            if snapshot.paths and snapshot.record.station not in ratings.dropped
        ]
        near = table.near(
            config.radius_m,
            stations.filter(col(KEY).is_in([gauge.station for gauge in kept])),
            samples.paths
        )

        terms = {KEY} | {
            name
            for level in Level
            for term in corrections(config.height, level)
            for name in term.meta.root_names()
        }

        with TemporaryDirectory() as folder:
            spilled = Path(folder) / "near.parquet"
            near.drop(near.collect_schema().keys() - terms).sink_parquet(spilled)
            written = scan_parquet(spilled)

            yield (
                cls.at(config, gauge, heads, screened, table, written)
                for gauge in kept
            )


def corrections(height: Height, level: Level) -> list[Expr]:
    """
    Reads each sample of `level` once, as `surfaced` reads it, holding
    under `corrected` and `above` a list of two, the sample read without
    the level's last correction and then with it, beside every other term
    `surfaced` reads alike either way.
    """
    return [
        without
        if without.meta.eq(corrected)
        else concat_list(without, corrected).alias(without.meta.output_name())
        for without, corrected in zip(
            *(surfaced(level, corrected=each, height=height) for each in (False, True)),
            strict = True
        )
    ]


def deviation(values: Expr) -> Expr:
    """
    Takes each of `values` from their median as an absolute distance, whose
    own median is their median absolute deviation.
    """
    return (values - values.median()).abs()


def rms(values: Expr) -> Expr:
    """
    Takes the root-mean-square of `values`.
    """
    return (
        values.pow(2)
              .mean()
              .sqrt()
    )


def screened(config: PipelineConfig) -> Expr:
    """
    Marks each pass whose residual sits more than `max_deviations` standard
    deviations from the median of every residual at its gauge read from the
    same product and stream, each standard deviation the median absolute
    deviation of every residual there scaled by 1/Φ⁻¹(3/4), which the screen
    sets aside. A pass exactly that far off stays, and where most of a
    gauge's residuals share one value, only the passes at that value do.
    """
    read      = [KEY, "product", "stream"]
    departure = (col("residual") - col("residual").median().over(read)).abs()

    return departure > (
        config.max_deviations
        * departure.median().over(read)
        / NormalDist().inv_cdf(0.75)
    )


def summarized(
    config : PipelineConfig,
    frame  : DataFrame | LazyFrame,
    keys   : list[str],
    **more : Expr
) -> DataFrame:
    """
    Summarizes the differences of `frame` for each value of `keys`, from
    the passes holding at least `min_samples` samples of that value at one
    gauge, by the samples and the passes behind them, the median absolute
    deviation, and the share beyond three of them, the limit past which
    Lichtman and colleagues counted a gauge difference an outlier once its
    slope with the water level came out, counted here before any slope comes
    out, leaving out each value resting on fewer than `min_passes` passes.

    Args:
        config: The settings naming the fewest samples and passes.
        frame: The differences, one row per sample, of which a lazy frame
               reads only the columns the summary reads.
        keys: The columns each row of the summary stands for.
        more: Each further summary, under its column's name.
    """
    deviations = deviation(col("difference"))

    return (
        frame.lazy()
        .filter(
            col("difference").len().over(*keys, KEY, "cycle_number", "pass_number")
            >= config.min_samples
        )
        .group_by(keys)
        .agg(
            beyond  = (deviations > 3 * deviations.median()).mean(),
            mad     = deviations.median(),
            passes  = struct("cycle_number", "pass_number").n_unique(),
            samples = col("difference").len(),
            **more
        )
        .filter(col("passes") >= config.min_passes)
        # The in-memory engine keeps each group's rows in the order `corr` sums in.
        .collect(engine="in-memory")
    )


def surfaced(level: Level, *, corrected: bool, height: Height) -> list[Expr]:
    """
    Reads each sample of `level` as the departures read it, naming its
    product, band, pass, instant, and conditions beside its height in meters
    above the mean sea surface, with the solid Earth and load tides and the
    body pole tide out, since each moves the crust a gauge stands on.

    On Level 2 the `ssh_karin` setting reads `ssh_karin` with
    `ssh_karin_quality`. Both `ssh_karin_2` and the default
    `tide_free_height` read `ssh_karin_2` and `ssh_karin_2_quality`.
    The departure subtracts `mean_sea_surface_cnescls` and the ground
    motion `Correction` reads from `solid_earth_tide`, `pole_tide` and
    `load_tide_fes` under every setting (JPL D-56407 §4.3.5), adding
    `height_cor_xover` only where `corrected` (§4.1.8). The pass height
    `SampleSchema.rebuilt` gives differs from it: it keeps the crust tides
    under the two product heights, adds `height_cor_xover` whether or not
    the departure is corrected, and under `tide_free_height` takes out the
    permanent tide, which the departure never takes out.

    On Level 3 the height is `ssha_unfiltered` with `dac`, `ocean_tide`, and
    `internal_tide` added back and the load tide `ocean_tide` carries taken
    out through the Level 2 Expert `load_tide_fes`, taking out `calibration`
    unless `corrected`, as the DUACS Level 3 handbook sets each term out
    (§6.1), where the solid Earth and pole tides are already out and the
    ocean's part of the pole tide goes back in.

    Each sample's processing baseline is the `crid` of a Level 2 pass and
    the `product_version` of a Level 3 one, and its temporality is read
    from the `crid` through `Temporality.processed` on Level 2 and from the
    part's own `temporality` on Level 3.
    """
    match level:
        case Level.L2:
            above = sum(
                (term.added(level) for term in Correction if term.column in CRUST),
                col(height.variable) - col("mean_sea_surface_cnescls")
            ) + (col("height_cor_xover") if corrected else lit(0))
            band, baseline = col(height.band), col("crid")
            temporality    = Temporality.processed(baseline)
        case Level.L3:
            above = (
                col("ssha_unfiltered")
                + col("dac")
                + col("ocean_tide")
                + col("internal_tide")
                - col("load_tide_fes")
                + Correction.POLE_TIDE.added(level)
                - (lit(0) if corrected else col("calibration"))
            )
            band, baseline = col("quality_flag"), col("product_version")
            temporality    = col("temporality")

    return [
        col("level"),
        col("file"),
        lit(corrected).alias("corrected"),
        band.alias("band"),
        col("cycle_number"),
        col("pass_number"),
        col("time"),
        above.alias("above"),
        (col("cross_track_distance").abs() / 1000).cast(Float32).alias("cross_track"),
        col("coastline_distance").cast(Float32).alias("coast"),
        col("swh_karin").cast(Float32).alias("waves"),
        baseline.alias("baseline"),
        temporality.alias("temporality")
    ]
