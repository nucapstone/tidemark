"""
Logs in to NASA Earthdata or to AVISO+, writing each login as its own
entry in `~/.netrc`, or names the source that already supplies one. The
`data:login:earthdata` and `data:login:aviso` tasks run the two commands.

Each failure prints one line naming what went wrong and then exits 1, and
every one of those lines closes on the task that saves a login beside the
page a free account is registered on, which the command's own help names.

`earthaccess` attaches no handler of its own and reports a rejected login
through `logger.exception` where no exception is being handled, so Python's
handler of last resort writes that log line to standard error with a bare
`NoneType: None` beneath it. The handler attached below receives those log
lines and discards them.
"""

from abc              import abstractmethod
from collections.abc  import Mapping
from contextlib       import suppress
from datetime         import UTC, date, datetime, timedelta
from earthaccess      import Auth, login as authenticate
from earthaccess.auth import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from earthaccess.system     import PROD
from enum           import StrEnum, auto
from http           import HTTPStatus
from jwt            import InvalidTokenError, decode
from logging        import NullHandler, getLogger
from netrc          import NetrcParseError
from os             import environ
from pathlib        import Path
from pydantic       import BaseModel, Field, SecretStr
from requests       import HTTPError, RequestException, head
from requests.utils import get_netrc_auth
from rich.prompt    import InvalidResponse, Prompt
from sys            import stdin
from tinynetrc      import Netrc
from typing         import ClassVar, Protocol, Self, TYPE_CHECKING, runtime_checkable
from unittest.mock  import patch

if TYPE_CHECKING:
    from cyclopts import App

getLogger("earthaccess").addHandler(NullHandler())


class Credential(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    A username and password typed at the prompt for one service, which
    checks itself against that service before either value reaches disk and
    then writes the service's own entry in `~/.netrc`, leaving every other
    entry in the file as it was.

    Each subclass names the service through `host`, the machine its entry
    is written under, `service`, the name a line a reader sees gives it,
    `registration`, the page a free account is registered on, `status`, the
    page to check when the service cannot be reached, and `task`, the task
    that saves its login.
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

    host         : ClassVar[str]
    registration : ClassVar[str]
    service      : ClassVar[str]
    status       : ClassVar[str]
    task         : ClassVar[str]

    def accepted(self) -> object:
        """
        Checks the credential, writes its entry, and reads that entry back
        the way the service's own client reads it.

        Returns:
            What `recalled` read back out of the entry.

        Raises:
            Unsaved: When the entry just written does not read back, which
                     restores the file as it was before the write.
        """
        self.check()

        path   = netrc_path()
        before = path.read_bytes() if path.exists() else None

        self.write()

        try:
            return self.recalled()
        except Unsaved:
            if before is None:
                path.unlink()
            else:
                path.write_bytes(before)

            raise

    @abstractmethod
    def check(self):
        """
        Logs in to the service with the typed credential, which each
        subclass does through the service's own client.
        """

    @classmethod
    def entered(cls) -> Self:
        """
        Asks for a username and password at the prompt, opening on a line
        naming where a free account is registered and offering the username
        the service's entry already holds.

        A first login has no username to offer and passes rich's own
        no-default sentinel in its place, since `PromptBase.__call__`
        returns any other default on an empty entry before the check for
        one runs.
        """
        console = cli().console

        console.print(
            f"Log in to {cls.service}, registering a free account at "
            f"{cls.registration} first if you do not have one."
        )

        username = Entered.ask(
            "Username",
            console = console,
            default = cls.remembered() or ...
        )
        password = Entered.ask("Password", console=console, password=True)

        return cls(password=password, username=username)

    @classmethod
    def entry(cls) -> str:
        """
        Names the service's entry the way a line a reader sees names it.
        """
        return f"the {cls.host} entry in ~/.netrc"

    @abstractmethod
    def recalled(self) -> object:
        """
        Reads the entry `write` wrote back through the service's own client,
        which each subclass does for its service.
        """

    @classmethod
    def refuse(cls, problem: str) -> int:
        """
        Prints `problem` to the error console, followed by the task
        that saves a login to the service and the page a free account is
        registered on, and returns the 1 the command exits with.

        Args:
            problem: One sentence naming what went wrong, ending in a
                     period.
        """
        cli().error_console.print(
            f"{problem} Run `mise run {cls.task}` to save a new login, or register a "
            f"free account at {cls.registration}."
        )
        return 1

    @classmethod
    def remembered(cls) -> str:
        """
        Reads the username the service's entry holds.

        Returns:
            That username, or an empty string where the file or the entry is
            absent, which is what a first login finds.
        """
        try:
            return Netrc(netrc_path())[cls.host]["login"] or ""
        except FileNotFoundError:
            return ""

    @classmethod
    def unreachable(cls, error: RequestException) -> int:
        """
        Reports the kind of failure the service could not be reached with,
        and returns the 1 the command exits with.
        """
        return cls.refuse(
            problem = f"{cls.service} could not be reached ({type(error).__name__}), "
            f"so check {cls.status} before trying again."
        )

    @classmethod
    def unreadable(cls, error: NetrcParseError) -> int:
        """
        Reports the file and the line `~/.netrc` stopped parsing at, and
        returns the 1 the command exits with.
        """
        return cls.refuse(
            problem = f"{error.filename} does not parse at line {error.lineno}, so "
            "correct or remove that file."
        )

    @classmethod
    def unsaved(cls, remedy: str) -> int:
        """
        Reports that the entry written for the typed login did not read
        back, closing on `remedy`, and returns the 1 the command exits with.
        """
        return cls.refuse(
            problem = "The login typed at the prompt did not read back from the "
            "~/.netrc entry written for it, and that file now holds what it held "
            "before. A space in the password ends the value early and a backslash "
            f"is dropped when the entry is read, so {remedy}."
        )

    def write(self):
        """
        Writes the service's entry at the path `earthaccess.auth.netrc_path`
        returns, readable by its owner alone.
        """
        path = netrc_path()

        path.touch(mode=0o600)
        path.chmod(0o600)  # `touch` sets the mode on creation alone.

        with Netrc(path) as entry:
            entry[self.host] = {
                "login"    : self.username,
                "password" : self.password.get_secret_value()
            }


class AvisoCredential(Credential):
    """
    An AVISO+ username and password, which AVISO's THREDDS server reads
    through HTTP Basic authentication on every download and every OPeNDAP
    request, so a client sending the `tds-odatis.aviso.altimetry.fr` entry
    in `~/.netrc` reaches each SWOT Level 3 file without a prompt.

    The check asks for the head of `probe`, the first pass of version 3.0 of
    the reprocessed Level 3 Expert product, where the server answers 401 to
    a login it rejects.
    """

    host         : ClassVar[str] = "tds-odatis.aviso.altimetry.fr"
    registration : ClassVar[str] = (
        "https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html"
    )
    service : ClassVar[str] = "AVISO+"
    status  : ClassVar[str] = "https://www.aviso.altimetry.fr"
    task    : ClassVar[str] = "data:login:aviso"

    probe: ClassVar[str] = (
        f"https://{host}/thredds/fileServer/"
        "dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/Expert/reproc/cycle_001/"
        "SWOT_L3_LR_SSH_Expert_001_149_20230726T122756_20230726T131923_v3.0.nc"
    )

    def check(self):
        """
        Asks the THREDDS server for the head of `probe` with the typed
        credential.

        Raises:
            HTTPError: When the server answers with an error, a 401 where it
                       rejects the credential.
        """
        self.opens((self.username, self.password.get_secret_value()))

    @classmethod
    def logged_in(cls) -> str:
        """
        Asks for a credential at the prompt and saves it once the server
        opens `probe` with it.

        Returns:
            The line naming the account it logged in as.
        """
        credential = cls.entered()
        credential.accepted()

        return f"Logged in to AVISO+ as {credential.username}"

    @classmethod
    def opens(cls, login: tuple[str, str]):
        """
        Asks the THREDDS server for the head of `probe` with `login`,
        following any redirect the server answers with.

        Raises:
            HTTPError: When the server answers with an error, a 401 where it
                       rejects the login.
        """
        head(cls.probe, allow_redirects=True, auth=login, timeout=30).raise_for_status()

    def recalled(self) -> tuple[str, str]:
        """
        Reads the entry back through `requests.utils.get_netrc_auth`, the
        lookup `requests` runs on every request that names no login of its
        own.

        Returns:
            The username and the password the entry holds.

        Raises:
            Unsaved: When the entry reads back as anything other than the
                     credential, as a password holding a backslash does,
                     or the file no longer parses, as one holding a space
                     leaves it.
        """
        try:
            saved = self.saved()
        except NetrcParseError as error:
            raise Unsaved from error

        if saved != (self.username, self.password.get_secret_value()):
            raise Unsaved

        return saved

    @classmethod
    def reported(cls) -> str:
        """
        Asks the server for `probe` with the saved entry, without prompting
        and without writing `~/.netrc`.

        Returns:
            The line naming the account the entry holds, or the line saying
            that no entry is saved, since only a comparison with the Level 3
            products reads one.
        """
        if (saved := cls.saved()) is None:
            return (
                f"No AVISO+ login is saved in {cls.entry()}, which only a comparison "
                "with the SWOT Level 3 products needs"
            )

        cls.opens(saved)

        return (
            f"A login to AVISO+ as {saved[0]} comes from {cls.entry()} and opens a "
            "Level 3 file"
        )

    @classmethod
    def saved(cls) -> tuple[str, str] | None:
        """
        Reads the `tds-odatis.aviso.altimetry.fr` entry through
        `requests.utils.get_netrc_auth`, the lookup `requests` runs on every
        request that names no login of its own.

        Returns:
            The username and the password the entry holds, or `None` where
            no entry is saved.
        """
        return get_netrc_auth(cls.probe, raise_errors=True)


class EarthdataCredential(Credential):
    """
    A NASA Earthdata username and password, written as the
    `urs.earthdata.nasa.gov` entry the library reads back.
    """

    host         : ClassVar[str] = PROD.edl_hostname
    registration : ClassVar[str] = "https://urs.earthdata.nasa.gov"
    service      : ClassVar[str] = "NASA Earthdata"
    status       : ClassVar[str] = "https://status.earthdata.nasa.gov"
    task         : ClassVar[str] = "data:login:earthdata"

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

    def check(self):
        """
        Logs in through the environment strategy, which reads the variable
        pair that is the only supported way to hand `earthaccess` a username
        and password, since no public call takes one.

        `EARTHDATA_TOKEN` is cleared while the pair is set, because
        `Auth._get_credentials` reads a token ahead of a username and
        password and would otherwise check that token rather than this
        credential, and all three are put back afterwards so no process the
        command starts reads the password out of its environment.

        Raises:
            LoginAttemptFailure: When Earthdata rejects the credential.
        """
        with patch.dict(environ, self.environment):
            environ.pop("EARTHDATA_TOKEN", None)
            authenticate(strategy=Strategy.ENVIRONMENT)

    @classmethod
    def logged_in(cls) -> int | str:
        """
        Logs in to NASA Earthdata from the sources `earthaccess` reads
        without prompting, and prompts for a credential of its own when none
        of them is set.

        A rejected pair ends the run, because `earthaccess.login` reads
        those variables first in every fetch and nothing written here is
        reached past them, whereas a rejected `urs.earthdata.nasa.gov` entry
        goes on to the prompt, whose typed login replaces that entry.

        Returns:
            The line naming the account it logged in as, or the source the
            token came from, beside the day that token expires and how much of
            its life is left, or 1 where Earthdata rejects the variable pair.

        Raises:
            InvalidTokenError   : When the token has expired, carries no
                                  expiry, does not decode, or carries an
                                  expiry no date can be read from.
            LoginAttemptFailure : When Earthdata rejects the typed
                                  credential at the check, before anything
                                  is written.
            Unsaved             : When the entry written for the typed
                                  credential does not read back.
        """
        for strategy in Strategy:
            try:
                auth: Login = authenticate(strategy=strategy)
            except LoginStrategyUnavailable:
                continue
            except LoginAttemptFailure as error:
                if strategy is Strategy.ENVIRONMENT:
                    return cls.refuse(
                        problem = f"{strategy.rejected(error)}, and every fetch reads "
                        f"those variables before ~/.netrc{strategy.remedy}."
                    )

                cli().error_console.print(
                    f"{strategy.rejected(error)}, so the login typed below replaces it."
                )
                continue
            break
        else:
            auth = cls.entered().accepted()

        expiry = Expiry.sourced(auth)

        if auth.username:
            return (
                f"Logged in to NASA Earthdata as {auth.username}, with a token that "
                f"{expiry.stated}"
            )

        return (
            f"Logged in to NASA Earthdata with EARTHDATA_TOKEN, which {expiry.stated}"
        )

    def recalled(self) -> Login:
        """
        Reads the entry back through an `Auth` of its own rather than
        through `earthaccess.login`, because that function holds one `Auth`
        for the process and `Auth.login` returns early while it is already
        authenticated, which the check just made it.

        Returns:
            The login read back out of the entry.

        Raises:
            Unsaved: When `earthaccess` cannot log in from the entry.
        """
        try:
            return Auth().login(strategy=Strategy.NETRC)
        except (LoginAttemptFailure, LoginStrategyUnavailable) as error:
            raise Unsaved from error

    @classmethod
    def reported(cls) -> int | str:
        """
        Names the source that supplies a NASA Earthdata login, reading
        the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
        `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry
        in `~/.netrc`, without prompting and without writing `~/.netrc`.

        Returns:
            The line naming that source beside the day the token expires and
            how much of its life is left, or 1 when none of them supplies a
            login or Earthdata rejects the one it found.

        Raises:
            InvalidTokenError: When the token in `EARTHDATA_TOKEN` has
                               expired, carries no expiry, does not decode,
                               or carries an expiry no date can be read
                               from.
        """
        for strategy in Strategy:
            try:
                auth: Login = authenticate(strategy=strategy)
            except LoginStrategyUnavailable:
                continue
            except LoginAttemptFailure as error:
                return cls.refuse(
                    problem = f"{strategy.rejected(error)}{strategy.remedy}."
                )
            break
        else:
            return cls.refuse(
                problem = "No NASA Earthdata login is set in EARTHDATA_TOKEN, in "
                f"{Strategy.ENVIRONMENT.supplier}, or in {Strategy.NETRC.supplier}."
            )

        expiry = Expiry.sourced(auth)

        if auth.username:
            return (
                f"A login to NASA Earthdata as {auth.username} comes from "
                f"{strategy.supplier} and {expiry.stated}"
            )

        return (
            f"A login to NASA Earthdata comes from EARTHDATA_TOKEN and {expiry.stated}"
        )

    def write(self):
        """
        Writes the `urs.earthdata.nasa.gov` entry, and creates the
        `~/.urs_cookies` and `~/.dodsrc` files a netCDF reader needs
        wherever either one is missing.
        """
        super().write()

        cookies = Path.home() / ".urs_cookies"

        cookies.touch()

        settings = Path.home() / ".dodsrc"

        if not settings.is_file():
            settings.write_text(
                f"HTTP.COOKIEJAR={cookies}\nHTTP.NETRC={netrc_path()}\n",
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
                "Neither field may be empty, because each service rejects a login "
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
            renewal = (
                "so generate a new one at https://urs.earthdata.nasa.gov and set "
                "EARTHDATA_TOKEN to it"
            )
        )

    @classmethod
    def sourced(cls, auth: Login) -> Self:
        """
        Returns the expiry for `auth`, read from the answer Earthdata
        returned beside a token it issued where the login names an account,
        and from the `exp` claim the token carries where `EARTHDATA_TOKEN`
        supplied it alone.

        Args:
            auth: The login `earthaccess` returned.

        Raises:
            InvalidTokenError: When a token from `EARTHDATA_TOKEN` has
                               expired, carries no expiry, does not decode,
                               or carries an expiry no date can be read
                               from.
        """
        if auth.username:
            return cls.answered(auth.token["expiration_date"])

        return cls.claimed(auth.token["access_token"])


@runtime_checkable
class Login(Protocol):
    """
    The account and the token `tidemark login earthdata` reads off the
    object `earthaccess.login` returns.

    The `Auth` class in `earthaccess` carries both, its token holding `None`
    until a login supplies one.
    """

    token    : Mapping[str, str] | None
    username : str | None


class Strategy(StrEnum):
    """
    A place `earthaccess` reads a login from without prompting, declared in
    the order it reads them, where each member's value is the strategy name
    its `login` call takes.
    """

    ENVIRONMENT = auto()
    NETRC       = auto()

    @property
    def remedy(self) -> str:
        """
        Returns what a reader does about a login this source supplies that
        Earthdata turned down, which is nothing of their own for the entry
        the prompt rewrites.
        """
        match self:
            case Strategy.ENVIRONMENT : return ", so correct or unset both variables"
            case Strategy.NETRC       : return ""

    @property
    def supplier(self) -> str:
        """
        Returns the phrase naming this source in a line a reader sees.
        """
        match self:
            case Strategy.ENVIRONMENT:
                return "the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair"
            case Strategy.NETRC: return EarthdataCredential.entry()

    @classmethod
    def obtained(cls) -> int | None:
        """
        Logs in to NASA Earthdata from the first source that supplies
        a login, and where none does, opens the prompt `tidemark login
        earthdata` opens.

        Returns:
            `None` once logged in, or 1 where Earthdata rejects the login or
            no terminal is attached to answer the prompt, after printing why.
        """
        try:
            if cls.supplied() is not None:
                return None
        except LoginAttemptFailure as error:
            return EarthdataCredential.refuse(
                problem = f"NASA Earthdata rejected the saved login ({reason(error)}), "
                "so nothing was downloaded."
            )

        if not stdin.isatty():
            return EarthdataCredential.refuse(
                problem = "No NASA Earthdata login is saved, so nothing was downloaded."
            )

        answer = earthdata()

        if answer == 1:
            return 1

        cli().console.print(answer)
        return None

    def rejected(self, error: LoginAttemptFailure) -> str:
        """
        Returns the opening of the line reporting that Earthdata turned down
        the login this source supplies, carrying what Earthdata answered.

        Args:
            error: The rejection `earthaccess` raised.
        """
        return (
            f"NASA Earthdata rejected the login {self.supplier} supplies "
            f"({reason(error)})"
        )

    @classmethod
    def supplied(cls) -> Auth | None:
        """
        Logs in to NASA Earthdata from the first source that supplies
        a login, reading each in the order the members declare, without
        prompting.

        Returns:
            That login, or `None` where no source supplies one.

        Raises:
            LoginAttemptFailure: When Earthdata rejects the login a source
                                 supplies.
        """
        for strategy in cls:
            with suppress(LoginStrategyUnavailable):
                return authenticate(strategy=strategy)

        return None


class Unsaved(Exception):
    """
    Raised where a service accepted a credential and its client could not
    read back the entry written for it, which leaves `~/.netrc` holding what
    it held before that write.
    """


def aviso(*, check: bool = False) -> int | str:
    """
    Logs in to AVISO+, or confirms that the saved login opens a SWOT Level
    3 file.

    Prompts for an AVISO+ username and password, offering the username
    the `tds-odatis.aviso.altimetry.fr` entry in `~/.netrc` already holds,
    and asks AVISO's THREDDS server for one Level 3 file with them before
    writing that entry, leaving every other entry in the file as it was.

    Prints the account it logged in as, and exits 1 when:

    - AVISO rejects the login
    - AVISO answers the request for the file with another client error,
      as an account missing the SWOT products under My products may meet
    - The password typed cannot be written as a `~/.netrc` line
    - `~/.netrc` holds a line the standard library cannot read
    - Nothing answers the prompt
    - AVISO cannot be reached at all, or answers with a server error

    Args:
        check: Reads the `tds-odatis.aviso.altimetry.fr` entry without
               prompting and without writing `~/.netrc`, asks for the same
               file with it, and exits 1 when AVISO rejects the one saved or
               answers with another error, or when AVISO cannot be reached
               at all or answers with a server error. A clone with no entry
               saved passes, since the login is optional while the Level
               3 products are assessed. The `aviso` check in `mise doctor
               project` runs this mode.

    Examples:
        Save an AVISO+ username and password to `~/.netrc` once, so every
        later request for a Level 3 file authenticates without a prompt:

        ```bash
        mise run data:login:aviso
        ```

        Confirm that the saved login opens a Level 3 file, without
        prompting and without writing anything:

        ```bash
        tidemark login aviso --check
        ```
    """
    try:
        return AvisoCredential.reported() if check else AvisoCredential.logged_in()
    except EOFError:
        return AvisoCredential.refuse(
            problem = "Nothing answered the prompt for an AVISO+ login, so run the "
            "command at a terminal."
        )
    except HTTPError as error:
        status   = error.response.status_code
        answered = f"{status} {error.response.reason}"
        whose    = AvisoCredential.entry() if check else "the login typed at the prompt"

        if status == HTTPStatus.UNAUTHORIZED:
            return AvisoCredential.refuse(
                problem = f"AVISO rejected {whose} ({answered})"
                + ("." if check else ", so nothing was written.")
            )

        if status >= HTTPStatus.INTERNAL_SERVER_ERROR:
            return AvisoCredential.unreachable(error)

        return AvisoCredential.refuse(
            problem = f"AVISO answered the request for a Level 3 file with {answered}, "
            "so check that the account lists the SWOT Level 3 products under My "
            "products on MY AVISO+."
        )
    except NetrcParseError as error:
        return AvisoCredential.unreadable(error)
    except RequestException as error:
        return AvisoCredential.unreachable(error)
    except Unsaved:
        return AvisoCredential.unsaved("change the password to one holding neither")


def cli() -> App:
    """
    Returns the app this command is registered on, imported here because the
    app imports this module to register the command.
    """
    from tidemark.cli import app

    return app


def earthdata(*, check: bool = False) -> int | str:
    """
    Logs in to NASA Earthdata, or names the source that already supplies
    a login.

    Reads these sources in order:

    - The `EARTHDATA_TOKEN` variable
    - The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
    - The `urs.earthdata.nasa.gov` entry in `~/.netrc`

    Prompts for a username and password when none of those is set, and
    when Earthdata rejects the `~/.netrc` entry, which the typed login then
    replaces. Checks what is typed against Earthdata before writing that
    entry itself, leaving every other entry in the file as it was.

    Prints the account it logged in as beside the day its token expires and
    how many days remain, and exits 1 when:

    - Earthdata rejects the variable pair, which every fetch reads first
    - Earthdata rejects the login typed at the prompt
    - The password typed cannot be written as a `~/.netrc` line
    - `~/.netrc` holds a line the standard library cannot read
    - The token has expired, does not decode, or carries no readable expiry
    - Nothing answers the prompt
    - Earthdata cannot be reached at all

    Args:
        check: Reads the same sources without prompting and without writing
               `~/.netrc`, names the one that supplies the login, and exits
               1 when none of them does, when Earthdata rejects the one it
               found, when the token from `EARTHDATA_TOKEN` has expired,
               does not decode, or carries no readable expiry, or when
               Earthdata cannot be reached at all. The `earthdata` check in
               `mise doctor project` runs this mode.

    Examples:
        Save a NASA Earthdata username and password to `~/.netrc` once, so
        every later fetch authenticates without a prompt:

        ```bash
        mise run data:login:earthdata
        ```

        Ask which source already supplies the login, without prompting and
        without writing anything:

        ```bash
        tidemark login earthdata --check
        ```
    """
    try:
        if check:
            return EarthdataCredential.reported()

        return EarthdataCredential.logged_in()
    except EOFError:
        return EarthdataCredential.refuse(
            problem = "Nothing answered the prompt for a NASA Earthdata login, so set "
            "EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
            "log in where no terminal can answer."
        )
    except InvalidTokenError as error:
        return EarthdataCredential.refuse(
            problem = f"The token in EARTHDATA_TOKEN is unusable ({error}), so replace "
            "it with a new token or unset it to log in through ~/.netrc."
        )
    except LoginAttemptFailure as error:
        return EarthdataCredential.refuse(
            problem = "NASA Earthdata rejected the login typed at the prompt "
            f"({reason(error)}), so nothing was written."
        )
    except NetrcParseError as error:
        return EarthdataCredential.unreadable(error)
    # `earthaccess` leaves its own `session.post` unguarded, so the error escapes.
    except RequestException as error:
        return EarthdataCredential.unreachable(error)
    except Unsaved:
        return EarthdataCredential.unsaved(
            "set EARTHDATA_TOKEN to a token instead, or change the password to one "
            "holding neither"
        )


def reason(error: LoginAttemptFailure) -> str:
    """
    Returns what Earthdata answered when it rejected a login, read out of
    `error` with every run of whitespace collapsed to one space.

    `earthaccess` raises the rejection with a line of its own framing above
    the response body, so this returns:

    - That body as one line
    - The whole message where the framing is absent
    - `no reason given` where Earthdata answered with nothing
    """
    framing = "Authentication with Earthdata Login failed with:"

    return " ".join(str(error).removeprefix(framing).split()) or "no reason given"
