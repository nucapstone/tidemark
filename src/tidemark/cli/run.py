"""
Computes the analysis steps that follow the fetch, reusing every result
Hamilton has already kept under `.cache/hamilton/`.

The help for a parameter named below sits in its `Parameter` rather than in
the docstring's `Args` block, because `docstring_parser` reads the aligned
name the formatter writes as part of the name, so an `Args` entry for one of
several parameters matches none of them and renders blank.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.logs        import listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph


def run(
    *steps  : Annotated[
        str,
        Parameter(help="The names of the steps to compute, or none for every step.")
    ],
    config  : PipelineConfig | None = None,
    verbose : Annotated[
        bool,
        Parameter(
            help = "Print the records the analysis steps write to standard error."
        )
    ] = False
) -> int | str:
    """
    Computes every analysis step, or only the steps named on the command
    line, reusing each result Hamilton has already kept rather than
    computing it again.

    Prints one line for each name the graph declares no step for and exits
    1 without computing anything, so a mistyped name is reported rather than
    raising partway through a run.

    Args:
        config: The settings every step reads.
    """
    listen(verbose)
    graph   = Graph.over(config or PipelineConfig())
    unknown = graph.unknown(*steps)

    if unknown:
        print("\n".join([*unknown, f"The graph declares {', '.join(graph.declared)}"]))
        return 1

    results = graph.compute(*steps)

    if not results:
        return "The graph declares no step yet, so nothing was computed."

    declared   = set(graph.declared)
    recomputed = [
        entry.step
        for entry in graph.cached
        if entry.recomputed and entry.step in declared
    ]

    return (
        f"Computed {len(results)} of the graph's steps, {len(recomputed)} of them "
        f"again, with every result under {Graph.destination()}"
    )
