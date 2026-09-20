"""
Holds the `--verbose` flag that `tidemark run` and `tidemark cache` share:

- `Verbose`, the annotation each command gives the flag, so the help a
  reader sees is written once rather than once per command
- `listen`, which sends the records the analysis steps write to standard
  error while the flag is set, and sends them nowhere while it is not

The help sits in the annotation rather than in a command's `Args` block,
because the formatter pads the names in an `Args` block of more than one
entry so that they align, `docstring_parser` reads that padding as part of
the name, and the padded name then matches no parameter, so cyclopts prints
an empty help cell for every entry in the block.
"""

from cyclopts import Parameter
from loguru   import logger
from typing   import Annotated

type Verbose = Annotated[
    bool,
    Parameter(help="Print the records the analysis steps write to standard error.")
]


def listen(verbose: bool) -> int | None:
    """
    Removes every place loguru writes its records, then, when `verbose` is
    set, adds standard error as the one place it writes them. Returns the
    identifier loguru gives that place, or `None` when `verbose` is not set.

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
