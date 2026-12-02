"""
Pins the logins `tidemark.sources.credentials.logins` declares, covering
the check each runs before anything reaches disk, the read-back that puts
`~/.netrc` back where an entry does not read back, the order the NASA
Earthdata sources are read in, and what a fetch does with the login it
finds.
"""

from ast                import ImportFrom, parse, walk
from common.credentials import account, held, rejection, unavailable, upcoming
from common.hooks       import ROOT
from common.services    import Answered
from earthaccess        import Auth
from earthaccess.auth   import netrc_path
from earthaccess.exceptions import LoginAttemptFailure
from os            import environ
from pathlib       import Path
from pydantic      import ValidationError
from pytest        import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from requests      import HTTPError, PreparedRequest
from rich.console  import Console
from unittest.mock import MagicMock, call

from tidemark.sources import credentials
from tidemark.sources.credentials.exceptions import Refused, Rejected, Unsaved
from tidemark.sources.credentials.logins     import AvisoLogin, EarthdataLogin, Login, Source, UsgsLogin, reason
from tidemark.sources.credentials.schemas    import Credential, EarthdataAuth


@fixture
def credential() -> Credential:
    """
    Builds the username and password a case types at the prompt, which the
    service accepts unless the case says otherwise.
    """
    return Credential(password="secret", username="jybbs")


@fixture
def earthdata() -> EarthdataLogin:
    """
    Builds the NASA Earthdata login on a console writing to standard output
    and one writing to standard error, the two streams `capsys` reads.
    """
    return EarthdataLogin(console=Console(), error_console=Console(stderr=True))


@mark.parametrize(
    "before",
    [None, b"machine github.com login someone password elsewhere\n"],
    ids = ["absent", "held"]
)
@mark.usefixtures("authenticate")
def test_a_password_the_file_cannot_carry_leaves_it_as_it_was(
    before    : bytes | None,
    earthdata : EarthdataLogin
):
    """
    Asserts that a password no `~/.netrc` line can carry leaves the file
    holding exactly the bytes it held before, since the entry written for it
    stops every machine in that file from being read, not just Earthdata's,
    and leaves no file at all where none was there to restore.
    """
    if before is not None:
        netrc_path().write_bytes(before)

    with raises(Unsaved):
        earthdata.accepted(Credential(password="two words", username="jybbs"))

    assert held() == before


@mark.usefixtures("authenticate")
def test_a_read_back_earthdata_rejects_leaves_the_file_as_it_was(
    credential : Credential,
    earthdata  : EarthdataLogin,
    reads      : MagicMock
):
    """
    Asserts that a credential Earthdata accepts at the check and then turns
    down on the read-back raises `Unsaved` and restores the file, which is
    the arm of the guard a missing `~/.netrc` entry does not reach.
    """
    before = b"machine github.com login someone password elsewhere\n"

    netrc_path().write_bytes(before)
    reads.return_value.login.side_effect = rejection()

    with raises(Unsaved):
        earthdata.accepted(credential)

    assert held() == before


def test_a_fetch_goes_on_once_a_source_supplies_a_login(
    authenticate : MagicMock,
    earthdata    : EarthdataLogin
):
    """
    Asserts that a fetch logs in without prompting and prints nothing of its
    own once a source already supplies a login.
    """
    authenticate.return_value = account(username="someone")

    assert earthdata.obtained() is None


def test_a_login_holds_the_very_consoles_it_is_given(earthdata: EarthdataLogin):
    """
    Asserts that a login keeps each console it is given as that same object,
    so a prompt and a notice reach the consoles the app carries.
    """
    console, errors = Console(), Console(stderr=True)
    login           = EarthdataLogin(console=console, error_console=errors)

    assert (login.console is console, login.error_console is errors) == (True, True)


@mark.parametrize(
    "found, terminal, line",
    [
        param(
            [rejection()],
            True,
            "NASA Earthdata rejected the saved login (rejected), so nothing was "
            "downloaded.",
            id = "rejected"
        ),
        param(
            [unavailable(), rejection()],
            True,
            "NASA Earthdata rejected the saved login (rejected), so nothing was "
            "downloaded.",
            id = "rejected-entry"
        ),
        param(
            [unavailable(), unavailable()],
            False,
            "No NASA Earthdata login is saved, so nothing was downloaded.",
            id = "unsaved"
        )
    ],
    indirect = ["terminal"]
)
@mark.usefixtures("terminal")
def test_a_fetch_refuses_a_login_it_cannot_use(
    authenticate : MagicMock,
    earthdata    : EarthdataLogin,
    found        : list[Exception],
    line         : str
):
    """
    Asserts that a fetch stops on a saved login Earthdata rejects, without
    prompting even at a terminal, and on a missing login where no terminal
    is attached to type one at, each refusal carrying the line a reader sees
    and the task that saves a login.
    """
    authenticate.side_effect = found

    with raises(Refused) as refused:
        earthdata.obtained()

    assert str(refused.value) == line
    assert refused.value.task == EarthdataLogin.task


def test_a_rejected_credential_leaves_no_password_behind(
    authenticate : MagicMock,
    credential   : Credential,
    earthdata    : EarthdataLogin
):
    """
    Asserts that the environment is put back even where Earthdata rejects
    the credential, so a password never outlives the check that a later
    process could read it from.
    """
    authenticate.side_effect = rejection()

    with raises(Rejected):
        earthdata.check(credential)

    assert "EARTHDATA_PASSWORD" not in environ
    assert "EARTHDATA_USERNAME" not in environ


@mark.usefixtures("terminal")
def test_a_fetch_at_a_terminal_logs_in_at_the_prompt_where_none_is_saved(
    capsys    : CaptureFixture[str],
    earthdata : EarthdataLogin,
    prompted  : MagicMock
):
    """
    Asserts that a fetch at a terminal with no login saved reads each source
    once before the check of the typed login, opens the prompt `tidemark
    login earthdata` opens, and returns the line that command closes on
    rather than printing it.
    """
    assert earthdata.obtained().startswith(
        "Logged in to NASA Earthdata as jybbs, with a token that expires on"
    )
    assert prompted.call_args_list == [
        *(call(strategy=source) for source in EarthdataLogin.sources),
        call(strategy=Source.ENVIRONMENT)
    ]

    printed = capsys.readouterr().out

    assert printed.startswith("Log in to NASA Earthdata")
    assert "Logged in" not in printed


@mark.parametrize(
    "module",
    sorted(Path(*credentials.__path__).glob("*.py")),
    ids = lambda module: module.stem
)
def test_a_credentials_module_imports_nothing_from_the_app(module: Path):
    """
    Asserts that no module under `tidemark.sources.credentials` imports from
    `tidemark.tooling.cli`, so the app hands each login its consoles rather
    than the login reaching back for them.
    """
    assert not [
        imported.module
        for imported in walk(parse(module.read_text(encoding="utf-8")))
        if isinstance(imported, ImportFrom) and imported.module.startswith(
            "tidemark.tooling.cli"
        )
    ]


@mark.parametrize(
    "command, login",
    [("aviso", AvisoLogin), ("earthdata", EarthdataLogin), ("usgs", UsgsLogin)],
    ids = ["aviso", "earthdata", "usgs"]
)
def test_each_login_names_the_task_that_runs_its_command(
    command : str,
    login   : type[Login]
):
    """
    Asserts that the task each failure tells a reader to run exists under
    `.mise/tasks/` and runs that service's own `tidemark login` command.
    """
    script = ROOT / ".mise" / "tasks" / Path(*login.task.split(":"))

    assert script.read_text(encoding="utf-8").rstrip().endswith(
        f"tidemark login {command}"
    )


@mark.parametrize(
    "raised, read",
    [
        (rejection("401 Unauthorized"), "401 Unauthorized"),
        (
            rejection('{\n  "error": "invalid_grant"\n}'),
            '{ "error": "invalid_grant" }'
        ),
        (rejection(""),                   "no reason given"),
        (rejection("   "),                "no reason given"),
        (LoginAttemptFailure("rejected"), "rejected"),
        (LoginAttemptFailure("denied\nretry later"), "denied retry later"),
        (LoginAttemptFailure(""),         "no reason given")
    ],
    ids = [
        "one-line", "several-lines", "empty", "blank",
        "unframed", "unframed-several-lines", "nothing"
    ]
)
def test_reason_reads_what_earthdata_answered_as_one_line(
    raised : LoginAttemptFailure,
    read   : str
):
    """
    Asserts that `reason` returns what Earthdata answered with every run of
    whitespace collapsed, so a response body spanning several lines reaches
    the message as one line.
    """
    assert reason(raised) == read


def test_a_rejected_credential_never_reaches_the_file(
    authenticate : MagicMock,
    credential   : Credential,
    earthdata    : EarthdataLogin
):
    """
    Asserts that a credential Earthdata rejects leaves no
    `urs.earthdata.nasa.gov` entry behind, since `accepted` checks the
    credential before it writes anything.
    """
    authenticate.side_effect = rejection()

    with raises(Refused):
        earthdata.accepted(credential)

    assert not netrc_path().exists()


@mark.usefixtures("authenticate")
def test_the_library_reads_back_the_entry_the_command_wrote(
    credential  : Credential,
    earthdata   : EarthdataLogin,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that `earthaccess` parses the `urs.earthdata.nasa.gov` entry
    the login wrote and logs in from it, against a real `Auth` rather than
    a stand-in.

    Answers the token request alone, so the netrc parse, the field lookup,
    and the login all run as the library wrote them.
    """
    answered = Answered(
        body = {
            "access_token"    : "issued",
            "expiration_date" : f"{upcoming(60):%m/%d/%Y}"
        }
    )
    monkeypatch.setattr(Auth, "_find_or_create_token", lambda self: answered)
    read = earthdata.accepted(credential)

    assert read.username == "jybbs"
    assert read.password == "secret"


def test_the_check_hides_a_token_and_puts_the_environment_back(
    authenticate : MagicMock,
    credential   : Credential,
    earthdata    : EarthdataLogin,
    monkeypatch  : MonkeyPatch
):
    """
    Asserts that checking a typed credential clears `EARTHDATA_TOKEN` for
    the length of the call, since `earthaccess` reads a token ahead of a
    username and password and would otherwise check the token, and that it
    leaves the environment as it found it afterwards.
    """
    def record(**_: object) -> EarthdataAuth:
        """
        Records the environment the check ran under and answers with an
        accepted login.
        """
        seen.update(environ)

        return account(expires=upcoming(60), username="jybbs")

    seen = {}

    monkeypatch.setenv("EARTHDATA_TOKEN", "held")
    authenticate.side_effect = record

    earthdata.check(credential)

    assert "EARTHDATA_TOKEN" not in seen
    assert seen["EARTHDATA_PASSWORD"]  == "secret"
    assert seen["EARTHDATA_USERNAME"]  == "jybbs"
    assert environ["EARTHDATA_TOKEN"]  == "held"
    assert "EARTHDATA_PASSWORD" not in environ
    assert "EARTHDATA_USERNAME" not in environ


def test_the_sources_are_read_in_order_until_one_supplies_a_login(
    authenticate : MagicMock,
    earthdata    : EarthdataLogin
):
    """
    Asserts that the variable pair is read before `~/.netrc` and that the
    first source holding a login is named beside the login it supplied.
    """
    supplied                 = account(username="someone")
    authenticate.side_effect = [unavailable(), supplied]

    assert earthdata.sourced() == (Source.NETRC, supplied)
    assert authenticate.call_args_list == [
        call(strategy=source) for source in EarthdataLogin.sources
    ]


@mark.parametrize("kind", [AvisoLogin, EarthdataLogin, UsgsLogin])
def test_a_login_refuses_a_console_that_is_not_a_rich_console(kind: type[Login]):
    """
    Asserts that each login refuses either console of any type but rich's
    `Console`, takes its consoles by name alone, and keeps them once built.
    """
    with raises(ValidationError, match="console"):
        kind(console="terminal", error_console=Console())
    with raises(ValidationError, match="error_console"):
        kind(console=Console(), error_console="terminal")
    with raises(TypeError):
        kind(Console(), Console())
    with raises(ValidationError, match="frozen"):
        kind(console=Console(), error_console=Console()).console = Console()


@mark.parametrize(
    "variable, netrc, found",
    [
        param(
            "s3cret",
            "machine api.waterdata.usgs.gov login api_key password saved",
            (Source.ENVIRONMENT, "s3cret"),
            id = "variable-first"
        ),
        param(
            "",
            "machine api.waterdata.usgs.gov login api_key password saved",
            (Source.NETRC, "saved"),
            id = "empty-variable"
        ),
        param(
            None,
            "machine api.waterdata.usgs.gov login api_key password saved",
            (Source.NETRC, "saved"),
            id = "entry"
        ),
        param(
            None,
            "default login someone password elsewhere",
            None,
            id = "default-entry"
        ),
        param("", None, None, id="neither")
    ]
)
def test_the_usgs_key_is_read_from_the_variable_and_then_the_entry(
    found       : tuple[Source, str] | None,
    monkeypatch : MonkeyPatch,
    netrc       : str | None,
    variable    : str | None
):
    """
    Asserts that the key comes from `API_USGS_PAT` ahead of the
    `api.waterdata.usgs.gov` entry, that an empty variable holds none, and
    that the `default` entry, whose password another service issued, is
    never read as a key.
    """
    if variable is not None:
        monkeypatch.setenv(UsgsLogin.variables, variable)
    if netrc:
        netrc_path().write_text(f"{netrc}\n", encoding="utf-8")

    match UsgsLogin.found():
        case source, key : assert (source, key.get_secret_value()) == found
        case None        : assert found is None


@mark.parametrize(
    "transport, raised, match",
    [
        param([(200,)], None, "", id="accepted"),
        param([(429,)], None, "", id="limited"),
        param([(403,)], Rejected, "^403 Forbidden$", id="rejected"),
        param([(503,)], HTTPError, "^503 Server Error", id="unavailable")
    ],
    indirect = ["transport"]
)
def test_the_usgs_check_sends_the_key_and_reads_what_the_api_answers(
    match     : str,
    raised    : type[Exception] | None,
    transport : list[PreparedRequest]
):
    """
    Asserts that the check asks for one monitoring location with the key
    in its `X-Api-Key` header and never in its address, accepting the key
    wherever the API answers anything but a 403, which rejects it naming the
    status, or another error, which raises as it came.
    """
    login = UsgsLogin(console=Console(), error_console=Console(stderr=True))
    key   = Credential(password="s3cret", username=UsgsLogin.account)

    if raised is None:
        login.check(key)
    else:
        with raises(raised, match=match):
            login.check(key)

    (sent,) = transport

    assert sent.url == f"{UsgsLogin.probe}?f=json&limit=1"
    assert sent.headers[UsgsLogin.header] == "s3cret"
