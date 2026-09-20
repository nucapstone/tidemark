"""
Holds the substitution the page, the render, and the audit tests share. Each
of them puts a file the code under test reads out of step with what that
code would write, then checks that the code reports the difference.
"""

from pathlib import Path


def rewritten(path: Path, *, after: str, before: str):
    """
    Reads the file at `path`, replaces every occurrence of `before` with
    `after`, and writes the result back.
    """
    path.write_text(
        path.read_text(encoding="utf-8").replace(before, after),
        encoding = "utf-8"
    )
