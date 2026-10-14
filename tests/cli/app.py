"""
Pins what the `tidemark` command itself defines, meaning the help text its
docstrings render, the version its metadata carries, and the consoles it
writes through.
"""

from collections.abc    import Iterator
from common.cli         import invoke
from cyclopts           import App
from cyclopts.docs.base import iterate_commands
from importlib.metadata import version
from pytest             import mark, param
from rich.console       import Console
from syrupy.assertion   import SnapshotAssertion

from tidemark.cli import app


def commands(command: App, *words: str) -> Iterator[tuple[str, ...]]:
    """
    Walks every subcommand beneath `command`, each before the ones beneath
    it, in the order the app lists them.

    Returns:
        The words that invoke each subcommand after `tidemark`.
    """
    for name, subcommand in iterate_commands(command):
        yield (*words, name)
        yield from commands(subcommand, *words, name)


@mark.parametrize(
    "argv",
    [
        param((), id="tidemark"),
        *(param((*words, "--help"), id="-".join(words)) for words in commands(app))
    ]
)
def test_help_text(argv: tuple[str, ...], snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation and each subcommand's `--help` exit zero
    and print the help text its fixture file holds, so a change to what a
    command or a parameter documents is reviewed as a diff.
    """
    result = invoke(*argv)

    assert result.code == 0
    assert result.output == snapshot


@mark.parametrize(
    "console",
    [param(app.console, id="out"), param(app.error_console, id="error")]
)
def test_neither_console_styles_ordinary_prose(console: Console):
    """
    Asserts that both consoles the app carries render a message with no
    style of their own, leaving the `~/.netrc` path, the `401` status
    code, and the parentheses around it unstyled. A bracketed word and a
    colon-wrapped word in what a service answered both stay in the line,
    rather than being read as a style tag or an emoji code and replaced.
    """
    rendered = console.render_str(
        "rejected the login the urs.earthdata.nasa.gov entry in ~/.netrc supplies "
        "([bold] :x: 401 Unauthorized)"
    )

    assert rendered.spans == []
    assert "[bold]" in rendered.plain
    assert ":x:" in rendered.plain


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
