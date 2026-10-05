"""
Opens the pool of processes `tidemark fetch swot` settles each pass on and
the tracks step reads the passes on.
"""

from concurrent.futures import ProcessPoolExecutor, process
from contextlib         import suppress


def processes() -> ProcessPoolExecutor:
    """
    Opens a `ProcessPoolExecutor` on every processor core, reading a
    `PermissionError` from its check of the system's semaphore limit as a
    limit that cannot be known.

    The executor runs `process._check_system_limits` as it is constructed,
    and the check reads `os.sysconf("SC_SEM_NSEMS_MAX")`, which the Seatbelt
    profile of Claude Code's sandbox refuses on macOS. The construction runs
    the check through a wrapper that drops that refusal, and the module's
    own check is back in place once it returns. Reading a refused limit
    as unknown is the change python/cpython#155912 proposes for the check,
    which reads an unavailable limit the same way, and the wrapper stands
    until a 3.14 release carries it.
    """
    check = process._check_system_limits

    def tolerated():
        """
        Runs the module's check, dropping the `PermissionError` a refused
        read of the semaphore limit raises.
        """
        with suppress(PermissionError):
            check()

    process._check_system_limits = tolerated
    try:
        return ProcessPoolExecutor()
    finally:
        process._check_system_limits = check
