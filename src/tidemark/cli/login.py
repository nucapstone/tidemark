"""
Logs in to NASA Earthdata, or names the source that already supplies a
login. The `data:login` task runs this command.
"""

from collections.abc        import Mapping
from datetime               import UTC, datetime
from earthaccess            import login as authenticate
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from jwt    import InvalidTokenError, decode
from typing import Protocol, TYPE_CHECKING, runtime_checkable

if TYPE_CHECKING:
    from rich.console import Console


@runtime_checkable
class Login(Protocol):
    """
    The account and the token `tidemark login` reads off the object
    `earthaccess.login` returns.

    A protocol declares those two attributes beside the code that reads
    them, and any object carrying both satisfies it by its shape rather than
    by what it inherits. The `Auth` class in `earthaccess` carries both,
    where the token stays `None` until a login supplies one, so the mapping
    named here is the one that class holds once a login has succeeded. The
    stand-in the tests build carries the same pair.
    """

    token    : Mapping[str, str]
    username : str | None


def console() -> Console:
    """
    Returns the console the app writes errors through, imported here because
    the app imports this module to register the command.
    """
    from tidemark.cli import app

    return app.error_console


def log_in() -> str:
    """
    Logs in to NASA Earthdata through `earthaccess.login` with
    `persist=True`, and prompts for a login when Earthdata rejects the one
    it found.

    Returns the line naming the account it logged in as, or the date the
    token from `EARTHDATA_TOKEN` expires.

    Raises:
        InvalidTokenError: When the token has expired, carries no expiry, or
                           does not decode.
    """
    try:
        auth: Login = authenticate(persist=True)
    except LoginAttemptFailure:
        auth = authenticate(persist=True, strategy="interactive")

    if auth.username:
        return f"Logged in to NASA Earthdata as {auth.username}"

    return (
        "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
        f"{expires_on(auth)}"
    )


def login(*, check: bool = False) -> int | str:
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
               1 when none of them does, when Earthdata rejects the one it
               found, or when the token from `EARTHDATA_TOKEN` has expired,
               carries no expiry, or does not decode. The `earthdata` check
               in `mise doctor project` runs this mode.
    """
    try:
        return report_source() if check else log_in()
    except InvalidTokenError as error:
        console().print(
            f"The token in EARTHDATA_TOKEN is unusable ({error}). Generate a new one "
            "at https://urs.earthdata.nasa.gov, or unset EARTHDATA_TOKEN to log in "
            "through ~/.netrc."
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
            auth: Login = authenticate(strategy=strategy)
        except LoginStrategyUnavailable:
            continue
        except LoginAttemptFailure as error:
            console().print(
                f"NASA Earthdata rejected the login {supplier} supplies ({error})."
            )
            return 1
        break
    else:
        console().print(
            "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
            "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
            "urs.earthdata.nasa.gov entry in ~/.netrc. Run `mise run data:login` "
            "to save one."
        )
        return 1

    if auth.username:
        return f"A login to NASA Earthdata as {auth.username} comes from {supplier}"

    return (
        "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
        f"{expires_on(auth)}"
    )


def expires_on(auth: Login) -> str:
    """
    Returns the date the Earthdata access token on `auth` expires, read from
    the `exp` claim it carries.

    Skips the signature check, which Earthdata runs when a request carries
    the token, and sets `verify_exp` back on, since pyjwt turns every other
    check off along with the signature.

    Raises:
        InvalidTokenError: When the token has expired, carries no expiry, or
                           does not decode.
    """
    claims = decode(
        auth.token["access_token"],
        options = {
            "verify_exp"       : True,
            "verify_signature" : False,
            "require"          : ["exp"]
        }
    )
    return f"{datetime.fromtimestamp(claims['exp'], UTC):%Y-%m-%d}"
