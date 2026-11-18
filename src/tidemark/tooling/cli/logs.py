"""
Holds `Verbose`, the annotation each command that reaches the analysis steps
gives its `--verbose` flag, so the help a reader sees is written once rather
than once per command.
"""

from cyclopts import Parameter
from typing   import Annotated

type Verbose = Annotated[
    bool,
    Parameter(help="Print the log lines the analysis steps write to standard error.")
]
