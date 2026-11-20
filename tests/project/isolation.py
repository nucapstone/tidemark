"""
Pins the isolation the suite keeps from the machine running it, covering
the shell variables each test starts without, the home directory it reads,
the block that stops a test without the `network` mark from opening a
connection, the mark that lets a `network` test open one, and the record
`shelved` reads again for a file a case rewrites and copies for each case.
"""

from collections.abc import Iterator
from os              import environ, utime
from pathlib         import Path
from pytest          import FixtureRequest, MonkeyPatch, fixture, mark, param, raises, warns
from pytest_socket   import SocketBlockedError
from socket          import create_connection
from sys             import modules
from tests.conftest  import Withheld, pytest_collection_modifyitems

from tidemark.site.citations.schemas import Bibliography


def cited(key: str) -> str:
    """
    Writes one data product under `key` as a whole BibTeX file.
    """
    fields = {
        "author"    : "{NOAA CO-OPS}",
        "shorthand" : "NOAA",
        "title"     : "Levels",
        "url"       : "https://example.org/api",
        "year"      : "2026"
    }
    lines = "".join(f"    {name} = {{{value}}},\n" for name, value in fields.items())

    return f"@dataset{{{key},\n{lines}}}\n"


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
    Asserts that a test without the `network` mark cannot open a connection,
    pytest-socket issuing a warning and then raising `SocketBlockedError` on
    the attempt.

    `create_connection` looks `getaddrinfo` up on the socket module each
    time it runs rather than binding it once at import, and that name is the
    one pytest-socket replaces when a test starts.
    """
    with warns(UserWarning), raises(SocketBlockedError):
        create_connection(("blocked.invalid", 80))


def test_home_is_an_empty_directory():
    """
    Asserts that `~` resolves to an empty directory, so no test reads the
    developer's `~/.netrc` or another dotfile.
    """
    assert list(Path.home().iterdir()) == []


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


def test_the_suite_loads_its_conftest_once():
    """
    Asserts that `tests/conftest.py` is loaded only as the `tests.conftest`
    module pytest registers, since importing it as `conftest` under
    `--import-mode=importlib` would load the file a second time.
    """
    assert "conftest" not in modules


@mark.parametrize(
    "group, held",
    [
        param("console", "a console prints color", id="console"),
        param("directories", "XDG convention", id="directories"),
        param("login", "NASA Earthdata login", id="login"),
        param("offline", "reaching the network", id="offline"),
        param("prompts", "confirmation prompt mise raises", id="prompts"),
        param("workflow", "GitHub Actions workflow run", id="workflow")
    ]
)
def test_each_group_carries_the_description_written_beneath_it(group: str, held: str):
    """
    Asserts that the description `Withheld` gives each group names the
    reason the variables in that group are cleared.
    """
    assert held in Withheld.model_fields[group].description


def test_the_terminal_reports_as_dumb():
    """
    Asserts that `TERM` reads as `dumb`, which stops a console writing to a
    real terminal from choosing a color system.
    """
    assert environ["TERM"] == "dumb"


@mark.usefixtures("shelved")
def test_a_file_rewritten_to_its_old_size_and_time_reads_afresh_through_shelved(
    tmp_path: Path
):
    """
    Asserts that `shelved` reads a file again once its bytes change, even
    where the rewrite keeps the size and the modification time the first
    read saw, as a copy keeping metadata or a coarse clock leaves them.
    """
    path = tmp_path / "references.bib"
    path.write_text(cited("noaa2024"), encoding="utf-8")
    Bibliography.read(path)
    held = path.stat()
    path.write_text(cited("noaa2025"), encoding="utf-8")
    utime(path, ns=(held.st_atime_ns, held.st_mtime_ns))

    assert list(Bibliography.read(path).datasets) == ["noaa2025"]


@mark.usefixtures("shelved")
def test_each_read_through_shelved_returns_a_record_of_its_own(tmp_path: Path):
    """
    Asserts that `shelved` returns an equal but distinct record on each read
    of an unchanged file, so no case changes the record another reads.
    """
    path = tmp_path / "references.bib"
    path.write_text(cited("noaa2024"), encoding="utf-8")
    first, second = Bibliography.read(path), Bibliography.read(path)

    assert first == second
    assert first is not second
    assert first.datasets["noaa2024"].names is not second.datasets["noaa2024"].names
