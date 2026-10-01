"""
Pins `Placement`, covering the boxes it keeps labels clear of, the place a
label takes when it is free, the place a label passes over for one nearer
its own point, the leader a label set nearer another point draws, and the
place a label every place denies still stands at.
"""

from math            import sqrt
from matplotlib.axes import Axes
from pytest          import approx, fixture

from tidemark.figures.placement import Placement
from tidemark.figures.theme     import Theme


@fixture
def scene(axes: Axes) -> Axes:
    """
    Marks two points a short way apart on axes ten units wide and tall,
    keyed in the lower right corner, so a label beside the western point
    reads nearer the eastern one when set to its right.

    Returns:
        Those axes.
    """
    axes.scatter([0, 0.35], [0, 0], label="Gauges")
    axes.set(xlim=(-5, 5), ylim=(-5, 5))
    axes.legend(loc="lower right")

    return axes


@fixture
def placement(scene: Axes) -> Placement:
    """
    Lays out the labels for the two points `scene` marks, with the leader
    the shipped theme draws.
    """
    return Placement.around(scene, Theme().leader, scene.collections)


def test_a_label_every_place_denies_stands_at_the_first_place(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that once labels fill every place around a point, the next one
    still stands, above and to the right of it, beside every label written
    before it.
    """
    labels = [placement.place((0.35, 0), f"{count:.1f}") for count in range(20)]

    assert labels[-1].xyann == (0.5, 0.2)
    assert len(scene.texts) == len(labels)


def test_a_label_passes_over_a_place_nearer_another_point(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that a label beside the western point leaves the free place to
    its right, whose center lies nearer the eastern point, for the place to
    its left.
    """
    assert placement.place((0, 0), "2.9").xyann == (-0.5, 0.2)


def test_a_label_takes_its_box_grown_a_point_on_every_side(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that the box a label takes shares the label's center and grows
    dpi / 72 pixels, a point, on each side, so the next label stands two
    points from it.
    """
    label = placement.place((0.35, 0), "2.9").get_window_extent()
    grown = placement.taken[-1]

    assert grown.get_points().mean(axis=0) == approx(label.get_points().mean(axis=0))
    assert (grown.width - label.width, grown.height - label.height) == approx(
        (2 * scene.get_figure().dpi / 72,) * 2
    )


def test_a_label_takes_the_first_place_when_it_is_free(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that a label beside a point nothing crowds stands above and to
    the right of it, the first place it tries.
    """
    assert placement.place((0.35, 0), "2.9").xyann == (0.5, 0.2)


def test_a_label_with_no_place_nearer_its_point_draws_a_leader(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that once the places to the left of the western point are taken,
    the next label beside it stands to its right, nearer the eastern point,
    with a leader back to its own where the two before it drew none.
    """
    labels = [placement.place((0, 0), "2.9") for _ in range(3)]

    assert [(label.xyann, label.arrowprops) for label in labels] == [
        ((-0.5, 0.2), None),
        ((-0.5, -0.2), None),
        ((1.5, approx(0.6)), Theme().leader)
    ]


def test_around_keeps_labels_clear_of_the_key_and_each_mark(
    placement : Placement,
    scene     : Axes
):
    """
    Asserts that `around` takes the box of the key first and then a box as
    wide as each mark, sqrt(s) points for a mark `s` square points in size.
    """
    width = sqrt(scene.collections[0].get_sizes()[0]) * scene.get_figure().dpi / 72

    assert placement.taken[0].bounds == scene.get_legend().get_window_extent().bounds
    assert [box.width for box in placement.taken[1:]] == approx([width, width])
