"""
Defines the work a test hands a worker process, each function importable
there by its module's name, as a function a test module defines is not.
"""

from collections.abc import Collection
from loguru          import logger
from os              import getpid
from pathlib         import Path
from signal          import SIGKILL, raise_signal

from tidemark.tooling.repo.replays import Check


def killed(checkout: Path, *, checked_keys: Collection[str] = ()):
    """
    Stands in for `prove_in_process` by ending its own process with
    `SIGKILL`.
    """
    raise_signal(SIGKILL)


def proved(
    checkout     : Path,
    *,
    checked_keys : Collection[str] = ()
) -> tuple[list[Check], list[str], list[str]]:
    """
    Stands in for `prove_in_process` with one passing check.

    Returns:
        The check, whose one line is the id of the process it ran in, with no
        failed restage and no drawn key.
    """
    return [Check(command="unified", lines=[str(getpid())], passed=True)], [], []


def worked():
    """
    Logs one warning through loguru's own logger, from a module that neither
    imports `tidemark.site.identity.logs` nor receives a logger.
    """
    logger.warning("a line a worker logged")
