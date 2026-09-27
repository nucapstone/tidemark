"""
Reports what the analysis steps have kept under `.cache/hamilton/`, naming
the file holding each step's result and the steps the most recent run
computed.

The help for `--verbose` sits in its annotation, for the reason
`tidemark.cli.logs` sets out. The command takes no setting, because nothing
it reports depends on one.
"""

from tidemark.cli.logs       import Verbose, listen
from tidemark.pipeline.graph import Graph


def cache(*, verbose: Verbose = False) -> str:
    """
    Lists the file under `.cache/hamilton/` holding each step's kept result,
    and the steps the most recent run computed.

    Examples:
        Name the file holding each step's kept result, beside the steps the
        most recent run computed:

        ```bash
        uv run tidemark cache
        ```
    """
    listen(verbose)

    return "\n".join(Graph.over().report)
