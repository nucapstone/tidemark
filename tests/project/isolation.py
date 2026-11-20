"""
Pins the isolation the suite keeps from the machine running it, covering
the plugin the root conftest registers, the shell variables each test starts
without, the terminal it reports, the home directory it reads, the block
that stops a test without the `network` mark from opening a connection,
the mark that lets a `network` test open one, and the Unix socket a process
pool's `forkserver` opens.
"""

from collections.abc  import Iterator
from common.isolation import Withheld, pytest_collection_modifyitems
from os               import environ
from pathlib          import Path
from pytest           import FixtureRequest, MonkeyPatch, fixture, mark, param, raises, warns
from pytest_socket    import SocketBlockedError
from socket           import AF_UNIX, create_connection, socketpair


def test_a_network_test_gets_the_mark_that_opens_the_socket(request: FixtureRequest):
    """
    Asserts that the collection hook in `common.isolation` gives a test
    carrying the `network` mark pytest-socket's `enable_socket` mark, which
    lets that test open a connection.
    """
    request.node.add_marker(mark.network)
    pytest_collection_modifyitems([request.node])

    assert request.node.get_closest_marker("enable_socket")


def test_a_socket_stays_closed_outside_the_network_mark():
    """
    Asserts that a test without the `network` mark cannot open a connection,
    pytest-socket issuing a warning and then raising `SocketBlockedError` on
    the attempt.

    `create_connection` looks `getaddrinfo` up on the socket module each
    time it runs rather than binding it once at import, and that name is the
    one pytest-socket replaces when a test starts.
    """
    with warns(UserWarning), raises(SocketBlockedError):
        create_connection(("blocked.invalid", 80))


def test_a_unix_socket_stays_open_for_a_process_pool():
    """
    Asserts that a pair of Unix sockets opens and carries bytes between its
    ends, since `--allow-unix-socket` leaves them open for the `forkserver`
    a process pool starts.
    """
    sent, received = socketpair(AF_UNIX)

    with sent, received:
        sent.sendall(b"ready")

        assert received.recv(5) == b"ready"


def test_home_is_an_empty_directory():
    """
    Asserts that `~` resolves to an empty directory, so no test reads the
    developer's `~/.netrc` or another dotfile.
    """
    assert list(Path.home().iterdir()) == []


def test_the_root_conftest_registers_the_isolation_plugin(request: FixtureRequest):
    """
    Asserts that pytest holds `common.isolation` as a plugin, the entry the
    root conftest's `pytest_plugins` names, so its collection hook runs on
    every test the suite collects.
    """
    assert request.config.pluginmanager.hasplugin("common.isolation")


@fixture(
    params = [
        param(
            name,
            id = f"{group}-{name}"
        ) for group, names in Withheld() for name in names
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
    with MonkeyPatch.context() as patched:
        patched.setenv(request.param, "1")
        yield request.param


def test_the_shell_carries_no_variable_that_changes_a_result(name: str):
    """
    Asserts that no variable `Withheld` names reaches a test, each case
    named for the group the variable sits in.
    """
    assert name not in environ


@mark.parametrize(("variable", "value"), [("COLUMNS", "80"), ("TERM", "dumb")])
def test_the_terminal_reports_one_width_and_no_color_system(variable: str, value: str):
    """
    Asserts that `TERM` reads as `dumb`, which stops a console writing to a
    real terminal from choosing a color system, and that `COLUMNS` reads as
    `80`, so a console lays its lines out at one width.
    """
    assert environ[variable] == value
