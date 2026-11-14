"""
Rebuilds the comparison of SWOT with the gauges the package ships from the
passes and the series the fetches kept, or reports how far a rebuild would
read from it. The `data:compare` task runs this command.

The help for `--check` and for `--verbose` sits in each one's annotation
rather than in an `Args` block, for the reason `tidemark.tooling.cli.logs`
sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.geodesy.motion     import MidasTable
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.pipeline.graph     import Graph
from tidemark.site.identity.terminal      import Failure, Guide, Sheet, documented, relative
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.storage.store       import Source, Store
from tidemark.sources.swot.origins        import Origins
from tidemark.tooling.cli.logs            import Verbose
from tidemark.tooling.cli.screen          import screen


def compare(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Computes the comparison from exactly the SWOT parts, the gauge "
                "readings, and the GNSS station rates `parts.json` records, whatever "
                "NGL's table holds after a later fetch, without writing it, prints one "
                "line for each table the rebuild reads differently from the one the "
                "package ships, beneath it how many rows moved and the largest change "
                "in each value, the rows and the columns only one side holds, and "
                "exits 1 where anything differs. Where the store lacks a recorded part "
                "or holds it under another SHA-256, or lacks a gauge whose readings it "
                "records or holds other readings up to the newest recorded, or where "
                "`parts.json` names no GNSS station for a gauge the catalog names, it "
                "prints a failure line naming each and how its readings differ, and "
                "exits 1 before computing anything, whereas readings a later fetch "
                "adds after the newest recorded play no part. Where the release "
                "`parts.json` records for the comparison has published and the record "
                "its tag holds names other parts, it prints a failure line naming that "
                "release and exits 1 before computing anything, so the check `mise run "
                "gha:attach` runs fails before the release rolls rather than after it."
            )
        )
    ] = False,
    verbose : Verbose = False
) -> int:
    """
    Rebuilds the comparison of SWOT with the gauges the package ships from
    the passes `tidemark fetch swot` kept and the series `tidemark fetch
    gauges` kept, meaning the statistics of each gauge's residuals and
    the passes behind them beside the lab's rating of the gauge, and the
    readings each screen removes from each gauge's series.

    A table is read back from the analysis graph's cache wherever its code,
    the data it reads, and the settings read as they did when a run computed
    it. A rebuild closes on the folder it wrote beside the time the command
    took, over a ledger naming each table's file, how many rows it holds,
    what one row is, and a note read from the table, beneath which it counts
    the steps it computed and the steps it read back. Where no pass pairs
    with a gauge's level, it prints a failure line saying so and exits 1
    without writing anything.

    A rebuild also records in the package's `parts.json` every part of each
    SWOT file the samples and the nadir tracks are read from, each by name
    beside its SHA-256, and the readings of each gauge's series it read, as
    the instant of the newest beside the SHA-256 of every reading up to it,
    each beside the `manifest.json` of the directory holding it, the rate
    of the GNSS station `MidasTable.chosen` chose for each gauge the catalog
    names, and the version of the package as the release whose tars carry
    them.

    Where the repository has already published the release of that version,
    a rebuild prints a failure line naming that release and the one the
    next open milestone ships, beside the `mise run bump` moving the package
    to it, and exits 1 before computing anything, since the tars of a
    published release carry nothing read after it. Where `gh` cannot list
    the milestones or none open ships a later release, the line names the
    next open milestone in place of its release. Where `gh` cannot list the
    releases, it prints a notice saying so and goes on.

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
    shown    = screen(verbose)
    recorded = Origins.shipped()

    if recorded.stopped("compare", shown, check=check):
        return 1

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        live  = Comparison.computed(graph, recorded if check else None)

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
        recorded.kept(
            "compare",
            Comparison.parts(graph.config),
            MidasTable().measured(graph.config, Catalog.shipped().stations)
        ).write()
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
