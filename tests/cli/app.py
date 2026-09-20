"""
Pins what the `tidemark` command itself defines, meaning the help text
its docstrings render, the version its metadata carries, and the consoles
it carries.
"""

from common.cli         import invoke
from importlib.metadata import version
from pytest             import mark
from rich.console       import Console
from syrupy.assertion   import SnapshotAssertion

from tidemark.cli import app


def test_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = invoke()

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


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
