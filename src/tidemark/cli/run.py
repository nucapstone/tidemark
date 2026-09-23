"""
Computes the analysis steps that follow the fetch, reusing every result
Hamilton has already kept under `.cache/hamilton/`, and records the run
under `data/runs/`.

The help for `steps` and for `--verbose` sits in each one's annotation
rather than in the `Args` block below, for the reason `tidemark.cli.logs`
sets out. The settings take one flag per field rather than one flag of their
own, so each field's own description is the help cyclopts renders for it.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.logs        import Verbose, listen
from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import Graph
from tidemark.storage.cache   import Store


def run(
    *steps  : Annotated[
        str,
        Parameter(help="The names of the steps to compute, or none for every step.")
    ],
    config  : Annotated[PipelineConfig | None, Parameter(name="*")] = None,
    verbose : Verbose = False
) -> int | str:
    """
    Computes every analysis step, or only the steps named on the command
    line, reusing each result Hamilton has already kept rather than
    computing it again, and records the settings and the revision of the
    code that computed it under `data/runs/`, which `mise run data:browse`
    opens.

    Prints one line for each name the graph declares no step for, beside a
    line naming the steps it does declare, and exits 1 without computing or
    recording anything, so a mistyped name is reported rather than raising
    partway through a run.
    """
    listen(verbose)
    graph = Graph.over(config, recorded=True)

    if unknown := graph.unknown(*steps):
        print("\n".join(unknown))
        return 1

    results = graph.compute(*steps)

    computed = len(set(graph.executed) & set(results))

    return (
        f"Returned {len(results)} of the graph's steps, computing {computed} and "
        f"reading {len(results) - computed} back, with every result under "
        f"{Graph.destination()} and the run recorded under {Store().runs}"
    )
