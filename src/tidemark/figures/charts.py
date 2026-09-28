"""
Holds `Chart`, one figure a page embeds, which draws under the theme, sets
its title and tick values in the faces the theme ships for them, and writes
itself under `docs/pages/figures/`, the directory a page embeds its figures
from.
"""

from collections.abc   import Iterator
from contextlib        import AbstractContextManager, contextmanager
from matplotlib        import rc_context
from matplotlib.axes   import Axes
from matplotlib.figure import Figure
from matplotlib.pyplot import close
from pathlib           import Path
from pydantic          import BaseModel, Field
from typing            import Any

from tidemark.figures.theme import Theme
from tidemark.storage.store import Store


class Chart(BaseModel, extra="forbid", frozen=True):
    """
    One figure a page embeds, written to the file `name` under
    `docs/pages/figures/` and drawn under the theme it is given.
    """

    name  : str
    theme : Theme = Field(default_factory=Theme)

    @property
    def path(self) -> Path:
        """
        Joins `name` to the directory a page embeds its figures from.

        Returns:
            The file the chart is written to, in the format its suffix names.
        """
        return self.directory() / self.name

    @classmethod
    def directory(cls) -> Path:
        """
        Locates `docs/pages/figures/` under the repository root.

        Returns:
            The directory a page embeds its figures from.
        """
        return Store.repository() / "docs" / "pages" / "figures"

    @contextmanager
    def drawn(self, **grid: object) -> Iterator[tuple[Figure, Any]]:
        """
        Yields a figure beside its axes with the theme in force, and saves
        the figure once the block ends, which an error inside the block
        stops, so no half-drawn chart is written.

        Args:
            grid: What `Figure.subplots` lays the axes out by, such as
                  `nrows` and `ncols`, where none gives one chart.
        """
        with self.themed():
            figure = Figure()
            yield figure, figure.subplots(**grid)
            self.save(figure)

    def label(self, axes: Axes, **labels: str):
        """
        Sets whichever of the chart's `title`, `xlabel`, and `ylabel`
        `labels` names, then sets the title in the theme's title face and
        the tick values in its numeral face, which reaches a tick matplotlib
        adds later as well. The axis labels and the legend keep the text
        face the theme sets as the default.

        Args:
            axes   : The axes to label.
            labels : Any of `title`, `xlabel`, and `ylabel`, each the text
                     it takes, where a name left out keeps the text it has.
        """
        axes.set(**labels)
        axes.title.set_fontfamily(self.theme.faces.title.family)
        axes.tick_params(labelfontfamily=self.theme.faces.numerals.family)

    def save(self, figure: Figure):
        """
        Writes `figure` to `path`, then closes it, so a builder drawing many
        figures holds none it has finished.
        """
        figure.savefig(self.path)
        close(figure)

    def themed(self) -> AbstractContextManager[None]:
        """
        Holds the theme in force for a figure seaborn builds itself, such as
        a `FacetGrid`, whose `figure` is passed to `save` before the block
        ends.

        Returns:
            A context that puts the theme in force until it closes.
        """
        return rc_context(self.theme.params)
