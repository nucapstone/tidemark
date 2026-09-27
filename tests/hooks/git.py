"""
Pins how `hooks.git` splits one `git` invocation around its subcommand,
reading the directory its `-C` options name and the arguments that follow.
"""

from pathlib import Path
from pytest  import mark, param

from hooks.git import Git


@mark.parametrize(
    ("args", "expected"),
    [
        param(
            ("git", "-C", "a", "-c", "k=v", "--no-pager", "push", "origin"),
            Git(args=("origin",), directory=Path("a"), subcommand="push"),
            id = "global-options"
        ),
        param(
            ("git", "-C", "a", "-C", "b", "status"),
            Git(args=(), directory=Path("a/b"), subcommand="status"),
            id = "C-after-C"
        ),
        param(
            ("git", "-C", "a", "-C", "/b", "status"),
            Git(args=(), directory=Path("/b"), subcommand="status"),
            id = "absolute-C"
        ),
        param(
            ("git", "--git-dir=x", "-Ca", "status"),
            Git(args=(), directory=Path("a"), subcommand="status"),
            id = "glued-C-after-git-dir"
        ),
        param(
            ("/usr/bin/git", "stash"),
            Git(args=(), directory=None, subcommand="stash"),
            id = "git-by-path"
        ),
        param(("git",), Git(args=(), directory=None, subcommand=""), id="git-alone"),
        param(("ls", "-la"), None, id="not-git")
    ]
)
def test_git_splits_an_invocation_around_its_subcommand(
    args     : tuple[str, ...],
    expected : Git | None
):
    """
    Pins the directory, subcommand, and arguments read from a `git` call.
    """
    assert Git.from_argv(args) == expected
