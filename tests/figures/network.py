"""
Pins the network map, covering what `plot` draws and labels on the coast the
site draws, how each count stays tied to its gauge, and what `draw` writes.
"""

from itertools          import combinations
from math               import sqrt
from matplotlib.axes    import Axes
from matplotlib.colors  import to_hex
from matplotlib.markers import MarkerStyle
from matplotlib.text    import Text
from matplotlib.transforms import Bbox
from numpy                 import array, diff, hypot
from pathlib               import Path
from pytest                import approx, fixture

from tidemark.figures.charts  import Chart
from tidemark.figures.network import NetworkMap
from tidemark.figures.schemas import Coastline
from tidemark.geodesy.sphere  import to_mercator


@fixture
def network(coastline: Coastline) -> NetworkMap:
    """
    Reads the map the repository ships, over the coastline the `coastline`
    fixture writes.
    """
    return NetworkMap.shipped()


def test_draw_writes_the_map_under_the_figures_directory(
    figures : Path,
    network : NetworkMap
):
    """
    Asserts that `draw` writes the map as a PNG under the figures directory
    at the name its chart gives, unlike the blank chart the theme draws.
    """
    network.draw()
    with Chart(name="blank.png").drawn():
        pass

    assert (figures / "network_map.png").read_bytes().startswith(b"\x89PNG")
    assert (figures / "network_map.png").read_bytes() != (
        figures / "blank.png"
    ).read_bytes()


def test_plot_draws_every_gauge_in_the_mark_of_its_standing(
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the map stretches its latitudes as the Mercator projection
    does, keeping its sides to scale, draws the land and the half swaths
    beneath one mark per gauge, a cross where an agency has established its
    vertical reference and a ring where none has, keys the half swath, each
    operator, and the shape each standing takes, and titles the map for the
    passes per cycle its counts give.
    """
    network.plot(axes)
    marks = axes.collections[2:]

    assert (axes.get_yscale(), axes.get_aspect()) == ("function", 1)
    assert axes.yaxis.get_transform().transform(array([45.0])) == approx(
        to_mercator(array([45.0]))
    )
    assert sum(
        len(mark.get_offsets()) for mark in marks
    ) == network.catalog.stations.height
    assert [mark.get_paths()[0].vertices.tolist() for mark in marks] == [
        traced("o"),
        traced("P"),
        traced("P")
    ]
    assert axes.get_title() == "How Many Passes per Cycle Cover Each Gauge"
    assert [text.get_text() for text in axes.get_legend().get_texts()] == [
        "A half swath", "Gulf of Maine Research Institute", "NOAA CO-OPS",
        "USGS", "Vertical reference established", "No vertical reference established"
    ]
    assert [
        (
            handle.get_marker(),
            to_hex(handle.get_color()),
            handle.get_markersize(),
            handle.get_markeredgewidth()
        )
        for handle in axes.get_legend().legend_handles[-2:]
    ] == [
        (
            marker,
            network.chart.theme.shown("muted"),
            sqrt(network.size),
            marks[0].get_linewidth()[0]
        )
        for marker in ("P", "o")
    ]
    assert [mark.get_label() for mark in marks] == [
        "Gulf of Maine Research Institute", "NOAA CO-OPS", "USGS"
    ]
    assert [to_hex(mark.get_edgecolor()[0]) for mark in marks] == (
        network.chart.theme.palette.series_hexes[:3]
    )


def test_plot_frames_every_mark_wholly_inside_the_axes(
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the frame the map sets around the gauges' spread holds the
    whole of every gauge's mark, so no mark is cut at an edge.
    """
    network.plot(axes)
    figure = axes.get_figure()
    figure.draw_without_rendering()
    frame = axes.get_window_extent()
    reach = sqrt(network.size) * figure.dpi / 144

    assert all(
        frame.count_contains(
            (
                Bbox.from_extents(x, y, x, y)
                    .padded(reach)
                    .corners()
            )
        ) == 4
        for x, y in axes.transData.transform(
            network.gauges.select("longitude", "latitude").to_numpy()
        )
    )


def test_plot_labels_each_place_once_inside_the_frame_and_apart(
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the map writes one count for each position and count the
    gauges hold, from west to east, which names Machias's two gauges once,
    each inside the axes once the figure is laid out and overlapping no
    other count.
    """
    network.plot(axes)
    axes.get_figure().draw_without_rendering()
    frame = axes.get_window_extent()
    # An annotation's own extent reaches its leader, so each box is the text's alone.
    boxes = [Text.get_window_extent(text) for text in axes.texts]

    assert network.counted["longitude"].is_sorted()
    assert sorted(text.get_text() for text in axes.texts) == sorted(
        f"{count:.1f}" for count in network.counted["passes_per_cycle"]
    )
    assert len(axes.texts) == network.gauges.height - 1
    assert all(frame.count_contains(box.corners()) == 4 for box in boxes)
    assert not any(
        box.contains(x, y)
        for box in boxes
        for x, y in axes.transData.transform(
            network.gauges.select("longitude", "latitude").to_numpy()
        )
    )
    assert not any(one.overlaps(other) for one, other in combinations(boxes, 2))


def test_plot_lays_the_land_and_each_half_swath_on_a_grid_of_degrees(
    axes      : Axes,
    coastline : Coastline,
    network   : NetworkMap
):
    """
    Asserts that the map fills each ring of the coastline in the grid gray,
    lays each half swath as one translucent band in the apricot every pass
    takes, and rules its ticks every whole degree west and every half degree
    north.
    """
    network.plot(axes)
    axes.get_figure().draw_without_rendering()
    land, swaths = axes.collections[:2]

    assert (len(land.get_paths()), len(swaths.get_paths())) == (
        len(coastline.root),
        len(network.schedule.swaths)
    )
    assert swaths.get_alpha() < 1
    assert (to_hex(land.get_facecolor()[0]), to_hex(swaths.get_facecolor()[0])) == (
        network.chart.theme.palette.colors["grid"],
        network.chart.theme.shown("apricot")
    )
    assert (
        axes.xaxis.get_major_formatter()(-69.5, 0),
        axes.yaxis.get_major_formatter()(44.0, 0)
    ) == ("69.5°W", "44°N")
    assert (set(diff(axes.get_xticks())), set(diff(axes.get_yticks()))) == (
        {1.0},
        {0.5}
    )


def test_plot_ties_each_count_to_its_gauge(axes: Axes, network: NetworkMap):
    """
    Asserts that each count either centers nearer its own gauge than any
    other or draws a leader back to it, and that no leader crosses the mark
    of a gauge standing clear of its own.
    """
    network.plot(axes)
    figure = axes.get_figure()
    figure.draw_without_rendering()
    reach  = sqrt(axes.collections[2].get_sizes()[0]) * figure.dpi / 144
    points = axes.transData.transform(
        network.gauges.select("longitude", "latitude").to_numpy()
    )

    for text in axes.texts:
        own    = axes.transData.transform(text.xy)
        center = (
            text.get_window_extent()
                .get_points()
                .mean(axis=0)
        )

        assert text.arrow_patch or hypot(*own - center) <= hypot(
            *(points - center).T
        ).min()
        assert not text.arrow_patch or not any(
            text.arrow_patch.get_path().intersects_bbox(
                Bbox.from_extents(*point, *point).padded(reach),
                filled = False
            )
            for point in points[hypot(*(points - own).T) > 2 * reach]
        )


def traced(marker: str) -> list[list[float]]:
    """
    Traces the path matplotlib draws a scatter's mark along for `marker`.
    """
    style = MarkerStyle(marker)

    return (
        style.get_path()
             .transformed(style.get_transform())
             .vertices.tolist()
    )
