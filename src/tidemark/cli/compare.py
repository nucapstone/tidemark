"""
Rebuilds the comparison of SWOT with the gauges the package ships from the
passes and the series the fetches kept, or reports how far a rebuild would
read from it. The `data:compare` task runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

from tidemark.cli.logs           import Verbose
from tidemark.cli.screen         import screen
from tidemark.identity.terminal  import Failure, Guide, Sheet, documented, relative
from tidemark.matchup.comparison import Comparison
from tidemark.pipeline.graph     import Graph
from tidemark.storage.store      import Source, Store


def compare(*, check: bool = False, verbose: Verbose = False) -> int:
    """
    Rebuilds the comparison of SWOT with the gauges the package ships from
    the passes `tidemark fetch swot` kept and the series `tidemark fetch
    gauges` kept, meaning each gauge's median residual, the median absolute
    deviation, and the passes behind them beside the lab's rating of the
    gauge, and the readings each screen removes from each gauge's series.

    A table is read back from the analysis graph's cache wherever its code,
    the data it reads, and the settings read as they did when a run computed
    it. A rebuild closes on the folder it wrote beside the time the command
    took, over a ledger naming each table's file, how many rows it holds,
    what one row is, and a note read from the table, beneath which it counts
    the steps it computed and the steps it read back. Where no pass pairs
    with a gauge's level, it prints a failure line saying so and exits 1
    without writing anything.

    Args:
        check: Computes the comparison without writing it, prints one line
               for each table the rebuild reads differently from the one the
               package ships, and exits 1 where anything differs.

    Examples:
        Rebuild the comparison once the fetches have added passes or
        readings:

        ```bash
        mise run data:compare
        ```

        Compute the same tables without writing anything:

        ```bash
        mise run data:compare -- --check
        ```
    """
    shown = screen(verbose)

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        live  = Comparison.computed(graph)

    if live.residuals.is_empty():
        shown.errors.print(
            Failure(
                item    = relative(Store().directory(Source.SWOT)),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = "holds no pass paired with a gauge's level",
                remedy  = "mise run data:fetch:swot"
            )
        )
        return 1

    if not check:
        live.write()
        shown.closed(
            guide = Guide(read="methods/residuals"),
            sheet = Sheet.counts(
                [*live.ledger.items, *graph.ledger(Comparison.model_fields).items]
            ),
            where = Comparison.folder(),
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Comparison.shipped().drift(live))
