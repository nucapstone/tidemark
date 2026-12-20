"""
Rebuilds the comparison of SWOT with the gauges, the tide fit, and the air
temperature fit the package ships from the passes and the series the fetches
kept, or reports how far a rebuild would read from it. The `data:compare`
task runs this command.

The help for `--check`, for `--only`, and for `--verbose` sits in
each one's annotation rather than in an `Args` block, for the reason
`tidemark.tooling.cli.logs` sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.geodesy.motion     import MidasTable
from tidemark.analysis.matchup.comparison import Comparison
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.analysis.pipeline.graph     import Graph
from tidemark.analysis.temperature.fitted import Temperature
from tidemark.analysis.tides.fitted       import Tides
from tidemark.site.identity.terminal      import Failure, Guide, Sheet, documented, relative
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.storage.atomic      import publication, published
from tidemark.sources.storage.store       import Source, Store
from tidemark.sources.swot.origins        import Digests, Origins, Share
from tidemark.tooling.cli.logs            import Verbose
from tidemark.tooling.cli.only            import Only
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
                "adds after the newest recorded play no part."
            )
        )
    ] = False,
    only    : Only    = None,
    verbose : Verbose = False
) -> int:
    """
    Rebuilds the comparison of SWOT with the gauges the package ships from
    the passes `tidemark fetch swot` kept and the series `tidemark fetch
    gauges` kept, meaning the statistics of each gauge's residuals and
    the passes behind them beside the lab's rating of the gauge, and the
    readings each screen removes from each gauge's series.

    Beside the comparison it rebuilds the tide fit, meaning each gauge's
    fitted constituents, how far the tide's reading misses across gaps of
    each length at the anchors, each pass too far from a reading to pair
    beside the tide's reading of the gauge, and the fit at each NOAA station
    set against the constants NOAA publishes, over NOAA's years and over
    stretches as long as each low-cost gauge's record. It rebuilds the air
    temperature fit as well, meaning each term of the fit of a low-cost
    gauge's error against the air temperature, the hour, and the season,
    the daily and the seasonal size of that error across every reading and
    at the passes, and the share of the full speed of sound correction that
    error carries.

    A table is read back from the analysis graph's cache as `tidemark run`
    reads a step back. A rebuild closes on the folder it wrote beside the
    time the command took, over a ledger naming each table's file, how many
    rows it holds, what one row is, and a note read from the table, beneath
    which it counts the steps it computed and the steps it read back. Where
    no pass pairs with a gauge's level, it prints a failure line saying so
    and exits 1 without writing anything.

    A rebuild also records in the package's `parts.json` every part of each
    SWOT file the samples and the nadir tracks are read from, each by name
    beside its SHA-256, and the readings of each gauge's series it read, as
    the instant of the newest beside the SHA-256 of every reading up to it,
    one row per reading however many copies or earlier revisions of it the
    gauge's ranges hold, each beside the `manifest.json` of the directory
    holding it, the rate of the GNSS station `MidasTable.chosen` chose for
    each gauge the catalog names.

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
    beside them. The two shares write every table bit for bit as one rebuild
    on the same machine does.

    Under `--check`, `--only parts` hashes each SWOT part `parts.json`
    records, prints the failure line `--check` prints for each one
    missing or differing, and keeps the digest of each part it hashed in
    `data/swot/digests.json`. Under `--only tables` it computes the tables
    from the same inputs, hashing each Expert pass, whether or not the store
    holds the other parts. It prints the failure lines `--check` prints for
    each such pass, each gauge, and the record itself, then one for each
    directory holding another part `data/swot/digests.json` does not name
    under the recorded SHA-256 and one where the samples table does not hold
    each part's samples as this code reads them from a part of that SHA-256.
    Where it prints any line, it exits 1 before computing anything.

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

        Rebuild the comparison as two shares, the first where the store
        holds the parts:

        ```bash
        mise run data:compare -- --only parts
        mise run data:compare -- --only tables
        ```

        Run the check as the same two shares:

        ```bash
        mise run data:compare -- --check --only parts
        mise run data:compare -- --check --only tables
        ```
    """
    shown    = screen(verbose)
    recorded = Origins.shipped()

    precomputed = only is Share.TABLES
    before      = (
        Origins.inputs("compare", precomputed=precomputed)
        if precomputed or (not check and only is None)
        else {}
    )

    if recorded.stopped("compare", shown, check=check, only=only):
        return 1
    if only is Share.PARTS:
        if not check:
            Digests.staged().write()
        return 0

    if precomputed:
        Origins.verify("compare", before, precomputed=True)
    digests = Digests.read() if precomputed and not check else None

    with shown.computing() as progress:
        graph = Graph.over(progress=progress)
        kept  = None if check else recorded.kept(
            "compare",
            Comparison.parts(graph.config, digests),
            MidasTable().measured(graph.config, Catalog.shipped().stations),
            digests = digests
        )
        handed = recorded if check else kept if only else None
        live   = Comparison.computed(graph, handed, update=only is None)
        tides  = Tides.computed(graph, handed, update=only is None)
        held   = Accuracy.computed(graph, handed, update=only is None)
        warmed = Temperature.computed(graph, handed, update=only is None)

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

    if kept:
        with published(), publication():
            live.write()
            tides.write()
            held.write()
            warmed.write()
            kept.commit("compare", before, precomputed=precomputed)
        shown.closed(
            guide = Guide(read="methods/residuals"),
            sheet = Sheet.counts(
                [
                    *live.ledger.items,
                    *tides.ledger.items,
                    *held.ledger.items,
                    *warmed.ledger.items,
                    *graph.ledger(
                        [
                            *Comparison.model_fields,
                            *Tides.model_fields,
                            *Accuracy.model_fields,
                            *Temperature.model_fields
                        ]
                    ).items
                ]
            ),
            where = Comparison.folder(),
            word  = "Wrote"
        )
        return 0

    with published():
        if precomputed:
            Origins.verify("compare", before, precomputed=True)
        recorded.confirm("compare")
        return shown.drifted(
            [
                *Comparison.shipped().drift(live),
                *Tides.shipped().drift(tides),
                *Accuracy.shipped().drift(held),
                *Temperature.shipped().drift(warmed)
            ]
        )
