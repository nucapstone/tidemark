"""
Holds `cloned`, which makes a directory a git clone of its own, so a run
recorded there reads its revision from that clone.
"""

from functools  import partial
from pathlib    import Path
from subprocess import run


def cloned(directory: Path, gitignore: Path):
    """
    Makes `directory` a git clone holding one commit of a `uv.lock` beside
    a copy of `gitignore`, so the clone ignores what a run writes exactly as
    the repository does.
    """
    git = partial(run, capture_output=True, check=True, cwd=directory)

    (directory / "uv.lock").write_text("version = 1\n", encoding="utf-8")
    gitignore.copy(directory / ".gitignore")

    git(["git", "init"])
    git(["git", "add", ".gitignore", "uv.lock"])
    git(
        [
            "git", "-c", "commit.gpgsign=false", "-c", "user.email=tests@tidemark.fyi",
            "-c", "user.name=Tidemark", "commit", "--message", "Clone a revision"
        ]
    )
