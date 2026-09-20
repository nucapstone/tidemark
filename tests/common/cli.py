"""
Holds the runner the command's tests share and the record it returns.
"""

from dataclasses  import dataclass
from pytest       import raises
from rich.console import Console

from tidemark.cli import app


@dataclass(frozen=True)
class CliRun:
    """
    Holds what one `tidemark` invocation produced, with the line it returned
    kept apart from the message it wrote, since a shell reads the two from
    different streams.
    """

    code   : int
    errors : str
    output : str

    @property
    def reported(self) -> str:
        """
        Returns the message written to the error console with every run of
        whitespace, line breaks included, collapsed to one space.
        """
        return " ".join(self.errors.split())

    @property
    def unwrapped(self) -> str:
        """
        Returns the line returned on the output console with every run of
        whitespace, line breaks included, collapsed to one space, so a test
        compares against one line whatever width the console wrapped it to.
        """
        return " ".join(self.output.split())


def invoke(*argv: str) -> CliRun:
    """
    Runs `tidemark` with `argv` through two rich consoles, one for each
    stream, so a test reads the line the command returned apart from the
    message it wrote. Each console is captured, is eighty columns wide, and
    carries the emoji, highlight, and markup settings the app builds its own
    console with, so a test reads the line a terminal would show.

    Reads the exit status from the `SystemExit` the app raises after every
    invocation, whether it ran a command, printed the help or the version,
    or refused a token.
    """
    console = Console(
        emoji     = False,
        highlight = False,
        markup    = False,
        width     = 80
    )
    error_console = Console(
        emoji     = False,
        highlight = False,
        markup    = False,
        width     = 80
    )

    with (
        raises(SystemExit) as exit,
        console.capture() as printed,
        error_console.capture() as written
    ):
        app(argv, console=console, error_console=error_console)

    return CliRun(code=exit.value.code, errors=written.get(), output=printed.get())
