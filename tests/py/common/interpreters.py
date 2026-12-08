"""
Starts a fresh interpreter of the environment, which runs the startup entry
point the package installs, for the tests reading what it starts under and
what a command or an import loads.
"""

from collections.abc import Mapping
from subprocess      import CompletedProcess, run
from sys             import executable


def loaded(program: str) -> set[str]:
    """
    Runs `program` in a fresh interpreter of the environment.

    Returns:
        The name of every module the interpreter holds once `program` ends.
    """
    return {
        *started(
            program = "import atexit, sys; "
            "atexit.register(lambda: print(*sys.modules, file=sys.stderr)); "
            + program
        ).stderr.split()
    }


def started(
    program : str,
    *flags  : str,
    env     : Mapping[str, str] | None = None
) -> CompletedProcess[str]:
    """
    Runs `program` in a fresh interpreter of the environment under `flags`,
    writing no bytecode, in `env` where one is given and in this process's
    environment otherwise.

    Returns:
        The finished process, its output captured as text.
    """
    return run(
        [executable, "-B", *flags, "-c", program],
        capture_output = True,
        check          = True,
        env            = env,
        text           = True
    )
