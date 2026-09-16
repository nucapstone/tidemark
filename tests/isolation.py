"""
Pins the isolation the suite keeps from the machine running it, covering
the shell variables each test starts without, the home directory it reads,
and the block that stops a test without the `network` mark from opening
a connection.
"""

from os      import environ
from pathlib import Path
from pytest  import FixtureRequest, mark, raises
from socket  import create_connection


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


def test_an_item_outside_the_network_mark_carries_no_socket_mark(
    request: FixtureRequest
):
    """
    Asserts that the collection hook adds no `enable_socket` mark to a test
    that does not carry the `network` mark, which is what leaves that test
    unable to open a connection.
    """
    assert request.node.get_closest_marker("enable_socket") is None


def test_home_holds_none_of_the_running_account_files():
    """
    Asserts that `~` resolves to an empty directory, so no test reads the
    developer's `~/.netrc` or another dotfile.
    """
    assert list(Path.home().iterdir()) == []


@mark.parametrize(
    "name",
    [
        "CLICOLOR", "COLORTERM", "COLUMNS", "EARTHDATA_PASSWORD",
        "EARTHDATA_TOKEN", "EARTHDATA_USERNAME", "FORCE_COLOR", "LINES",
        "NETRC", "NO_COLOR", "TTY_COMPATIBLE", "TTY_INTERACTIVE",
        "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"
    ]
)
def test_the_shell_carries_no_variable_that_changes_a_result(name: str):
    """
    Asserts that none of these variables reaches a test, covering the ones
    a console reads before it decides whether to print color and how wide
    the terminal is, the ones that hold a NASA Earthdata login, and the ones
    naming where a tool looks for its own configuration files.
    """
    assert name not in environ


def test_the_terminal_reports_as_dumb():
    """
    Asserts that `TERM` reads as `dumb`, which stops a console writing to a
    real terminal from choosing a color system.
    """
    assert environ["TERM"] == "dumb"
