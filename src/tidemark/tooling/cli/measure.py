"""
Rebuilds how far SWOT departs from each gauge, the tables the package ships,
from the samples and the series the fetches kept, or reports how far a
rebuild would read from them. The `data:measure` task runs this command.

The help for `--check`, for `--only`, and for `--verbose` sits in
each one's annotation rather than in an `Args` block, for the reason
`tidemark.tooling.cli.logs` sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.geodesy.motion   import MidasTable
from tidemark.analysis.matchup.findings import Findings
from tidemark.analysis.pipeline.graph   import Graph
from tidemark.site.identity.terminal    import Failure, Guide, Sheet, documented, relative
from tidemark.sources.gauges.catalog    import Catalog
from tidemark.sources.storage.store     import Source, Store
from tidemark.sources.swot.origins      import Digests, Origins, Share
from tidemark.tooling.cli.logs          import Verbose
from tidemark.tooling.cli.only          import Only
from tidemark.tooling.cli.screen        import screen


def measure(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Computes the tables from exactly the SWOT parts, the gauge readings, "
                "and the GNSS station rates `parts.json` records, whatever NGL's table "
                "holds after a later fetch, without writing them, prints one line for "
                "each table the rebuild reads differently from the one the package "
                "ships, beneath it how many rows moved and the largest change in each "
                "value, the rows and the columns only one side holds, and exits 1 "
                "where anything differs. Where the store lacks a recorded part or "
                "holds it under another SHA-256, or lacks a gauge whose readings it "
                "records or holds other readings up to the newest recorded, or where "
                "`parts.json` names no GNSS station for a gauge the catalog names, it "
                "prints a failure line naming each and how its readings differ, and "
                "exits 1 before computing anything, whereas readings a later fetch "
                "adds after the newest recorded play no part."
            )
        )
    ] = False,
    only    : Only    = None,
    verbose : Verbose = False
) -> int:
    """
    Rebuilds how far SWOT departs from each gauge, the tables the package
    ships, from the samples `tidemark fetch swot` kept and the series
    `tidemark fetch gauges` kept, meaning each product's departure at each
    gauge for each correction and quality band, and that departure across
    the gauges under each condition.

    Each sample within the search radius of a gauge the lab keeps pairs with
    the gauge's level at the sample's instant, and its height above the mean
    sea surface less that level, once the gauge's median comes out, is the
    departure. A row rests on at least `min-passes` passes, each holding
    at least `min-samples` samples at one gauge, and a row resting on fewer
    stays out of the tables.

    A table is read back from the analysis graph's cache wherever its code,
    the data it reads, and the settings read as they did when a run computed
    it. A rebuild closes on the folder it wrote beside the time the command
    took, over a ledger naming each table's file, how many rows it holds,
    what one row is, and how many samples the rows rest on, beneath which it
    counts the steps it computed and the steps it read back. Where no sample
    pairs with a gauge's level, it prints a failure line saying so and exits
    1 without writing anything.

    A rebuild also records in the package's `parts.json` every part of each
    SWOT file the samples are read from, each by name beside its SHA-256,
    and the readings of each gauge's series it read, as the instant of
    the newest beside the SHA-256 of every reading up to it, each beside
    the `manifest.json` of the directory holding it, the rate of the GNSS
    station `MidasTable.chosen` chose for each gauge the catalog names.

    Under `--only parts` a rebuild brings the samples table up to
    date and keeps the digest of every SWOT part the store holds in
    `data/swot/digests.json`, computing nothing. Under `--only tables`
    it computes the tables from the samples table, the series, and the
    Expert passes the nadir tracks come from, recording each SWOT part
    `digests.json` names under the SHA-256 it names there, whether or
    not the store holds the part. Before computing anything, it exits 1
    on a failure line naming `--only parts` for each directory holding a
    part `digests.json` does not name under its SHA-256, for the samples
    table where it lacks the samples of a part `digests.json` names or
    holds the samples of a part `digests.json` does not name, and on one
    naming `tidemark fetch swot` where the store lacks an Expert pass
    `digests.json` names, and on one where it lacks the `manifest.json` of
    a directory whose parts `digests.json` names, which `parts.json` records
    beside them.

    Under `--check`, `--only parts` hashes each SWOT part `parts.json`
    records, prints the failure line `--check` prints for each one
    missing or differing, and keeps the digest of each part it hashed
    in `data/swot/digests.json`. Under `--only tables` it computes the
    tables from the samples table, the series, and the Expert passes
    the nadir tracks come from, whether or not the store holds the other
    parts. It prints the failure lines `--check` prints for each gauge
    and the record itself, then one for each directory holding a part
    `data/swot/digests.json` does not name under the recorded SHA-256 and
    one where the samples table does not hold each part's samples as this
    code reads them from a part of that SHA-256. Where it prints any line,
    it exits 1 before computing anything.

    Examples:
        Rebuild the tables once the fetches have added passes or readings:

        ```bash
        mise run data:measure
        ```

        Compute the same tables without writing anything:

        ```bash
        mise run data:measure -- --check
        ```

        Rebuild the tables as two shares, the first where the store holds
        the parts:

        ```bash
        mise run data:measure -- --only parts
        mise run data:measure -- --only tables
        ```

        Run the check as the same two shares:

        ```bash
        mise run data:measure -- --check --only parts
        mise run data:measure -- --check --only tables
        ```
    """
    shown    = screen(verbose)
    recorded = Origins.shipped()

    if recorded.stopped("measure", shown, check=check, only=only):
        return 1
    if only is Share.PARTS:
        if not check:
            Digests.staged().write()
        return 0

    digests = Digests.read() if only and not check else None

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        kept  = None if check else recorded.kept(
            "measure",
            Findings.parts(graph.config, digests),
            MidasTable().measured(graph.config, Catalog.shipped().stations),
            digests = digests
        )
        live = Findings.computed(
            graph,
            recorded if check else kept if only else None,
            update = only is None
        )

    if live.departures.is_empty():
        shown.errors.print(
            Failure(
                item    = relative(Store().directory(Source.SWOT)),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = "holds no sample paired with a gauge's level",
                remedy  = "mise run data:fetch:swot"
            )
        )
        return 1

    if kept:
        live.write()
        kept.write()
        shown.closed(
            guide = Guide(read="findings/"),
            sheet = Sheet.counts(
                [*live.ledger.items, *graph.ledger(Findings.model_fields).items]
            ),
            where = Findings.folder(),
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Findings.shipped().drift(live))
