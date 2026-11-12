"""
Copies the Level 2 pass the methods page draws at each gauge into the
package from the samples the fetch kept, or reports whether a copy would
differ from it. The `data:excerpt` task runs this command.

The help for `--check` and for `--verbose` sits in each one's annotation
rather than in an `Args` block, for the reason `tidemark.tooling.cli.logs`
sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.site.identity.logs     import pool
from tidemark.site.identity.terminal import Failure, Guide, documented, relative
from tidemark.sources.storage.store  import Source, Store
from tidemark.sources.swot.example   import Example
from tidemark.sources.swot.origins   import Origins
from tidemark.sources.swot.samples   import Samples
from tidemark.tooling.cli.logs       import Verbose
from tidemark.tooling.cli.screen     import screen


def excerpt(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Copies the passes without writing them, prints a line where the copy "
                "differs from the one the package ships, and exits 1 where it does. "
                "Where the store lacks a part `parts.json` records for the passes or "
                "holds it under another SHA-256, it prints a failure line naming "
                "each such part and exits 1 before copying anything. Where the "
                "release `parts.json` records for the passes has published and the "
                "record its tag holds names other parts, it prints a failure line "
                "naming that release and exits 1 before copying anything, so the "
                "check `mise run gha:attach` runs fails before the release rolls "
                "rather than after it."
            )
        )
    ] = False,
    verbose : Verbose = False
) -> int:
    """
    Copies the samples within 10 km of each gauge on the Level 2 Unsmoothed
    pass the methods page draws there, the one whose height stands nearest
    the median of the heights above the ellipsoid the gauge's Level 2 passes
    give, out of the samples table into the package, once it has brought the
    table up to date with the passes `tidemark fetch swot` kept, on every
    processor core at once.

    A copy closes on the folder it wrote beside the time the command took,
    over a ledger naming the file and how many samples it holds. Where the
    fetch kept no pass giving a height at any gauge, it prints a failure
    line saying so and exits 1 without writing anything.

    A copy also records in the package's `parts.json` the part of each pass
    it copied and the Expert part its samples take their corrections from,
    each by name beside its SHA-256 and the `manifest.json` of the directory
    holding it, and the version of the package as the release whose tars
    carry those parts.

    Where the repository has already published the release of that version,
    a copy prints a failure line naming that release and the one the next
    open milestone ships, beside the `mise run bump` moving the package
    to it, and exits 1 before copying anything, since the tars of a
    published release carry no part read after it. Where `gh` cannot list
    the milestones or none open ships a later release, the line names the
    next open milestone in place of its release. Where `gh` cannot list the
    releases, it prints a notice saying so and goes on.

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
    shown    = screen(verbose)
    recorded = Origins.shipped()

    if recorded.stopped("excerpt", shown, check=check):
        return 1

    with shown.waiting("Staging"), pool() as cores:
        Samples.over().update(cores)

    live = Example.computed()

    if live.samples.is_empty():
        shown.errors.print(
            Failure(
                item    = relative(Store().directory(Source.SWOT)),
                link    = documented("reproduce/commands#tidemark-fetch-swot"),
                problem = "holds no pass giving a height at any gauge",
                remedy  = "mise run data:fetch:swot"
            )
        )
        return 1

    if not check:
        live.write()
        recorded.kept("excerpt", live.parts()).write()
        shown.closed(
            guide = Guide(read="methods/heights"),
            sheet = live.ledger,
            where = Example.destination().parent,
            word  = "Wrote"
        )
        return 0

    return shown.drifted(Example.shipped().drift(live))
