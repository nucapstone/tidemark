"""
Rebuilds the pass schedule the package ships from the passes the fetch kept,
or reports how far a rebuild would read from it. The `data:schedule` task
runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

from tidemark.cli.logs      import Verbose, listen
from tidemark.swot.schedule import Schedule


def schedule(*, check: bool = False, verbose: Verbose = False) -> int | str:
    """
    Rebuilds the pass schedule the package ships from the passes `tidemark
    fetch swot` kept, meaning how many passes cover each gauge, when each
    cycle began, where each gauge sits across every pass that runs within 60
    km of it, the ground track of each of those passes, and every look due
    at each gauge.

    A rebuild prints a line naming how many looks were due and how many
    of them the fetched passes hold. Where the fetch has kept no pass, it
    prints a line saying so and exits 1 without writing anything.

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
    listen(verbose)
    live = Schedule.computed()

    if live.looks.is_empty():
        print("The fetch has kept no pass, so there is no schedule to rebuild")
        return 1

    if not check:
        live.write()
        held = live.looks["seen"].sum()
        return f"Wrote {len(live.looks)} looks due, {held} of them held"

    differences = Schedule.shipped().drift(live)
    print("\n".join(differences))

    return 1 if differences else 0
