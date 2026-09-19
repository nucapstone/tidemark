"""
Pins what the `tidemark` command itself defines, meaning the help text its
docstrings render and the version its metadata carries.
"""

from common.cli         import invoke
from importlib.metadata import version
from syrupy.assertion   import SnapshotAssertion


def test_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = invoke()

    assert result.code == 0
    assert result.output == snapshot


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
