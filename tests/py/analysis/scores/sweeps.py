"""
Pins how `Sweep` reduces each pass under every setting of a grid, covering
the residual each setting gives against the height the `heights` step gives
under that setting, the passes the default run leaves unpaired, and the
samples read one gauge at a time.
"""

from collections.abc import Iterable
from common.geodesy  import converting
from common.samples  import kept, sample
from pathlib         import Path
from polars          import DataFrame, LazyFrame, col
from pytest          import MonkeyPatch, approx, fixture, mark

from tidemark.analysis.pipeline.config import Level, PipelineConfig
from tidemark.analysis.scores.grids    import Choice, Grid
from tidemark.analysis.scores.steps    import sweep
from tidemark.analysis.scores.sweeps   import KEYS, Sweep
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY, StationFrame
from tidemark.sources.storage.store    import Snapshot, Store
from tidemark.sources.swot             import steps
from tidemark.sources.swot.frames      import CrossingSchema, Half
from tidemark.sources.swot.samples     import Samples

GAUGE = "NWLON_8413320"
LEVEL = 0.5
GRID  = Grid(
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
    ]
)


@fixture(autouse=True)
def converted(data: Store, monkeypatch: MonkeyPatch):
    """
    Writes the geoid grid and the GNSS table `converting` describes under
    the test's own data root, so each pass converts to NAVD 88 offline.
    """
    converting(monkeypatch)


def around(*cycles: int):
    """
    Keeps nine Level 2 samples of each of `cycles` on three lines leaving
    the gauge 120 degrees apart, 1, 2, and 4 km out, each a centimeter
    higher than the one before, so the gauge sits inside them and the radius
    of 3 km leaves the outer three out.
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
                seconds      = (3 * line + step) / 10
            )
            for cycle in cycles
            for line in range(3)
            for step, meters in enumerate((1_000.0, 2_000.0, 4_000.0))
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
    Pairs the pass of each of `cycles` with a level of `LEVEL`.
    """
    return DataFrame(
        {
            "cycle_number" : list(cycles),
            "level_navd88" : [LEVEL] * len(cycles),
            "pass_number"  : [214] * len(cycles),
            KEY            : [GAUGE] * len(cycles)
        }
    )


def swept(*cycles: int, grid: Grid = GRID) -> Sweep:
    """
    Reads the samples the test kept into a sweep of `grid` over the default
    settings, pairing the pass of each of `cycles` with a level of `LEVEL`.
    """
    config = PipelineConfig()

    return Sweep.read(
        config,
        steps.geoid().record,
        grid,
        heights(config),
        paired(*cycles),
        Snapshot.of(Samples.over(config=config)),
        Catalog.shipped().stations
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
        ]
    )

    assert swept(29, grid=grid).residuals["setting"].to_list() == [1]


def test_the_sweep_step_reads_the_samples_of_one_gauge_at_a_time(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that the `sweep` step reads the samples near each gauge it
    scores apart from every other gauge's, each read naming one gauge.
    """
    around(29)
    monkeypatch.setattr(Grid, "shipped", lambda: GRID)
    config = PipelineConfig()
    inputs = (
        config,
        steps.geoid(),
        heights(config),
        paired(29),
        Snapshot.of(Samples.over(config=config)),
        Catalog.shipped().stations
    )
    read = []
    near = Samples.near

    def counted(
        meters   : int,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Records the gauges of each read before reading it.
        """
        read.append(stations[KEY].to_list())

        return near(meters, stations, tables)

    monkeypatch.setattr(Samples, "near", staticmethod(counted))
    sweep(*inputs)

    assert sorted(read) == sorted(
        [[gauge] for gauge in [*config.scored_anchors, *config.spread_gauges]]
    )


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
    held   = sweep(
        config,
        steps.geoid(),
        heights(config),
        paired(29),
        Snapshot.of(Samples.over(config=config)),
        Catalog.shipped().stations
    )

    assert held.default == [chosen for _, chosen in GRID.settings(config)].index(config)
    assert held.residuals.equals(swept(29).residuals)
    assert held.sites == {
        "Hohonu_tide_Bath_ME"            : "Maine Maritime Museum, Bath, Maine",
        "Hohonu_tide_Machias_radar"      : "Machias, ME",
        "Hohonu_tide_Machias_ultrasonic" : "Machias, ME"
    }
