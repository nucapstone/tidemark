"""
Reports what the analysis steps have kept under `.cache/hamilton/`, naming
the file holding each step's result and the steps the most recent run
computed again.

The help for `--verbose` sits in its `Parameter` rather than in the
docstring's `Args` block, because `docstring_parser` reads the aligned name
the formatter writes as part of the name, so an `Args` entry for one of
several parameters matches none of them and renders blank.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.logs        import listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph


def cache(
    *,
    config  : PipelineConfig | None = None,
    verbose : Annotated[
        bool,
        Parameter(
            help = "Print the records the analysis steps write to standard error."
        )
    ] = False
) -> str:
    """
    Lists the file under `.cache/hamilton/` holding each step's kept result,
    and the steps the most recent run computed again.

    Args:
        config: The settings every step reads.
    """
    listen(verbose)

    return "\n".join(Graph.over(config or PipelineConfig()).report)
