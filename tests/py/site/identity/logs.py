"""
Pins the route into loguru, covering the warnings Python's `logging` and
`warnings` write in this process and in each worker of the pool it opens,
and the one BLAS and one Polars thread each worker starts on.
"""

import multiprocessing

from collections.abc import Callable
from common.workers  import worked
from functools       import partial
from logging         import DEBUG, WARNING, getLogger
from loguru          import logger
from os              import getenv, getpid
from pytest          import MonkeyPatch, mark, param
from sys             import stderr
from warnings        import warn

from tidemark.site.identity.logs import pool, route

pytestmark = mark.reads("src/tidemark")


@mark.parametrize("method", ["forkserver", "spawn"])
def test_each_worker_of_a_pool_starts_on_one_blas_thread(
    method      : str,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a worker of a pool started by `method` reads `1` from each
    thread limit OpenBLAS, OpenMP, MKL, and Accelerate's vecLib read at
    their load, whatever limit this process held before opening the pool.
    """
    limits = (
        "MKL_NUM_THREADS", "OMP_NUM_THREADS",
        "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"
    )

    for limit in limits:
        monkeypatch.setenv(limit, "8")

    monkeypatch.setattr(
        multiprocessing,
        "get_context",
        partial(multiprocessing.get_context, method)
    )

    with pool() as cores:
        assert set(cores.map(getenv, limits)) == {"1"}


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
@mark.parametrize(
    "written, said",
    [
        param(
            partial(warn, "a warning a worker raised", UserWarning),
            "UserWarning: a warning a worker raised",
            id = "warning"
        ),
        param(
            partial(getLogger("library").warning, "a record a worker wrote"),
            "a record a worker wrote",
            id = "record"
        ),
        param(worked, "a line a worker logged", id="line")
    ]
)
def test_a_warning_record_or_line_a_worker_writes_reaches_this_process(
    logged  : list[str],
    said    : str,
    written : Callable[[], None]
):
    """
    Asserts that once this process routes the warnings Python shows, a
    warning a worker of the pool it opens shows, named by its category,
    a record of a warning a library's logger writes in the worker where
    no handler takes it, and a line any module of the worker logs through
    loguru each reach the queued sink of this process from the worker.
    """
    route()

    with pool() as cores:
        cores.submit(written).result()

    logger.complete()

    [line] = logged

    assert line.record["message"] == said
    assert line.record["process"].id != getpid()


@mark.parametrize("method", ["forkserver", "spawn"])
def test_each_worker_of_a_pool_starts_on_one_polars_thread(
    method      : str,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a worker of a pool started by `method` reads `1` from each
    thread limit Polars and Rayon read at their load, whatever limit this
    process held before opening the pool.
    """
    limits = ("POLARS_MAX_THREADS", "RAYON_NUM_THREADS")

    for limit in limits:
        monkeypatch.setenv(limit, "8")

    monkeypatch.setattr(
        multiprocessing,
        "get_context",
        partial(multiprocessing.get_context, method)
    )

    with pool() as cores:
        assert set(cores.map(getenv, limits)) == {"1"}
