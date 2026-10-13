"""
Holds the stand-ins a login's tests share, meaning `account`, which poses
the login `earthaccess.login` returns, beside `rejection` and `unavailable`,
what it raises in place of one, `stored`, which leaves an entry in
`~/.netrc` the way an earlier login does, `held`, what that file holds,
`upcoming`, a day a token's expiry sits at, and `Machine` and `Signing`, the
types of the functions the `machine` and `accounts` fixtures return.
"""

from collections.abc        import Callable
from datetime               import UTC, date, datetime, timedelta
from earthaccess            import Auth
from earthaccess.auth       import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable

from tidemark.credentials.schemas import EarthdataAuth

type Machine = Callable[[], tuple[str, str, str]]
type Signing = Callable[..., None]


def account(
    expires  : date | None = None,
    token    : str | None  = None,
    username : str | None  = None
) -> EarthdataAuth:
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


def held() -> bytes | None:
    """
    Reads the bytes `~/.netrc` holds, or `None` where no file is there.
    """
    return netrc_path().read_bytes() if netrc_path().exists() else None


def rejection(answered: str = "rejected") -> LoginAttemptFailure:
    """
    Builds the rejection `earthaccess` raises when Earthdata turns a login
    down, carrying `answered` beneath the framing line the library writes
    above whatever Earthdata answered.
    """
    return LoginAttemptFailure(
        f"Authentication with Earthdata Login failed with:\n{answered}"
    )


def stored(host: str, login: str = "mira", password: str = "secret"):
    """
    Adds an entry for `host` to the end of `~/.netrc`, readable by its owner
    alone, which is what an earlier login or another service leaves behind.
    """
    path = netrc_path()

    path.touch(mode=0o600)

    with path.open("a", encoding="utf-8") as netrc:
        netrc.write(f"machine {host}\n\tlogin {login}\n\tpassword {password}\n")


def unavailable() -> LoginStrategyUnavailable:
    """
    Builds what `earthaccess` raises when a strategy has no login to
    read, which an unset variable pair and a missing `~/.netrc` entry both
    produce.
    """
    return LoginStrategyUnavailable("unset")


def upcoming(days: int) -> date:
    """
    Counts `days` forward from today in UTC, which is how far off a token's
    expiry sits for a test reading the phrase naming what remains of it.
    """
    return datetime.now(UTC).date() + timedelta(days=days)
