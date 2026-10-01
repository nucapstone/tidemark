"""
Draws the network map the site embeds from the tables the package ships. The
`docs:draw` task runs this command.
"""

from tidemark.figures.network import NetworkMap
from tidemark.storage.store   import Store


def draw() -> str:
    """
    Draws the network map under `docs/pages/figures/` from the tables the
    package ships, printing the path it wrote.

    The map sets every gauge the station catalog carries on the coast the
    site draws, under the half swaths of each pass that covers a gauge in
    the pass schedule, beside the gauge's passes per cycle.

    Examples:
        Draw the map again once the station catalog or the pass schedule is
        rebuilt:

        ```bash
        mise run docs:draw
        ```
    """
    network = NetworkMap.shipped()
    network.draw()

    return f"Wrote {network.chart.path.relative_to(Store.repository())}"
