"""
Holds the runner the command's tests share and the record it returns, beside
`Drawn`, the type of the printer the `drawn` fixture returns, `Rebuilding`
and `Rebuilt`, the types of the functions the `rebuilding` and `rebuilt`
fixtures return, and `Step`, the type of each step the `opened` fixture
records.
"""

from collections.abc import Callable
from loguru          import logger
from pydantic        import BaseModel
from pytest          import raises

from tidemark.site.identity.terminal import Unit
from tidemark.sources.storage.tables import Tables
from tidemark.sources.swot.origins   import Origins
from tidemark.tooling.cli            import app, terminal

type Drawn      = Callable[..., str]
type Rebuilding = Callable[[Tables], list[Origins | None]]
type Rebuilt    = Callable[..., dict[str, bytes]]
type Step       = tuple[str, float | None, Unit | None]


class CliRun(BaseModel, extra="forbid", frozen=True):
    """
    What one `tidemark` invocation produced, with the line it returned
    kept apart from the message it wrote, since a shell reads the two from
    different streams.
    """

    code   : str | int | None
    errors : str
    output : str

    @property
    def refused(self) -> str:
        """
        Reads `reported` past the `Failed` status word and the stripe a
        failure line opens on, so a test compares the failure's own words.
        """
        return self.reported.removeprefix("Failed ▌ ")

    @property
    def reported(self) -> str:
        """
        Collapses every run of whitespace in the message written to the
        error console, line breaks included, to one space.
        """
        return " ".join(self.errors.split())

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
    Runs `tidemark` with `argv` through two rich consoles, one for each
    stream, so a test reads the line the command returned apart from the
    message it wrote. Each console is captured, is eighty columns wide, and
    is built the way the app builds its own, in the same theme and with the
    same emoji, highlight, and markup settings, so a test reads the line a
    terminal would show.

    Reads the exit status from the `SystemExit` the app raises after every
    invocation, whether it ran a command, printed the help or the version,
    or refused a token, once every log line still queued has reached the
    error console.
    """
    console, error_console = (
        terminal.console(stderr=stream, width=80) for stream in (False, True)
    )

    with (
        raises(SystemExit) as exit,
        console.capture() as printed,
        error_console.capture() as written
    ):
        try:
            app(argv, console=console, error_console=error_console)
        finally:
            logger.complete()

    return CliRun(code=exit.value.code, errors=written.get(), output=printed.get())
