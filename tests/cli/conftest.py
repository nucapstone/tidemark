"""
Defines the fixtures the command tests share, meaning `authenticate`, the
mock standing in for every source of a NASA Earthdata login, and `terminal`,
which attaches a terminal to the login prompt a command opens where no login
is saved.
"""

from collections.abc import Iterator
from importlib       import import_module
from pytest          import FixtureRequest, MonkeyPatch, fixture
from types           import SimpleNamespace
from unittest.mock   import MagicMock, patch


@fixture
def authenticate() -> Iterator[MagicMock]:
    """
    Replaces the `authenticate` function that `tidemark.cli.login` imports
    from `earthaccess` with a mock built from its signature, and yields the
    mock, whose return values a test sets and whose calls a test reads.
    """
    with patch.object(
        import_module("tidemark.cli.login"),
        "authenticate",
        autospec = True
    ) as mock:
        yield mock


@fixture
def terminal(monkeypatch: MonkeyPatch, request: FixtureRequest):
    """
    Attaches a terminal to the standard input `tidemark.cli.login` reads,
    and makes the prompt `tidemark login earthdata` opens there end on
    the value a case names through an indirect parameter, the line a login
    prints or the status 1 a rejected one exits with.
    """
    module = import_module("tidemark.cli.login")
    monkeypatch.setattr(module, "stdin", SimpleNamespace(isatty=lambda: True))
    monkeypatch.setattr(module, "earthdata", lambda: request.param)
