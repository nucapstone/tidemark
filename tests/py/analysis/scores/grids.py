"""
Pins how `Grid` lays the choices of a sweep out, covering the grid the
package ships, the combinations the settings refuse, the places each setting
records, and the settings a transfer reads.
"""

from pytest import mark

from tidemark.analysis.pipeline.config import Head, HeadSource, Level, PipelineConfig, Reduction
from tidemark.analysis.scores.grids    import Choice, Grid

pytestmark = mark.usefixtures("data")


def test_a_combination_the_settings_refuse_is_left_out():
    """
    Asserts that the grid leaves out a coast distance reaching the radius
    and the weighted reduction reading Level 3, and keeps every other
    combination, each beside the place of each value it takes.
    """
    grid = Grid(
        choices = [
            Choice(
                name   = "radius",
                reason = "",
                values = [{"radius_m": 2_000}, {"radius_m": 5_000}]
            ),
            Choice(
                name   = "coast",
                reason = "",
                values = [{}, {"min_coast_distance_m": 3_000}]
            ),
            Choice(
                name   = "reduction",
                reason = "",
                values = [
                    {"reduction": "median"},
                    {"reduction": "weighted", "levels": ["l2"]},
                    {"reduction": "weighted"}
                ]
            )
        ],
        plain_radius_m = 20_000
    )
    settings = dict(grid.settings(PipelineConfig()))

    assert sorted(settings) == [
        (0, 0, 0),
        (0, 0, 1),
        (1, 0, 0),
        (1, 0, 1),
        (1, 1, 0),
        (1, 1, 1)
    ]
    assert settings[1, 1, 1].levels == [Level.L2]
    assert settings[1, 1, 1].min_coast_distance_m == 3_000


def test_a_transfer_reads_every_scored_gauge_s_head_and_alone_reads_farther():
    """
    Asserts that a radius past `plain_radius_m` is read beside a transfer
    alone, that a transfer crosses every value of every other choice, and
    that it sets the head of every scored gauge, Seavey Island's among them,
    in place of the head the base sets, keeping the head the base sets at
    Port Clyde, which the sweep does not score.
    """
    grid = Grid(
        choices = [
            Choice(
                name   = "radius",
                reason = "",
                values = [{"radius_m": 5_000}, {"radius_m": 30_000}]
            ),
            Choice(
                name   = "coast",
                reason = "",
                values = [{}, {"min_coast_distance_m": 2_000}]
            ),
            Choice(name="transfer", reason="", values=[{}, {"transfer": "fes"}])
        ],
        plain_radius_m = 20_000
    )
    base = PipelineConfig(
        heads = PipelineConfig().heads | {
            "Hohonu_tide_Port_Clyde_ME": Head(source=HeadSource.GOMOFS)
        },
        unsmoothed_reach_m = grid.reach_m
    )
    settings = dict(grid.settings(base))

    assert sorted(settings) == [
        (0, 0, 0),
        (0, 0, 1),
        (0, 1, 0),
        (0, 1, 1),
        (1, 0, 1),
        (1, 1, 1)
    ]
    assert settings[0, 0, 0] == base
    assert (grid.transfer((0, 0, 0)), grid.transfer((1, 0, 1))) == ("none", "fes")
    assert settings[1, 0, 1].heads == base.heads | dict.fromkeys(
        base.scored_gauges,
        Head(source=HeadSource.FES)
    )


def test_the_shipped_grid_keeps_every_radius_within_its_own_reach():
    """
    Asserts that settings keeping samples as far out as the shipped grid's
    widest radius leave out none of the radii it lists, which the default
    reach of the Unsmoothed file falls short of.
    """
    grid   = Grid.shipped()
    listed = {
        value["radius_m"]
        for choice in grid.choices
        for value in choice.values
        if "radius_m" in value
    }
    kept = {
        setting.radius_m
        for _, setting in grid.settings(PipelineConfig(unsmoothed_reach_m=grid.reach_m))
    }

    assert grid.reach_m == max(listed)
    assert kept == listed
    assert PipelineConfig().unsmoothed_reach_m < grid.reach_m


def test_the_shipped_grid_reads_and_opens_on_the_default_reduction():
    """
    Asserts that the grid the package ships reads, and that its first
    setting takes the simplest value of every choice, the median among them.
    """
    places, first = next(Grid.shipped().settings(PipelineConfig()))

    assert set(places) == {0}
    assert first.reduction is Reduction.MEDIAN

