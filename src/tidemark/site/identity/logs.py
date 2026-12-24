"""
Routes what Python's `logging` and `warnings` write into loguru, in
the process a command runs in and in each worker process it opens, so a
library's warning prints where `Screen` prints every log line:

- `InterceptHandler`, loguru's recipe handing a `logging` record to loguru
  at its own level, from the line that wrote it
- `route`, which hands loguru each record Python writes to standard error
  when no handler takes it and each warning Python shows
- `routed`, a pool of worker processes that route theirs into the logger of
  the process that opened it, where that process routes its own
- `pool`, the `routed` pool each command and step opens, whose workers each
  start on one BLAS and one Polars thread
"""

import logging
import warnings

from concurrent.futures import ProcessPoolExecutor
from inspect            import currentframe
from loguru             import Logger, logger
from multiprocessing.context import BaseContext
from os import environ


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
    Opens a pool of worker processes through `routed`, one for each
    processor core, each started in Python's default context, spawn on macOS
    and forkserver on Linux, the context loguru makes a queued sink's queue
    in.

    Each worker loads NumPy and Polars on its own, whose BLAS (OpenBLAS
    on Linux, Accelerate on macOS) and Rayon pool otherwise open a thread
    for each core in every worker. The thread limits each BLAS and Polars
    read at their load, `1` for OpenBLAS, OpenMP, MKL, Accelerate's
    vecLib, `POLARS_MAX_THREADS`, and `RAYON_NUM_THREADS`, are set in this
    process's environment and left there, since a spawned worker copies that
    environment at its start and the forkserver copies it once at the first
    worker's.
    """
    environ.update(
        dict.fromkeys(
            (
                "MKL_NUM_THREADS", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS",
                "POLARS_MAX_THREADS", "RAYON_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"
            ),
            "1"
        )
    )

    return routed()


def route(parent: Logger = logger):
    """
    Makes `InterceptHandler` Python's handler of last resort, which takes
    a record of a warning or worse that no handler of its logger takes, and
    logs each warning Python shows through loguru, naming its category, from
    the line that raised it. It first installs `parent` as the logger of
    this process, which in a worker of `routed` is the logger of the process
    that opened the pool, so each line any module of the worker logs reaches
    that process's sinks.
    """
    parent.reinstall()
    logging.lastResort   = InterceptHandler(logging.WARNING)
    warnings.showwarning = warned


def routed(
    *,
    context : BaseContext | None = None,
    workers : int | None         = None
) -> ProcessPoolExecutor:
    """
    Opens a pool of `workers` processes, or one for each processor core,
    started in `context` or else Python's default. Where this process
    routes the warnings Python shows, as every command's screen has it
    do, each worker starts by running `route` over this process's logger,
    whose queued sinks then take each line the worker logs, as loguru's
    documentation sets out for a pool.
    """
    if warnings.showwarning is warned:
        return ProcessPoolExecutor(
            workers,
            context,
            initargs    = (logger,),
            initializer = route
        )

    return ProcessPoolExecutor(workers, context)


def warned(message: Warning, *_: object):
    """
    Logs one warning Python shows as `Category: message` at loguru's warning
    level, from the frame that raised it, in place of writing it to standard
    error, naming the category by the type of `message`, the instance of it
    Python hands `warnings.showwarning`.
    """
    logger.opt(depth=2).warning("{}: {}", type(message).__name__, message)
