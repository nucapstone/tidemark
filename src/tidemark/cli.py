"""
Exposes the `tidemark` command, which reports the package version, logs in
to NASA Earthdata, removes the fetched files under `data/`, and lists the
pipeline stages as each one lands as a subcommand.
"""

from cyclopts               import App
from datetime               import UTC, datetime
from earthaccess            import login
from earthaccess.exceptions import LoginAttemptFailure
from importlib.metadata     import metadata
from jwt import InvalidTokenError, decode

from tidemark.cache import clean

app = App(
    help = metadata("tidemark")["Summary"],
    name = "tidemark"
)
app.command(clean)


@app.command(name="login")
def authenticate() -> int | str:
    """
    Logs in to NASA Earthdata, saving a login typed at the prompt to
    `~/.netrc`.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, and prompts when none of them is set or Earthdata rejects
    the login it found, the typed login replacing the `~/.netrc` entry.
    Prints the account it logged in as, or the expiry date of a token from
    `EARTHDATA_TOKEN`, and exits 1 when that token has expired, carries no
    expiry, or does not decode.
    """
    try:
        auth = login(persist=True)
    except LoginAttemptFailure:
        auth = login(persist=True, strategy="interactive")

    if auth.username:
        return f"Logged in to NASA Earthdata as {auth.username}"

    try:
        # Earthdata verifies the signature when a request carries the token.
        claims = decode(
            auth.token["access_token"],
            options = {
                "verify_exp"       : True,
                "verify_signature" : False,
                "require"          : ["exp"]
            }
        )
    except InvalidTokenError as error:
        app.error_console.print(
            f"The token in EARTHDATA_TOKEN is unusable ({error}). Generate a new one "
            "at https://urs.earthdata.nasa.gov, or unset EARTHDATA_TOKEN to log in "
            "through ~/.netrc."
        )
        return 1

    return (
        "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
        f"{datetime.fromtimestamp(claims['exp'], UTC):%Y-%m-%d}"
    )
