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


@mark.parametrize(
    ("args", "message"),
    [
        param(("-m", "x"), "x", id="short"),
        param(("-am", "x"), "x", id="short-in-a-cluster"),
        param(("--message=x",), "x", id="long-glued"),
        param(("--message", "x"), "x", id="long"),
        param(("--author", "a b", "-m", "x"), "x", id="behind-a-valued-option"),
        param(("-m", "x", "-m", "y"), "x\n\ny", id="joined"),
        param(("-m", "$(cat <<'EOF'\nx\n\n- y\nEOF\n)"), "x\n\n- y\n", id="heredoc"),
        param(("-m", "$(date)"), None, id="other-substitution"),
        param(("-m", "$body"), None, id="variable"),
        param(("-m", "x", "-m", "$body"), None, id="variable-after-a-message"),
        param(("-F", "body.txt"), None, id="file"),
        param(("-m", "x", "-F", "body.txt"), "x", id="file-beside-a-message"),
        param(("-F", "body.txt", "-m", "x"), "x", id="message-beside-a-file"),
        param(("--amend", "--no-edit"), None, id="reused"),
        param((), None, id="editor")
    ]
)
def test_message_reads_what_a_commit_gives(args: tuple[str, ...], message: str | None):
    """
    Pins the message `Git.message` reads off each form of `git commit`, and
    `None` for each form giving none it can read.
    """
    assert Git(args=args, directory=None, subcommand="commit").message == message
