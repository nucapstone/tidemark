"""
Computes the analysis steps that follow the fetch and records the run under
`data/runs/`.

The help for `steps` and for `--verbose` sits in each one's annotation
rather than in the `Args` block below, for the reason `tidemark.cli.logs`
sets out. The settings take one flag per field rather than one flag of their
own, so each field's own description is the help cyclopts renders for it.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.cli.logs          import Verbose
from tidemark.cli.screen        import screen
from tidemark.identity.terminal import Choices, Failure, Guide, documented
from tidemark.pipeline.config   import PipelineConfig
from tidemark.pipeline.graph    import Graph


def run(
    *steps  : Annotated[
        str,
        Parameter(help="The names of the steps to compute, or none for every step.")
    ],
    config  : Annotated[PipelineConfig | None, Parameter(name="*")] = None,
    verbose : Verbose = False
) -> int | None:
    """
    Computes every analysis step, or only the steps named on the command
    line, and records the settings and the revision of the code that
    computed them under `data/runs/`, which `mise run data:browse` opens.

    Closes on the run's directory beside the time the command took, over a
    ledger counting the steps it computed, the steps it read back from the
    cache, and the tables it saved into the run's directory.

    Prints a failure line for each name the graph declares no step for, over
    a line listing the steps it does declare, and exits 1 without computing
    or recording anything.

    Examples:
        Compute every step the analysis graph declares:

        ```bash
        tidemark run
        ```

        Name a step to compute that step and whatever it reads:

        ```bash
        tidemark run looks
        ```
    """
    shown = screen(verbose)

    with shown.computing() as progress:
        graph   = Graph.over(config, progress=progress, recorded=True)
        unknown = graph.unknown(*steps)
        results = {} if unknown else graph.compute(*steps)

    if unknown:
        shown.errors.print(
            *(
                Failure(
                    item    = name,
                    link    = documented("reference/commands#tidemark-run"),
                    problem = "not a step",
                    remedy  = "tidemark run STEP"
                )
                for name in unknown
            ),
            Choices(names=tuple(graph.declared), word="Steps")
        )
        return 1

    shown.closed(
        guide = Guide(
            next = "mise run data:browse",
            read = "methods/graph#the-record-of-each-run"
        ),
        sheet = graph.ledger(results),
        where = graph.recorder.run_directory,
        word  = "Recorded"
    )
