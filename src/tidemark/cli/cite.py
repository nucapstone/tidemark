"""
Prints the footnote definition of each study named on the command line,
for pasting into an issue, a pull request, or a comment rather than typing
it out.
"""

lazy from cyclopts import Parameter
lazy from typing   import Annotated

lazy from tidemark.citations.schemas import Bibliography
lazy from tidemark.cli.screen        import screen
lazy from tidemark.identity.terminal import Failure


def cite(*keys: Annotated[str, Parameter(required=True)]) -> int:
    """
    Prints the footnote definition citing each study named by its key in
    `docs/references.bib`, in the form `.github/CONTRIBUTING.md` → Citing
    a Study sets out. Each definition sits on one line with a blank line
    between two of them, ready to paste beneath the text that cites it.

    Prints a failure line for each key no entry in the file holds, and exits
    1 without printing any definition, as it does when no key is named.

    Args:
        keys: The key of each study to cite, such as `lichtman2025`.

    Examples:
        Print the definition of each of two studies for a pull request or an
        issue, since a page takes its own from `mise run docs:render`:

        ```bash
        tidemark cite lichtman2025 hay2025
        ```
    """
    bibliography = Bibliography.shipped()

    if unknown := bibliography.unknown(*keys):
        screen().errors.print(
            *(
                Failure(
                    item    = key,
                    link    = bibliography.located(),
                    problem = f"not in {bibliography.file}",
                    remedy  = "add its entry there first"
                )
                for key in unknown
            )
        )
        return 1

    print(bibliography.cite(*keys))
    return 0
