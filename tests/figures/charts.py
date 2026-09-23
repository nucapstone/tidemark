"""
Pins what the chart helpers guarantee, meaning that `label` sets a chart's
title in Young Serif and its tick values in the monospace while its axis
labels and legend keep Literata, and that `save` writes a chart under
`docs/pages/figures/` in the format its name gives and closes it.
"""

from matplotlib.axes   import Axes
from matplotlib.pyplot import fignum_exists, figure, switch_backend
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


def test_label_sets_every_tick_value_in_the_monospace(chart: Axes):
    """
    Asserts a labeled chart sets its tick values in the theme's monospace, a
    tick added after `label` among them, while its legend keeps Literata.
    """
    chart.plot([0, 1], label="Portland")
    chart.legend()
    label(chart, title="Water Level at Portland")
    chart.set_xticks([0, 0.25, 0.5, 0.75, 1])
    ticks = [*chart.get_xticklabels(), *chart.get_yticklabels()]

    assert {tuple(text.get_fontfamily()) for text in ticks} == {("monospace",)}
    assert {tuple(text.get_fontfamily()) for text in chart.get_legend().get_texts()} == {("serif",)}


def test_label_sets_the_title_in_young_serif_and_keeps_the_labels(chart: Axes):
    """
    Asserts `label` sets the texts it is given, keeps an axis label a
    plotting call already wrote, sets the title in Young Serif, and leaves
    the axis labels in Literata, the theme's default.
    """
    chart.set_xlabel("residual_m")
    label(chart, title="How the Residuals Spread", ylabel="Passes")
    texts = [chart.title, chart.xaxis.label, chart.yaxis.label]

    assert [text.get_text() for text in texts] == [
        "How the Residuals Spread", "residual_m", "Passes"
    ]
    assert [text.get_fontfamily() for text in texts] == [
        ["Young Serif"],
        ["serif"],
        ["serif"]
    ]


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
