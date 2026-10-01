"""
Pins the network map, covering the coastline it reads from the site, the
Mercator stretch it projects each latitude by, what `plot` draws and labels,
and what `draw` writes.
"""

from itertools          import combinations
from math               import degrees, log, radians, tan
from matplotlib.axes    import Axes
from matplotlib.colors  import to_hex
from matplotlib.markers import MarkerStyle
from numpy              import array
from pathlib            import Path
from polars             import int_range
from pytest             import approx, fixture, mark

from tidemark.figures.network import Coastline, NetworkMap, from_mercator, to_mercator
from tidemark.gauges.catalog  import Catalog
from tidemark.swot.schedule   import Schedule


@fixture
def network(coastline: Coastline) -> NetworkMap:
    """
    Reads the map the repository ships, over the coastline the `coastline`
    fixture writes.
    """
    return NetworkMap.shipped()


@mark.parametrize("latitude", [0.0, 43.5, 45.0])
def test_to_mercator_stretches_a_latitude_as_snyder_gives_it(latitude: float):
    """
    Asserts that the stretch equals Snyder's equation (7-2), the logarithm
    of the tangent of 45 degrees plus half the latitude, in degrees, and
    that `from_mercator` recovers the latitude it stretched.
    """
    stretched = to_mercator(array([latitude]))

    assert stretched.tolist() == approx([degrees(log(tan(radians(45 + latitude / 2))))])
    assert from_mercator(stretched).tolist() == approx([latitude])


def test_a_count_no_place_fits_sits_above_and_to_the_right(
    axes      : Axes,
    coastline : Coastline
):
    """
    Asserts that where every gauge stands on one position with a count of
    its own, the counts that find no free place still stand, each above and
    to the right of the gauge.
    """
    shipped = Schedule.shipped()
    crowded = NetworkMap(
        catalog = Catalog(
            stations = (
                Catalog.shipped()
                       .stations.with_columns(latitude=44.0, longitude=-69.0)
            )
        ),
        coastline = coastline,
        schedule  = shipped.model_copy(
            update = {
                "counts": shipped.counts.with_columns(
                    passes_per_cycle = int_range(shipped.counts.height) / 10
                )
            }
        )
    )
    crowded.plot(axes)

    assert len(axes.texts) == crowded.catalog.stations.height
    assert axes.texts[-1].xyann == (0.5, 0.2)


def test_draw_writes_the_map_under_the_figures_directory(
    figures : Path,
    network : NetworkMap
):
    """
    Asserts that `draw` writes the map as a PNG under the figures directory
    at the name its chart gives.
    """
    network.draw()

    assert (figures / "network_map.png").read_bytes().startswith(b"\x89PNG")


def test_plot_draws_every_gauge_in_the_mark_of_its_standing(
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the map stretches its latitudes, draws the land and the
    half swaths beneath one mark per gauge, a cross where an agency has
    established its vertical reference and a ring where none has, and keys
    the half swath and each operator.
    """
    network.plot(axes)
    marks = axes.collections[2:]

    assert axes.get_yscale() == "function"
    assert sum(
        len(mark.get_offsets()) for mark in marks
    ) == network.catalog.stations.height
    assert [mark.get_paths()[0].vertices.tolist() for mark in marks] == [
        traced("o"),
        traced("P"),
        traced("P")
    ]
    assert [text.get_text() for text in axes.get_legend().get_texts()] == [
        "A half swath", "Gulf of Maine Research Institute", "NOAA CO-OPS", "USGS"
    ]
    assert [mark.get_label() for mark in marks] == [
        "Gulf of Maine Research Institute", "NOAA CO-OPS", "USGS"
    ]
    assert [to_hex(mark.get_edgecolor()[0]) for mark in marks] == (
        network.chart.theme.palette.series_hexes[:3]
    )


def test_plot_labels_each_place_once_inside_the_frame_and_apart(
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the map writes one count for each position and count the
    gauges hold, which names Machias's two gauges once, each inside the axes
    and overlapping no other count.
    """
    network.plot(axes)
    frame = axes.get_window_extent()
    boxes = [text.get_window_extent() for text in axes.texts]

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
    axes    : Axes,
    network : NetworkMap
):
    """
    Asserts that the map fills each ring of the coastline, lays each half
    swath as one translucent band, and reads its ticks in degrees west and
    north.
    """
    network.plot(axes)
    land, swaths = axes.collections[:2]

    assert (len(land.get_paths()), len(swaths.get_paths())) == (
        len(network.coastline.root),
        len(network.schedule.swaths)
    )
    assert swaths.get_alpha() < 1
    assert (
        axes.xaxis.get_major_formatter()(-69.5, 0),
        axes.yaxis.get_major_formatter()(44.0, 0)
    ) == ("69.5°W", "44°N")


def test_the_coastline_reads_each_ring_the_site_draws(coastline: Coastline):
    """
    Asserts that the coastline holds each ring of the file the site draws
    its maps on, as longitude and latitude pairs in the order written.
    """
    assert [len(ring) for ring in coastline.root] == [4, 4]
    assert coastline.root[1][2] == (-67.5, 44.5)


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
