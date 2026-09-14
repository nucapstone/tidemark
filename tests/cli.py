"""
Pins the `tidemark` command's contract, covering the help text, the version
line, and the login command's call into `earthaccess`.
"""

from common.cli         import invoke
from importlib.metadata import version
from pathlib            import Path
from syrupy.assertion   import SnapshotAssertion
from unittest.mock      import patch


def test_clean_empties_the_data_root(tmp_path: Path):
    """
    Asserts that `tidemark clean`, which the `data:clean` task runs, exits
    zero and removes a fetched directory from `data/`.
    """
    (tmp_path / "swot").mkdir()

    with patch("tidemark.cache.data", tmp_path):
        assert invoke("clean").code == 0

    assert list(tmp_path.iterdir()) == []


def test_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = invoke()

    assert result.code == 0
    assert result.output == snapshot


def test_login_saves_a_prompted_login():
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        assert invoke("login").code == 0

    login.assert_called_once_with(persist=True)


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
