"""
Holds `Verbose`, the annotation each command that reaches the analysis steps
gives its `--verbose` flag, so the help a reader sees is written once rather
than once per command.

The help sits in the annotation rather than in a command's `Args` block,
because the formatter pads the names in an `Args` block of more than one
entry so that they align, `docstring_parser` reads that padding as part of
the name, and the padded name then matches no parameter, so cyclopts prints
an empty help cell for every entry in the block.
"""

lazy from cyclopts import Parameter
lazy from typing   import Annotated

type Verbose = Annotated[
    bool,
    Parameter(help="Print the log lines the analysis steps write to standard error.")
]
