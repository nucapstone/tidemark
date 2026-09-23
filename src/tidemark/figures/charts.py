"""
Holds the steps a figure builder finishes a chart with, setting its title
and its tick values in the faces the theme ships for them and writing it
under `docs/pages/figures/`, the directory a page embeds its figures from.
"""

from matplotlib.axes   import Axes
from matplotlib.figure import Figure
from matplotlib.pyplot import close

from tidemark.storage.cache import Store


def label(axes: Axes, **labels: str):
    """
    Sets whichever of the chart's `title`, `xlabel`, and `ylabel` `labels`
    names, then sets the title in Young Serif and the tick values in
    JetBrains Mono, the theme's monospace, which reaches a tick matplotlib
    adds later as well. The axis labels and the legend keep Literata, the
    theme's default.

    Args:
        axes   : The chart to label.
        labels : Any of `title`, `xlabel`, and `ylabel`, each the text it
                 takes, where a name left out keeps the text it has.
    """
    axes.set(**labels)
    axes.title.set_fontfamily("Young Serif")
    axes.tick_params(labelfontfamily="monospace")


def save(figure: Figure, name: str):
    """
    Writes `figure` to the file `name` under `docs/pages/figures/`, in
    the format its suffix names, then closes it, so a builder drawing many
    figures holds none it has finished.
    """
    figure.savefig(Store.repository() / "docs" / "pages" / "figures" / name)
    close(figure)
