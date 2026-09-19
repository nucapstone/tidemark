"""
Holds what the `--verbose` flag does on `tidemark run` and `tidemark cache`,
which is to send the records the analysis steps write to standard error.
"""

from loguru import logger


def listen(verbose: bool) -> int | None:
    """
    Removes every place loguru writes its records, then, when `verbose` is
    set, adds standard error as the one place it writes them. Returns the
    identifier loguru returns for that place, or `None` when `verbose` is
    not set.

    Standard error is read inside the call rather than imported beside the
    module, so the records reach whatever stream is current when a command
    runs rather than the one that was current when this module loaded.

    Args:
        verbose: Whether the records the analysis steps write reach the
                 terminal.
    """
    from sys import stderr

    logger.remove()

    return logger.add(stderr, level="DEBUG") if verbose else None
