"""
Pins the `figures:pipeline` task, which no `🌊 CI` row runs, covering that
it draws the steps to the path the site embeds.
"""

from collections.abc import Callable
from types           import ModuleType

from tidemark.storage.cache import Store


def test_the_pipeline_task_draws_the_figure_the_site_embeds(
    data      : Store,
    load_task : Callable[[str], ModuleType]
):
    """
    Asserts that running the task writes `docs/figures/pipeline.png` under
    the repository root, so a task that stops drawing fails here rather than
    leaving the committed figure behind the steps it is meant to show.
    """
    load_task(".mise/tasks/figures/pipeline.py")
    drawn = Store.repository() / "docs" / "figures" / "pipeline.png"

    assert drawn.is_file()
    assert drawn.read_bytes().startswith(b"\x89PNG")
