"""
Pins the route into loguru, covering the warnings Python's `logging` and
`warnings` write in this process and in each worker of the pool it opens.
"""

from logging  import DEBUG, WARNING, getLogger
from loguru   import logger
from os       import getpid
from pytest   import MonkeyPatch, mark, param
from sys      import stderr
from warnings import warn

from tidemark.identity.logs import pool, route


@mark.parametrize(
    "level, named",
    [param(WARNING, "WARNING", id="warning"), param(35, "Level 35", id="unnamed")]
)
def test_a_library_warning_no_handler_takes_reaches_loguru_from_its_own_line(
    level       : int,
    logged      : list[str],
    monkeypatch : MonkeyPatch,
    named       : str
):
    """
    Asserts that a warning a library's logger writes where no handler takes
    it, which Python's handler of last resort would write to standard error,
    reaches loguru from the function that wrote it, at loguru's level of
    the same name or, where loguru names none, at the same number, carrying
    the exception it was written with, and that a debug line the library's
    logger passes on still reaches nothing.

    Empties the root logger's handlers first, because pytest keeps its own
    there and `Logger.callHandlers` reaches the handler of last resort only
    when it finds none.
    """
    library = getLogger("library")
    monkeypatch.setattr(getLogger(), "handlers", [])
    monkeypatch.setattr(library, "level", DEBUG)
    route()
    library.debug("a line no handler takes")
    library.log(level, "a warning no handler takes", exc_info=ValueError("unread"))

    [line] = logged

    assert (line.record["level"].name, line.record["function"]) == (
        named,
        "test_a_library_warning_no_handler_takes_reaches_loguru_from_its_own_line"
    )
    assert line.record["message"] == "a warning no handler takes"
    assert line.record["exception"].type is ValueError


@mark.usefixtures("logged")
def test_a_pool_opened_where_no_warning_is_routed_hands_its_workers_nothing():
    """
    Asserts that a pool opened where this process does not route the
    warnings Python shows starts each worker without this process's logger,
    so it opens beside a sink that cannot be pickled, as loguru's own sink
    on standard error cannot.
    """
    logger.add(stderr)

    with pool() as cores:
        assert cores.submit(abs, -1).result() == 1


@mark.filterwarnings("always::UserWarning")
def test_a_warning_python_shows_reaches_loguru_naming_its_category(logged: list[str]):
    """
    Asserts that a warning Python shows reaches loguru at its warning level
    as its category beside its message, from the function that raised it.
    """
    route()
    warn("a warning a library raised", UserWarning, stacklevel=1)

    [line] = logged

    assert (line.record["level"].name, line.record["function"]) == (
        "WARNING", "test_a_warning_python_shows_reaches_loguru_naming_its_category"
    )
    assert line.record["message"] == "UserWarning: a warning a library raised"


@mark.parametrize("logged", [True], ids=["queued"], indirect=True)
def test_a_warning_a_worker_shows_reaches_this_process_naming_its_category(
    logged: list[str]
):
    """
    Asserts that once this process routes the warnings Python shows, a
    warning a worker of the pool it opens shows reaches the queued sink of
    this process from the worker, naming its category.
    """
    route()

    with pool() as cores:
        cores.submit(warn, "a warning a worker raised", UserWarning).result()

    logger.complete()

    [line] = logged

    assert line.record["message"] == "UserWarning: a warning a worker raised"
    assert line.record["process"].id != getpid()
