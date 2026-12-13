"""
Pins how `Sweep` reduces each pass under every setting of a grid, covering
the residual each setting gives against the height the `heights` step gives
under that setting, the level each transfer pairs a pass with through the
setting's own clip and reduction, a gauge whose GoMOFS cells were never
fetched, the passes the default run leaves unpaired, and the samples read a
slice of one gauge's passes at a time.
"""

from collections.abc import Callable
from common.geodesy  import converting
from common.granules import STARTED
from common.samples  import kept, sample
from datetime        import UTC, timedelta
from polars          import DataFrame, col, concat, lit
from pytest          import MonkeyPatch, approx, fixture, mark, param, raises

from tidemark.analysis.pipeline.config import Head, HeadSource, Level, PipelineConfig
from tidemark.analysis.scores          import sweeps
from tidemark.analysis.scores.grids    import Choice, Grid
from tidemark.analysis.scores.steps    import sweep
from tidemark.analysis.scores.sweeps   import KEYS, Sweep
from tidemark.analysis.tides.heads     import Waters
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.gauges.nowcasts  import GomofsNowcasts
from tidemark.sources.storage.store    import Snapshot, Store
from tidemark.sources.swot             import steps
from tidemark.sources.swot.frames      import CrossingSchema, Half
from tidemark.sources.swot.samples     import Samples

TRANSFERRED = Grid(
    choices = [
        Choice(
            name   = "transfer",
            reason = "No transfer and each transfer",
            values = [{}, {"transfer": "fes"}, {"transfer": "gomofs"}]
        )
    ],
    plain_radius_m = 20_000
)
GAUGE  = "NWLON_8413320"
GAUGED = 0.25
"""
The water each transfer sets at the gauge at every pass.
"""
HEAD = 0.1
"""
How far the level the default run pairs a pass with stands above the
gauge's own.
"""
LEVEL = 0.5
TIDE  = 0.3
"""
The FES2022 tide each sample carries.
"""
GRID = Grid(
    choices = [
        Choice(
            name   = "radius",
            reason = "Two radii, one leaving out the outer samples",
            values = [{"radius_m": 3_000}, {"radius_m": 5_000}]
        ),
        Choice(
            name   = "clip",
            reason = "No clip and a tight one",
            values = [{}, {"clip_deviations": 1.0}]
        ),
        Choice(
            name   = "reduction",
            reason = "The median, the mean, and the linear interpolation",
            values = [
                {"reduction": "median"},
                {"reduction": "mean"},
                {"reduction": "linear"}
            ]
        )
    ],
    plain_radius_m = 20_000
)


@fixture(autouse=True)
def converted(data: Store, monkeypatch: MonkeyPatch):
    """
    Writes the geoid grid and the GNSS table `converting` describes under
    the test's own data root, so each pass converts to NAVD 88 offline.
    """
    converting(monkeypatch)


@fixture(autouse=True)
def offshore(data: Store):
    """
    Writes one GoMOFS cell about 1.1 km north of each gauge the default
    settings score, past `max_cell_distance_m`, so GoMOFS reaches none of
    them.
    """
    config   = PipelineConfig()
    stations = Catalog.shipped().stations

    for station in config.nowcasted:
        nowcasts = GomofsNowcasts.over(config, station, stations)
        nowcasts.directory.mkdir(parents=True)
        stations.filter(col(KEY) == station).select(
            col("latitude") + 0.01,
            "longitude",
            column = lit(0),
            row    = lit(0)
        ).write_parquet(nowcasts.cells)


@fixture(autouse=True)
def gauged(monkeypatch: MonkeyPatch):
    """
    Sets the water each transfer sets at the gauge at `GAUGED` at every
    pass, so the sweep fits no tide.
    """
    monkeypatch.setattr(
        Waters,
        "gauged",
        lambda self, source, station: self.over(station).with_columns(
            gauge = lit(GAUGED)
        )
    )


def around(*cycles: int, surface: str = "open_ocean"):
    """
    Keeps nine Level 2 samples of each of `cycles` on three lines leaving
    the gauge 120 degrees apart, 1, 2, and 4 km out, each a centimeter
    higher than the one before and carrying an FES2022 tide of `TIDE`, the
    outer one on each line 9 cm more, so the gauge sits inside them, the
    radius of 3 km leaves the outer three out, and the median tide over the
    nine reads `TIDE` where their mean reads 3 cm more, each over `surface`.
    """
    kept(
        Level.L2,
        [
            sample(
                -27.0 + (3 * line + step) / 100,
                Level.L2,
                azimuth      = 120.0 * line,
                cycle_number = cycle,
                meters       = meters,
                seconds      = (3 * line + step) / 10,
                surface      = surface,
                tide         = TIDE + (0.0, 0.0, 0.09)[step]
            )
            for cycle in cycles
            for line in range(3)
            for step, meters in enumerate((1_000.0, 2_000.0, 4_000.0))
        ]
    )


def fanned(*cycles: int):
    """
    Keeps 51 Level 2 samples of each of `cycles` at a height of -27 m.
    Three on open ocean, 1 km west and east of the gauge and 30 m north of
    it, form a flat triangle the gauge sits inside, each carrying a tide of
    `TIDE`. Forty-seven over continental water within 800 m carry no tide,
    and one on open ocean 1.1 km south carries a tide 9 cm more than `TIDE`,
    which lies inside the triangle's circumcircle, so the triangle the gauge
    sits in holds it only where the 50 nearest samples are not taken first.
    """
    kept(
        Level.L2,
        [
            sample(
                -27.0,
                Level.L2,
                azimuth      = azimuth,
                cycle_number = cycle,
                meters       = meters,
                seconds      = index / 10,
                surface      = surface,
                tide         = tide
            )
            for cycle in cycles
            for index, (azimuth, meters, surface, tide) in enumerate(
                [
                    (269.427, 1_000.05, "open_ocean", TIDE),
                    (90.573, 1_000.05, "open_ocean", TIDE),
                    (0.0, 30.0, "open_ocean", TIDE),
                    (179.479, 1_100.05, "open_ocean", TIDE + 0.09),
                    *(
                        (360.0 * k / 47, 100.0 + 15.0 * k, "continental_water", 0.0)
                        for k in range(47)
                    )
                ]
            )
        ]
    )


def heights(config: PipelineConfig) -> DataFrame:
    """
    Reduces the samples the test kept to the heights the `heights` step
    gives under `config`, beside a crossing placing the gauge 30 km right of
    each pass's track.
    """
    return steps.heights(
        config,
        DataFrame(
            [
                {
                    "cross_track_distance" : 30_000.0,
                    "cycle_number"         : cycle,
                    "half_swath"           : Half.RIGHT,
                    "pass_number"          : 214,
                    "time"                 : None,
                    KEY: GAUGE
                }
                for cycle in (29, 30)
            ],
            schema = CrossingSchema.empty().schema
        ),
        steps.geoid(),
        steps.gnss(),
        Snapshot.of(Samples.over(config=config)),
        Catalog.shipped().stations
    )


def paired(*cycles: int) -> DataFrame:
    """
    Pairs the pass of each of `cycles` with a level of `LEVEL`, `HEAD` above
    the gauge's own.
    """
    return DataFrame(
        {
            "cycle_number" : list(cycles),
            "gauge_navd88" : [LEVEL - HEAD] * len(cycles),
            "level_navd88" : [LEVEL] * len(cycles),
            "pass_number"  : [214] * len(cycles),
            KEY            : [GAUGE] * len(cycles)
        }
    )


def scoring(config: PipelineConfig, *cycles: int) -> tuple[object, ...]:
    """
    Gathers what the `sweep` step reads under `config`, pairing the pass of
    each of `cycles` with a level of `LEVEL`, where GoMOFS holds no cells
    around any gauge.
    """
    stations = Catalog.shipped().stations

    return (
        config,
        steps.geoid(),
        [
            Snapshot.of(GomofsNowcasts.over(config, station, stations))
            for station in config.nowcasted
        ],
        heights(config),
        paired(*cycles),
        Snapshot.of(Samples.over(config=config)),
        [],
        stations
    )


@mark.filterwarnings("ignore::scipy.stats.DegenerateDataWarning")
def test_each_setting_gives_the_residual_the_heights_step_gives_under_it():
    """
    Asserts that each setting of the grid reduces the pass to the height the
    `heights` step reduces it to under that setting, on NAVD 88 at 2010.0,
    less the level the pass pairs with, to within a micrometer, the error
    the frame change read at a height of zero leaves.

    The `heights` step's bootstrap of the linear interpolation across these
    few samples gives most resamples one height, which scipy warns of, and
    the sweep draws no bootstrap.
    """
    around(29)

    residuals = swept(29).residuals
    settings  = list(GRID.settings(PipelineConfig()))

    assert residuals["setting"].to_list() == list(range(len(settings)))

    for setting, (_, config) in enumerate(settings):
        (height,) = heights(config).filter(col("cycle_number") == 29)[
            "height_navd88_2010"
        ]

        assert residuals.filter(setting=setting)["residual"].item() == approx(
            height - LEVEL,
            abs = 1e-6
        )


def swept(
    *cycles : int,
    config  : PipelineConfig = PipelineConfig(),
    grid    : Grid           = GRID
) -> Sweep:
    """
    Reads the samples the test kept into a sweep of `grid` over `config`,
    the default settings unless given, pairing the pass of each of `cycles`
    with a level of `LEVEL`, where GoMOFS does not reach the gauge.
    """
    stations = Catalog.shipped().stations
    reduced  = heights(config)
    waters   = Waters(
        config   = config,
        nowcasts = {GAUGE: GomofsNowcasts.over(config, GAUGE, stations)},
        passes   = reduced.select(KEY, "cycle_number", "pass_number", "time"),
        series   = {},
        stations = stations.filter(col(KEY) == GAUGE)
    )

    return Sweep.read(
        config,
        steps.geoid().record,
        Sweep.paired(reduced, paired(*cycles), GAUGE, waters),
        grid.plain_radius_m,
        Snapshot.of(Samples.over(config=config)),
        [chosen for _, chosen in grid.settings(config)],
        waters
    )


def test_a_pass_both_levels_read_pairs_once():
    """
    Asserts that a pass the heights and the pairs each hold once for each of
    two levels pairs once, with the gauge's level both rows give it.
    """
    around(29)
    config   = PipelineConfig()
    stations = Catalog.shipped().stations
    reduced  = heights(config)
    pairs    = paired(29)
    waters   = Waters(
        config   = config,
        nowcasts = {GAUGE: GomofsNowcasts.over(config, GAUGE, stations)},
        passes   = reduced.select(KEY, "cycle_number", "pass_number", "time"),
        series   = {},
        stations = stations.filter(col(KEY) == GAUGE)
    )
    passes = Sweep.paired(
        concat([reduced, reduced]),
        concat([pairs, pairs]),
        GAUGE,
        waters
    )

    assert passes.height == 1
    assert passes["level_navd88"].item() == pairs["level_navd88"].item()


def test_a_pass_the_default_run_leaves_unpaired_gives_no_residual():
    """
    Asserts that a pass whose samples the sweep reads but which the default
    run pairs with no level gives no residual under any setting.
    """
    around(29, 30)

    assert (
        swept(29).residuals.select(KEYS)
                 .unique()
                 .to_dicts()
    ) == [{"cycle_number": 29, "pass_number": 214, KEY: GAUGE}]


def test_a_pass_whose_samples_carry_no_fes_tide_drops_out_under_its_transfer():
    """
    Asserts that a pass whose samples all lie over continental water, where
    the product gives no FES2022 ocean tide, gives no residual under the
    tide-referenced transfer, while it pairs under no transfer and under
    GoMOFS, which does not reach the gauge.
    """
    around(29, surface="continental_water")

    assert swept(29, grid=TRANSFERRED).residuals["setting"].to_list() == [0, 2]


def test_a_radius_keeping_no_sample_gives_no_residual():
    """
    Asserts that a setting whose radius of 500 m holds none of the samples
    gives the pass no residual, while the radius of 5 km gives one.
    """
    around(29)
    grid = Grid(
        choices = [
            Choice(
                name   = "radius",
                reason = "A radius inside the nearest sample and one beyond it",
                values = [{"radius_m": 500}, {"radius_m": 5_000}]
            )
        ],
        plain_radius_m = 20_000
    )

    assert swept(29, grid=grid).residuals["setting"].to_list() == [1]


def test_a_transfer_pairs_the_pass_with_the_gauge_s_level_moved_by_its_head():
    """
    Asserts that FES2022 pairs the pass with the gauge's own level plus the
    median tide over the pass's samples less the tide at the gauge, in place
    of the default's level, and that GoMOFS, which does not reach the gauge,
    pairs it with the default's level.
    """
    around(29)
    plain, fes, gomofs = swept(29, grid=TRANSFERRED).residuals["residual"]

    assert fes - plain == approx(HEAD - TIDE + GAUGED)
    assert gomofs == plain


@mark.parametrize(
    ("clip", "reduction", "tide", "laid"),
    [
        param(None, "mean", TIDE + 0.03, around, id="mean"),
        param(
            None,
            "inverse_distance",
            TIDE + 0.09 / 21,
            around,
            id = "inverse distance"
        ),
        param(1.0, "mean", TIDE + 0.18 / 7, around, id="mean of the clipped samples"),
        param(None, "linear", TIDE, fanned, id="linear over the nearest 50")
    ]
)
def test_a_transfer_reduces_the_tide_as_the_setting_reduces_the_heights(
    clip      : float | None,
    reduction : str,
    tide      : float,
    laid      : Callable[[int], None]
):
    """
    Asserts that FES2022 moves the gauge's level by the tide over the pass's
    samples reduced the way the setting reduces their heights, less the
    tide at the gauge, rather than by the median tide, `TIDE`. The mean of
    the nine reads 3 cm more, each line's inverse squared distances of 1,
    1/4, and 1/16 weigh the outer tide by 1/21, and the clip of one standard
    deviation empties the lowest and the highest height, the second an outer
    sample, so the mean tide over the seven it keeps, two of them outer
    samples, reads two sevenths of 9 cm more. The linear reduction reads the
    tide over the 50 samples nearest the gauge it reads the heights over,
    leaving out the 51st and its higher tide.
    """
    laid(29)
    grid = Grid(
        choices = [
            Choice(
                name   = "reduction",
                reason = "One clip and one reduction",
                values = [{"clip_deviations": clip, "reduction": reduction}]
            ),
            Choice(
                name   = "transfer",
                reason = "No transfer and FES2022",
                values = [{}, {"transfer": "fes"}]
            )
        ],
        plain_radius_m = 20_000
    )
    plain, fes = swept(29, grid=grid).residuals["residual"]

    assert fes - plain == approx(HEAD - tide + GAUGED)


def test_a_transfer_the_default_reads_at_the_gauge_pairs_the_default_s_level():
    """
    Asserts that where the default settings already read the gauge's head
    from FES2022, the tide-referenced transfer and no transfer both pair
    the pass with the default's level, as no transfer over the plain default
    settings does, since the default's level already carries that head.
    """
    around(29)
    config        = PipelineConfig(heads={GAUGE: Head(source=HeadSource.FES)})
    plain, fes, _ = swept(29, config=config, grid=TRANSFERRED).residuals["residual"]

    assert fes == plain == swept(29, grid=TRANSFERRED).residuals["residual"][0]


@mark.parametrize(
    ("north", "shift"),
    [
        param(0.0, HEAD - 0.4 + GAUGED, id="cell at the gauge"),
        param(0.01, 0.0, id="cell past the farthest distance")
    ]
)
def test_gomofs_pairs_the_pass_with_the_level_moved_by_its_water_where_it_reaches(
    north : float,
    shift : float
):
    """
    Asserts that GoMOFS, holding one wet cell `north` degrees north of the
    gauge whose fields set the water there at 0.4 m around the pass, pairs
    the pass with the gauge's own level plus that water less the water
    at the gauge where the cell lies at the gauge, and with the default's
    level where it lies about 1.1 km off, past `max_cell_distance_m`, as
    `offshore` writes it.
    """
    around(29)
    stations = Catalog.shipped().stations.filter(col(KEY) == GAUGE)
    nowcasts = GomofsNowcasts.over(PipelineConfig(), GAUGE, stations)
    stations.select(
        col("latitude") + north,
        "longitude",
        column = lit(0),
        row    = lit(0)
    ).write_parquet(nowcasts.cells)

    for hour in (0, 1):
        DataFrame({"zeta": [0.4]}).write_parquet(
            nowcasts.path(
                STARTED.replace(minute=0, second=0, tzinfo=UTC) + timedelta(hours=hour)
            )
        )

    plain, _, gomofs = swept(29, grid=TRANSFERRED).residuals["residual"]

    assert gomofs - plain == approx(shift)


def test_gomofs_past_the_plain_radius_drops_a_gauge_it_does_not_reach():
    """
    Asserts that where GoMOFS does not reach the gauge, its transfer pairs
    the pass with the default's level at `plain_radius_m` and gives the pass
    no residual at a radius past it.
    """
    around(29)
    grid = Grid(
        choices = [
            Choice(
                name   = "radius",
                reason = "The widest plain radius and one past it",
                values = [{"radius_m": 20_000}, {"radius_m": 30_000}]
            ),
            Choice(
                name   = "transfer",
                reason = "No transfer and GoMOFS",
                values = [{}, {"transfer": "gomofs"}]
            )
        ],
        plain_radius_m = 20_000
    )
    residuals = swept(
        29,
        config = PipelineConfig(unsmoothed_reach_m=grid.reach_m),
        grid   = grid
    ).residuals

    assert residuals["setting"].to_list() == [0, 1]
    assert residuals["residual"][1] == residuals["residual"][0]


def test_the_sweep_step_names_a_run_whose_own_setting_the_grid_leaves_out(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the `sweep` step refuses a run whose radius of 4 km no
    value of the grid takes, naming the grid the run has to match.
    """
    around(29)
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)

    with raises(ValueError, match="grid.toml"):
        sweep(*scoring(PipelineConfig(radius_m=4_000), 29))


def test_the_sweep_step_names_the_fetch_a_gauge_without_gomofs_cells_lacks():
    """
    Asserts that a scored gauge whose GoMOFS cells were never fetched
    raises, naming the task that fetches them, rather than scoring the
    GoMOFS transfer there as no transfer.
    """
    around(29)
    stations = Catalog.shipped().stations
    GomofsNowcasts.over(PipelineConfig(), GAUGE, stations).cells.unlink()

    with raises(FileNotFoundError, match="mise run data:fetch:tides"):
        swept(29, grid=TRANSFERRED)


def test_the_sweep_step_reads_the_samples_of_one_gauge_at_a_time(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the `sweep` step reads the samples near each gauge it
    scores apart from every other gauge's, each read naming one gauge and
    holding at most `PASSES` of its passes.
    """
    around(29, 30)
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)
    monkeypatch.setattr(sweeps, "PASSES", 1)
    read   = []
    reader = Sweep.read

    def counted(*given: object) -> Sweep:
        """
        Records the gauges and the passes of each read before reading it.
        """
        *_, passes, _, _, _, waters = given
        read.append((waters.stations[KEY].to_list(), passes["cycle_number"].to_list()))

        return reader(*given)

    monkeypatch.setattr(Sweep, "read", counted)
    sliced = sweep(*scoring(PipelineConfig(), 29, 30)).residuals

    assert read == [([GAUGE], [29]), ([GAUGE], [30])]

    monkeypatch.setattr(sweeps, "PASSES", 2)

    assert sliced.equals(sweep(*scoring(PipelineConfig(), 29, 30)).residuals)


def test_the_sweep_step_refuses_a_run_keeping_samples_short_of_the_grid_s_reach(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the `sweep` step refuses a run whose Unsmoothed reach falls
    short of the widest radius the grid lists, naming the reach to set,
    rather than leaving out every setting reading past it.
    """
    around(29)
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)

    with raises(ValueError, match=f"--unsmoothed-reach-m {GRID.reach_m}"):
        sweep(*scoring(PipelineConfig(radius_m=3_000, unsmoothed_reach_m=4_000), 29))


def test_the_sweep_step_scores_every_setting_beside_the_default(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the `sweep` step reduces the pass under every setting of
    the grid it ships, as `Sweep` does, beside the place of the default
    settings among them and the place each gauge scored apart sits, as the
    station catalog names it.
    """
    around(29)
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)
    config = PipelineConfig()
    held   = sweep(*scoring(config, 29))

    assert held.default == [chosen for _, chosen in GRID.settings(config)].index(config)
    assert held.residuals.equals(swept(29).residuals)
    assert held.sites == {
        "Hohonu_tide_Bath_ME"            : "Maine Maritime Museum, Bath, Maine",
        "Hohonu_tide_Machias_radar"      : "Machias, ME",
        "Hohonu_tide_Machias_ultrasonic" : "Machias, ME"
    }
