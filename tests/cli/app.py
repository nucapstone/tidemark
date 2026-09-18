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


@mark.parametrize("output", [app.console, app.error_console], ids=["out", "error"])
def test_neither_console_highlights_ordinary_prose(output: Console):
    """
    Asserts that both consoles the app carries render a message with no
    style of their own, leaving the `~/.netrc` path, the `401` status code,
    and the parentheses around it unstyled.
    """
    rendered = output.render_str(
        "rejected the login the urs.earthdata.nasa.gov entry in ~/.netrc supplies "
        "(401 Unauthorized)"
    )

    assert rendered.spans == []


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
