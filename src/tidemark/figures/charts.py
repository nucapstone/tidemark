"""
Holds the steps a figure builder finishes a chart with, setting its
title and axis labels in the serif the theme names and writing it under
`docs/pages/figures/`, the directory a page embeds its figures from.
"""

from matplotlib.artist import setp
from matplotlib.axes   import Axes
from matplotlib.figure import Figure
from matplotlib.pyplot import close

from tidemark.storage.cache import Store


def label(axes: Axes, **labels: str):
    """
    Sets whichever of the chart's `title`, `xlabel`, and `ylabel` `labels`
    names, then sets all three in the serif, so a label a plotting call
    wrote from a column name takes the serif too. The tick values and the
    legend keep the sans-serif the theme sets as the default.

    Args:
        axes   : The chart to label.
        labels : Any of `title`, `xlabel`, and `ylabel`, each the text it
                 takes, where a name left out keeps the text it has.
    """
    axes.set(**labels)
    setp([axes.title, axes.xaxis.label, axes.yaxis.label], fontfamily="serif")


def save(figure: Figure, name: str):
    """
    Writes `figure` to the file `name` under `docs/pages/figures/`, in
    the format its suffix names, then closes it, so a builder drawing many
    figures holds none it has finished.
    """
    figure.savefig(Store.repository() / "docs" / "pages" / "figures" / name)
    close(figure)
