"""
Holds `Sweep`, the samples near one gauge a sweep scores, read once at the
widest radius `Grid` takes, which reduces each pass under every setting of
the grid to the residuals `HeldOut` scores, for the `sweep` step `tidemark
run sweep` computes a few passes over one gauge at a time.
"""

from collections.abc import Iterator
from itertools       import groupby
from polars          import DataFrame, Float64, Int64, col, concat, lit, struct
from pydantic        import BaseModel, InstanceOf
from typing          import Self

from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.pipeline.config      import Level, PipelineConfig, Reduction
from tidemark.analysis.scores.grids         import Grid
from tidemark.analysis.scores.heldout       import HeldOut
from tidemark.sources.gauges.frames         import KEY, StationFrame
from tidemark.sources.storage.store         import Snapshot
from tidemark.sources.swot.frames           import PassHeightFrame, SampleSchema
from tidemark.sources.swot.heights          import Gathered
from tidemark.sources.swot.samples          import Samples

KEYS = [KEY, "cycle_number", "pass_number"]
"""
The columns naming one pass at one gauge.
"""

PASSES = 100
"""
The most passes over one gauge a sweep reads the samples of at once, about
four million samples within 10 km of an open-coast gauge, so a read holds
under a gigabyte and the sweep stays under the memory the `heights` step
takes.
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
    The samples within the widest radius of the gauges a sweep reads at
    once, each beside the meters moving its height onto NAVD 88, and the
    level of each gauge at each pass the default run pairs.
    """

    config: PipelineConfig
    """
    The settings each setting of the grid lays its values over.
    """

    near: InstanceOf[DataFrame]
    """
    Each sample of the samples table within the widest radius of a gauge,
    as `Samples.near` reads it, beside `navd88_shift`, the meters the frame
    change and the geoid add to its height at its position and instant.
    """

    passes: InstanceOf[DataFrame]
    """
    Each pass the default run pairs at a gauge, every pass the `pairs`
    table holds with no robust screen, its keys beside the level it pairs with,
    `level_navd88`, and the meters the land's motion adds to its height,
    `land_shift`.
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

    @property
    def residuals(self) -> DataFrame:
        """
        Reduces each pass under every setting of the grid, reading the
        samples of each selection once, meaning each setting but its clip
        and its reduction, and every pass of it in one stacked call.

        Returns:
            One row per pass at each gauge under each setting that gives it
            a height, its `setting`, the place of the setting among those
            `Grid.settings` yields, its keys, and `residual`, the height
            less the gauge's level in meters.
        """
        def selection(entry: tuple[int, PipelineConfig]) -> str:
            """
            Writes a setting's values but its clip and its reduction, the
            samples it reads, as JSON.
            """
            return entry[1].model_dump_json(exclude={"clip_deviations", "reduction"})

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

    @classmethod
    def read(
        cls,
        config   : PipelineConfig,
        geoid    : GeoidGrid,
        heights  : PassHeightFrame,
        pairs    : DataFrame,
        samples  : Snapshot[Samples],
        settings : list[PipelineConfig],
        stations : StationFrame
    ) -> Self:
        """
        Reads the samples of each pass `pairs` holds within the widest
        radius `settings` takes of each gauge of `stations` that
        `scored_anchors` and `spread_gauges` name, keeping the columns a
        selection of either level reads, and moves each onto NAVD 88 at
        its own position and instant once, through the frame change and the
        geoid the `heights` step applies, each of which adds to the height.

        The frame change is read at a height of zero, since the scale of
        the transformation moves a height of tens of meters by less than
        a micrometer.

        Args:
            config: The settings each setting lays its values over, naming
                    the gauges and the height a selection reads.
            geoid: The GEOID18 grid.
            heights: The height each pass gives at each gauge under the
                     default settings, which carries its land motion.
            pairs: Each pass the default run pairs, beside the level it
                   pairs with.
            samples: The snapshot of the samples table.
            settings: Each setting of the grid, in the order `Grid.settings`
                      yields them.
            stations: The gauges to read the samples of.
        """
        table   = samples.record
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
                stations.filter(
                    col(KEY).is_in([*config.scored_anchors, *config.spread_gauges])
                ),
                samples.paths
            )
            .filter(
                struct(KEYS).is_in(
                    (
                        pairs.select(struct(KEYS))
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

        return cls(
            config = config,
            near   = near.with_columns(
                navd88_shift = moved["frame_shift"] - moved["geoid_height"]
            ),
            passes = pairs.select(
                *KEYS,
                level_navd88 = col("level_navd88") - col("shared")
            ).join(
                heights.select(*KEYS, "land_shift"),
                on = KEYS
            ),
            samples  = table,
            settings = settings
        )

    def reduced(self, members: list[tuple[int, PipelineConfig]]) -> Iterator[DataFrame]:
        """
        Reduces each pass the default run pairs under each setting of one
        selection, from the samples `Samples.chosen` keeps of `near` within
        the selection's radius, clipping them once for each clip among
        `members`.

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

        keys, stack = Gathered.stacked(taken, KEYS)
        levels      = taken.unique(KEYS, keep="first", maintain_order=True)[
            "level_navd88"
        ].to_numpy()

        def clip(entry: tuple[int, PipelineConfig]) -> float:
            """
            Reads a setting's clip, zero where it clips nothing.
            """
            return entry[1].clip_deviations or 0.0

        for _, group in groupby(sorted(members, key=clip), key=clip):
            settings = list(group)
            clipped  = stack.clipped(settings[0][1])

            for setting, chosen in settings:
                residuals = (
                    clipped.nearest(NEAREST)
                    if chosen.reduction is Reduction.LINEAR
                    else clipped
                ).center(chosen) - levels

                yield keys.with_columns(
                    residual = residuals,
                    setting  = lit(setting, Int64)
                ).filter(col("residual").is_not_nan())

    @classmethod
    def scored(
        cls,
        config   : PipelineConfig,
        geoid    : GeoidGrid,
        grid     : Grid,
        heights  : PassHeightFrame,
        pairs    : DataFrame,
        samples  : Snapshot[Samples],
        stations : StationFrame
    ) -> HeldOut:
        """
        Reduces each pass at each gauge `scored_anchors` and `spread_gauges`
        name under every setting of `grid`, reading and reducing the samples
        of `PASSES` passes over one gauge at a time, so only those samples
        sit in memory at once. The residuals sit beside the settings naming
        the anchors and the bootstrap that score them, the place of the
        setting `config` names, which the grid holds, and the place each
        gauge scored apart sits.

        Args:
            config: The settings each setting lays its values over.
            geoid: The GEOID18 grid.
            grid: The choices the sweep varies.
            heights: The height each pass gives at each gauge under the
                     default settings, which carries its land motion.
            pairs: Each pass the default run pairs, beside the level it
                   pairs with.
            samples: The snapshot of the samples table.
            stations: Every gauge the catalog holds.

        Raises:
            ValueError: Where `config` is no setting of `grid`, as where a
                        run sets a radius the grid leaves out.
        """
        gauges = stations.filter(
            col(KEY).is_in([*config.scored_anchors, *config.spread_gauges])
        )
        settings = [chosen for _, chosen in grid.settings(config)]

        if config not in settings:
            raise ValueError(
                "a sweep scores the run's own setting beside the grid's, so the run "
                "has to take one value of each choice `grid.toml` lists"
            )

        return HeldOut(
            config    = config,
            default   = settings.index(config),
            residuals = concat(
                [
                    cls.read(
                        config,
                        geoid,
                        heights,
                        paired,
                        samples,
                        settings,
                        gauge
                    ).residuals
                    for gauge in gauges.partition_by(KEY, maintain_order=True)
                    for paired in pairs.filter(
                        col(KEY) == gauge[KEY].item()
                    ).iter_slices(
                        PASSES
                    )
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
