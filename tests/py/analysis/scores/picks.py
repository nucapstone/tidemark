"""
Pins how `Pick` picks the setting a sweep keeps as the default, covering
the margin the best network score sets, the cheapest setting within it,
the no-harm rule that passes over a setting moving one anchor's datum or
widening a spread gauge's spread, and the choices whose every value stays
within the margin.
"""

from common.scores import SITES
from polars        import DataFrame, col, when
from pytest        import approx, fixture, mark, raises

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.scores.grids    import Choice, Grid
from tidemark.analysis.scores.heldout  import HeldOut
from tidemark.analysis.scores.picks    import Pick
from tidemark.sources.gauges.frames    import KEY

pytestmark = mark.usefixtures("data")
GRID       = Grid(
    choices = [
        Choice(
            name   = "radius",
            reason = "Two radii",
            values = [{"radius_m": 3_000}, {"radius_m": 5_000}]
        ),
        Choice(
            name   = "clip",
            reason = "No clip and a loose one",
            values = [{}, {"clip_deviations": 2.0}]
        )
    ],
    plain_radius_m = 20_000,
    transferred    = []
)
# Each anchor's noise in units of a setting's amplitude, two passes on each
# of four tracks, whose median is zero and whose spread differs by track.
# The amplitude in meters of each setting, by the places of its values,
# the default (radius 5 km, no clip) taking 5 cm.
AMPLITUDES = {
    (0, 0) : 0.050,
    (0, 1) : 0.049,
    (1, 0) : 0.050,
    (1, 1) : 0.048
}
NOISE = [1.0, -1.0, 2.0, -2.0, 0.5, -0.5, 1.5, -1.5]


def held(
    shifts     : dict[tuple[int, ...], float] | None = None,
    *,
    amplitudes : dict[tuple[int, ...], float] = AMPLITUDES,
    grid       : Grid = GRID
) -> HeldOut:
    """
    Scores every anchor at a level of 20 cm plus `NOISE` scaled by each
    setting's amplitude, moving the residuals of the first anchor under the
    setting of each places `shifts` names up by its meters.
    """
    config   = PipelineConfig()
    settings = list(grid.settings(config))
    moved    = shifts or {}
    rows     = [
        {
            "cycle_number" : cycle,
            "pass_number"  : 10 + cycle // 2,
            "residual"     : 0.2 + noise * amplitudes[places] + (
                                 moved.get(places, 0.0)
                                 if station == config.scored_anchors[0]
                                 else 0.0
                             ),
            "setting"      : setting,
            KEY            : station
        }
        for setting, (places, _) in enumerate(settings)
        for station in config.scored_anchors
        for cycle, noise in enumerate(NOISE)
    ]

    return HeldOut(
        config    = config,
        default   = [chosen for _, chosen in settings].index(config),
        residuals = DataFrame(rows),
        sites     = SITES
    )


def placed(pick: Pick, setting: int) -> tuple[int, ...]:
    """
    Reads the places of the values `setting` takes, in the grid's order.
    """
    return (
        pick.places.filter(setting=setting)
            .drop("setting")
            .row(0)
    )


@fixture
def pick() -> Pick:
    """
    Picks among the four settings with no anchor moved.
    """
    return Pick(grid=GRID, held=held())


def placed_at(pick: Pick, places: tuple[int, ...]) -> int:
    """
    Reads the setting taking `places`, in the grid's order.
    """
    return pick.places.filter(
        **dict(zip((choice.name for choice in pick.grid.choices), places, strict=True))
    )["setting"].item()


@mark.parametrize("shift", [0.01, 0.03])
def test_a_setting_moving_an_anchor_s_datum_beyond_its_error_is_passed_over(
    shift: float
):
    """
    Asserts that the cheapest setting, still within the margin once it
    moves one anchor's residuals up by `shift`, is passed over for the next
    cheapest, since that anchor's datum then sits further from zero than
    the default's by more than the datum's standard error, which a shift
    of 1 cm passes though it sits under the standard error of the anchor's
    root-mean-square departure.
    """
    pick   = Pick(grid=GRID, held=held({(0, 0): shift}))
    cheap  = pick.places.filter(clip=0, radius=0)["setting"].item()
    anchor = pick.held.config.scored_anchors[0]
    datum  = pick.gaps.filter(
        col("setting") == cheap,
        col(KEY) == anchor,
        col("variable") == "datum"
    )["gap"].item()

    assert pick.held.network.filter(setting=cheap)["rms"].item() <= pick.margin
    assert datum == approx(shift)
    assert pick.held.error(cheap, anchor, datum=True) < datum
    assert (datum < pick.held.error(cheap, anchor)) == (shift == 0.01)
    assert not pick.harmless(cheap)
    assert placed(pick, pick.chosen) == (0, 1)


def test_a_choice_with_a_value_outside_the_margin_is_not_fixed():
    """
    Asserts that the clip, whose loose value scores far outside the margin
    at the picked radius, is not fixed, whereas the radius, both of whose
    values score within it with no clip, is.
    """
    pick = Pick(grid=GRID, held=held(amplitudes=AMPLITUDES | {(0, 1): 0.080}))

    assert placed(pick, pick.chosen) == (0, 0)
    assert pick.fixed == ["radius"]


def test_a_combination_the_settings_refuse_leaves_a_choice_fixed():
    """
    Asserts that a coast distance of 4 km, which the settings refuse beside
    the radius of 3 km, leaves the coast distance fixed at the picked radius
    of 3 km, since every value the grid yields there sits within the margin.
    """
    grid = Grid(
        choices = [
            GRID.choices[0],
            Choice(
                name   = "coast",
                reason = "No coast distance and one past the smaller radius",
                values = [{}, {"min_coast_distance_m": 4_000}]
            )
        ],
        plain_radius_m = 20_000,
        transferred    = []
    )
    pick = Pick(grid=grid, held=held(grid=grid))

    assert pick.places.height == 3
    assert placed(pick, pick.chosen) == (0, 0)
    assert pick.fixed == ["radius", "coast"]


def test_a_datum_is_read_by_its_size_on_either_side_of_zero():
    """
    Asserts that a setting moving the first anchor's datum from the
    default's 1 cm below zero to 3 cm below it sits 2 cm worse, though its
    datum is the lower of the two, and is passed over.
    """
    pick  = Pick(grid=GRID, held=held({(0, 0): -0.03, (1, 0): -0.01}))
    cheap = pick.places.filter(clip=0, radius=0)["setting"].item()
    gap   = pick.gaps.filter(
        col("setting") == cheap,
        col(KEY) == pick.held.config.scored_anchors[0],
        col("variable") == "datum"
    )["gap"].item()

    assert gap == approx(0.02)
    assert not pick.harmless(cheap)


def test_a_pick_with_no_harmless_setting_within_the_margin_is_refused():
    """
    Asserts that the pick is refused where the default's doubled scatter
    sets it outside the margin and every setting within the margin moves the
    first anchor's datum by 3 cm.
    """
    base = held()
    pick = Pick(
        grid = GRID,
        held = HeldOut(
            config    = base.config,
            default   = base.default,
            residuals = base.residuals.with_columns(
                residual = (
                    when(setting=base.default)
                    .then(0.2 + 2 * (col("residual") - 0.2))
                    .when(col(KEY) == base.config.scored_anchors[0])
                    .then(col("residual") + 0.03)
                    .otherwise("residual")
                )
            ),
            sites = SITES
        )
    )

    assert pick.held.network.filter(setting=base.default)["rms"].item() > pick.margin

    with raises(ValueError, match="no setting within one standard error"):
        pick.chosen


def test_a_setting_widening_a_spread_gauge_s_spread_is_passed_over():
    """
    Asserts that the cheapest setting, doubling Bath's spread over the
    default's, is passed over, since the spread then sits above the
    default's by more than its own standard error.
    """
    base = held()
    pick = Pick(
        grid = GRID,
        held = HeldOut(
            config    = base.config,
            default   = base.default,
            residuals = base.residuals.vstack(
                DataFrame(
                    [
                        {
                            "cycle_number" : cycle,
                            "pass_number"  : 10 + cycle // 2,
                            "residual"     : 1.0 + noise * (
                                0.10 if places == (0, 0) else 0.05
                            ),
                            "setting"      : setting,
                            KEY            : "Hohonu_tide_Bath_ME"
                        }
                        for setting, places in enumerate(AMPLITUDES)
                        for cycle, noise in enumerate(NOISE)
                    ]
                )
            ),
            sites = SITES
        )
    )
    cheap     = pick.places.filter(clip=0, radius=0)["setting"].item()
    (spread,) = pick.gaps.filter(
        col("setting") == cheap,
        col("variable") == "spread"
    ).select("gap", "error").rows()

    assert spread[0] > spread[1]
    assert not pick.harmless(cheap)
    assert placed(pick, pick.chosen) == (0, 1)


@mark.parametrize(("narrow", "radius"), [(0.050, 3_000), (0.200, 5_000)])
def test_a_spread_gauge_takes_the_smallest_radius_within_a_standard_error(
    narrow : float,
    radius : int
):
    """
    Asserts that Bath takes the radius of 3 km where its spread there sits
    within one standard error of the least, and 5 km where it sits far
    outside it, its spread at 5 km taking an amplitude of 4.9 cm.
    """
    base = held()
    bath = DataFrame(
        [
            {
                "cycle_number" : cycle,
                "pass_number"  : 10 + cycle // 2,
                "residual"     : 1.0 + noise * (narrow if places[0] == 0 else 0.049),
                "setting"      : setting,
                KEY            : "Hohonu_tide_Bath_ME"
            }
            for setting, places in enumerate(AMPLITUDES)
            for cycle, noise in enumerate(NOISE)
        ]
    )
    row = Pick(
        grid = GRID,
        held = HeldOut(
            config    = base.config,
            default   = base.default,
            residuals = base.residuals.vstack(bath),
            sites     = SITES
        )
    ).radii.row(0, named=True)

    assert row[KEY] == "Hohonu_tide_Bath_ME"
    assert row["radius_m"] == radius
    assert row["spread"] <= row["margin"]


def test_the_best_setting_under_each_transfer_at_each_radius_is_kept():
    """
    Asserts that the transfers table keeps, under each transfer at each
    radius the grid reads beside it, the setting of least network score,
    naming the transfer as the grid's value does and `none` where it names
    none, keeping the lesser of the two settings reading 30 km, beside the
    transfer alone.
    """
    grid = Grid(
        choices = [
            GRID.choices[0],
            Choice(
                name   = "radius out",
                reason = "A radius past the plain one",
                values = [{}, {"radius_m": 30_000}]
            ),
            Choice(name="transfer", reason="", values=[{}, {"transfer": "fes"}])
        ],
        plain_radius_m = 20_000,
        transferred    = ["radius", "radius out", "transfer"]
    )
    amplitudes = {
        (0, 0, 0) : 0.050,
        (0, 0, 1) : 0.060,
        (0, 1, 1) : 0.045,
        (1, 0, 0) : 0.050,
        (1, 0, 1) : 0.040,
        (1, 1, 1) : 0.047
    }
    pick = Pick(grid=grid, held=held(amplitudes=amplitudes, grid=grid))

    assert pick.transfers.select("transfer", "radius_m", "setting").rows() == [
        ("fes", 3_000, placed_at(pick, (0, 0, 1))),
        ("fes", 5_000, placed_at(pick, (1, 0, 1))),
        ("fes", 30_000, placed_at(pick, (0, 1, 1))),
        ("none", 3_000, placed_at(pick, (0, 0, 0))),
        ("none", 5_000, placed_at(pick, (1, 0, 0)))
    ]


def test_the_default_is_always_harmless(pick: Pick):
    """
    Asserts that the default leaves every gap at zero, so the no-harm rule
    passes it without drawing a resample.
    """
    gaps = pick.gaps.filter(setting=pick.held.default)

    assert gaps["gap"].to_list() == [0.0] * gaps.height
    assert pick.harmless(pick.held.default)


def test_the_frame_sets_out_the_pick_one_choice_to_a_row(pick: Pick):
    """
    Asserts that the frame names each choice in the grid's order beside the
    value the pick takes, as JSON, and the scores it rests on.
    """
    frame = pick.frame

    assert frame.select("choice", "place", "value").rows() == [
        ("radius", 0, '{"radius_m": 3000}'),
        ("clip", 0, "{}")
    ]
    assert frame["setting"].unique().to_list() == [pick.chosen]
    assert frame["best_rms"].unique().item() <= frame["rms"].unique().item()


def test_the_margin_is_the_best_score_plus_its_standard_error(pick: Pick):
    """
    Asserts that the best setting is the one of least amplitude, and that
    the margin adds its track-clustered standard error to its score.
    """
    best = pick.held.best

    assert placed(pick, best) == (1, 1)
    assert pick.margin == approx(
        pick.held.network.filter(setting=best)["rms"].item() + pick.held.error(best)
    )
    assert pick.margin > pick.held.network.filter(setting=best)["rms"].item()


def test_the_pick_is_the_cheapest_setting_within_the_margin(pick: Pick):
    """
    Asserts that the pick takes the simplest value of every choice where
    every setting sits within the margin, and that every choice is then
    fixed.
    """
    assert pick.held.network["rms"].max() <= pick.margin
    assert placed(pick, pick.chosen) == (0, 0)
    assert pick.fixed == ["radius", "clip"]

