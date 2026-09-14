"""
Pins the `tidemark` command's contract, covering the version line, the help
text, the rejection of any token the app does not declare, and the login
command's call into `earthaccess`.
"""

from collections.abc       import Callable
from common.cli            import CliRun, invoke
from hypothesis            import example, given
from hypothesis.strategies import lists, text
from importlib.metadata    import version
from pytest                import MonkeyPatch, mark
from syrupy.assertion      import SnapshotAssertion
from unittest.mock         import Mock

from tidemark.cli import app


@mark.parametrize("flag", app.help_flags)
def test_help_flags_match_the_bare_invocation(
    flag    : str,
    run_cli : Callable[..., CliRun]
):
    """
    Asserts that every help flag the app declares produces what a bare
    invocation prints, exit status included.
    """
    assert run_cli(flag) == run_cli()


def test_help_text(run_cli: Callable[..., CliRun], snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = run_cli()

    assert result.code == 0
    assert result.output == snapshot


@example([""])
@given(
    lists(
        text().filter(lambda token: token not in app),
        min_size = 1
    )
)
def test_undeclared_tokens_are_rejected(
    run_cli : Callable[..., CliRun],
    argv    : list[str]
):
    """
    Asserts that any non-empty list of tokens the app does not declare, the
    empty token included, exits with the app's error status and names the
    unknown command.
    """
    result = run_cli(*argv)

    assert result.code == 1
    assert "Unknown command" in result.output


@mark.parametrize("flag", [*app.help_flags, *app.version_flags])
def test_help_and_version_flags_win_over_other_tokens(
    flag    : str,
    run_cli : Callable[..., CliRun]
):
    """
    Asserts that a help or version flag exits zero wherever it sits in the
    token list, even beside an undeclared token.
    """
    assert run_cli("bogus", flag).code == 0


def test_login_saves_a_prompted_login(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which saves a login typed at
    the prompt to `~/.netrc`.
    """
    login = Mock()
    monkeypatch.setattr("tidemark.cli.login", login)

    assert invoke("login").code == 0
    login.assert_called_once_with(persist=True)


def test_version_reports_installed_package(run_cli: Callable[..., CliRun]):
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = run_cli("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
