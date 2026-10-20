"""
Routes what Python's `logging` and `warnings` write into loguru, in
the process a command runs in and in each worker process it opens, so a
library's warning prints where `Screen` prints every log line:

- `InterceptHandler`, loguru's recipe handing a `logging` record to loguru
  at its own level, from the line that wrote it
- `route`, which hands loguru each record Python writes to standard error
  when no handler takes it and each warning Python shows
- `pool`, the pool of worker processes each command and step opens, whose
  workers each route theirs into the logger of the process that opened it
"""

import logging
import warnings

from concurrent.futures import ProcessPoolExecutor
from inspect            import currentframe
from loguru             import logger
from typing             import TYPE_CHECKING

if TYPE_CHECKING:
    from loguru import Logger


class InterceptHandler(logging.Handler):
    """
    Hands each `logging` record to loguru, at loguru's level of the same
    name where loguru declares one, from the frame that wrote it, as
    loguru's documentation sets out.
    """

    def emit(self, record: logging.LogRecord):
        """
        Logs `record` through loguru from the first frame outside `logging`.
        """
        try:
            level = logger.level(record.levelname).name
        except ValueError:
            level = record.levelno

        frame, depth = currentframe(), 0

        while frame and (depth == 0 or frame.f_code.co_filename == logging.__file__):
            frame  = frame.f_back
            depth += 1

        (
            logger.opt(depth=depth, exception=record.exc_info)
                  .log(level, record.getMessage())
        )


def pool() -> ProcessPoolExecutor:
    """
    Opens a pool of worker processes, one for each processor core, each
    started in Python's default context, spawn on macOS and forkserver on
    Linux, the context loguru makes a queued sink's queue in. Where this
    process routes the warnings Python shows, as every command's screen has
    it do, each worker starts by running `route` over this process's logger,
    whose queued sinks then take each line the worker logs, as loguru's
    documentation sets out for a pool.
    """
    if warnings.showwarning is warned:
        return ProcessPoolExecutor(initargs=(logger,), initializer=route)

    return ProcessPoolExecutor()


def route(parent: Logger = logger):
    """
    Makes `InterceptHandler` Python's handler of last resort, which takes
    a record of a warning or worse that no handler of its logger takes,
    and logs each warning Python shows through loguru, naming its category,
    from the line that raised it, each through `parent`, the logger of the
    process that opened the pool where a worker of `pool` runs it.
    """
    global logger

    logger               = parent
    logging.lastResort   = InterceptHandler(logging.WARNING)
    warnings.showwarning = warned


def warned(message: Warning | str, category: type[Warning], *_: object):  # prose: ignore[unsorted-positionals]
    """
    Logs one warning Python shows as `Category: message` at loguru's warning
    level, from the frame that raised it, in place of writing it to standard
    error.
    """
    logger.opt(depth=2).warning("{}: {}", category.__name__, message)
