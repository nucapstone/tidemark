"""
Computes the analysis steps that follow the fetch, reusing every result
Hamilton has already kept under `.cache/hamilton/`.

The help for `steps` and for `--verbose` sits in each one's annotation
rather than in the `Args` block below, for the reason `tidemark.cli.logs`
sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.logs        import Verbose, listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph


def run(
    *steps  : Annotated[
        str,
        Parameter(help="The names of the steps to compute, or none for every step.")
    ],
    config  : PipelineConfig | None = None,
    verbose : Verbose               = False
) -> int | str:
    """
    Computes every analysis step, or only the steps named on the command
    line, reusing each result Hamilton has already kept rather than
    computing it again.

    Prints one line for each name the graph declares no step for, beside
    a line naming the steps it does declare, and exits 1 without computing
    anything, so a mistyped name is reported rather than raising partway
    through a run.

    Args:
        config: The settings every step reads.
    """
    listen(verbose)
    graph = Graph.over(config)

    if unknown := graph.unknown(*steps):
        print("\n".join(unknown))
        return 1

    results = graph.compute(*steps)

    computed = len(set(graph.executed) & set(results))

    return (
        f"Returned {len(results)} of the graph's steps, computing {computed} and "
        f"reading {len(results) - computed} back, with every result under "
        f"{Graph.destination()}"
    )
