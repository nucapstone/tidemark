"""
Pins what the chart helpers guarantee, meaning that `label` sets a chart's
title and axis labels in the serif while its tick values and legend keep the
sans-serif, and that `save` writes a chart under `docs/pages/figures/` in
the format its name gives and closes it.
"""

from matplotlib.axes   import Axes
from matplotlib.pyplot import fignum_exists, figure, switch_backend
from matplotlib.text   import Text
from pathlib           import Path
from pytest            import fixture, mark, param

from tidemark.figures.charts import label, save
from tidemark.storage.cache  import Store


@fixture
def figures(data: Store) -> Path:
    """
    Returns the figures directory inside `tmp_path`, which the `data`
    fixture makes the repository, so a test saves a chart without touching
    the committed drawings.
    """
    directory = Store.repository() / "docs" / "pages" / "figures"
    directory.mkdir(parents=True)

    return directory


def test_label_leaves_the_tick_values_and_legend_in_the_sans_serif(chart: Axes):
    """
    Asserts every text on a labeled chart other than its title and axis
    labels, the tick values and the legend among them, keeps the sans-serif
    the theme sets as the default.
    """
    chart.plot([0, 1], label="Portland")
    chart.legend()
    label(chart, title="Water Level at Portland")
    unlabeled = set(chart.findobj(Text)) - {
        chart.title, chart.xaxis.label, chart.yaxis.label
    }

    assert {tuple(text.get_fontfamily()) for text in unlabeled} == {("sans-serif",)}


def test_label_sets_the_title_and_axis_labels_in_the_serif(chart: Axes):
    """
    Asserts `label` sets the texts it is given, keeps an axis label a
    plotting call already wrote, and sets all three in the serif.
    """
    chart.set_xlabel("residual_m")
    label(chart, title="How the Residuals Spread", ylabel="Passes")
    texts = [chart.title, chart.xaxis.label, chart.yaxis.label]

    assert [text.get_text() for text in texts] == [
        "How the Residuals Spread", "residual_m", "Passes"
    ]
    assert {tuple(text.get_fontfamily()) for text in texts} == {("serif",)}


@mark.parametrize(
    "name, head",
    [
        param("chart.png", b"\x89PNG", id="png"),
        param("chart.svg", b"<?xml", id="svg")
    ]
)
def test_save_writes_the_chart_under_the_figures_directory(
    chart   : Axes,
    figures : Path,
    name    : str,
    head    : bytes
):
    """
    Asserts `save` writes the chart to `name` under the figures directory,
    in the format the name's suffix gives.
    """
    save(chart.get_figure(), name)

    assert (figures / name).read_bytes().startswith(head)


@mark.usefixtures("figures")
def test_save_closes_a_figure_pyplot_holds():
    """
    Asserts a figure pyplot holds is closed once saved, so a builder drawing
    many figures holds none it has finished. The figure is drawn on the
    non-interactive Agg backend, which opens no window.
    """
    switch_backend("agg")
    held = figure()
    save(held, "chart.png")

    assert not fignum_exists(held.number)
