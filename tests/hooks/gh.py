"""
Pins how `hooks.gh` splits a `gh` invocation, covering the commands it reads
and the ones it passes over, each way an option carries its value, and which
forms set an issue's body around `/file`.
"""

from pathlib import Path
from pytest  import mark, param
from shlex   import split

from hooks.gh import Gh

BYPASSES = [
    param("gh issue create --title x --body y", True, id="create-with-an-inline-body"),
    param("gh issue create --title x -b y", True, id="create-with-a-short-inline-body"),
    param("gh issue create --title x", True, id="create-that-prompts-for-a-body"),
    param(
        "gh issue create --title x --body-file -",
        True,
        id = "create-from-standard-input"
    ),
    param("gh issue create --editor", True, id="create-through-the-editor"),
    param("gh issue create -w", True, id="create-through-the-browser"),
    param("gh issue create --recover x.json", True, id="create-from-a-failed-run"),
    param(
        "gh issue create -T spec --body-file x.md",
        True,
        id = "create-from-a-template"
    ),
    param("gh issue edit 12", True, id="edit-that-prompts"),
    param(
        "gh issue edit 12 -R nucapstone/tidemark",
        True,
        id = "edit-naming-only-the-repo"
    ),
    param("gh issue edit 12 --body y", True, id="edit-with-an-inline-body"),
    param("gh issue edit 12 -F -", True, id="edit-from-standard-input"),
    param("gh api repos/o/r/issues -f title=x", True, id="api-post-by-its-fields"),
    param(
        "gh api -X PATCH repos/o/r/issues/12 -f body=x",
        True,
        id = "api-patch-of-a-body"
    ),
    param(
        "gh api /repos/{owner}/{repo}/issues/12 --method=PATCH -F title=x",
        True,
        id = "api-placeholders"
    ),
    param(
        "gh api repos/o/r/issues/12 -X PATCH --input body.json",
        True,
        id = "api-input-file"
    ),
    param(
        "gh api graphql -f query='mutation { updateIssue(input: {}) { x } }'",
        True,
        id = "api-update-issue"
    ),
    param("gh issue create --title x --body-file x.md", False, id="create-from-a-file"),
    param("gh issue edit 12 --add-assignee @me", False, id="edit-of-an-assignee"),
    param("gh issue edit 12 --body-file x.md", False, id="edit-from-a-file"),
    param("gh api repos/o/r/issues/12", False, id="api-read"),
    param(
        "gh api -X PATCH repos/o/r/issues/12 -F milestone=2",
        False,
        id = "api-milestone-patch"
    ),
    param(
        "gh api repos/o/r/issues/12/dependencies/blocked_by -f issue_id=1",
        False,
        id = "api-blocker"
    ),
    param(
        "gh api graphql -f query='mutation { addBlockedBy(input: {}) { x } }'",
        False,
        id = "api-add-blocked-by"
    )
]


@mark.parametrize(("command", "bypasses"), BYPASSES)
def test_a_body_bypasses_only_when_it_goes_around_a_file(bypasses: bool, command: str):
    """
    Pins each form that sets an issue's body some way other than a file
    the hook can read, and each that leaves the body to a readable file or
    leaves it alone.
    """
    assert Gh.from_argv(tuple(split(command))).bypasses is bypasses


@mark.parametrize(
    "args",
    [
        param(("gh", "pr", "create"), id="pull-request"),
        param(("gh", "issue", "view", "12"), id="issue-view"),
        param(("git", "push"), id="another-program")
    ]
)
def test_a_command_outside_the_rule_reads_as_none(args: tuple[str, ...]):
    """
    Pins that only `gh issue create`, `gh issue new`, `gh issue edit`, and
    `gh api` are read.
    """
    assert Gh.from_argv(args) is None


def test_a_switch_takes_no_value_and_a_separator_ends_the_options():
    """
    Pins that a switch leaves the next word an operand and that every word
    after `--` is an operand.
    """
    call = Gh.from_argv(("gh", "api", "--paginate", "repos/o/r/issues", "--", "-x"))

    assert (call.operands, call.options) == (
        ("repos/o/r/issues", "-x"),
        {"--paginate": ()}
    )


def test_an_option_reads_its_value_however_it_is_written():
    """
    Pins that a value glued to its short option, one joined to a long option
    by `=`, and one standing apart all read the same.
    """
    call = Gh.from_argv(
        ("gh", "issue", "new", "-tA title", "--label=a", "-l", "b", "-Fx.md")
    )

    assert (call.command, call.options) == (
        "create",
        {"--body-file": ("x.md",), "--label": ("a", "b"), "--title": ("A title",)}
    )


def test_the_fields_carry_the_title_and_every_label():
    """
    Pins that the last title wins and that each label value splits on its
    commas, as `gh` reads it.
    """
    call = Gh.from_argv(
        ("gh", "issue", "edit", "12", "-t", "a", "--title", "b", "--add-label", "x, y")
    )

    assert call.fields == {"title": "b", "labels": ["x", "y"]}


@mark.parametrize(
    ("args", "text", "denial"),
    [
        param(
            ("create", "--title", "x", "--body-file", "body.md"),
            None,
            "spec",
            id = "unreadable-body-file"
        ),
        param(
            ("create", "--title", "x", "--body-file", "body.md"),
            "A lead naming what is wrong.\n",
            None,
            id = "clean-body-file"
        ),
        param(
            ("create", "--title", "x", "--body-file", "body.md"),
            "A lead.\n\n### Requirements\n\n1. " + "word " * 61 + "\n2. b\n3. c\n",
            None,
            id = "clean-with-a-candidate"
        ),
        param(
            ("edit", "12", "--add-label", "⛵ tools"),
            None,
            "spec",
            id = "unregistered-label"
        ),
        param(("edit", "12", "--title", "word " * 13), None, "spec", id="long-title"),
        param(("edit", "12", "--milestone", "0.2"), None, None, id="no-draft")
    ]
)
def test_the_denial_reads_the_draft_a_filing_names(
    args     : tuple[str, ...],
    denial   : str | None,
    text     : str | None,
    tmp_path : Path
):
    """
    Pins the denial a filing or an edit takes from the body file it names,
    read from the directory the command runs in, and that an edit setting
    neither a body, a title, nor a label is never held to the lint.
    """
    if text is not None:
        (tmp_path / "body.md").write_text(text, encoding="utf-8")

    assert Gh.from_argv(("gh", "issue", *args)).denial(tmp_path) == denial
