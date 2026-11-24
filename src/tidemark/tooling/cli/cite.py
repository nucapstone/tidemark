"""
Prints the footnote definition of each entry named on the command line,
for pasting into an issue, a pull request, or a comment rather than typing
it out, or holds each entry carrying a DOI to the citation its resolver
answers. The `docs:cite` task runs this command.
"""

from cyclopts  import Parameter
from functools import partial
from typing    import Annotated

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.identity.terminal import Failure, Unit
from tidemark.tooling.cli.screen     import screen


def cite(
    *keys : Annotated[
        str,
        Parameter(
            help = "The key of each entry to cite, such as `lichtman2025`, or to "
            "check under `--check`."
        )
    ],
    check : Annotated[
        bool,
        Parameter(
            help = "Asks the DOI resolver for the citation of each entry carrying "
            "a DOI, every one or those named, prints each field an entry reads "
            "differently and each DOI the resolver refuses, and exits 1 where "
            "anything differs."
        )
    ] = False
) -> int:
    """
    Prints the footnote definition citing each study or data product named
    by its key in `src/tidemark/site/citations/tables/references.bib`, in
    the form `.github/CONTRIBUTING.md` → Citing a Study sets out for its
    kind. Each definition sits on one line with a blank line between two of
    them, ready to paste beneath the text that cites it.

    Prints a failure line for each key no entry in the file holds, and exits
    1 without printing any definition, as it does when neither a key nor
    `--check` is given.

    Examples:
        Print the definition of each of two studies for a pull request or an
        issue, since a page takes its own from `mise run docs:render`:

        ```bash
        mise run docs:cite -- lichtman2025 hay2025
        ```

        Hold every entry carrying a DOI to the citation the DOI resolver
        answers:

        ```bash
        mise run docs:cite -- --check
        ```
    """
    bibliography = Bibliography.shipped()
    shown        = screen()

    if not (keys or check):
        shown.errors.print(
            Failure(
                problem = "names no entry",
                remedy  = "name a key to cite, or pass --check"
            )
        )
        return 1

    if unknown := bibliography.unknown(*keys):
        shown.errors.print(
            *(
                Failure(
                    item    = key,
                    link    = bibliography.located(),
                    problem = f"not in {bibliography.file.name}",
                    remedy  = "add its entry there first"
                )
                for key in unknown
            )
        )
        return 1

    if check:
        return shown.drifted(
            bibliography.drift(
                *keys,
                track = partial(shown.track, unit=Unit.ENTRY, word="Resolving")
            )
        )

    print(bibliography.cite(*keys))
    return 0
