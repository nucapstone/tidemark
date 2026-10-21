"""
Copies the Level 2 pass the methods page draws into the package from the
samples the fetch kept, or reports whether a copy would differ from it. The
`data:excerpt` task runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

from tidemark.cli.logs     import Verbose, listen
from tidemark.swot.example import Example


def excerpt(*, check: bool = False, verbose: Verbose = False) -> int | str:
    """
    Copies the samples within 10 km of the Bar Harbor gauge on pass 520 of
    cycle 11, the Level 2 Unsmoothed pass the methods page draws, out of the
    samples `tidemark fetch swot` kept, into the package.

    A copy prints a line naming how many samples it wrote. Where the fetch
    kept no sample of that pass, it prints a line saying so and exits 1
    without writing anything.

    Args:
        check: Copies the pass without writing it, prints a line where the
               copy differs from the one the package ships, and exits 1
               where it does.

    Examples:
        Copy the pass once a fetch of the Level 2 Unsmoothed file has kept
        it:

        ```bash
        mise run data:excerpt
        ```

        Compare a copy with the one the package ships without writing
        anything:

        ```bash
        mise run data:excerpt -- --check
        ```
    """
    listen(verbose)
    live = Example.computed()

    if live.samples.is_empty():
        print("The fetch has kept no sample of the pass, so there is nothing to copy")
        return 1

    if not check:
        live.write()
        return f"Wrote {len(live.samples)} samples of pass {Example.PASS}"

    differences = Example.shipped().drift(live)
    print("\n".join(differences))

    return 1 if differences else 0
