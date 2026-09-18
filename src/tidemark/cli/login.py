"""
Logs in to NASA Earthdata, or names the source that already supplies a
login. The `data:login` task runs this command.

Each way the login can fail prints one line naming what went wrong beside
the two ways to supply a login, then exits 1. The handler attached below
takes the records `earthaccess` writes, which would otherwise reach Python's
handler of last resort.
"""

from datetime               import UTC, datetime
from earthaccess            import login as authenticate
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from jwt     import InvalidTokenError, decode
from logging import NullHandler, getLogger
from typing  import TYPE_CHECKING

if TYPE_CHECKING:
    from rich.console import Console

# earthaccess attaches no handler of its own and logs a rejected login with
# `logger.exception` where no exception is being handled, so Python's handler of
# last resort writes that record to standard error with a bare `NoneType: None`.
getLogger("earthaccess").addHandler(NullHandler())


def console() -> Console:
    """
    Returns the console the app writes errors through, imported here because
    the app imports this module to register the command.
    """
    from tidemark.cli import app

    return app.error_console


def expires_on(token: str) -> str:
    """
    Returns the date the Earthdata `token` expires, read from the `exp`
    claim it carries.

    Skips the signature check, which Earthdata runs when a request carries
    the token, and sets `verify_exp` back on, since pyjwt turns every other
    check off along with the signature.

    Raises:
        InvalidTokenError: When the token has expired, carries no expiry, or
                           does not decode.
    """
    claims = decode(
        token,
        options = {
            "verify_exp"       : True,
            "verify_signature" : False,
            "require"          : ["exp"]
        }
    )
    return f"{datetime.fromtimestamp(claims['exp'], UTC):%Y-%m-%d}"


def log_in() -> int | str:
    """
    Logs in to NASA Earthdata through `earthaccess.login` with
    `persist=True`, and prompts once for a login when Earthdata rejects the
    one it found.

    Returns the line naming the account it logged in as, or the date the
    token from `EARTHDATA_TOKEN` expires, and 1 when Earthdata rejects the
    login typed at that prompt as well.

    Raises:
        InvalidTokenError: When the token has expired, carries no expiry, or
                           does not decode.
    """
    try:
        auth = authenticate(persist=True)
    except LoginAttemptFailure:
        try:
            auth = authenticate(persist=True, strategy="interactive")
        except LoginAttemptFailure as error:
            return refuse(
                problem = "NASA Earthdata rejected the login typed at the prompt "
                f"({reason(error)})."
            )

    if auth.username:
        return f"Logged in to NASA Earthdata as {auth.username}"

    return (
        "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
        f"{expires_on(auth.token['access_token'])}"
    )


def login(*, check: bool = False) -> int | str:
    """
    Logs in to NASA Earthdata, or names the source that already supplies
    a login.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME`
    and `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry
    in `~/.netrc`, and prompts once when none of them is set or Earthdata
    rejects the login it found, the typed login replacing the `~/.netrc`
    entry. Prints the account it logged in as, or the expiry date of a token
    from `EARTHDATA_TOKEN`, and exits 1 when Earthdata rejects the typed
    login as well, or when that token has expired, carries no expiry, or
    does not decode.

    Args:
        check: Reads the same sources without prompting and without writing
               `~/.netrc`, names the one that supplies the login, and exits
               1 when none of them does, when Earthdata rejects the one it
               found, or when the token from `EARTHDATA_TOKEN` has expired,
               carries no expiry, or does not decode. The `earthdata` check
               in `mise doctor project` runs this mode.
    """
    try:
        return report_source() if check else log_in()
    except InvalidTokenError as error:
        return refuse(
            problem = f"The token in EARTHDATA_TOKEN is unusable ({error}), so replace "
            "it with a new token or unset it to log in through ~/.netrc."
        )


def reason(error: LoginAttemptFailure) -> str:
    """
    Returns what Earthdata answered when it rejected a login, read out of
    `error` with every run of whitespace collapsed to one space.

    `earthaccess` raises the rejection with a line of its own framing above
    the response body, so this returns that body as one line, and the whole
    message where the framing is absent.
    """
    message = str(error)

    return " ".join(message.partition("\n")[2].split()) or message


def refuse(problem: str) -> int:
    """
    Prints `problem` to the error console beside the two ways to supply a
    NASA Earthdata login, and returns the 1 the command exits with.

    Args:
        problem: One sentence naming what went wrong, ending in a period,
                 since the two ways follow it as a second sentence.
    """
    console().print(
        f"{problem} Run `mise run data:login` to save a new login, or register a "
        "free account at https://urs.earthdata.nasa.gov."
    )
    return 1


def report_source() -> int | str:
    """
    Names the source that supplies a NASA Earthdata login, reading
    the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, without prompting and without writing `~/.netrc`.

    Returns the line naming that source, or 1 when none of them supplies a
    login or Earthdata rejects the one it found.

    Raises:
        InvalidTokenError: When the token in `EARTHDATA_TOKEN` has expired,
                           carries no expiry, or does not decode.
    """
    for strategy, supplier in (
        ("environment", "the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair"),
        ("netrc",       "the urs.earthdata.nasa.gov entry in ~/.netrc")
    ):
        try:
            auth = authenticate(strategy=strategy)
        except LoginStrategyUnavailable:
            continue
        except LoginAttemptFailure as error:
            return refuse(
                problem = f"NASA Earthdata rejected the login {supplier} supplies "
                f"({reason(error)})."
            )
        break
    else:
        return refuse(
            problem = "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
            "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
            "urs.earthdata.nasa.gov entry in ~/.netrc."
        )

    if auth.username:
        return f"A login to NASA Earthdata as {auth.username} comes from {supplier}"

    return (
        "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
        f"{expires_on(auth.token['access_token'])}"
    )
