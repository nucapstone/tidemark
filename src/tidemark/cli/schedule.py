"""
Rebuilds the pass schedule the package ships from the passes the fetch kept,
or reports how far a rebuild would read from it. The `data:schedule` task
runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

lazy from tidemark.cli.logs          import Verbose
lazy from tidemark.cli.screen        import screen
lazy from tidemark.identity.terminal import Failure, Guide, documented, relative
lazy from tidemark.storage.store     import Source, Store
lazy from tidemark.swot.schedule     import Schedule


def schedule(*, check: bool = False, verbose: Verbose = False) -> int:
    """
    Rebuilds the pass schedule the package ships from the passes `tidemark
    fetch swot` kept, meaning how many passes cover each gauge, when each
    cycle began, where each gauge sits across every pass that runs within 60
    km of it, the ground track of each of those passes, and every look due
    at each gauge.

    A rebuild closes on the folder it wrote beside the time the command
    took, over a ledger naming each table's file, how many rows it holds,
    what one row is, and a note read from the table. Where the fetch has
    kept no pass, it prints a failure line saying so and exits 1 without
    writing anything.

    Args:
        check: Computes the schedule without writing it, prints one line
               for each table the rebuild reads differently from the one the
               package ships, and exits 1 where anything differs.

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
    shown = screen(verbose)

    with shown.computing() as progress:
        live = Schedule.computed(progress=progress)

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
        shown.closed(
            guide = Guide(read="methods/schedule"),
            sheet = live.ledger,
            where = Schedule.folder(),
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Schedule.shipped().drift(live))
