"""
Holds `Sweep`, the samples near one gauge a sweep scores, read once at the
widest radius `Grid` takes, which reduces each pass under every setting of
the grid to the residuals `HeldOut` scores, each against the gauge's level
moved by the head its transfer reads, for the `sweep` step `tidemark run
sweep` computes one gauge at a time.
"""

from collections.abc import Iterator
from functools       import cached_property
from itertools       import groupby
from polars          import DataFrame, Float64, Int64, col, concat, lit, struct
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.pipeline.config      import HeadSource, Level, Meters, PipelineConfig, Reduction, Reference
from tidemark.analysis.scores.grids         import Grid
from tidemark.analysis.scores.heldout       import HeldOut
from tidemark.analysis.tides.heads          import PASS_KEYS, Waters
from tidemark.sources.gauges.frames         import KEY, StationFrame
from tidemark.sources.gauges.nowcasts       import GomofsNowcasts
from tidemark.sources.gauges.series         import GaugeSeries
from tidemark.sources.storage.store         import Snapshot
from tidemark.sources.swot.frames           import PassHeightFrame, SampleSchema
from tidemark.sources.swot.heights          import Gathered
from tidemark.sources.swot.samples          import Samples

KEYS = [KEY, *PASS_KEYS]
"""
The columns naming one pass at one gauge.
"""

TRANSFERS = {HeadSource.FES: "tide_fes", HeadSource.GOMOFS: "water_gomofs"}
"""
The column of a sweep's samples holding the water each transfer sets at a
pixel, as `Waters.watered` reads it.
"""

PASSES = 25
"""
The most passes over one gauge a sweep reads the samples of at once, about
five million samples within 50 km of an open-coast gauge, so a read holds
about a gigabyte.
"""

NEAREST = 50
"""
The samples nearest the gauge `LINEAR` interpolates across, which hold the
triangle around a gauge inside the samples. Where all of them lie to one
side of the gauge they give no height, whereas the `heights` step, which
triangulates every sample within the radius, may give one.
"""


class Sweep(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The samples within the widest radius of the gauge a sweep reads at once,
    each beside the meters moving its height onto NAVD 88, and the level
    of the gauge at each pass the default run pairs, beside the water each
    transfer sets there.
    """

    config: PipelineConfig
    """
    The settings each setting of the grid lays its values over.
    """

    near: InstanceOf[DataFrame]
    """
    Each sample of the samples table within the widest radius of the gauge
    at a pass the default run pairs, as `Samples.near` reads it, beside
    `navd88_shift`, the meters the frame change and the geoid add to its
    height at its position and instant, and, where GoMOFS reaches the
    gauge, `water_gomofs`, the water GoMOFS sets there at its pass's
    instant.
    """

    passes: InstanceOf[DataFrame]
    """
    Each pass the default run pairs at the gauge, every pass the `pairs`
    table holds with no robust screen, its keys beside the level it pairs
    with, `level_navd88`, the gauge's own, `gauge_navd88`, the meters the
    land's motion adds to its height, `land_shift`, and the water each
    transfer sets at the gauge, `gauge_fes` and, where GoMOFS reaches the
    gauge, `gauge_gomofs`.
    """

    plain_radius_m: Meters
    """
    The widest radius a setting reads with no transfer, as `Grid` sets it,
    past which a transfer setting no water at the gauge drops its passes.
    """

    samples: Samples
    """
    The samples table, which reads the samples of each setting out of
    `near`.
    """

    settings: list[PipelineConfig]
    """
    Each setting of the grid, in the order `Grid.settings` yields them.
    """

    station: str
    """
    The gauge's key in the station catalog.
    """

    @property
    def residuals(self) -> DataFrame:
        """
        Reduces each pass under every setting of the grid, reading the
        samples of each selection once, meaning each setting but its clip,
        its reduction, and its transfer, and every pass of it in one stacked
        call.

        Returns:
            One row per pass at each gauge under each setting that gives it
            a height, its `setting`, the place of the setting among those
            `Grid.settings` yields, its keys, and `residual`, the height
            less the gauge's level in meters.
        """
        def selection(entry: tuple[int, PipelineConfig]) -> str:
            """
            Writes a setting's values but its clip, its reduction, and its
            heads, the samples it reads, as JSON.
            """
            return entry[1].model_dump_json(
                exclude = {"clip_deviations", "heads", "reduction"}
            )

        settings = sorted(
            enumerate(self.settings),
            key = selection
        )

        return concat(
            [
                self.passes.select(KEYS).clear().with_columns(
                    residual = lit(None, Float64),
                    setting  = lit(None, Int64)
                ),
                *(
                    frame
                    for _, members in groupby(settings, key=selection)
                    for frame in self.reduced(list(members))
                )
            ]
        ).sort("setting", *KEYS)

    @cached_property
    def transfers(self) -> list[HeadSource]:
        """
        Names each transfer that sets water at the gauge, every one but
        GoMOFS where GoMOFS does not reach it.
        """
        return [source for source in TRANSFERS if f"gauge_{source}" in self.passes]

    def level(self, setting: PipelineConfig) -> str | None:
        """
        Names the level `setting` pairs each pass with, its transfer where
        the head it sets at the gauge differs from the default's and the
        transfer sets water there, and the default's `level_navd88` where
        the head is the default's or the transfer sets no water at the gauge
        within `plain_radius_m`.

        Returns:
            The level, or none where the transfer sets no water at the
            gauge and `setting` reads past `plain_radius_m`, since a level
            with no head pairs pixels whose tide differs from the gauge's,
            so the setting gives the gauge no residual.
        """
        head = setting.heads.get(self.station)

        if head is None or head == self.config.heads.get(self.station):
            return "level_navd88"

        if head.source in self.transfers:
            return head.source

        return None if setting.radius_m > self.plain_radius_m else "level_navd88"

    def leveled(self, taken: DataFrame) -> DataFrame:
        """
        Reads the level each pass of `taken`, the samples a selection keeps,
        pairs with under the default, `level_navd88`, beside the gauge's own
        and the water each transfer sets at the gauge.

        Returns:
            One row per pass in the order of `taken`.
        """
        return taken.group_by(KEYS, maintain_order=True).agg(
            col("level_navd88", "gauge_navd88").first(),
            *(col(f"gauge_{source}").first() for source in self.transfers)
        )

    @classmethod
    def paired(
        cls,
        heights : PassHeightFrame,
        pairs   : DataFrame,
        station : str,
        waters  : Waters
    ) -> DataFrame:
        """
        Reads each pass the default run pairs at `station` in the columns
        `Sweep.passes` names, beside the water each transfer sets at the
        gauge, GoMOFS's only where `Waters.reaches` finds it reaches the
        gauge. A pass both levels read keeps its first row, since the
        gauge's level and the land motion are one for the pass whatever
        level reads it.

        Args:
            heights: The height each pass gives at each gauge under the
                     default settings, which carries its land motion.
            pairs: Each pass the default run pairs, beside the level it
                   pairs with and the gauge's own.
            station: The gauge's key in the station catalog.
            waters: The passes over the gauge and what each transfer reads
                    there.

        Returns:
            One row per pass, in the columns `passes` describes.
        """
        passes = (
            pairs.filter(col(KEY) == station)
                 .select(*KEYS, "gauge_navd88", "level_navd88")
                 .unique(KEYS, keep="first", maintain_order=True)
                 .join(
                     heights.select(*KEYS, "land_shift").unique(
                         KEYS,
                         keep           = "first",
                         maintain_order = True
                     ),
                     on = KEYS
                 )
        )

        for source in TRANSFERS:
            if source is HeadSource.GOMOFS and not waters.reaches(station):
                continue

            passes = passes.join(
                waters.gauged(source, station).select(
                    *PASS_KEYS,
                    col("gauge").alias(f"gauge_{source}")
                ),
                how = "left",
                on  = PASS_KEYS
            )

        return passes

    @classmethod
    def read(
        cls,
        config         : PipelineConfig,
        geoid          : GeoidGrid,
        passes         : DataFrame,
        plain_radius_m : Meters,
        samples        : Snapshot[Samples],
        settings       : list[PipelineConfig],
        waters         : Waters
    ) -> Self:
        """
        Reads the samples within the widest radius `settings` take of the
        one gauge `waters` holds, at each of `passes`, keeping the columns
        a selection of either level reads, and moves each onto NAVD 88 at
        its own position and instant once, through the frame change and the
        geoid the `heights` step applies, each of which adds to the height.
        GoMOFS sets its water at each sample where `passes` holds its water
        at the gauge.

        The frame change is read at a height of zero, since the scale of
        the transformation moves a height of tens of meters by less than
        a micrometer.

        Args:
            config: The settings each setting lays its values over, naming
                    the height a selection reads.
            geoid: The GEOID18 grid.
            passes: The passes to read, as `paired` reads them.
            plain_radius_m: The widest radius a setting reads with no
                            transfer.
            samples: The snapshot of the samples table.
            settings: Each setting of the grid.
            waters: The passes over the gauge and what each transfer reads
                    there.
        """
        table   = samples.record
        station = waters.stations[KEY].item()
        leading = ["time", "latitude", "longitude", "distance", "east", "north"]
        columns = {
            name
            for level in Level
            for expression in [
                *SampleSchema.selected(config, level),
                SampleSchema.streamed(level),
                table.unsmoothed.rows, table.level3.rows, table.expert.rows
            ]
            for name in expression.meta.root_names()
        } - {*KEYS, *leading}
        near = (
            table.near(
                max(chosen.radius_m for chosen in settings),
                waters.stations,
                samples.paths
            )
            .filter(
                struct(KEYS).is_in(
                    (
                        passes.select(struct(KEYS))
                              .to_series()
                              .implode()
                    )
                )
            )
            .select(
                *KEYS,
                *leading,
                *sorted(columns | {"load_tide_fes"})
            )
            .collect(engine="streaming")
        )
        moved = geoid.to_navd88(
            FrameChange().to_nad83(
                near.select("time", "latitude", "longitude", height_itrf2014=lit(0.0))
            )
        )
        near = near.with_columns(
            navd88_shift = moved["frame_shift"] - moved["geoid_height"]
        )

        if f"gauge_{HeadSource.GOMOFS}" in passes:
            near = waters.watered(near, HeadSource.GOMOFS, station).rename(
                {"water": TRANSFERS[HeadSource.GOMOFS]}
            )

        return cls(
            config         = config,
            near           = near,
            passes         = passes,
            plain_radius_m = plain_radius_m,
            samples        = table,
            settings       = settings,
            station        = station
        )

    def reduced(self, members: list[tuple[int, PipelineConfig]]) -> Iterator[DataFrame]:
        """
        Reduces each pass the default run pairs under each setting of one
        selection, from the samples `Samples.chosen` keeps of `near` within
        the selection's radius, clipping them once for each clip among
        `members` and reducing them once for each reduction under it.

        A transfer's head reduces the water it sets at each sample the clip
        keeps, through the same reduction, less the water it sets at the
        gauge. Where every kept sample holds the water, that equals taking
        each sample's own water off its height before reducing, for every
        reduction but the median, which is not linear. A pass whose kept
        samples holding the water give the reduction no value, as where none
        holds it or where they leave the gauge outside them under `LINEAR`,
        or whose gauge the transfer sets no water at, gives that transfer
        no residual.

        Args:
            members: Each setting of the selection, beside its place.

        Returns:
            The residuals of each setting, one frame apiece.
        """
        selection = members[0][1]
        taken     = (
            self.samples.chosen(
                selection,
                self.samples.gathered(
                    selection,
                    self.near.lazy().filter(col("distance") <= selection.radius_m),
                    "navd88_shift",
                    *(name for name in TRANSFERS.values() if name in self.near),
                    usable = True
                )
            )
            .join(self.passes.lazy(), on=KEYS)
            .with_columns(
                height_navd88 =
                    col("height_ellipsoid") + col("navd88_shift") + col(
                        "land_shift"
                    )
            )
            .sort(*KEYS, "time", "latitude", "longitude")
            .collect()
        )

        if taken.is_empty():
            return

        keys, stack = Gathered.stacked(
            taken,
            KEYS,
            Reference.NAVD88,
            *(TRANSFERS[source] for source in self.transfers)
        )
        leveled = self.leveled(taken)

        def clip(entry: tuple[int, PipelineConfig]) -> float:
            """
            Reads a setting's clip, zero where it clips nothing.
            """
            return entry[1].clip_deviations or 0.0

        def reduction(entry: tuple[int, PipelineConfig]) -> str:
            """
            Reads a setting's reduction.
            """
            return entry[1].reduction

        for _, clips in groupby(sorted(members, key=clip), key=clip):
            clipped = list(clips)
            stacked = stack.clipped(clipped[0][1])

            for _, reductions in groupby(sorted(clipped, key=reduction), key=reduction):
                reducing = list(reductions)
                chosen   = reducing[0][1]
                reduced  = (
                    stacked.nearest(NEAREST)
                    if chosen.reduction is Reduction.LINEAR
                    else stacked
                )
                centers = reduced.center(chosen)
                used    = {self.level(laid) for _, laid in reducing}
                levels  = {"level_navd88": leveled["level_navd88"].to_numpy()} | {
                    source:
                        leveled["gauge_navd88"].to_numpy()
                        + reduced.beside(TRANSFERS[source]).center(chosen)
                        - leveled[f"gauge_{source}"].to_numpy()
                    for source in self.transfers
                    if source in used
                }

                for setting, laid in reducing:
                    if (level := self.level(laid)) is None:
                        continue

                    yield keys.with_columns(
                        residual = centers - levels[level],
                        setting  = lit(setting, Int64)
                    ).filter(col("residual").is_not_nan())

    @classmethod
    def scored(
        cls,
        config   : PipelineConfig,
        geoid    : GeoidGrid,
        grid     : Grid,
        heights  : PassHeightFrame,
        nowcasts : frozendict[str, GomofsNowcasts],
        pairs    : DataFrame,
        samples  : Snapshot[Samples],
        series   : frozendict[str, GaugeSeries],
        stations : StationFrame
    ) -> HeldOut:
        """
        Reduces each pass at each gauge `PipelineConfig.scored_gauges` names
        under every setting of `grid`, reading and reducing the samples of
        `PASSES` passes over one gauge at a time, so only those samples sit
        in memory at once, and fitting each gauge's tide for the FES2022
        transfer once. The residuals sit beside the settings naming the
        anchors and the bootstrap that score them, the place of the setting
        `config` names, which the grid holds, and the place each gauge
        scored apart sits.

        Args:
            config: The settings each setting lays its values over.
            geoid: The GEOID18 grid.
            grid: The choices the sweep varies.
            heights: The height each pass gives at each gauge under the
                     default settings, which carries its land motion and
                     its instant.
            nowcasts: GoMOFS's water level around each scored gauge, by its
                      key in the station catalog.
            pairs: Each pass the default run pairs, beside the level it
                   pairs with.
            samples: The snapshot of the samples table.
            series: Each gauge's series, by its key in the station catalog.
            stations: Every gauge the catalog holds.

        Raises:
            ValueError: Where `config` keeps samples nearer a gauge than the
                        widest radius of `grid`, which would leave out every
                        setting reading past it, or where `config` is no
                        setting of `grid`, as where a run sets a radius the
                        grid leaves out.
        """
        gauges   = stations.filter(col(KEY).is_in(config.scored_gauges))
        settings = [chosen for _, chosen in grid.settings(config)]

        if min(config.reach_m, config.unsmoothed_reach_m) < grid.reach_m:
            raise ValueError(
                f"a sweep reads samples out to {grid.reach_m:,} m, the widest radius "
                "`grid.toml` lists, so the run keeps samples that far, as "
                f"`--unsmoothed-reach-m {grid.reach_m}` sets for `tidemark fetch swot` "
                "and `tidemark run sweep`"
            )
        if config not in settings:
            raise ValueError(
                "a sweep scores the run's own setting beside the grid's, so the run "
                "has to take one value of each choice `grid.toml` lists"
            )

        def residuals(gauge: StationFrame) -> Iterator[DataFrame]:
            """
            Reduces the passes over `gauge` `PASSES` at a time.
            """
            station = gauge[KEY].item()
            waters  = Waters(
                config   = config,
                nowcasts = nowcasts,
                passes   = heights.select(KEY, *PASS_KEYS, "time"),
                series   = series,
                stations = gauge
            )

            for passes in cls.paired(heights, pairs, station, waters).iter_slices(
                PASSES
            ):
                yield cls.read(
                    config,
                    geoid,
                    passes,
                    grid.plain_radius_m,
                    samples,
                    settings,
                    waters
                ).residuals

        return HeldOut(
            config    = config,
            default   = settings.index(config),
            residuals = concat(
                [
                    frame
                    for gauge in gauges.partition_by(KEY, maintain_order=True)
                    for frame in residuals(gauge)
                ]
            ).sort("setting", *KEYS),
            sites = frozendict(
                (
                    gauges.filter(col(KEY).is_in(config.spread_gauges))
                          .select(KEY, "name")
                          .iter_rows()
                )
            )
        )
