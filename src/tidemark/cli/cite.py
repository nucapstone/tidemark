"""
Prints the footnote definition of each study named on the command line,
for pasting into an issue, a pull request, or a comment rather than typing
it out.
"""

from cyclopts import Parameter
from typing   import Annotated

from tidemark.citations.schemas import Bibliography


def cite(*keys: Annotated[str, Parameter(required=True)]) -> int:
    """
    Prints the footnote definition citing each study named by its key in
    `docs/references.bib`, in the form `.github/CONTRIBUTING.md` → Citing
    a Study sets out. Each definition sits on one line with a blank line
    between two of them, ready to paste beneath the text that cites it.

    Prints one line for each key no entry in the file holds, and exits 1
    without printing any definition, as it does when no key is named.

    Args:
        keys: The key of each study to cite, such as `lichtman2025`.

    Examples:
        Print the definition of each of two studies for a pull request or an
        issue, since a page takes its own from `mise run docs:render`:

        ```bash
        uv run tidemark cite lichtman2025 hay2025
        ```
    """
    bibliography = Bibliography.shipped()

    if unknown := bibliography.unknown(*keys):
        print("\n".join(unknown))
        return 1

    print(bibliography.cite(*keys))
    return 0
