"""
Checks each `Edit`, `Write`, and `NotebookEdit` call against the path rules
in `hooks.paths`, denying a notebook and otherwise adding the advisory for
the file's place in the workspace, beside the `links` advisory for a write
to the decisions queue or a handoff file naming a number without its link.
"""

from hooks.paths    import Checkout
from hooks.protocol import Handoff, Request, Verdict


def run(request: Request) -> Verdict:
    """
    Decides the verdict for the file a file-editing payload names.
    """
    path = request.arguments.written or request.arguments.notebook

    if not path:
        return Verdict()

    checkout = Checkout()
    resolved = checkout.resolve(request.cwd, path)

    return Verdict.merged(
        checkout.rule(resolved),
        checkout.linking(
            Handoff.of(request),
            resolved,
            request.arguments.edited(resolved)
        )
    )
