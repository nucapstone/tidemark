"""
Pins how `hooks.sandbox` reads `excludedCommands`, meaning how a pattern
matches a command and which calls keep an excluded command inside the
sandbox whatever the patterns say, the case `tests/hooks/bash.py` pins the
`sandboxed` advisory for.

The cases read a fixed set of patterns rather than the repository's
own, so a change to `.claude/settings.json` moves the cases
`tests/hooks/settings.py` holds and none of these.
"""

from pytest import fixture, mark, param

from hooks.sandbox import Sandbox
from hooks.shell   import Script


@fixture(scope="module")
def sandbox() -> Sandbox:
    """
    Builds the patterns every case below reads, once for the module.
    """
    return Sandbox(
        (
            "gh *", "git fetch *", "git push *",
            "mise format *", "mise run workspace:link"
        )
    )


@mark.parametrize(
    ("command", "excluded"),
    [
        param("gh", True, id="a-trailing-wildcard-matching-the-command-alone"),
        param(
            "gh issue view 12 --repo x",
            True,
            id = "a-trailing-wildcard-matching-words"
        ),
        param("ghq list", False, id="a-program-sharing-the-first-letters"),
        param("mise run workspace:link", True, id="an-exact-pattern"),
        param(
            "mise run workspace:link --x",
            False,
            id = "an-exact-pattern-and-a-word-more"
        ),
        param("git -C /x push", False, id="an-option-the-pattern-does-not-name"),
        param("mise format -- --diff", True, id="a-pattern-covering-its-flags")
    ]
)
def test_a_pattern_matches_a_command_as_a_bash_rule_does(
    command  : str,
    excluded : bool,
    sandbox  : Sandbox
):
    """
    Pins that a pattern matches the command's words joined by single spaces,
    where `*` stands for any text and a pattern ending in ` *` also matches
    the command alone.
    """
    assert sandbox.excludes(command.split()) is excluded


@mark.parametrize(
    ("command", "kept"),
    [
        param("gh issue view 12 --repo x", False, id="an-excluded-command-alone"),
        param(
            "git fetch origin && git push origin 12/x",
            False,
            id = "excluded-commands-alone-in-their-call"
        ),
        param("gh api user 2>&1", False, id="a-descriptor-copied-to-another"),
        param("cd /x && gh issue view 12", True, id="a-cd-ahead"),
        param("gh issue view 12 && ls", True, id="a-command-no-pattern-covers"),
        param("gh api x | grep y", True, id="a-pipe"),
        param("gh api x | gh api y", True, id="a-pipe-between-two-excluded-commands"),
        param("gh api x > body.md", True, id="a-redirection-to-a-file"),
        param("gh api --input - <<< x", True, id="a-here-string"),
        param("diff <(gh issue view 12) body.md", True, id="a-process-substitution"),
        param("x=$(gh api user)", True, id="a-command-substitution"),
        param("(gh api user)", True, id="a-subshell"),
        param("for n in 1 2; do gh issue view $n; done", True, id="a-loop"),
        param(
            "GH_REPO=nucapstone/tidemark gh issue view 12",
            True,
            id = "a-variable-ahead"
        ),
        param(
            "git -C /x push origin 12/x",
            True,
            id = "a-push-behind-a-directory-option"
        ),
        param(
            "mise -C ../main format",
            True,
            id = "the-formatter-behind-a-directory-option"
        ),
        param("cd /x && ls", False, id="no-excluded-command"),
        param("git -C /x status", False, id="a-git-command-no-pattern-covers")
    ]
)
def test_a_call_keeps_an_excluded_command_inside_the_sandbox(
    command : str,
    kept    : bool,
    sandbox : Sandbox
):
    """
    Pins that a call keeps an excluded command inside the sandbox where it
    holds a command no pattern covers, a shape `Script.shapes` names, or
    an excluded `git` or `mise` command written behind a global option, and
    lets it out where every command it holds is excluded as written.
    """
    assert sandbox.keeps(Script.parsed(command)) is kept
