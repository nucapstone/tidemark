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
                "computing anything. Where the release `parts.json` records for the "
                "schedule has published and the record its tag holds names other "
                "parts, it prints a failure line naming that release and exits 1 "
                "before computing anything, so the check `mise run gha:attach` runs "
                "fails before the release rolls rather than after it."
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

    A table is read back from the analysis graph's cache wherever its code,
    the data it reads, and the settings read as they did when a run computed
    it. A rebuild closes on the folder it wrote beside the time the command
    took, over a ledger naming each table's file, how many rows it holds,
    what one row is, and a note read from the table, beneath which it counts
    the steps it computed and the steps it read back. Where the fetch has
    kept no pass, it prints a failure line saying so and exits 1 without
    writing anything.

    A rebuild also writes the package's `parts.json`, recording each
    part it read the nadir tracks of by name beside its SHA-256 and the
    `manifest.json` of the directory holding them, and the version of the
    package as the release whose tars carry those parts.

    Where the repository has already published the release of that version,
    a rebuild prints a failure line naming that release and the one the
    next open milestone ships, beside the `mise run bump` moving the package
    to it, and exits 1 before computing anything, since the tars of a
    published release carry no part read after it. Where `gh` cannot list
    the milestones or none open ships a later release, the line names the
    next open milestone in place of its release. Where `gh` cannot list the
    releases, it prints a notice saying so and goes on.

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

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        live  = Schedule.computed(graph, recorded if check else None)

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
        live.write()
        recorded.kept("schedule", {(read := Schedule.parts()): read.passes}).write()
        shown.closed(
            guide = Guide(read="methods/schedule"),
            sheet = Sheet.counts(
                [*live.ledger.items, *graph.ledger(Schedule.model_fields).items]
            ),
            where = Schedule.folder(),
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Schedule.shipped().drift(live))
