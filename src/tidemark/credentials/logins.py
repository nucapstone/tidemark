"""
Holds `Login`, the login to one service a fetch reads from, beside
`AvisoLogin` and `EarthdataLogin`, which each declare their service's facts
once, `GithubLogin`, a token that may read the project's private repository,
and `EarthdataSource`, each place `earthaccess` reads a NASA Earthdata
login from without prompting. The `tidemark login` commands log in through
`AvisoLogin` and `EarthdataLogin`, as `tidemark fetch swot` does through
`EarthdataLogin`, and the gauge snapshot reads the `data` release through
`GithubLogin`.

`earthaccess` reports a rejected login through `logger.exception` with no
handler of its own attached, which Python's handler of last resort writes to
standard error above a bare `NoneType: None`, so the handler attached below
receives those log lines and discards them.
"""

from abc              import ABC, abstractmethod
from collections.abc  import Iterator
from contextlib       import contextmanager
from dataclasses      import dataclass
from earthaccess      import Auth, login as authenticate
from earthaccess.auth import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from earthaccess.system     import PROD
from enum           import StrEnum, auto
from github.Auth    import Token
from http           import HTTPStatus
from jwt            import InvalidTokenError
from logging        import NullHandler, getLogger
from netrc          import NetrcParseError
from os             import environ
from pathlib        import Path
from pydantic_core  import from_json
from requests       import HTTPError, RequestException, head
from requests.utils import get_netrc_auth
from rich.console   import Console
from subprocess     import CalledProcessError, check_output
from sys            import stdin
from typing         import ClassVar, Self
from unittest.mock  import patch

from tidemark.credentials.entries    import NetrcFile
from tidemark.credentials.exceptions import Refused, Unsaved
from tidemark.credentials.prompts    import Entered
from tidemark.credentials.schemas    import Credential, EarthdataAuth, EarthdataExpiry

getLogger("earthaccess").addHandler(NullHandler())


@dataclass(frozen=True, kw_only=True)
class Login(ABC):
    """
    The login to one service a fetch reads from, saved as that service's own
    entry in `~/.netrc`, which prompts through `console` and prints a notice
    through `error_console`, the two consoles the app carries.

    Each subclass declares its service's facts once:

    - `host`, the machine its entry is written under
    - `name`, what a line a reader sees calls the service, and `article`,
      the article that name takes
    - `registration`, the page a free account is registered on, and
      `status`, the page to check when the service cannot be reached
    - `task`, the task that saves its login
    - `unanswered` and `unsaved`, what a reader does where nothing answers
      the prompt and where the entry written does not read back
    """

    console       : Console
    error_console : Console

    article      : ClassVar[str]
    host         : ClassVar[str]
    name         : ClassVar[str]
    registration : ClassVar[str]
    status       : ClassVar[str]
    task         : ClassVar[str]
    unanswered   : ClassVar[str]
    unsaved      : ClassVar[str]

    def accepted(self, credential: Credential) -> object:
        """
        Checks `credential` against the service, writes its entry, and reads
        that entry back the way the service's own client reads it.

        Returns:
            What `recalled` read back out of the entry.

        Raises:
            Unsaved: When the entry just written does not read back, which
                     puts the file back as it was before the write.
        """
        self.check(credential)

        with NetrcFile().kept():
            self.write(credential)

            return self.recalled(credential)

    @abstractmethod
    def check(self, credential: Credential):
        """
        Logs in to the service with `credential` before anything is written,
        which each subclass does through the service's own client.

        Raises:
            Refused: When the service rejects the credential.
        """

    def entered(self) -> Credential:
        """
        Asks for a username and password at the prompt, opening on a line
        naming where a free account is registered and offering the username
        the service's entry already holds.

        A first login has no username to offer and passes rich's own
        no-default sentinel in its place, since `PromptBase.__call__`
        returns any other default on an empty entry before the check for
        one runs.
        """
        self.console.print(
            f"Log in to {self.name}, registering a free account at "
            f"{self.registration} first if you do not have one."
        )

        username = Entered.ask(
            "Username",
            console = self.console,
            default = NetrcFile().remembered(self.host) or ...
        )
        password = Entered.ask("Password", console=self.console, password=True)

        return Credential(password=password, username=username)

    @classmethod
    def entry(cls) -> str:
        """
        Names the service's entry the way a line a reader sees names it.
        """
        return f"the {cls.host} entry in ~/.netrc"

    @abstractmethod
    def logged_in(self) -> str:
        """
        Logs in to the service, prompting where a login is needed.

        Returns:
            The line the login closes on.

        Raises:
            Refused: When the login meets a failure a reader sees.
        """

    @abstractmethod
    def recalled(self, credential: Credential) -> object:
        """
        Reads the entry `write` wrote for `credential` back through the
        service's own client, which each subclass does for its service.

        Raises:
            Unsaved: When the entry does not read back as `credential`.
        """

    def refused(self, problem: str) -> Refused:
        """
        Builds the failure carrying `problem`, the line a reader sees,
        beside the task that saves a login to the service and the page a
        free account is registered on.
        """
        return Refused(problem, registration=self.registration, task=self.task)

    @contextmanager
    def refusing(self) -> Iterator[None]:
        """
        Raises each failure the block meets that any service's login can
        meet as `Refused`, carrying the line a reader sees, meaning a prompt
        nothing answers, a `~/.netrc` the standard library cannot read,
        a service that cannot be reached, and an entry that does not read
        back.
        """
        try:
            yield
        except EOFError as error:
            raise self.refused(
                f"Nothing answered the prompt for {self.article} {self.name} login, "
                f"so {self.unanswered}."
            ) from error
        except NetrcParseError as error:
            raise self.refused(
                f"{error.filename} does not parse at line {error.lineno}, so correct "
                "or remove that file."
            ) from error
        except RequestException as error:
            raise self.refused(
                f"{self.name} could not be reached ({type(error).__name__}), so check "
                f"{self.status} before trying again."
            ) from error
        except Unsaved as error:
            raise self.refused(
                "The login typed at the prompt did not read back from the ~/.netrc "
                "entry written for it, and that file now holds what it held before. A "
                "space in the password ends the value early and a backslash is dropped "
                f"when the entry is read, so {self.unsaved}."
            ) from error

    @abstractmethod
    def reported(self) -> str:
        """
        Names the saved login without prompting and without writing
        `~/.netrc`.

        Returns:
            The line naming that login.

        Raises:
            Refused: When the saved login fails.
        """

    def write(self, credential: Credential):
        """
        Writes the service's entry for `credential` at the path
        `earthaccess.auth.netrc_path` returns, readable by its owner alone.
        """
        NetrcFile().save(self.host, *credential.pair)


class GithubLogin(Token):
    """
    One token that may read the project's private repository, held as
    PyGithub's `Auth.Token` holds it, which prints no token.
    """

    @classmethod
    def candidates(cls) -> Iterator[Self]:
        """
        Finds every token in the order a fetch tries them, `GH_TOKEN` and
        then `GITHUB_TOKEN` where either is set, then the token of each
        account `gh auth status` lists for github.com.
        """
        for variable in ("GH_TOKEN", "GITHUB_TOKEN"):
            if token := environ.get(variable):
                yield cls(token)

        yield from cls.signed_in()

    @classmethod
    def signed_in(cls) -> Iterator[Self]:
        """
        Reads the token of each account `gh auth status` lists for
        github.com through `gh auth token --user`, one account at a time as
        a caller reaches it, leaving out an account whose token `gh` cannot
        read.

        Returns:
            Those tokens, or none where `gh` is not installed.
        """
        try:
            hosts = from_json(check_output(["gh", "auth", "status", "--json", "hosts"]))
        except (CalledProcessError, FileNotFoundError):
            return

        for account in hosts["hosts"].get("github.com", []):
            try:
                token = check_output(
                    ["gh", "auth", "token", "--user", account["login"]],
                    text = True
                ).strip()
            except CalledProcessError:
                continue
            yield cls(token)


class EarthdataLogin(Login):
    """
    A login to NASA Earthdata, saved as the `urs.earthdata.nasa.gov`
    entry the library reads back, where every source `earthaccess` reads
    a login from without prompting is read through `sourced`, in the order
    `EarthdataSource` declares.
    """

    article      : ClassVar[str] = "a"
    host         : ClassVar[str] = PROD.edl_hostname
    name         : ClassVar[str] = "NASA Earthdata"
    registration : ClassVar[str] = "https://urs.earthdata.nasa.gov"
    status       : ClassVar[str] = "https://status.earthdata.nasa.gov"
    task         : ClassVar[str] = "data:login:earthdata"
    unanswered   : ClassVar[str] = (
        "set EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
        "log in where no terminal can answer"
    )
    unsaved: ClassVar[str] = (
        "set EARTHDATA_TOKEN to a token instead, or change the password to one holding "
        "neither"
    )

    def check(self, credential: Credential):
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
            Refused: When Earthdata rejects the credential.
        """
        try:
            with patch.dict(
                environ,
                EARTHDATA_PASSWORD = credential.password.get_secret_value(),
                EARTHDATA_USERNAME = credential.username
            ):
                environ.pop("EARTHDATA_TOKEN", None)
                authenticate(strategy=EarthdataSource.ENVIRONMENT)
        except LoginAttemptFailure as error:
            raise self.refused(
                f"{self.name} rejected the login typed at the prompt "
                f"({reason(error)}), so nothing was written."
            ) from error

    def logged(self, auth: EarthdataAuth) -> str:
        """
        Names the account `auth` logged in as, or the variable its token
        came from, beside the day that token expires and how much of its
        life is left.

        Raises:
            Refused: When the token is unusable.
        """
        if auth.username:
            return (
                f"Logged in to {self.name} as {auth.username}, with a token that "
                f"{self.stated(auth)}"
            )

        return (
            f"Logged in to {self.name} with EARTHDATA_TOKEN, which {self.stated(auth)}"
        )

    def logged_in(self) -> str:
        """
        Logs in to NASA Earthdata from the sources `earthaccess` reads
        without prompting, and prompts for a credential of its own when none
        of them holds a login.

        A rejected pair ends the run, because `earthaccess.login` reads
        those variables first in every fetch and nothing written here is
        reached past them, whereas a rejected `urs.earthdata.nasa.gov` entry
        goes on to the prompt, whose typed login replaces that entry.

        Returns:
            The line `logged` names the login with.

        Raises:
            Refused: When Earthdata rejects the variable pair or the typed
                     credential, or cannot be reached, when the token is
                     unusable, when the entry cannot be written or read, or
                     when nothing answers the prompt.
        """
        with self.refusing():
            match self.sourced():
                case EarthdataSource.NETRC as source, LoginAttemptFailure() as error:
                    self.error_console.print(
                        f"{source.rejected(error)}, so the login typed below "
                        "replaces it."
                    )
                case source, LoginAttemptFailure() as error:
                    raise self.refused(
                        f"{source.rejected(error)}, and every fetch reads those "
                        f"variables before ~/.netrc{source.remedy}."
                    )
                case _, auth: return self.logged(auth)

            return self.logged(self.accepted(self.entered()))

    def obtained(self) -> str | None:
        """
        Logs in to NASA Earthdata for a fetch from the first source holding
        a login, and where none does, opens the prompt `logged_in` opens.

        Returns:
            The line `logged` names a login typed at the prompt with, or
            `None` where a source supplied the login.

        Raises:
            Refused: When Earthdata rejects the login a source supplies,
                     when no source holds one and no terminal is attached
                     to type one at, or when the prompt fails as it does
                     for `logged_in`.
        """
        with self.refusing():
            match self.sourced():
                case _, LoginAttemptFailure() as error:
                    raise self.refused(
                        f"{self.name} rejected the saved login ({reason(error)}), so "
                        "nothing was downloaded."
                    )
                case _, _: return None

            if not stdin.isatty():
                raise self.refused(
                    f"No {self.name} login is saved, so nothing was downloaded."
                )

            return self.logged(self.accepted(self.entered()))

    def recalled(self, credential: Credential) -> EarthdataAuth:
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
            return Auth().login(strategy=EarthdataSource.NETRC)
        except (LoginAttemptFailure, LoginStrategyUnavailable) as error:
            raise Unsaved from error

    def reported(self) -> str:
        """
        Names the source that supplies a NASA Earthdata login, reading
        the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
        `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry
        in `~/.netrc`, without prompting and without writing `~/.netrc`.

        Returns:
            The line naming that source beside the day the token expires and
            how much of its life is left.

        Raises:
            Refused: When none of them supplies a login, Earthdata rejects
                     the one it found or cannot be reached, or the token
                     is unusable.
        """
        with self.refusing():
            match self.sourced():
                case source, LoginAttemptFailure() as error:
                    raise self.refused(f"{source.rejected(error)}{source.remedy}.")
                case source, auth if auth.username:
                    return (
                        f"A login to {self.name} as {auth.username} comes from "
                        f"{source.supplier} and {self.stated(auth)}"
                    )
                case _, auth:
                    return (
                        f"A login to {self.name} comes from EARTHDATA_TOKEN and "
                        f"{self.stated(auth)}"
                    )

            raise self.refused(
                f"No {self.name} login is set in EARTHDATA_TOKEN, in "
                f"{EarthdataSource.ENVIRONMENT.supplier}, or in "
                f"{EarthdataSource.NETRC.supplier}."
            )

    def sourced(
        self
    ) -> tuple[EarthdataSource, EarthdataAuth | LoginAttemptFailure] | None:
        """
        Logs in to NASA Earthdata from each source in the order
        `EarthdataSource` declares, without prompting, stopping at the first
        that holds a login.

        Returns:
            That source beside the login it supplied, or beside the rejection
            Earthdata answered that login with, or `None` where no source
            holds a login.
        """
        for source in EarthdataSource:
            try:
                return source, authenticate(strategy=source)
            except LoginAttemptFailure as error:
                return source, error
            except LoginStrategyUnavailable:
                continue

        return None

    def stated(self, auth: EarthdataAuth) -> str:
        """
        Names the day the token `auth` holds expires and how much of its
        life is left.

        Raises:
            Refused: When the token in `EARTHDATA_TOKEN` has expired,
                     carries no expiry, does not decode, or carries an
                     expiry no date can be read from.
        """
        try:
            return EarthdataExpiry.sourced(auth, self.registration).stated
        except InvalidTokenError as error:
            raise self.refused(
                f"The token in EARTHDATA_TOKEN is unusable ({error}), so replace it "
                "with a new token or unset it to log in through ~/.netrc."
            ) from error

    def write(self, credential: Credential):
        """
        Writes the `urs.earthdata.nasa.gov` entry, and creates the
        `~/.urs_cookies` and `~/.dodsrc` files a netCDF reader needs
        wherever either one is missing.
        """
        super().write(credential)

        cookies = Path.home() / ".urs_cookies"

        cookies.touch()

        settings = Path.home() / ".dodsrc"

        if not settings.is_file():
            settings.write_text(
                f"HTTP.COOKIEJAR={cookies}\nHTTP.NETRC={netrc_path()}\n",
                encoding = "utf-8"
            )


class EarthdataSource(StrEnum):
    """
    A place `earthaccess` reads a NASA Earthdata login from without
    prompting, declared in the order it reads them, where each member's
    value is the strategy name its `login` call takes.
    """

    ENVIRONMENT = auto()
    NETRC       = auto()

    @property
    def remedy(self) -> str:
        """
        Names what a reader does about a login this source supplies that
        Earthdata turned down, which is nothing of their own for the entry
        the prompt rewrites.
        """
        match self:
            case EarthdataSource.ENVIRONMENT:
                return ", so correct or unset both variables"
            case EarthdataSource.NETRC: return ""

    @property
    def supplier(self) -> str:
        """
        Names this source the way a line a reader sees names it.
        """
        match self:
            case EarthdataSource.ENVIRONMENT:
                return "the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair"
            case EarthdataSource.NETRC: return EarthdataLogin.entry()

    def rejected(self, error: LoginAttemptFailure) -> str:
        """
        Writes the opening of the line reporting that Earthdata turned down
        the login this source supplies, carrying what Earthdata answered.

        Args:
            error: The rejection `earthaccess` raised.
        """
        return (
            f"{EarthdataLogin.name} rejected the login {self.supplier} supplies "
            f"({reason(error)})"
        )


class AvisoLogin(Login):
    """
    A login to AVISO+, whose THREDDS server reads it through HTTP Basic
    authentication on every download and every OPeNDAP request, so a client
    sending the `tds-odatis.aviso.altimetry.fr` entry in `~/.netrc` reaches
    each SWOT Level 3 file without a prompt.

    The check requests the head of `probe`, the first pass of version 3.0 of
    the reprocessed Level 3 Expert product, where the server answers 401 to
    a login it rejects.
    """

    article      : ClassVar[str] = "an"
    host         : ClassVar[str] = "tds-odatis.aviso.altimetry.fr"
    name         : ClassVar[str] = "AVISO+"
    registration : ClassVar[str] = (
        "https://www.aviso.altimetry.fr/en/data/data-access/registration-form.html"
    )
    status     : ClassVar[str] = "https://www.aviso.altimetry.fr"
    task       : ClassVar[str] = "data:login:aviso"
    unanswered : ClassVar[str] = "run the command at a terminal"
    unsaved    : ClassVar[str] = "change the password to one holding neither"

    probe: ClassVar[str] = (
        f"https://{host}/thredds/fileServer/"
        "dataset-l3-swot-karin-nadir-validated/l3_lr_ssh/v3_0/Expert/reproc/cycle_001/"
        "SWOT_L3_LR_SSH_Expert_001_149_20230726T122756_20230726T131923_v3.0.nc"
    )

    def check(self, credential: Credential):
        """
        Asks the THREDDS server for the head of `probe` with `credential`.

        Raises:
            HTTPError : When the server answers with a server error.
            Refused   : When the server rejects the credential or answers
                        with another client error.
        """
        self.opens(
            credential.pair,
            closing = ", so nothing was written",
            whose   = "the login typed at the prompt"
        )

    def logged_in(self) -> str:
        """
        Asks for a credential at the prompt and saves it once the server
        opens `probe` with it.

        Returns:
            The line naming the account it logged in as.

        Raises:
            Refused: When the server rejects the credential, answers with
                     another error, or cannot be reached, when the entry
                     cannot be written or read, or when nothing answers
                     the prompt.
        """
        with self.refusing():
            credential = self.entered()
            self.accepted(credential)

        return f"Logged in to {self.name} as {credential.username}"

    def opens(self, login: tuple[str, str], whose: str, closing: str = ""):
        """
        Asks the THREDDS server for the head of `probe` with `login`,
        following any redirect the server answers with.

        Args:
            login   : The username and the password sent.
            whose   : What the line a reader sees calls `login`.
            closing : What that line closes on where the server rejects it.

        Raises:
            HTTPError : When the server answers with a server error.
            Refused   : When the server rejects `login`, answering 401, or
                        answers with another client error.
        """
        try:
            head(
                self.probe,
                allow_redirects = True,
                auth            = login,
                timeout         = 30
            ).raise_for_status()
        except HTTPError as error:
            status   = error.response.status_code
            answered = f"{status} {error.response.reason}"

            if status == HTTPStatus.UNAUTHORIZED:
                raise self.refused(
                    f"AVISO rejected {whose} ({answered}){closing}."
                ) from error

            if status < HTTPStatus.INTERNAL_SERVER_ERROR:
                raise self.refused(
                    f"AVISO answered the request for a Level 3 file with {answered}, "
                    "so check that the account lists the SWOT Level 3 products under "
                    "My products on MY AVISO+."
                ) from error

            raise

    def recalled(self, credential: Credential) -> tuple[str, str]:
        """
        Reads the entry back through `requests.utils.get_netrc_auth`, the
        lookup `requests` runs on every request that names no login of its
        own.

        Returns:
            The username and the password the entry holds.

        Raises:
            Unsaved: When the entry reads back as anything other than
                     `credential`, as a password holding a backslash does.
        """
        if (saved := self.saved()) != credential.pair:
            raise Unsaved

        return saved

    def reported(self) -> str:
        """
        Asks the server for `probe` with the saved entry, without prompting
        and without writing `~/.netrc`.

        Returns:
            The line naming the account the entry holds, or the line saying
            that no entry is saved, since only a comparison with the Level 3
            products reads one.

        Raises:
            Refused: When the server rejects the entry, answers with another
                     error, or cannot be reached, or when `~/.netrc` cannot
                     be read.
        """
        with self.refusing():
            if (saved := self.saved()) is None:
                return (
                    f"No {self.name} login is saved in {self.entry()}, which only a "
                    "comparison with the SWOT Level 3 products needs"
                )

            self.opens(saved, whose=self.entry())

        return (
            f"A login to {self.name} as {saved[0]} comes from {self.entry()} and opens "
            "a Level 3 file"
        )

    def saved(self) -> tuple[str, str] | None:
        """
        Reads the `tds-odatis.aviso.altimetry.fr` entry through
        `requests.utils.get_netrc_auth`, the lookup `requests` runs on every
        request that names no login of its own.

        Returns:
            The username and the password the entry holds, or the `default`
            entry's where none names the host, or `None` where neither is
            saved.
        """
        return get_netrc_auth(self.probe, raise_errors=True)


def reason(error: LoginAttemptFailure) -> str:
    """
    Reads what Earthdata answered when it rejected a login out of `error`,
    with every run of whitespace collapsed to one space.

    `earthaccess` raises the rejection with a line of its own framing above
    the response body, so this returns:

    - That body as one line
    - The whole message where the framing is absent
    - `no reason given` where Earthdata answered with nothing
    """
    framing = "Authentication with Earthdata Login failed with:"

    return " ".join(str(error).removeprefix(framing).split()) or "no reason given"
