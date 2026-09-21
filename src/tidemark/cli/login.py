"""
Logs in to NASA Earthdata, or names the source that already supplies a
login. The `data:login` task runs this command.
"""

from datetime               import UTC, date, datetime, timedelta
from earthaccess            import Auth, login as authenticate
from earthaccess.auth       import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from earthaccess.system     import PROD
from enum        import StrEnum, auto
from jwt         import InvalidTokenError, decode
from netrc       import NetrcParseError
from os          import environ
from pathlib     import Path
from pydantic    import BaseModel, Field, SecretStr
from rich.prompt import InvalidResponse, Prompt
from tinynetrc   import Netrc
from typing      import ClassVar, Self, TYPE_CHECKING

if TYPE_CHECKING:
    from rich.console import Console


class Credential(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    A NASA Earthdata username and password typed at the prompt, which checks
    itself against Earthdata before either value reaches disk and then
    writes the `urs.earthdata.nasa.gov` entry the library reads back.
    """

    password: SecretStr
    """
    The password typed at the prompt, held as a secret so that neither a
    `repr` of the record nor a dump of it prints the value.
    """

    username: str
    """
    The Earthdata account the entry is written under.
    """

    @property
    def environment(self) -> dict[str, str]:
        """
        Returns the variable pair that `earthaccess`'s environment strategy
        reads a username and password from.
        """
        return {
            "EARTHDATA_PASSWORD" : self.password.get_secret_value(),
            "EARTHDATA_USERNAME" : self.username
        }

    def accepted(self) -> Auth:
        """
        Returns the login read back out of the entry this credential wrote,
        once Earthdata has accepted it.

        The read-back runs on an `Auth` of its own rather than through
        `earthaccess.login`, because that function holds one `Auth` for
        the process and `Auth.login` returns early while it is already
        authenticated, which the check just made it.

        Raises:
            LoginAttemptFailure : When Earthdata rejects the credential,
                                  which leaves every file as it was.
            Unsaved             : When the entry just written does not read
                                  back, which restores the file as it was
                                  before the write.
        """
        self.check()

        path   = netrc_path()
        before = path.read_bytes() if path.exists() else None

        self.write()

        try:
            return Auth().login(strategy=Source.NETRC)
        except (LoginAttemptFailure, LoginStrategyUnavailable) as error:
            if before is None:
                path.unlink()
            else:
                path.write_bytes(before)

            raise Unsaved from error

    def check(self):
        """
        Logs in through the environment strategy, which reads the variable
        pair that is the only supported way to hand `earthaccess` a username
        and password, since no public call takes one.

        `EARTHDATA_TOKEN` is cleared alongside the pair, because
        `Auth._get_credentials` reads a token ahead of a username and
        password and would otherwise check that token rather than this
        credential, and all three are put back afterwards so no process the
        command starts reads the password out of its environment.

        Raises:
            LoginAttemptFailure: When Earthdata rejects the credential.
        """
        pair = self.environment
        held = {name: environ.pop(name, None) for name in (*pair, "EARTHDATA_TOKEN")}

        environ.update(pair)

        try:
            authenticate(strategy=Source.ENVIRONMENT)
        finally:
            for name, value in held.items():
                if value is None:
                    environ.pop(name, None)
                else:
                    environ[name] = value

    @classmethod
    def entered(cls) -> Self:
        """
        Returns the credential typed at the prompt, which opens on a line
        naming where a free account is registered and offers the username
        the `urs.earthdata.nasa.gov` entry already holds.

        A first login has no username to offer and passes rich's own
        no-default sentinel in its place, since `PromptBase.__call__`
        returns any other default on an empty entry before the check for
        one runs.
        """
        asking = prompting()

        asking.print(
            "Log in to NASA Earthdata, registering a free account at "
            "https://urs.earthdata.nasa.gov first if you do not have one."
        )

        username = Entered.ask(
            "Username",
            console = asking,
            default = cls.remembered() or ...
        )
        password = Entered.ask("Password", console=asking, password=True)

        return cls(password=password, username=username)

    @staticmethod
    def remembered() -> str:
        """
        Returns the username the `urs.earthdata.nasa.gov` entry holds, or an
        empty string where that file or that entry is absent, which is what
        a first login finds.
        """
        try:
            return Netrc(netrc_path())[PROD.edl_hostname]["login"] or ""
        except FileNotFoundError:
            return ""

    def write(self):
        """
        Writes the `urs.earthdata.nasa.gov` entry at the path
        `earthaccess.auth.netrc_path` returns, readable by its owner alone,
        and creates the `~/.urs_cookies` and `~/.dodsrc` files a netCDF
        reader needs wherever either one is missing.
        """
        path = netrc_path()

        path.touch(mode=0o600)
        path.chmod(0o600)  # touch sets the mode on creation alone.

        with Netrc(path) as entry:
            entry[PROD.edl_hostname] = {
                "login"    : self.username,
                "password" : self.password.get_secret_value()
            }

        cookies = Path.home() / ".urs_cookies"

        cookies.touch()

        settings = Path.home() / ".dodsrc"

        if not settings.is_file():
            settings.write_text(
                f"HTTP.COOKIEJAR={cookies}\nHTTP.NETRC={path}\n",
                encoding = "utf-8"
            )


class Entered(Prompt):
    """
    A prompt that asks again until something other than whitespace is typed,
    since `PromptBase.__call__` already loops on an `InvalidResponse` and
    writes the reason on each rejection.
    """

    def process_response(self, value: str) -> str:
        """
        Returns `value` without the whitespace around it.

        Raises:
            InvalidResponse: When nothing but whitespace was typed, which
                             sends the prompt round again.
        """
        if not (entered := super().process_response(value)):
            raise InvalidResponse(
                "Neither field may be empty, because Earthdata rejects a login "
                "missing either one."
            )

        return entered


class Expiry(BaseModel, extra="forbid", use_attribute_docstrings=True):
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
        Returns how long the token has left, measured from `today`.
        """
        return self.day - self.today

    @property
    def span(self) -> str:
        """
        Returns the whole days remaining as a phrase, so a token with one
        day left reads as a day rather than as days.
        """
        days = self.remaining.days

        return f"{days} day" if days == 1 else f"{days} days"

    @property
    def stated(self) -> str:
        """
        Returns the phrase naming the day the token expires and how much of
        its life is left, which closes on the task that saves a new login
        once that is down to `notice`.
        """
        phrase = f"expires on {self.day:%Y-%m-%d}, in {self.span}"

        if self.remaining <= self.notice:
            return f"{phrase}, {self.renewal}"

        return phrase

    @classmethod
    def answered(cls, expiration: str) -> Self:
        """
        Returns the expiry Earthdata reported beside a token it issued,
        which its token response writes as `MM/DD/YYYY`.

        Args:
            expiration: The `expiration_date` that response carries.
        """
        return cls(
            day     = date.strptime(expiration, "%m/%d/%Y"),
            renewal = "and every later login asks Earthdata for a token again"
        )

    @classmethod
    def claimed(cls, token: str) -> Self:
        """
        Returns the expiry the `exp` claim in `token` carries.

        Skips the signature check, which Earthdata runs when a request
        carries the token, and sets `verify_exp` back on, since pyjwt turns
        the expiry check off along with the signature, whereas `require`
        holds either way and refuses a token carrying no `exp`.

        Raises:
            InvalidTokenError: When the token has expired, carries no
                               expiry, or does not decode.
        """
        claims = decode(
            token,
            options = {
                "verify_exp"       : True,
                "verify_signature" : False,
                "require"          : ["exp"]
            }
        )
        return cls(
            day     = datetime.fromtimestamp(claims["exp"], UTC).date(),
            renewal = (
                "so generate a new one at https://urs.earthdata.nasa.gov and set "
                "EARTHDATA_TOKEN to it"
            )
        )

    @classmethod
    def sourced(cls, auth: Auth) -> Self:
        """
        Returns the expiry for `auth`, read from the answer Earthdata
        returned beside a token it issued where the login names an account,
        and from the `exp` claim the token carries where `EARTHDATA_TOKEN`
        supplied it alone.

        Args:
            auth: The login `earthaccess` returned.

        Raises:
            InvalidTokenError: When a token from `EARTHDATA_TOKEN` has
                               expired, carries no expiry, or does not
                               decode.
        """
        if auth.username:
            return cls.answered(auth.token["expiration_date"])

        return cls.claimed(auth.token["access_token"])


class Source(StrEnum):
    """
    A place `earthaccess` reads a login from without prompting, declared in
    the order it reads them, where each member's value is the strategy name
    its `login` call takes.
    """

    ENVIRONMENT = auto()
    NETRC       = auto()

    @property
    def supplier(self) -> str:
        """
        Returns the phrase naming this source in a line a reader sees.
        """
        match self:
            case Source.ENVIRONMENT:
                return "the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair"
            case Source.NETRC: return "the urs.earthdata.nasa.gov entry in ~/.netrc"


class Unsaved(Exception):
    """
    Raised where Earthdata accepted a credential and `earthaccess` could not
    read back the entry written for it, which leaves `~/.netrc` holding what
    it held before that write.
    """


def console() -> Console:
    """
    Returns the console the app writes errors through, imported here because
    the app imports this module to register the command.
    """
    from tidemark.cli import app

    return app.error_console


def log_in() -> int | str:
    """
    Logs in to NASA Earthdata from the sources `earthaccess` reads without
    prompting, and prompts for a credential of its own when none of them
    is set.

    Returns the line naming the account it logged in as, or the source the
    token came from, with the day that token expires and how much of its
    life is left, or 1 where Earthdata rejects the variable pair.

    A rejected pair ends the run, because `earthaccess.login` reads those
    variables first in every fetch and nothing written here is reached past
    them, whereas a rejected `urs.earthdata.nasa.gov` entry goes on to the
    prompt, whose typed login replaces that entry.

    Raises:
        InvalidTokenError   : When the token has expired, carries no expiry,
                              or does not decode.
        LoginAttemptFailure : When Earthdata rejects the typed credential at
                              the check, before anything is written.
        Unsaved             : When the entry written for the typed
                              credential does not read back.
    """
    for source in Source:
        try:
            auth = authenticate(strategy=source)
        except LoginStrategyUnavailable:
            continue
        except LoginAttemptFailure:
            if source is Source.ENVIRONMENT:
                console().print(
                    f"NASA Earthdata rejected the login {source.supplier} "
                    "supplies. Every fetch reads those variables before ~/.netrc, so "
                    "correct or unset both and run `mise run data:login` again."
                )
                return 1

            console().print(
                f"NASA Earthdata rejected the login {source.supplier} supplies, "
                "so the login typed below replaces it."
            )
            continue
        break
    else:
        auth = Credential.entered().accepted()

    expiry = Expiry.sourced(auth)

    if auth.username:
        return (
            f"Logged in to NASA Earthdata as {auth.username}, with a token that "
            f"{expiry.stated}"
        )

    return f"Logged in to NASA Earthdata with EARTHDATA_TOKEN, which {expiry.stated}"


def login(*, check: bool = False) -> int | str:
    """
    Logs in to NASA Earthdata, or names the source that already supplies
    a login.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, and prompts when none of them is set or Earthdata rejects
    that entry, the typed login replacing it. Prints the account it logged
    in as beside the day its token expires and how many days remain. Exits
    1 when Earthdata rejects the variable pair or the typed login, when a
    token from `EARTHDATA_TOKEN` has expired, carries no expiry, or does
    not decode, and when `~/.netrc` holds a line the standard library cannot
    read.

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
    except NetrcParseError as error:
        console().print(
            f"{error.filename} does not parse at line {error.lineno}, so correct or "
            "remove that file and run `mise run data:login` again."
        )
        return 1
    except LoginAttemptFailure:
        console().print(
            "NASA Earthdata rejected the login typed at the prompt, so nothing was "
            "written. Check the username and password at "
            "https://urs.earthdata.nasa.gov and run `mise run data:login` again."
        )
        return 1
    except Unsaved:
        console().print(
            "The login typed at the prompt did not read back from the ~/.netrc "
            "entry written for it, and that file now holds what it held before. A "
            "space in the password ends the value early and a backslash is dropped "
            "when the entry is read, so set EARTHDATA_TOKEN to a token generated at "
            "https://urs.earthdata.nasa.gov, or change the password there to one "
            "holding neither."
        )
        return 1


def prompting() -> Console:
    """
    Returns the console the prompt reads and writes through, imported here
    because the app imports this module to register the command.
    """
    from tidemark.cli import app

    return app.console


def report_source() -> int | str:
    """
    Names the source that supplies a NASA Earthdata login, reading
    the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, without prompting and without writing `~/.netrc`.

    Returns the line naming that source beside the day the token expires and
    how much of its life is left, or 1 when none of them supplies a login or
    Earthdata rejects the one it found.

    Raises:
        InvalidTokenError: When the token in `EARTHDATA_TOKEN` has expired,
                           carries no expiry, or does not decode.
    """
    for source in Source:
        try:
            auth = authenticate(strategy=source)
        except LoginStrategyUnavailable:
            continue
        except LoginAttemptFailure as error:
            console().print(
                f"NASA Earthdata rejected the login {source.supplier} supplies "
                f"({error})."
            )
            return 1
        break
    else:
        console().print(
            f"No NASA Earthdata login is set in EARTHDATA_TOKEN, in "
            f"{Source.ENVIRONMENT.supplier}, or in {Source.NETRC.supplier}. Run "
            "`mise run data:login` to save one."
        )
        return 1

    expiry = Expiry.sourced(auth)

    if auth.username:
        return (
            f"A login to NASA Earthdata as {auth.username} comes from "
            f"{source.supplier} and {expiry.stated}"
        )

    return f"A login to NASA Earthdata comes from EARTHDATA_TOKEN and {expiry.stated}"
