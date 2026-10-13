"""
Defines `axes`, the empty axes a chart test draws on under the shipped
theme.
"""

from collections.abc   import Iterator
from matplotlib        import rc_context
from matplotlib.axes   import Axes
from matplotlib.figure import Figure
from pytest            import fixture

from tidemark.figures.theme import Theme


@fixture
def axes() -> Iterator[Axes]:
    """
    Yields the empty axes of a chart with the shipped theme in force until
    the test ends, on a figure built directly rather than through pyplot, so
    no test reaches a plotting backend.
    """
    with rc_context(Theme().params):
        yield Figure().subplots()
