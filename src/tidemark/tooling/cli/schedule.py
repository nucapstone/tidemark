"""
Rebuilds the pass schedule the package ships from the passes the fetch kept,
or reports how far a rebuild would read from it. The `data:schedule` task
runs this command.

The help for `--check` and for `--verbose` sits in each one's annotation
rather than in an `Args` block, for the reason `tidemark.tooling.cli.logs`
sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Failure, Guide, Sheet, documented, relative
from tidemark.sources.storage.atomic  import publication, published
from tidemark.sources.storage.store   import Source, Store
from tidemark.sources.swot.origins    import Origins
from tidemark.sources.swot.schedule   import Schedule
from tidemark.tooling.cli.logs        import Verbose
from tidemark.tooling.cli.screen      import screen


def schedule(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Computes the schedule from exactly the parts `parts.json` records "
                "without writing it, prints one line for each table the rebuild reads "
                "differently from the one the package ships, beneath it how many rows "
                "moved and the largest change in each value, the rows and the columns "
                "only one side holds, and exits 1 where anything differs. Where the "
                "store lacks a recorded part or holds it under another SHA-256, it "
                "prints a failure line naming each such part and exits 1 before "
                "computing anything."
            )
        )
    ] = False,
    verbose : Verbose = False
) -> int:
    """
    Rebuilds the pass schedule the package ships from the passes `tidemark
    fetch swot` kept, meaning how many passes cover each gauge, when each
    cycle began, where each gauge sits across every pass that runs within 60
    km of it, the ground track of each of those passes, and every look due
    at each gauge.

    As under `tidemark compare`, a table comes back from the cache wherever
    nothing it reads changed, and a rebuild closes on the same ledger. Where
    the fetch has kept no pass, it fails the same way, writing nothing.

    A rebuild also writes the package's `parts.json`, recording each
    part it read the nadir tracks of by name beside its SHA-256 and the
    `manifest.json` of the directory holding them.

    Examples:
        Rebuild the schedule once a fetch has added passes:

        ```bash
        mise run data:schedule
        ```

        Compute the same tables without writing anything:

        ```bash
        mise run data:schedule -- --check
        ```
    """
    shown    = screen(verbose)
    recorded = Origins.shipped()

    if recorded.stopped("schedule", shown, check=check):
        return 1

    before = Origins.inputs("schedule") if not check else {}
    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        kept  = None if check else recorded.kept(
            "schedule",
            {(read := Schedule.parts(graph.config)): read.passes}
        )
        live = Schedule.computed(graph, recorded if check else None)

    if live.looks.is_empty():
        shown.errors.print(
            Failure(
                item    = relative(Store().directory(Source.SWOT)),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = "holds no pass",
                remedy  = "mise run data:fetch:swot"
            )
        )
        return 1

    if not check:
        with published(), publication():
            live.write()
            kept.commit("schedule", before)
        shown.closed(
            guide = Guide(read="methods/schedule"),
            sheet = Sheet.counts(
                [*live.ledger.items, *graph.ledger(Schedule.model_fields).items]
            ),
            where = Schedule.folder(),
            word  = "Wrote"
        )
        return 0

    with published():
        recorded.confirm("schedule")
        return shown.drifted(Schedule.shipped().drift(live))
