"""
Pins how `Grid` lays the choices of a sweep out, covering the grid the
package ships, the combinations the settings refuse, and the places each
setting records.
"""

from pytest import mark

from tidemark.analysis.pipeline.config import Level, PipelineConfig, Reduction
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
        ]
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


def test_the_shipped_grid_keeps_every_radius_beneath_the_default_reaches():
    """
    Asserts that the default settings leave out none of the search radii the
    grid the package ships lists.
    """
    kept = {setting.radius_m for _, setting in Grid.shipped().settings(
        PipelineConfig()
    )}
    listed = {
        value["radius_m"]
        for choice in Grid.shipped().choices
        for value in choice.values
        if "radius_m" in value
    }

    assert kept == listed


def test_the_shipped_grid_reads_and_opens_on_the_default_reduction():
    """
    Asserts that the grid the package ships reads, and that its first
    setting takes the simplest value of every choice, the median among them.
    """
    places, first = next(Grid.shipped().settings(PipelineConfig()))

    assert set(places) == {0}
    assert first.reduction is Reduction.MEDIAN
