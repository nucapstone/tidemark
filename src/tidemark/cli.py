"""
Exposes the `tidemark` command, which reports the package version, logs in
to NASA Earthdata or names the source that already supplies a login, removes
the fetched files under `data/`, and lists the pipeline stages as each one
lands as a subcommand.

Each line it prints is ordinary prose on a console that leaves rich's syntax
highlighting off, and each way a login can fail prints one such line naming
what went wrong and how to supply a login, then exits 1.
"""

from cyclopts               import App, Parameter
from datetime               import UTC, datetime
from earthaccess            import login
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib.metadata     import metadata
from jwt          import InvalidTokenError, decode
from logging      import NullHandler, getLogger
from rich.console import Console

from tidemark.cache import clean

# earthaccess attaches no handler of its own and logs a rejected login with
# `logger.exception` where no exception is being handled, so Python's handler of
# last resort writes that record to standard error with a bare `NoneType: None`.
getLogger("earthaccess").addHandler(NullHandler())

app = App(
    console           = Console(highlight=False),
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)
app.command(clean)


@app.command(name="login")
def authenticate(*, check: bool = False) -> int | str:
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
            problem = f"The token in EARTHDATA_TOKEN is unusable ({error}), so unset "
            "that variable to log in another way."
        )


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
        auth = login(persist=True)
    except LoginAttemptFailure:
        try:
            auth = login(persist=True, strategy="interactive")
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


def reason(error: LoginAttemptFailure) -> str:
    """
    Returns what Earthdata answered when it rejected a login, read out of
    `error`.

    `earthaccess` raises the rejection with a line of its own framing above
    that answer, so this returns the lines beneath the first one, and the
    whole message where that framing is absent.
    """
    return str(error).partition("\n")[2].strip() or str(error)


def refuse(problem: str) -> int:
    """
    Prints `problem` to the error console beside the two ways to supply a
    NASA Earthdata login, and returns the 1 the command exits with.
    """
    app.error_console.print(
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
            auth = login(strategy=strategy)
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
