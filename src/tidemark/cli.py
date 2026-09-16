"""
Exposes the `tidemark` command, which reports the package version, logs in
to NASA Earthdata or names the source that already supplies a login, removes
the fetched files under `data/`, and lists the pipeline stages as each one
lands as a subcommand.
"""

from cyclopts               import App
from datetime               import UTC, datetime
from earthaccess            import login
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib.metadata     import metadata
from jwt import InvalidTokenError, decode

from tidemark.cache import clean

app = App(
    help = metadata("tidemark")["Summary"],
    name = "tidemark"
)
app.command(clean)


@app.command(name="login")
def authenticate(check: bool = False) -> int | str:
    """
    Logs in to NASA Earthdata, or names the source that already supplies
    a login.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, and prompts when none of them is set or Earthdata rejects
    the login it found, the typed login replacing the `~/.netrc` entry.
    Prints the account it logged in as, or the expiry date of a token from
    `EARTHDATA_TOKEN`, and exits 1 when that token has expired, carries no
    expiry, or does not decode.

    Args:
        check: Reads the same sources without prompting and without writing
               `~/.netrc`, names the one that supplies the login, and exits
               1 when none of them does or Earthdata rejects the one it
               found. The `earthdata` check in `mise doctor project` runs
               this mode.
    """
    if check:
        return report_source()

    try:
        auth = login(persist=True)
    except LoginAttemptFailure:
        auth = login(persist=True, strategy="interactive")

    if auth.username:
        return f"Logged in to NASA Earthdata as {auth.username}"

    try:
        return (
            "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
            f"{expires_on(auth.token['access_token'])}"
        )
    except InvalidTokenError as error:
        app.error_console.print(unusable(error))
        return 1


def expires_on(token: str) -> str:
    """
    Returns the date the Earthdata `token` expires, read from the `exp`
    claim it carries.

    Raises:
        InvalidTokenError: When the token has expired, carries no expiry, or
                           does not decode.
    """
    # Earthdata verifies the signature when a request carries the token.
    # pyjwt drops the other checks with the signature, so verify_exp is set back on.
    claims = decode(
        token,
        options = {
            "verify_exp"       : True,
            "verify_signature" : False,
            "require"          : ["exp"]
        }
    )
    return f"{datetime.fromtimestamp(claims['exp'], UTC):%Y-%m-%d}"


def report_source() -> int | str:
    """
    Names the source that supplies a NASA Earthdata login, reading
    the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, without prompting and without writing `~/.netrc`.

    Returns 1 when none of them supplies one, when Earthdata rejects the one
    it found, or when the token in `EARTHDATA_TOKEN` cannot be used.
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
            app.error_console.print(
                f"NASA Earthdata rejected the login {supplier} supplies ({error})."
            )
            return 1
        break
    else:
        app.error_console.print(
            "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
            "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
            "urs.earthdata.nasa.gov entry in ~/.netrc. Run `mise run data:login` "
            "to save one."
        )
        return 1

    if auth.username:
        return f"A login to NASA Earthdata as {auth.username} comes from {supplier}"

    try:
        return (
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            f"{expires_on(auth.token['access_token'])}"
        )
    except InvalidTokenError as error:
        app.error_console.print(unusable(error))
        return 1


def unusable(error: InvalidTokenError) -> str:
    """
    Returns the line naming `error` as the reason the token in
    `EARTHDATA_TOKEN` cannot be used, and where to replace it.
    """
    return (
        f"The token in EARTHDATA_TOKEN is unusable ({error}). Generate a new one at "
        "https://urs.earthdata.nasa.gov, or unset EARTHDATA_TOKEN to log in through "
        "~/.netrc."
    )
