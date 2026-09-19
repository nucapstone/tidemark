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
    Holds what one `tidemark` invocation produced.
    """

    code   : int
    output : str

    @property
    def unwrapped(self) -> str:
        """
        Collapses every run of whitespace in the output, line breaks
        included, to one space.

        Returns:
            The output as one line, so a test compares against it
            whatever width the console wrapped it to.
        """
        return " ".join(self.output.split())


def invoke(*argv: str) -> CliRun:
    """
    Runs `tidemark` with `argv` through a rich console whose output it
    captures, eighty columns wide, and reads the exit status from the
    `SystemExit` the app raises after every invocation, whether it ran a
    command, printed the help or the version, or rejected a token.
    """
    console = Console(width=80)

    with raises(SystemExit) as exit, console.capture() as capture:
        app(argv, console=console, error_console=console)

    return CliRun(code=exit.value.code, output=capture.get())
