"""
Checks each `Edit`, `Write`, and `NotebookEdit` call against the path rules
in `hooks.paths`, denying a notebook and otherwise adding the advisory for
the file's place in the workspace.
"""

from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict


def run(request: Request) -> Verdict:
    """
    Decides the verdict for the file a file-editing payload names.
    """
    path = request.arguments.written or request.arguments.notebook

    if not path:
        return Verdict()

    checkout = Checkout()

    return checkout.rule(checkout.resolve(request.cwd, path))
