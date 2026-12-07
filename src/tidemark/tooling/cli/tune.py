"""
Writes the sweep's tables the package ships, the setting the sweep picks
and the best setting under each transfer at each radius, from the sweep
`tidemark run sweep` computes. The `data:tune` task runs this command.

The help for `--verbose` sits in its annotation rather than in an `Args`
block, for the reason `tidemark.tooling.cli.logs` sets out.
"""

from tidemark.analysis.pipeline.graph import Graph
from tidemark.analysis.scores.tuning  import Tuning
from tidemark.site.identity.terminal  import Guide, Sheet
from tidemark.tooling.cli.logs        import Verbose
from tidemark.tooling.cli.screen      import screen


def tune(*, verbose: Verbose = False) -> int:
    """
    Writes the sweep's tables the package ships, the setting the sweep
    picks, one row per choice of its grid, and the best setting under each
    transfer at each radius, which the site's tuning figure draws.

    The sweep and every table reading it are read back from the analysis
    graph's cache wherever its code, the data it reads, and the settings
    read as they did when a run computed them, and computed otherwise, which
    takes most of an hour. A rebuild closes on the folder it wrote beside
    the time the command took, over a ledger naming each table's file, how
    many rows it holds, what one row is, and a note read from the table,
    beneath which it counts the steps it computed and the steps it read
    back.

    Examples:
        Write the tables once `tidemark run sweep` has computed the sweep:

        ```bash
        mise run data:tune
        ```
    """
    shown = screen(verbose)

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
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
