"""
Pins the `docs:draw` task, which no `🌊 CI` row runs, covering that it draws
the steps to the path the site embeds.
"""

from collections.abc import Callable
from types           import ModuleType

from tidemark.storage.cache import Store


def test_the_pipeline_task_draws_the_figure_the_site_embeds(
    data      : Store,
    load_task : Callable[[str], ModuleType]
):
    """
    Asserts that running the task writes `docs/pages/figures/pipeline.png`
    under the repository root and returns that path, so a task that stops
    drawing fails here rather than leaving the committed figure behind the
    steps it is meant to show.
    """
    drawn = load_task(".mise/tasks/docs/draw.py").main()

    assert drawn == Store.repository() / "docs" / "pages" / "figures" / "pipeline.png"
    assert drawn.read_bytes().startswith(b"\x89PNG")
