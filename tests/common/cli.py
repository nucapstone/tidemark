"""
Holds the runner the command's tests share and the record it returns.
"""

from dataclasses  import dataclass
from io           import StringIO
from pytest       import raises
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
        Returns the output with every run of whitespace, line breaks
        included, collapsed to one space, so a test compares against one
        line whatever width the console wrapped it to.
        """
        return " ".join(self.output.split())


def invoke(*argv: str) -> CliRun:
    """
    Runs `tidemark` with `argv` through a rich console that writes to one
    buffer, eighty columns wide with every ANSI style off, and reads the
    exit status from the `SystemExit` the app raises after every invocation,
    whether it ran a command, printed the help or the version, or rejected
    a token.
    """
    buffer  = StringIO()
    console = Console(color_system=None, file=buffer, width=80)

    with raises(SystemExit) as exit:
        app(argv, console=console, error_console=console)

    return CliRun(code=exit.value.code, output=buffer.getvalue())
