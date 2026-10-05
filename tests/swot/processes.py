"""
Pins that `processes` opens its pool where reading the system's semaphore
limit raises `PermissionError`, as Claude Code's sandbox makes it on macOS.
"""

from collections.abc    import Callable
from concurrent.futures import ProcessPoolExecutor
from contextlib         import AbstractContextManager, nullcontext
from os                 import sysconf
from pytest             import MonkeyPatch, mark, param, raises

from tidemark.swot.processes import processes


def refused(name: str) -> int:
    """
    Raises the `PermissionError` the sandbox makes `os.sysconf` raise for
    the semaphore limit, and reads every other name as `os.sysconf` does.
    """
    if name == "SC_SEM_NSEMS_MAX":
        raise PermissionError(1, "Operation not permitted")
    return sysconf(name)


@mark.parametrize(
    ("opened", "outcome"),
    [
        param(ProcessPoolExecutor, raises(PermissionError), id="the-executor-alone"),
        param(processes, nullcontext(), id="the-executor-processes-opens")
    ]
)
def test_a_refused_read_of_the_semaphore_limit_still_opens_the_pool(
    monkeypatch : MonkeyPatch,
    opened      : Callable[[], ProcessPoolExecutor],
    outcome     : AbstractContextManager
):
    """
    Pins that the executor alone raises where `os.sysconf` refuses the
    semaphore limit, whereas `processes` reads the refusal as an unknown
    limit and opens the pool.
    """
    monkeypatch.setattr("concurrent.futures.process._system_limits_checked", False)
    monkeypatch.setattr("os.sysconf", refused)

    with outcome, opened() as cores:
        assert isinstance(cores, ProcessPoolExecutor)
