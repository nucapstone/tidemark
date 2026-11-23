"""
Reports what the analysis steps have kept under `.cache/hamilton/`, naming
the file holding each step's result beside whether the most recent run
computed it, or computes each kept result again to check it.

The help for `--check` and for `--verbose` sits in each one's annotation
rather than in an `Args` block, for the reason `tidemark.tooling.cli.logs`
sets out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import Failure, Unit, documented, relative
from tidemark.tooling.cli.logs        import Verbose
from tidemark.tooling.cli.screen      import screen


def cache(
    *,
    check   : Annotated[
        bool,
        Parameter(
            help = (
                "Computes every kept step again with no result read back, prints "
                "one line for each step whose key the cache does not hold and one "
                "for each step whose result differs from the one kept under the "
                "same key, and exits 1 where any result differs or it could not "
                "compare every kept step, closing on a failure line counting the "
                "steps it could not compare."
            )
        )
    ] = False,
    verbose : Verbose = False
) -> int | str:
    """
    Lists the file under `.cache/hamilton/` holding each step's kept result,
    beside `computed` where the most recent run computed it and `kept` where
    that run left it as kept.

    Examples:
        Name the file holding each step's kept result, beside whether the
        most recent run computed it:

        ```bash
        tidemark cache
        ```

        Compute every kept step again and compare each result with the one
        the cache keeps:

        ```bash
        tidemark cache --check
        ```
    """
    shown = screen(verbose)

    if not check:
        return "\n".join(Graph.over().report)

    with shown.computing() as progress:
        checked = Graph.over(progress=progress).check()

    shown.noted(checked.unchecked)
    shown.drifted(checked.differing)

    if unchecked := len(checked.unchecked):
        shown.errors.print(
            Failure(
                item    = relative(Graph.destination()),
                link    = documented("reproduce/commands#tidemark-run"),
                problem = (
                    f"holds no result to compare for {unchecked} "
                    f"of {len(checked.computed)} kept "
                    f"{Unit.STEP.counted(len(checked.computed))}"
                ),
                remedy = "tidemark run"
            )
        )

    return 1 if unchecked or checked.differing else 0
