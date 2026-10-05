"""
Holds the runner the command's tests share and the record it returns,
beside `account`, which poses the login `earthaccess.login` returns, and the
rejection and the missing login it raises in place of one.
"""

from datetime               import date
from earthaccess            import Auth
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from functools              import partial
from pydantic               import BaseModel
from pytest                 import raises
from rich.console           import Console

from tidemark.cli       import app
from tidemark.cli.login import Login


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


def account(
    expires  : date | None = None,
    token    : str | None  = None,
    username : str | None  = None
) -> Login:
    """
    Poses the login `earthaccess.login` returns.

    Returns:
        The `Auth` that call returns, carrying the account `username`, the
        access token `token`, and `expires` written the way Earthdata's
        token response writes it.
    """
    login       = Auth()
    login.token = {
        "access_token"    : token,
        "expiration_date" : expires and f"{expires:%m/%d/%Y}"
    }
    login.username = username

    return login


def rejection(answered: str = "rejected") -> LoginAttemptFailure:
    """
    Builds the rejection `earthaccess` raises when Earthdata turns a login
    down, carrying `answered` beneath the framing line the library writes
    above whatever Earthdata answered.
    """
    return LoginAttemptFailure(
        f"Authentication with Earthdata Login failed with:\n{answered}"
    )


def unavailable() -> LoginStrategyUnavailable:
    """
    Builds what `earthaccess` raises when a strategy has no login to
    read, which an unset variable pair and a missing `~/.netrc` entry both
    produce.
    """
    return LoginStrategyUnavailable("unset")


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
    plain = partial(
        Console,
        emoji     = False,
        highlight = False,
        markup    = False,
        width     = 80
    )

    console, error_console = plain(), plain()

    with (
        raises(SystemExit) as exit,
        console.capture() as printed,
        error_console.capture() as written
    ):
        app(argv, console=console, error_console=error_console)

    return CliRun(code=exit.value.code, errors=written.get(), output=printed.get())
