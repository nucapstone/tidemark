#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Draw the analysis steps as `docs/figures/pipeline.png`"
# MISE env = { PYTHONHASHSEED = "0" }
"""
Draws the analysis steps and the order among them as
`docs/figures/pipeline.png`, which the site embeds, so the figure is redrawn
whenever a step is added. It prints the path it wrote and nothing else,
silencing the records the steps write the way a command without `--verbose`
does.
"""

from tidemark.cli.logs        import listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.storage.cache   import Store

listen(verbose=False)
print(
    Graph(config=PipelineConfig()).draw(
        Store.repository() / "docs" / "figures" / "pipeline.png"
    )
)
