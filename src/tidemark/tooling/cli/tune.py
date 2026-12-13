"""
Writes the sweep's tables the package ships, the setting the sweep picks
and the best setting under each transfer at each radius, from the sweep
`tidemark run sweep` computes. The `data:tune` task runs this command.

The help for `--verbose` sits in its annotation rather than in an `Args`
block, for the reason `tidemark.tooling.cli.logs` sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.analysis.scores.tuning   import Tuning
from tidemark.site.identity.terminal   import Guide, Sheet
from tidemark.tooling.cli.logs         import Verbose
from tidemark.tooling.cli.screen       import screen


def tune(
    *,
    config  : Annotated[PipelineConfig | None, Parameter(name="*")] = None,
    verbose : Verbose = False
) -> int:
    """
    Writes the sweep's tables the package ships, the setting the sweep
    picks, one row per choice of its grid, and the best setting under each
    transfer at each radius, which the site's tuning figure draws.

    The sweep and every table reading it are read back from the analysis
    graph's cache wherever its code, the data it reads, and the settings
    read as they did when a run computed them, and computed otherwise, which
    takes hours, so the settings given match the ones `tidemark run sweep`
    was given. A rebuild closes on the folder it wrote beside the time the
    command took, over a ledger naming each table's file, how many rows it
    holds, what one row is, and a note read from the table, beneath which it
    counts the steps it computed and the steps it read back.

    Examples:
        Write the tables once `tidemark run sweep` has computed the sweep:

        ```bash
        mise run data:tune
        ```

        Read the sweep a run computed with Unsmoothed samples out to 50 km:

        ```bash
        mise run data:tune --unsmoothed-reach-m 50000
        ```
    """
    shown = screen(verbose)

    with shown.computing() as progress:
        graph = Graph.over(config, progress=progress)
        live  = Tuning.computed(graph)

    live.write()
    shown.closed(
        guide = Guide(read="methods/tuning"),
        sheet = Sheet.counts(
            [*live.ledger.items, *graph.ledger(Tuning.model_fields).items]
        ),
        where = Tuning.folder(),
        word  = "Wrote"
    )

    return 0
