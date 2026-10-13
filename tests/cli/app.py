"""
Pins what the `tidemark` command itself defines, meaning the help text its
docstrings render, the version its metadata carries, and the consoles it
writes through.
"""

from common.cli         import invoke
from importlib.metadata import version
from pytest             import mark
from rich.console       import Console
from syrupy.assertion   import SnapshotAssertion

from tidemark.cli import app, terminal


@mark.parametrize(
    "argv",
    [
        (),
        ("cache", "--help"),
        ("catalog", "--help"),
        ("cite", "--help"),
        ("fetch", "--help"),
        ("fetch", "gauges", "--help"),
        ("fetch", "swot", "--help"),
        ("login", "--help"),
        ("login", "aviso", "--help"),
        ("login", "earthdata", "--help"),
        ("run", "--help")
    ],
    ids = [
        "tidemark", "cache", "catalog", "cite", "fetch", "fetch-gauges",
        "fetch-swot", "login", "login-aviso", "login-earthdata", "run"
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


@mark.parametrize("console", [app.console, app.error_console], ids=["out", "error"])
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


def test_the_error_console_writes_to_standard_error():
    """
    Asserts that the error console writes to standard error and the console
    to standard output, so a failure line stays apart from what a command
    prints.
    """
    assert (app.console.stderr, app.error_console.stderr) == (False, True)


@mark.parametrize("name", list(terminal.styles))
@mark.parametrize("console", [app.console, app.error_console], ids=["out", "error"])
def test_both_consoles_print_in_the_terminals_styles(console: Console, name: str):
    """
    Asserts that both consoles the app carries resolve each style the
    terminal declares to the style its palette gives it, so every line a
    command prints takes the one look.
    """
    assert console.get_style(name) == terminal.theme.styles[name]


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
