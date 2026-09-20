"""
Reports what the analysis steps have kept under `.cache/hamilton/`, naming
the file holding each step's result and the steps the most recent run
computed again.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

from tidemark.cli.logs        import Verbose, listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph


def cache(*, config: PipelineConfig | None = None, verbose: Verbose = False) -> str:
    """
    Lists the file under `.cache/hamilton/` holding each step's kept result,
    and the steps the most recent run computed again.

    Args:
        config: The settings every step reads.
    """
    listen(verbose)

    return "\n".join(Graph.over(config).report)
