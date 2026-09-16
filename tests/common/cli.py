"""
Holds the runner the command's tests share and the record it returns.
"""

from dataclasses  import dataclass
from io           import StringIO
from rich.console import Console

from tidemark.cli import app


@dataclass(frozen=True)
class CliRun:
    """
    Holds what one `tidemark` invocation produced.
    """

    code   : int
    output : str

    @property
    def unwrapped(self) -> str:
        """
        Returns the output with the console's line breaks collapsed, so a
        test compares against one line whatever width it was wrapped to.
        """
        return " ".join(self.output.split())


def invoke(*argv: str) -> CliRun:
    """
    Runs `tidemark` with `argv` through a rich console that writes to one
    buffer, eighty columns wide with every ANSI style off, treating the
    `SystemExit` the app raises for help, version, and a rejected token as
    the status it carries.
    """
    buffer  = StringIO()
    console = Console(color_system=None, file=buffer, width=80)

    try:
        app(argv, console=console, error_console=console)
        code = 0
    except SystemExit as exit:
        code = exit.code

    return CliRun(code=code, output=buffer.getvalue())
