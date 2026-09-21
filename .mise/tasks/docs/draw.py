#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Draw the analysis steps as `docs/pages/figures/pipeline.png`"
# MISE env = { PYTHONHASHSEED = "0" }
"""
Draws the analysis steps and the order among them as
`docs/pages/figures/pipeline.png`, which the site embeds, so the figure is
redrawn whenever a step is added. It prints the path it wrote and nothing
else, silencing the records the steps write the way a command without
`--verbose` does.

The `MISE env` block above pins `PYTHONHASHSEED`, because Hamilton emits
the drawing's nodes in the order a set iterates them, which moves between
processes while that seed is unset. The committed PNG therefore reproduces
byte for byte through this task and through nothing else.
"""

from pathlib import Path

from tidemark.cli.logs       import listen
from tidemark.pipeline.graph import Graph
from tidemark.storage.cache  import Store


def main() -> Path:
    """
    Draws the analysis steps and the order among them to the path the site
    embeds, and returns that path.
    """
    listen(verbose=False)

    return (
        Graph.over()
             .draw(Store.repository() / "docs" / "pages" / "figures" / "pipeline.png")
    )


if __name__ == "__main__":
    print(main())
