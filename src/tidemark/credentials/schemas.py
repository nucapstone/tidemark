"""
Holds `Credential`, the username and password, or the key, typed at a
login's prompt, beside `EarthdataAuth`, what a NASA Earthdata login reads
off the object `earthaccess.login` returns, and `EarthdataExpiry`, the day
that login's token stops working.
"""

from collections.abc import Mapping
from datetime        import UTC, date, datetime, timedelta
from jwt             import InvalidTokenError, decode
from pydantic        import BaseModel, Field, SecretStr
from typing          import ClassVar, Protocol, Self, runtime_checkable


class Credential(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    A username and password typed at the prompt for one service, where a
    service taking a key alone holds the key as the password beside the
    login every entry of that service is written under.
    """

    password: SecretStr
    """
    The password typed at the prompt, held as a secret so that neither a
    `repr` of the record nor a dump of it prints the value.
    """

    username: str
    """
    The account the entry is written under.
    """

    @property
    def pair(self) -> tuple[str, str]:
        """
        Pairs the username with the password, the login `requests` sends
        through HTTP Basic authentication and a `~/.netrc` entry holds.
        """
        return self.username, self.password.get_secret_value()


@runtime_checkable
class EarthdataAuth(Protocol):
    """
    The account and the token a NASA Earthdata login reads off the object
    `earthaccess.login` returns.

    The `Auth` class in `earthaccess` carries both, its token holding `None`
    until a login supplies one.
    """

    token    : Mapping[str, str] | None
    username : str | None


class EarthdataExpiry(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    The day a NASA Earthdata token stops working, read either from the
    answer Earthdata returns beside a token it issues or from the `exp`
    claim the token itself carries, so a login through either source prints
    one phrase.

    Earthdata Login issues a token that lasts 60 days, and `notice` is how
    little has to remain before that phrase closes on `renewal`. Seven days
    is this project's own choice rather than anything Earthdata documents,
    and it leaves time to act before a fetch starts failing.
    """

    day: date
    """
    The day the token stops working.
    """

    renewal: str
    """
    What a reader of the source this expiry came from can do about it,
    which each constructor fills for the source it reads.
    """

    today: date = Field(default_factory=lambda: datetime.now(UTC).date())
    """
    The day the remaining life is measured from, which defaults to the
    current date in UTC.
    """

    notice: ClassVar[timedelta] = timedelta(days=7)

    @property
    def remaining(self) -> timedelta:
        """
        Measures how long the token has left from `today`.
        """
        return self.day - self.today

    @property
    def span(self) -> str:
        """
        Writes the whole days remaining as a phrase, so a token with one day
        left reads as a day rather than as days.
        """
        days = self.remaining.days

        return f"{days} day" if days == 1 else f"{days} days"

    @property
    def stated(self) -> str:
        """
        Names the day the token expires and how much of its life is left,
        closing the phrase on `renewal` once that is down to `notice`.
        """
        phrase = f"expires on {self.day:%Y-%m-%d}, in {self.span}"

        if self.remaining <= self.notice:
            return f"{phrase}, {self.renewal}"

        return phrase

    @classmethod
    def answered(cls, expiration: str) -> Self:
        """
        Reads the expiry Earthdata reported beside a token it issued, which
        its token response writes as `MM/DD/YYYY`.

        Args:
            expiration: The `expiration_date` that response carries.
        """
        return cls(
            day     = date.strptime(expiration, "%m/%d/%Y"),
            renewal = "and every later login asks Earthdata for a token again"
        )

    @classmethod
    def claimed(cls, page: str, token: str) -> Self:
        """
        Reads the expiry the `exp` claim in `token` carries, whose renewal
        names `page`, where Earthdata issues a new token.

        Skips the signature check, which Earthdata runs when a request
        carries the token, and sets `verify_exp` back on, since PyJWT turns
        the expiry check off along with the signature, whereas `require`
        holds either way and refuses a token carrying no `exp`.

        Raises:
            InvalidTokenError: When the token has expired, carries no
                               expiry, does not decode, or carries an expiry
                               no date can be read from.
        """
        claims = decode(
            token,
            options = {
                "verify_exp"       : True,
                "verify_signature" : False,
                "require"          : ["exp"]
            }
        )

        try:
            day = datetime.fromtimestamp(claims["exp"], UTC).date()
        # PyJWT accepts an integer string `exp` and returns the claim as that string.
        except (OSError, OverflowError, TypeError, ValueError) as error:
            raise InvalidTokenError(
                "the exp claim carries no time a date can be read from"
            ) from error

        return cls(
            day     = day,
            renewal = f"so generate a new one at {page} and set EARTHDATA_TOKEN to it"
        )

    @classmethod
    def sourced(cls, auth: EarthdataAuth, page: str) -> Self:
        """
        Reads the expiry for `auth` from the answer Earthdata returned
        beside a token it issued where the login names an account, and from
        the `exp` claim the token carries where `EARTHDATA_TOKEN` supplied
        it alone.

        Args:
            auth : The login `earthaccess` returned.
            page : Where Earthdata issues a new token.

        Raises:
            InvalidTokenError: When a token from `EARTHDATA_TOKEN` has
                               expired, carries no expiry, does not decode,
                               or carries an expiry no date can be read
                               from.
        """
        if auth.username:
            return cls.answered(auth.token["expiration_date"])

        return cls.claimed(page, auth.token["access_token"])
