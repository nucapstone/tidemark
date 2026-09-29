"""
Holds the `--verbose` flag every command that reaches the analysis
steps shares:

- `Verbose`, the annotation each command gives the flag, so the help a
  reader sees is written once rather than once per command
- `listen`, which sends the log lines the analysis steps write to standard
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
    Parameter(help="Print the log lines the analysis steps write to standard error.")
]


def listen(verbose: bool):
    """
    Removes every place loguru writes its log lines, then, when `verbose` is
    set, adds standard error as the one place it writes them.

    Standard error is read inside the call rather than imported beside the
    module, so the log lines reach whatever stream is current when a command
    runs rather than the one that was current when this module loaded.

    Args:
        verbose: Whether the log lines the analysis steps write reach the
                 terminal.
    """
    from sys import stderr

    logger.remove()

    if verbose:
        logger.add(stderr, level="DEBUG")
