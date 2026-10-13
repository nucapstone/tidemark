"""
Holds the `--verbose` flag every command that reaches the analysis steps
shares, and the route by which what Python's `logging` and `warnings` write
reaches loguru:

- `Verbose`, the annotation each command gives the flag, so the help a
  reader sees is written once rather than once per command
- `InterceptHandler`, loguru's recipe handing a `logging` record to loguru
  at its own level, from the line that wrote it
- `route`, which hands loguru each record Python writes to standard error
  when no handler takes it and each warning Python shows, so a library's
  warning prints where `Screen` prints every log line

The help sits in the annotation rather than in a command's `Args` block,
because the formatter pads the names in an `Args` block of more than one
entry so that they align, `docstring_parser` reads that padding as part of
the name, and the padded name then matches no parameter, so cyclopts prints
an empty help cell for every entry in the block.
"""

import logging
import warnings

from cyclopts import Parameter
from inspect  import currentframe
from loguru   import logger
from typing   import Annotated

type Verbose = Annotated[
    bool,
    Parameter(help="Print the log lines the analysis steps write to standard error.")
]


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


def route():
    """
    Makes `InterceptHandler` Python's handler of last resort, which takes
    a record of a warning or worse that no handler of its logger takes, and
    logs each warning Python shows through loguru, naming its category, from
    the line that raised it.
    """
    logging.lastResort   = InterceptHandler(logging.WARNING)
    warnings.showwarning = warned


def warned(message: Warning | str, category: type[Warning], *_: object):  # prose: ignore[unsorted-positionals]
    """
    Logs one warning Python shows as `Category: message` at loguru's warning
    level, from the frame that raised it, in place of writing it to standard
    error.
    """
    logger.opt(depth=2).warning("{}: {}", category.__name__, message)
