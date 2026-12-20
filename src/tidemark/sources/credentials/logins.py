"""
Holds `Login`, the login to one service a fetch reads from, beside
`AvisoLogin`, `EarthdataLogin`, and `UsgsLogin`, which each declare their
service's facts once, `Source`, each place a login is read from without
prompting, and `Keyed`, the transport sending a key to one host. The
`tidemark login` commands log in through them, as `tidemark fetch swot`
does through `EarthdataLogin`, and every request to the USGS Water Data API
carries the key `UsgsLogin.found` reads.

`earthaccess` reports a rejected login through `logger.exception` with no
handler of its own attached, which Python's handler of last resort writes to
standard error above a bare `NoneType: None`, so the handler attached below
receives those log lines and discards them.
"""

from abc              import ABC, abstractmethod
from collections.abc  import Iterator
from contextlib       import contextmanager
from earthaccess      import Auth, login as authenticate
from earthaccess.auth import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from earthaccess.system     import PROD
from enum              import StrEnum, auto
from http              import HTTPStatus
from jwt               import InvalidTokenError
from logging           import NullHandler, getLogger
from netrc             import NetrcParseError
from os                import environ
from pathlib           import Path
from pydantic          import BaseModel, InstanceOf, SecretStr
from requests          import HTTPError, PreparedRequest, RequestException, Response, Session, head
from requests.adapters import HTTPAdapter
from requests.utils    import get_netrc_auth
from rich.console      import Console
from sys               import stdin
from threading         import RLock
from typing            import ClassVar
from unittest.mock     import patch

from tidemark.sources.credentials.entries    import NetrcFile
from tidemark.sources.credentials.exceptions import Refused, Rejected, Unsaved
from tidemark.sources.credentials.prompts    import Entered
from tidemark.sources.credentials.schemas    import Credential, EarthdataAuth, EarthdataExpiry

getLogger("earthaccess").addHandler(NullHandler())


class Keyed(HTTPAdapter):
    """
    The transport a session sends every request to one host through, adding
    a key as one header to a copy of each request, so a request the host
    redirects elsewhere leaves through another transport without it, since
    `requests` builds a redirected request from the one it sent rather than
    from that copy.

    Each copy also drops the HTTP Basic authorization `requests` adds from
    a `~/.netrc` entry naming the host, so a key the entry holds reaches the
    host in the one header alone.
    """

    def __init__(self, *, header: str, key: SecretStr):
        """
        Holds the `header` the host reads a key from beside the `key` it
        sends.
        """
        super().__init__()

        self.header = header
        self.key    = key

    def send(self, request: PreparedRequest, **kwargs: object) -> Response:
        """
        Sends a copy of `request` carrying the key, as `HTTPAdapter.send`
        sends any request.

        Returns:
            What the host answered.
        """
        keyed = request.copy()
        keyed.headers[self.header] = self.key.get_secret_value()
        keyed.headers.pop("Authorization", None)

        return super().send(keyed, **kwargs)


class Source(StrEnum):
    """
    A place a login is read from without prompting, declared in the order
    every login reads them, where each member's value is the strategy name
    the `login` call of `earthaccess` takes.
    """

    ENVIRONMENT = auto()
    NETRC       = auto()


LOGIN_LOCK = RLock()


class Login(BaseModel, ABC, extra="forbid", frozen=True):
    """
    The login to one service a fetch reads from, saved as that service's own
    entry in `~/.netrc`, which prompts through `console` and prints a notice
    through `error_console`, the two consoles the app carries.

    Each subclass declares its service's facts once:

    - `host`, the machine its entry is written under
    - `name`, what a line a reader sees calls the service, and `article`,
      the article that name takes
    - `registration`, the page a free login is registered on, `kind`, what
      that page registers, and `status`, the page to check when the service
      cannot be reached
    - `task`, the task that saves its login
    - `unanswered` and `unsaved`, what a reader does where nothing answers
      the prompt and where the entry written does not read back
    - `account` and `secret`, the fields the prompt asks for
    - `sources`, each place a login is read from without prompting, in the
      order they are read, where `variables` names the environment's and
      `restated` names it again later in the same line
    - `optional`, what a report closes on where no source holds a login,
      `None` for a login every fetch needs

    The prompt asks for a username, offering the one the entry already
    holds, unless `account` names the login every entry of the service is
    written under, then for `secret` without echoing what is typed.
    """

    console       : InstanceOf[Console]
    error_console : InstanceOf[Console]

    account      : ClassVar[str | None] = None
    article      : ClassVar[str]
    host         : ClassVar[str]
    kind         : ClassVar[str] = "account"
    name         : ClassVar[str]
    optional     : ClassVar[str | None] = None
    registration : ClassVar[str]
    restated     : ClassVar[str]                = ""
    secret       : ClassVar[str]                = "Password"
    sources      : ClassVar[tuple[Source, ...]] = (Source.NETRC,)
    status       : ClassVar[str]
    task         : ClassVar[str]
    unanswered   : ClassVar[str]
    unsaved      : ClassVar[str]
    variables    : ClassVar[str] = ""

    def accepted(self, credential: Credential) -> object:
        """
        Serialize the environment overrides that the external login clients
        require.
        """
        with LOGIN_LOCK:
            return self.verified(credential)

    @abstractmethod
    def check(self, credential: Credential):
        """
        Logs in to the service with `credential` before anything is written,
        which each subclass does through the service's own client.

        Raises:
            Rejected: When the service turns the credential down.
        """

    def configured(self):
        """
        Set up any additional client files after the credential is
        committed.
        """

    def entered(self) -> Credential:
        """
        Asks at the prompt for the fields the record sets out, opening on a
        line naming where a free login is registered.

        A first login has no username to offer and passes rich's own
        no-default sentinel in its place, since `PromptBase.__call__`
        returns any other default on an empty entry before the check for
        one runs.
        """
        self.console.print(
            f"Log in to {self.name}, registering a free {self.kind} at "
            f"{self.registration} first if you do not have one."
        )

        username = self.account or Entered.ask(
            "Username",
            console = self.console,
            default = NetrcFile().remembered(self.host) or ...
        )
        password = Entered.ask(self.secret, console=self.console, password=True)

        return Credential(password=password, username=username)

    @classmethod
    def entry(cls) -> str:
        """
        Names the service's entry the way a line a reader sees names it.
        """
        return f"the {cls.host} entry in ~/.netrc"

    @abstractmethod
    def logged(self, source: Source, supplied: object) -> str:
        """
        Writes the line a login closes on, naming the login `source`
        supplied as `supplied`, which is the entry just written for a login
        typed at the prompt.
        """

    def logged_in(self) -> str:
        """
        Logs in from the first source holding a login, as `sourced` reads
        them, and prompts for a credential of its own when none of them
        holds one.

        A login the environment supplies that the service rejects ends the
        run, because every fetch reads that source first and nothing written
        here is reached past it, whereas a rejected entry in `~/.netrc` goes
        on to the prompt, whose typed login replaces that entry.

        Returns:
            The line `logged` names the login with.

        Raises:
            Refused: When the service rejects the environment's login or the
                     typed credential, or cannot be reached, when the entry
                     cannot be written or read, or when nothing answers
                     the prompt.
        """
        with self.refusing():
            match self.sourced():
                case Source.NETRC as source, Rejected() as rejection:
                    self.error_console.print(
                        f"{self.rejected(rejection, source)}, so the login typed "
                        "below replaces it."
                    )
                case source, Rejected() as rejection:
                    raise self.refused(
                        f"{self.rejected(rejection, source)}, and every fetch reads "
                        f"{self.restated} before ~/.netrc{self.remedy(source)}."
                    )
                case source, supplied: return self.logged(source, supplied)

            return self.logged(Source.NETRC, self.accepted(self.entered()))

    @classmethod
    @abstractmethod
    def missing(cls) -> str:
        """
        Writes the line saying that no source holds a login.
        """

    @abstractmethod
    def named(self, source: Source, supplied: object) -> str:
        """
        Writes the line a report closes on, naming the login `source`
        supplied as `supplied`.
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
        return Refused(
            problem,
            kind         = self.kind,
            registration = self.registration,
            task         = self.task
        )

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
            raise self.refused(f"{NetrcFile.unparsed(error)}.") from error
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

    @classmethod
    def rejected(cls, rejection: Rejected, source: Source) -> str:
        """
        Writes the opening of the line reporting that the service turned
        down the login `source` supplies, carrying what the service
        answered.
        """
        return (
            f"{cls.name} rejected the login {cls.supplier(source)} supplies "
            f"({rejection})"
        )

    @classmethod
    def remedy(cls, source: Source) -> str:
        """
        Names what a reader does about a login `source` supplies that the
        service turned down, which is nothing of their own for the entry the
        prompt rewrites.
        """
        match source:
            case Source.ENVIRONMENT : return f", so correct or unset {cls.restated}"
            case Source.NETRC       : return ""

    def reported(self) -> str:
        """
        Names the source that supplies a login, reading each in the
        order `sources` declares, without prompting and without writing
        `~/.netrc`.

        Returns:
            The line `named` names that login with, or, where no source
            holds a login and the login is optional, the line saying so
            beside `optional`.

        Raises:
            Refused: When the service rejects the login a source supplies or
                     cannot be reached, when `~/.netrc` cannot be read, or
                     when no source holds a login every fetch needs.
        """
        with self.refusing():
            match self.sourced():
                case source, Rejected() as rejection:
                    raise self.refused(
                        f"{self.rejected(rejection, source)}{self.remedy(source)}."
                    )
                case source, supplied: return self.named(source, supplied)

            if self.optional is None:
                raise self.refused(f"{self.missing()}.")

        return f"{self.missing()}, {self.optional}"

    def sourced(self) -> tuple[Source, object] | None:
        """
        Logs in from each source in the order `sources` declares, without
        prompting, stopping at the first that holds a login.

        Returns:
            That source beside the login it supplied, or beside the
            rejection the service answered that login with, or `None` where
            no source holds a login.
        """
        for source in self.sources:
            try:
                if (supplied := self.supplied(source)) is not None:
                    return source, supplied
            except Rejected as rejection:
                return source, rejection

        return None

    @abstractmethod
    def supplied(self, source: Source) -> object | None:
        """
        Logs in from `source` without prompting, which each subclass does
        through the service's own client.

        Returns:
            The login `source` supplied, or `None` where it holds none.

        Raises:
            Rejected: When the service turns that login down.
        """

    @classmethod
    def supplier(cls, source: Source) -> str:
        """
        Names `source` the way a line a reader sees names it.
        """
        match source:
            case Source.ENVIRONMENT : return cls.variables
            case Source.NETRC       : return cls.entry()

    def verified(self, credential: Credential) -> object:
        """
        Checks `credential` against the service, writes its entry, and reads
        that entry back the way the service's own client reads it.

        Returns:
            What `recalled` read back out of the entry.

        Raises:
            Refused: When the service rejects the credential, before
                     anything is written.
            Unsaved: When the staged entry cannot be read back.
        """
        try:
            self.check(credential)
        except Rejected as rejection:
            raise self.refused(
                f"{self.name} rejected the login typed at the prompt ({rejection}), "
                "so nothing was written."
            ) from rejection

        with NetrcFile().updating(self.host, *credential.pair) as staged:
            with patch.dict(environ, NETRC=str(staged)):
                saved = self.recalled(credential)

        self.configured()
        return saved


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

    article  : ClassVar[str] = "an"
    host     : ClassVar[str] = "tds-odatis.aviso.altimetry.fr"
    name     : ClassVar[str] = "AVISO+"
    optional : ClassVar[str] = (
        "which only a comparison with the SWOT Level 3 products needs"
    )
    registration: ClassVar[str] = (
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
            HTTPError: When the server answers with a server error.
            Refused: When the server answers with a client error other
                     than 401.
            Rejected: When the server rejects the credential.
        """
        self.opens(credential.pair)

    def logged(self, source: Source, supplied: tuple[str, str]) -> str:
        """
        Names the account the login `supplied` logged in as.
        """
        return f"Logged in to {self.name} as {supplied[0]}"

    def logged_in(self) -> str:
        """
        Asks for a credential at the prompt, whatever entry is saved, and
        saves it once the server opens `probe` with it.

        Returns:
            The line naming the account it logged in as.

        Raises:
            Refused: When the server rejects the credential, answers with
                     another error, or cannot be reached, when the entry
                     cannot be written or read, or when nothing answers
                     the prompt.
        """
        with self.refusing():
            saved = self.accepted(self.entered())

        return self.logged(Source.NETRC, saved)

    @classmethod
    def missing(cls) -> str:
        """
        Names the entry a login was looked for in where it holds none.
        """
        return f"No {cls.name} login is saved in {cls.entry()}"

    def named(self, source: Source, supplied: tuple[str, str]) -> str:
        """
        Names the account the entry holds and the file it opens.
        """
        return (
            f"A login to {self.name} as {supplied[0]} comes from "
            f"{self.supplier(source)} and opens a Level 3 file"
        )

    def opens(self, login: tuple[str, str]):
        """
        Asks the THREDDS server for the head of `probe` with `login`, the
        username and the password sent, following any redirect the server
        answers with.

        Raises:
            HTTPError: When the server answers with a server error.
            Refused: When the server answers with a client error other
                     than 401.
            Rejected: When the server rejects `login`, answering 401.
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
                raise Rejected(answered) from error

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

    @classmethod
    def saved(cls) -> tuple[str, str] | None:
        """
        Reads the `tds-odatis.aviso.altimetry.fr` entry through
        `requests.utils.get_netrc_auth`, the lookup `requests` runs on every
        request that names no login of its own.

        Returns:
            The username and the password the entry holds, or the `default`
            entry's where none names the host, or `None` where neither is
            saved.
        """
        return get_netrc_auth(cls.probe, raise_errors=True)

    def supplied(self, source: Source) -> tuple[str, str] | None:
        """
        Asks the server for `probe` with the saved entry, the one source an
        AVISO+ login is read from.

        Returns:
            The username and the password the entry holds, or `None` where
            none is saved.

        Raises:
            HTTPError: When the server answers with a server error.
            Refused: When the server answers with a client error other
                     than 401.
            Rejected: When the server rejects the entry.
        """
        if (saved := self.saved()) is not None:
            self.opens(saved)

        return saved


class EarthdataLogin(Login):
    """
    A login to NASA Earthdata, saved as the `urs.earthdata.nasa.gov` entry
    the library reads back, where each source is a strategy `earthaccess`
    reads a login through without prompting, its environment strategy
    reading `EARTHDATA_TOKEN` ahead of the variable pair.
    """

    article      : ClassVar[str]                = "a"
    host         : ClassVar[str]                = PROD.edl_hostname
    name         : ClassVar[str]                = "NASA Earthdata"
    registration : ClassVar[str]                = "https://urs.earthdata.nasa.gov"
    restated     : ClassVar[str]                = "both variables"
    sources      : ClassVar[tuple[Source, ...]] = (Source.ENVIRONMENT, Source.NETRC)
    status       : ClassVar[str]                = "https://status.earthdata.nasa.gov"
    task         : ClassVar[str]                = "data:login:earthdata"
    unanswered   : ClassVar[str]                = (
        "set EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
        "log in where no terminal can answer"
    )
    unsaved: ClassVar[str] = (
        "set EARTHDATA_TOKEN to a token instead, or change the password to one holding "
        "neither"
    )
    variables: ClassVar[str] = "the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair"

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
            Rejected: When Earthdata rejects the credential.
        """
        try:
            with patch.dict(
                environ,
                EARTHDATA_PASSWORD = credential.password.get_secret_value(),
                EARTHDATA_USERNAME = credential.username
            ):
                environ.pop("EARTHDATA_TOKEN", None)
                authenticate(strategy=Source.ENVIRONMENT)
        except LoginAttemptFailure as error:
            raise Rejected(reason(error)) from error

    def configured(self):
        """
        Point the Earthdata client at the committed credentials.
        """
        cookies = Path.home() / ".urs_cookies"

        cookies.touch()

        settings = Path.home() / ".dodsrc"

        if not settings.is_file():
            settings.write_text(
                f"HTTP.COOKIEJAR={cookies}\nHTTP.NETRC={netrc_path()}\n",
                encoding = "utf-8"
            )

    def logged(self, source: Source, supplied: EarthdataAuth) -> str:
        """
        Names the account `supplied` logged in as, or the variable its token
        came from, beside the day that token expires and how much of its
        life is left.

        Raises:
            Refused: When the token is unusable.
        """
        if supplied.username:
            return (
                f"Logged in to {self.name} as {supplied.username}, with a token that "
                f"{self.stated(supplied)}"
            )

        return (
            f"Logged in to {self.name} with EARTHDATA_TOKEN, which "
            f"{self.stated(supplied)}"
        )

    @classmethod
    def missing(cls) -> str:
        """
        Names every source a login was looked for in where none holds one.
        """
        return (
            f"No {cls.name} login is set in EARTHDATA_TOKEN, in "
            f"{cls.supplier(Source.ENVIRONMENT)}, or in {cls.supplier(Source.NETRC)}"
        )

    def named(self, source: Source, supplied: EarthdataAuth) -> str:
        """
        Names the account `supplied` logged in as, or the variable its token
        came from, beside `source` and the day that token expires.

        Raises:
            Refused: When the token is unusable.
        """
        if supplied.username:
            return (
                f"A login to {self.name} as {supplied.username} comes from "
                f"{self.supplier(source)} and {self.stated(supplied)}"
            )

        return (
            f"A login to {self.name} comes from EARTHDATA_TOKEN and "
            f"{self.stated(supplied)}"
        )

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
                case _, Rejected() as rejection:
                    raise self.refused(
                        f"{self.name} rejected the saved login ({rejection}), so "
                        "nothing was downloaded."
                    )
                case _, _: return None

            if not stdin.isatty():
                raise self.refused(
                    f"No {self.name} login is saved, so nothing was downloaded."
                )

            return self.logged(Source.NETRC, self.accepted(self.entered()))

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
            return Auth().login(strategy=Source.NETRC)
        except (LoginAttemptFailure, LoginStrategyUnavailable) as error:
            raise Unsaved from error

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

    def supplied(self, source: Source) -> EarthdataAuth | None:
        """
        Logs in to NASA Earthdata through the strategy `source` names.

        Returns:
            The login it supplied, or `None` where that strategy holds none.

        Raises:
            Rejected: When Earthdata rejects that login.
        """
        try:
            return authenticate(strategy=source)
        except LoginAttemptFailure as error:
            raise Rejected(reason(error)) from error
        except LoginStrategyUnavailable:
            return None


class UsgsLogin(Login):
    """
    A key to the USGS Water Data API, which raises the API's hourly
    limit on requests, read from `API_USGS_PAT`, the variable USGS's
    own `dataretrieval` clients for Python and R read, and then from the
    `api.waterdata.usgs.gov` entry in `~/.netrc`, written under the login
    `api_key`, the name of the query parameter the API also reads a key
    from.

    The API reads a key from the `X-Api-Key` header as well, which `Keyed`
    sends on every request to the API's host over HTTPS, so the key never
    enters an address. The check asks for one monitoring location with the
    key, where the API answers 403 to a key it rejects even once the hourly
    limit on requests without a key is spent, so a 429 accepts the key.
    """

    account  : ClassVar[str] = "api_key"
    article  : ClassVar[str] = "a"
    header   : ClassVar[str] = "X-Api-Key"
    host     : ClassVar[str] = "api.waterdata.usgs.gov"
    kind     : ClassVar[str] = "API key"
    name     : ClassVar[str] = "USGS"
    optional : ClassVar[str] = (
        "so every request to the Water Data API goes without one, under the lower "
        "hourly limit"
    )
    registration : ClassVar[str] = "https://api.waterdata.usgs.gov/signup/"
    restated     : ClassVar[str] = "it"
    secret       : ClassVar[str] = "API key"
    sources      : ClassVar[tuple[Source, ...]] = (Source.ENVIRONMENT, Source.NETRC)
    status       : ClassVar[str]                = "https://api.waterdata.usgs.gov/"
    task         : ClassVar[str]                = "data:login:usgs"
    unanswered   : ClassVar[str]                = (
        "set API_USGS_PAT to the key where no terminal can answer"
    )
    unsaved   : ClassVar[str] = "set API_USGS_PAT to the key instead"
    variables : ClassVar[str] = "API_USGS_PAT"

    probe: ClassVar[str] = (
        f"https://{host}/ogcapi/v1/collections/monitoring-locations/items"
    )

    def check(self, credential: Credential):
        """
        Asks the API for one monitoring location with the key `credential`
        holds as its password.

        Raises:
            HTTPError: When the API answers with an error other than 403
                       and 429.
            Rejected: When the API rejects the key.
        """
        self.opens(credential.password)

    @classmethod
    def found(cls) -> tuple[Source, SecretStr] | None:
        """
        Reads the key from the first source holding one, in the order
        `sources` declares, without asking the API.

        Returns:
            That source beside the key, or `None` where no source holds one.

        Raises:
            NetrcParseError: When `~/.netrc` holds a line the standard
                             library cannot read.
        """
        return next(
            ((source, key) for source in cls.sources if (key := cls.held(source))),
            None
        )

    @classmethod
    def held(cls, source: Source) -> SecretStr | None:
        """
        Reads the key `source` holds, where an empty `API_USGS_PAT` holds
        none.

        Raises:
            NetrcParseError: When `~/.netrc` holds a line the standard
                             library cannot read.
        """
        match source:
            case Source.ENVIRONMENT : key = environ.get(cls.variables)
            case Source.NETRC       : key = (NetrcFile().held(cls.host) or ("", ""))[1]

        return SecretStr(key) if key else None

    def logged(self, source: Source, supplied: SecretStr) -> str:
        """
        Names the source the key came from.
        """
        return f"Logged in to {self.name} with the key from {self.supplier(source)}"

    @classmethod
    def missing(cls) -> str:
        """
        Names both sources a key was looked for in where neither holds one.
        """
        return f"No {cls.name} login is set in {cls.variables} or in {cls.entry()}"

    @classmethod
    def mounted(cls, key: SecretStr, session: Session) -> Session:
        """
        Sends `key` on every request `session` makes to the API's host over
        HTTPS, through `Keyed`.

        Returns:
            `session`.
        """
        session.mount(f"https://{cls.host}/", Keyed(header=cls.header, key=key))

        return session

    def named(self, source: Source, supplied: SecretStr) -> str:
        """
        Names the source the key came from.
        """
        return (
            f"A login to {self.name} comes from {self.supplier(source)} and opens the "
            "Water Data API"
        )

    def opens(self, key: SecretStr):
        """
        Asks the API for one monitoring location with `key`.

        Raises:
            HTTPError: When the API answers with an error other than 403
                       and 429.
            Rejected: When the API rejects `key`, answering 403.
        """
        with self.mounted(key, Session()) as session:
            answer = session.get(
                self.probe,
                params  = {"f": "json", "limit": "1"},
                timeout = 30
            )

        if answer.status_code == HTTPStatus.FORBIDDEN:
            raise Rejected(f"{answer.status_code} {answer.reason}")

        if answer.status_code != HTTPStatus.TOO_MANY_REQUESTS:
            answer.raise_for_status()

    def recalled(self, credential: Credential) -> SecretStr:
        """
        Reads the key back out of the entry, as every request to the API
        reads it.

        Returns:
            The key the entry holds.

        Raises:
            Unsaved: When the entry reads back as anything other than the
                     key `credential` holds, as a key holding a backslash
                     does.
        """
        if (saved := self.held(Source.NETRC)) != credential.password:
            raise Unsaved

        return saved

    def supplied(self, source: Source) -> SecretStr | None:
        """
        Asks the API for one monitoring location with the key `source`
        holds.

        Returns:
            That key, or `None` where `source` holds none.

        Raises:
            HTTPError: When the API answers with an error other than 403
                       and 429.
            Rejected: When the API rejects the key.
        """
        if key := self.held(source):
            self.opens(key)

        return key


LOGINS: tuple[type[Login], ...] = (EarthdataLogin, AvisoLogin, UsgsLogin)
"""
Every login the fetches read, in the order `tidemark update` and `gha:roll`
confirm them before any fetch.
"""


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
