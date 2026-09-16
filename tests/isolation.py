"""
Pins the isolation the suite keeps from the machine running it, covering
the shell variables each test starts without, the home directory it reads,
the block that stops a test without the `network` mark from opening a
connection, and the mark that lets a `network` test open one.
"""

from collections.abc import Iterator
from conftest        import pytest_collection_modifyitems
from os              import environ
from pathlib         import Path
from pytest          import FixtureRequest, MonkeyPatch, fixture, mark, raises
from socket          import create_connection


def test_a_network_test_gets_the_mark_that_opens_the_socket(request: FixtureRequest):
    """
    Asserts that the collection hook in `tests/conftest.py` gives a test
    carrying the `network` mark pytest-socket's `enable_socket` mark, which
    lets that test open a connection.
    """
    request.node.add_marker(mark.network)
    pytest_collection_modifyitems([request.node])

    assert request.node.get_closest_marker("enable_socket")


def test_a_socket_stays_closed_outside_the_network_mark():
    """
    Asserts that a test without the `network` mark fails when it tries to
    open a connection.

    pytest-socket 0.8.1 issues a warning inside
    `SocketBlockedError.__init__` before it raises that error, and because
    `[tool.pytest]` sets `filterwarnings = ["error"]`, the warning is what
    reaches the caller.

    `create_connection` looks `getaddrinfo` up on the socket module each
    time it runs rather than binding it once at import, and that name is the
    one pytest-socket replaces when a test starts.
    """
    with raises(UserWarning, match="A test tried to use socket"):
        create_connection(("blocked.invalid", 80))


def test_home_is_an_empty_directory():
    """
    Asserts that `~` resolves to an empty directory, so no test reads the
    developer's `~/.netrc` or another dotfile.
    """
    assert list(Path.home().iterdir()) == []


@fixture(
    params = [
        "CLICOLOR", "COLORTERM", "COLUMNS", "EARTHDATA_PASSWORD",
        "EARTHDATA_TOKEN", "EARTHDATA_USERNAME", "FORCE_COLOR", "GITHUB_STEP_SUMMARY",
        "LINES", "NETRC", "NO_COLOR", "TTY_COMPATIBLE",
        "TTY_INTERACTIVE", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"
    ],
    scope = "module"
)
def name(request: FixtureRequest) -> Iterator[str]:
    """
    Sets the variable `request.param` names and yields that name.

    A module-scoped fixture runs before the function-scoped `environment`
    fixture, so the variable is set on every machine by the time
    `environment` clears it, a CI runner that never sets it included.
    """
    with MonkeyPatch.context() as patch:
        patch.setenv(request.param, "1")
        yield request.param


def test_the_shell_carries_no_variable_that_changes_a_result(name: str):
    """
    Asserts that none of these variables reaches a test, covering the ones
    a console reads before it decides whether to print color and how wide
    the terminal is, the ones that hold a NASA Earthdata login, the file a
    GitHub Actions runner adds to a run's summary page, and the ones naming
    where a tool keeps its configuration, data, and state.
    """
    assert name not in environ


def test_the_terminal_reports_as_dumb():
    """
    Asserts that `TERM` reads as `dumb`, which stops a console writing to a
    real terminal from choosing a color system.
    """
    assert environ["TERM"] == "dumb"
