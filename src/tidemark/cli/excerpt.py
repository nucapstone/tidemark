"""
Copies the Level 2 pass the methods page draws into the package from the
samples the fetch kept, or reports whether a copy would differ from it. The
`data:excerpt` task runs this command.

The help for `--verbose` sits in its annotation rather than in the `Args`
block below, for the reason `tidemark.cli.logs` sets out.
"""

lazy from tidemark.cli.logs          import Verbose
lazy from tidemark.cli.screen        import screen
lazy from tidemark.identity.terminal import Failure, Guide, documented, relative
lazy from tidemark.storage.store     import Source, Store
lazy from tidemark.swot.example      import Example


def excerpt(*, check: bool = False, verbose: Verbose = False) -> int:
    """
    Copies the samples within 10 km of the Bar Harbor gauge on pass 520 of
    cycle 11, the Level 2 Unsmoothed pass the methods page draws, out of the
    samples `tidemark fetch swot` kept, into the package.

    A copy closes on the folder it wrote beside the time the command took,
    over a ledger naming the file and how many samples it holds. Where the
    fetch kept no sample of that pass, it prints a failure line saying so
    and exits 1 without writing anything.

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
    shown = screen(verbose)
    live  = Example.computed()

    if live.samples.is_empty():
        shown.errors.print(
            Failure(
                item    = relative(Store().directory(Source.SWOT)),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = f"holds no sample of pass {Example.PASS}",
                remedy  = "mise run data:fetch:swot"
            )
        )
        return 1

    if not check:
        live.write()
        shown.closed(
            guide = Guide(read="methods/heights"),
            sheet = live.ledger,
            where = Example.destination().parent,
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Example.shipped().drift(live))
