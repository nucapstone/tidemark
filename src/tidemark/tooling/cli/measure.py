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
from tidemark.sources.storage.atomic    import publication, published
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
                "Computes the tables from exactly what `parts.json` records, as "
                "`tidemark compare --check` does for the comparison, without "
                "writing them, prints one line for each table the rebuild reads "
                "differently from the one the package ships, and exits 1 where "
                "anything differs, or before computing anything where the store "
                "lacks a recorded part or holds it under another SHA-256, lacks "
                "or holds other readings of a gauge `parts.json` records, or "
                "`parts.json` names no GNSS station for a gauge the catalog "
                "names."
            )
        )
    ] = False,
    only    : Only    = None,
    verbose : Verbose = False
) -> int:
    """
    Rebuilds how far SWOT departs from each gauge, the tables the package
    ships, from the samples and the series the fetches kept, meaning each
    product's departure at each gauge for each correction and quality band,
    and that departure across the gauges under each condition.

    Each sample within the search radius of a gauge the lab keeps pairs with
    the gauge's level at the sample's instant, and its height above the mean
    sea surface less that level, once the gauge's median comes out, is the
    departure. A row rests on at least `min-passes` passes, each holding
    at least `min-samples` samples at one gauge, and a row resting on fewer
    stays out of the tables.

    A rebuild reads each table back from the analysis graph's cache, records
    `parts.json`, and runs as two shares under `--only parts` and `--only
    tables`, which `--check` repeats without writing, as `tidemark compare`
    does, though `parts.json` records only the parts the samples are read
    from and the tables share of `--check` hashes no Expert pass. It closes
    on the same ledger, with how many samples the rows rest on beside each
    table in place of a note read from the table, and where no sample pairs
    with a gauge's level, it fails the same way, writing nothing.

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

    precomputed = only is Share.TABLES
    before      = (
        Origins.inputs("measure", precomputed=precomputed)
        if precomputed or (not check and only is None)
        else {}
    )

    if recorded.stopped("measure", shown, check=check, only=only):
        return 1
    if only is Share.PARTS:
        if not check:
            Digests.staged().write()
        return 0

    if precomputed:
        Origins.verify("measure", before, precomputed=True)
    digests = Digests.read() if precomputed and not check else None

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
        with published(), publication():
            live.write()
            kept.commit("measure", before, precomputed=precomputed)
        shown.closed(
            guide = Guide(read="findings/"),
            sheet = Sheet.counts(
                [*live.ledger.items, *graph.ledger(Findings.model_fields).items]
            ),
            where = Findings.folder(),
            word  = "Wrote"
        )
        return 0

    with published():
        if precomputed:
            Origins.verify("measure", before, precomputed=True)
        recorded.confirm("measure")
        return shown.drifted(Findings.shipped().drift(live))
