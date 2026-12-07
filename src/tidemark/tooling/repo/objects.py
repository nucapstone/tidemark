"""
Holds `hashed`, which reads the blob id `git hash-object` gives each file
of a checkout, so `tidemark present` and `py:affected` compare files alike
without loading `pytest`.
"""

from collections.abc import Collection
from pathlib         import Path
from subprocess      import check_output


def hashed(paths: Collection[str], root: Path) -> dict[str, str]:
    """
    Gives each file among `paths` in the checkout at `root` the blob id `git
    hash-object` computes for it, in one call.

    Returns:
        The blob id of each path holding a file, keyed by its path.
    """
    files = sorted(path for path in paths if (root / path).is_file())

    return dict(
        zip(
            files,
            check_output(
                ["git", "hash-object", "--stdin-paths"],
                cwd   = root,
                input = "\n".join(files),
                text  = True
            ).split(),
            strict = True
        )
    ) if files else {}
