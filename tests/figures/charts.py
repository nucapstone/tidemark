"""
Pins what a `Chart` guarantees, meaning that it draws a figure under the
theme and writes it once the drawing ends without an error, that `label`
sets the title and the tick values in their faces while the axis labels
and the legend keep the text face, and that `save` writes the chart under
`docs/pages/figures/` in the format its name gives and closes it.
"""

from matplotlib        import rcParams
from matplotlib.axes   import Axes
from matplotlib.pyplot import fignum_exists, figure, switch_backend
from pathlib           import Path
from pytest            import fixture, mark, param, raises

from tidemark.figures.charts import Chart
from tidemark.storage.store  import Store


@fixture
def figures(data: Store) -> Path:
    """
    Makes the figures directory inside `tmp_path`, which the `data` fixture
    makes the repository, so a test saves a chart without touching the
    committed drawings.

    Returns:
        That directory.
    """
    directory = Chart.directory()
    directory.mkdir(parents=True)

    return directory


def test_drawn_draws_under_the_theme_and_saves_once_the_block_ends(figures: Path):
    """
    Asserts a chart drawn inside `drawn` takes the theme's trace, is not
    yet written while the block runs, and is written to its name under the
    figures directory once the block ends.
    """
    chart = Chart(name="chart.png")
    with chart.drawn() as (_, axes):
        (line,) = axes.plot([0, 1])
        written = chart.path.exists()

    assert (line.get_linewidth(), written) == (2.5, False)
    assert (figures / "chart.png").read_bytes().startswith(b"\x89PNG")


@mark.usefixtures("figures")
def test_drawn_lays_out_the_grid_it_is_given():
    """
    Asserts `drawn` hands the grid it is given to `Figure.subplots`, so a
    two by two chart yields its four axes.
    """
    with Chart(name="grid.png").drawn(ncols=2, nrows=2) as (_, axes):
        shape = axes.shape

    assert shape == (2, 2)


def test_drawn_writes_nothing_when_the_drawing_fails(figures: Path):
    """
    Asserts an error inside the block leaves no file behind, so a chart
    drawn halfway is never written.
    """
    with raises(ValueError), Chart(name="chart.png").drawn():
        raise ValueError("the drawing failed")

    assert not (figures / "chart.png").exists()


def test_label_sets_every_tick_value_in_the_numeral_face(axes: Axes):
    """
    Asserts a labeled chart sets its tick values in JetBrains Mono, a tick
    added after `label` among them, while its legend keeps Literata.
    """
    axes.plot([0, 1], label="Portland")
    axes.legend()
    Chart(name="chart.png").label(axes, title="Water Level at Portland")
    axes.set_xticks([0, 0.25, 0.5, 0.75, 1])
    ticks = [*axes.get_xticklabels(), *axes.get_yticklabels()]

    assert {tuple(text.get_fontfamily()) for text in ticks} == {("JetBrains Mono",)}
    assert {tuple(
        text.get_fontfamily()
    ) for text in axes.get_legend().get_texts()} == {("Literata",)}


def test_label_sets_the_title_in_young_serif_and_keeps_the_labels(axes: Axes):
    """
    Asserts `label` sets the texts it is given, keeps an axis label a
    plotting call already wrote, sets the title in Young Serif, and leaves
    the axis labels in Literata, the theme's text face.
    """
    axes.set_xlabel("residual_m")
    Chart(name="chart.png").label(
        axes,
        title  = "How the Residuals Spread",
        ylabel = "Passes"
    )
    texts = [axes.title, axes.xaxis.label, axes.yaxis.label]

    assert [text.get_text() for text in texts] == [
        "How the Residuals Spread", "residual_m", "Passes"
    ]
    assert [text.get_fontfamily() for text in texts] == [
        ["Young Serif"],
        ["Literata"],
        ["Literata"]
    ]


@mark.parametrize(
    "name, head",
    [
        param("chart.png", b"\x89PNG", id="png"),
        param("chart.svg", b"<?xml", id="svg")
    ]
)
def test_save_writes_the_chart_under_the_figures_directory(
    axes    : Axes,
    figures : Path,
    name    : str,
    head    : bytes
):
    """
    Asserts `save` writes the chart to `name` under the figures directory,
    in the format the name's suffix gives.
    """
    Chart(name=name).save(axes.get_figure())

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
    Chart(name="chart.png").save(held)

    assert not fignum_exists(held.number)


def test_themed_holds_the_theme_only_inside_its_block():
    """
    Asserts `themed` puts the theme's trace in force for the block and
    restores whatever stood before it once the block ends.
    """
    before = rcParams["lines.linewidth"]
    with Chart(name="grid.png").themed():
        assert rcParams["lines.linewidth"] == 2.5 != before

    assert rcParams["lines.linewidth"] == before
