"""
Pins that `processes` opens its pool where reading the system's semaphore
limit raises `PermissionError`, as Claude Code's sandbox makes it on macOS,
while a limit it can read still stops the pool as the executor's own check
stops it.
"""

from collections.abc    import Callable
from concurrent.futures import ProcessPoolExecutor, process
from contextlib         import AbstractContextManager, nullcontext
from os                 import sysconf
from pytest             import FixtureRequest, MonkeyPatch, fixture, mark, param, raises

from tidemark.swot.processes import processes


def refused(name: str) -> int:
    """
    Raises the `PermissionError` the sandbox makes `os.sysconf` raise for
    the semaphore limit, and reads every other name as `os.sysconf` does.
    """
    if name == "SC_SEM_NSEMS_MAX":
        raise PermissionError(1, "Operation not permitted")
    return sysconf(name)


def scarce(name: str) -> int:
    """
    Reads the semaphore limit as 100, below the 256 the executor's check
    requires, and reads every other name as `os.sysconf` does.
    """
    return 100 if name == "SC_SEM_NSEMS_MAX" else sysconf(name)


@fixture
def limit(monkeypatch: MonkeyPatch, request: FixtureRequest):
    """
    Starts the case on a fresh check of the semaphore limit, which reads the
    limit through the `os.sysconf` stand-in the case names.
    """
    monkeypatch.setattr(process, "_system_limits_checked", False)
    monkeypatch.setattr(process, "_system_limited", None)
    monkeypatch.setattr(process.os, "sysconf", request.param)


@mark.parametrize(
    ("opened", "limit", "outcome"),
    [
        param(
            ProcessPoolExecutor,
            refused,
            raises(PermissionError),
            id = "the-executor-alone-refused"
        ),
        param(processes, refused, nullcontext(), id="processes-refused"),
        param(
            processes,
            scarce,
            raises(NotImplementedError),
            id = "processes-below-the-limit"
        )
    ],
    indirect = ["limit"]
)
@mark.usefixtures("limit")
def test_only_a_refused_read_of_the_semaphore_limit_opens_the_pool(
    opened  : Callable[[], ProcessPoolExecutor],
    outcome : AbstractContextManager
):
    """
    Pins that the executor alone raises where `os.sysconf` refuses the
    semaphore limit, that `processes` reads the refusal as an unknown limit
    and opens the pool, and that `processes` still stops on a limit below
    the one the check requires, putting the module's check back each time.
    """
    with outcome, opened() as cores:
        assert isinstance(cores, ProcessPoolExecutor)

    assert process._check_system_limits.__qualname__ == "_check_system_limits"
