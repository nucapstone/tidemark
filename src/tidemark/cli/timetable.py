"""
Rebuilds the pass record the package ships from the passes the fetch kept,
or reports how far a rebuild would read from it. The `data:timetable` task
runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

from tidemark.cli.logs       import Verbose, listen
from tidemark.swot.timetable import Timetable


def timetable(*, check: bool = False, verbose: Verbose = False) -> int | str:
    """
    Rebuilds the pass record the package ships from the passes `tidemark
    fetch swot` kept, meaning when each cycle began, where each gauge sits
    across every pass that runs within 60 km of it, the ground track of each
    of those passes, every look the schedule promised each gauge, and the
    schedule itself.

    A rebuild prints a line naming how many looks it wrote and how many of
    them the record holds. Where the fetch has kept no pass, it prints a
    line saying so and exits 1 without writing anything.

    Args:
        check: Computes the record without writing it, prints one line for
               each table the rebuild reads differently from the one the
               package ships, and exits 1 where anything differs.
    """
    listen(verbose)
    live = Timetable.computed()

    if live.looks.is_empty():
        print("The fetch has kept no pass, so there is no record to rebuild")
        return 1

    if not check:
        live.write()
        held = live.looks["seen"].sum()
        return f"Wrote {len(live.looks)} looks, {held} of them in the record"

    differences = Timetable.shipped().drift(live)
    print("\n".join(differences))

    return 1 if differences else 0
