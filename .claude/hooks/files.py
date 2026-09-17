"""
Checks each `Edit`, `Write`, and `NotebookEdit` call against the path rules
in `hooks.paths`, denying a notebook and otherwise adding the advisory for
the file's place in the workspace.
"""

from pathlib import Path

from hooks          import paths
from hooks.protocol import Verdict


def run(payload: dict) -> Verdict:
    """
    Returns the verdict for the file a file-editing payload names.
    """
    tool = payload.get("tool_input", {})
    path = tool.get("file_path") or tool.get("notebook_path")
    return paths.rule(Path(path).resolve()) if path else Verdict()
