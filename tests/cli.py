"""
Pins the `tidemark` command's contract, covering the help text, the version
line, and `tidemark clean`, along with the calls `tidemark login` makes
into `earthaccess`, the line it prints, the tokens it refuses, and, under
`--check`, the source it names without prompting for a login or saving one.

Pins what each way a login can fail reports, meaning the one line it writes,
the sentence naming how to supply a login that closes every one of them, the
single reprompt a rejected login earns, that neither console colors a path
or a status code sitting in ordinary prose, and that a record `earthaccess`
logs never reaches standard error.
"""

from collections.abc        import Iterator
from common.cli             import invoke
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib.metadata     import version
from jwt              import encode
from logging          import getLogger
from pathlib          import Path
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark
from rich.console     import Console
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace
from unittest.mock    import MagicMock, call, patch

from tidemark.cli import app


def account(token: str | None = None, username: str | None = None) -> SimpleNamespace:
    """
    Returns a stand-in for the login `earthaccess.login` returns, carrying
    the account `username` and the access token `token`.
    """
    return SimpleNamespace(token={"access_token": token}, username=username)


@fixture
def login() -> Iterator[MagicMock]:
    """
    Replaces the `login` function that `tidemark.cli` imports from
    `earthaccess` with a mock built from its signature, and yields the mock,
    whose return values a test sets and whose calls a test reads.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        yield login


def logging_rejection(**_: object):
    """
    Raises the rejection `earthaccess` raises, writing it to the library's
    own logger outside an exception handler first, which is the order
    `earthaccess.auth` does both in.
    """
    getLogger("earthaccess.auth").exception(str(rejection()))
    raise rejection()


def rejection(answered: str = "401 Unauthorized") -> LoginAttemptFailure:
    """
    Returns the rejection `earthaccess` raises when Earthdata turns a login
    down, carrying `answered` beneath the framing line the library writes
    above whatever Earthdata answered.
    """
    return LoginAttemptFailure(
        f"Authentication with Earthdata Login failed with:\n{answered}"
    )


def unsigned(claims: dict[str, int]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login`
    decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


def test_clean_empties_the_data_root(data: Path):
    """
    Asserts that `tidemark clean`, which the `data:clean` task runs, exits
    zero and removes a fetched directory from `data/`.
    """
    (data / "swot").mkdir()

    assert invoke("clean").code == 0
    assert list(data.iterdir()) == []


@mark.parametrize(
    "flags, found",
    [
        ((),           [account(token=unsigned({}))]),
        ((),           [rejection(), rejection()]),
        (("--check",), [rejection()]),
        (
            ("--check",),
            [LoginStrategyUnavailable("unset"), LoginStrategyUnavailable("unset")]
        )
    ],
    ids = ["token", "prompt", "source", "unset"]
)
def test_every_login_failure_names_the_task_and_the_account_page(
    flags : tuple[str, ...],
    found : list[SimpleNamespace | Exception],
    login : MagicMock
):
    """
    Asserts that each way `tidemark login` can fail exits 1 and closes on
    the sentence naming the task that saves a login and the page a free NASA
    Earthdata account is registered on.
    """
    login.side_effect = found
    result            = invoke("login", *flags)

    assert result.code == 1
    assert result.unwrapped.endswith(
        "Run `mise run data:login` to save a new login, or register a free account "
        "at https://urs.earthdata.nasa.gov."
    )


def test_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = invoke()

    assert result.code == 0
    assert result.output == snapshot


@mark.parametrize(
    "found, line",
    [
        (
            [account(token=unsigned({"exp": 4102444800}))],
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            "2100-01-01"
        ),
        (
            [account(username="jybbs")],
            "A login to NASA Earthdata as jybbs comes from the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair"
        ),
        (
            [LoginStrategyUnavailable("unset"), account(username="jybbs")],
            "A login to NASA Earthdata as jybbs comes from the urs.earthdata.nasa.gov "
            "entry in ~/.netrc"
        )
    ],
    ids = ["token", "pair", "netrc"]
)
def test_login_check_names_the_source_of_an_available_login(
    found : list[SimpleNamespace | Exception],
    line  : str,
    login : MagicMock
):
    """
    Asserts that `tidemark login --check` exits zero and names
    `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`
    pair, or the `urs.earthdata.nasa.gov` entry in `~/.netrc` as the source
    the login comes from, with a token's expiry date beside it.
    """
    login.side_effect = found
    result            = invoke("login", "--check")

    assert result.code == 0
    assert result.unwrapped == line


def test_login_check_never_prompts_or_writes_netrc(login: MagicMock):
    """
    Asserts that `tidemark login --check` reads the environment and the
    `~/.netrc` strategies alone, never the interactive one that prompts, and
    passes no `persist`, so it leaves the `~/.netrc` entry as it found it.
    """
    login.side_effect = LoginStrategyUnavailable("unset")
    invoke("login", "--check")

    assert login.call_args_list == [
        call(strategy="environment"),
        call(strategy="netrc")
    ]


@mark.parametrize(
    "found, line",
    [
        (
            [rejection()],
            "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair supplies (401 Unauthorized)."
        ),
        (
            [LoginStrategyUnavailable("unset"), rejection()],
            "NASA Earthdata rejected the login the urs.earthdata.nasa.gov entry in "
            "~/.netrc supplies (401 Unauthorized)."
        )
    ],
    ids = ["pair", "netrc"]
)
def test_login_check_reports_a_rejected_login(
    found : list[Exception],
    line  : str,
    login : MagicMock
):
    """
    Asserts that `tidemark login --check` exits 1 naming the source whose
    login Earthdata rejected and what Earthdata answered, rather than
    prompting for another or repeating the framing line `earthaccess` wrote
    above that answer.
    """
    login.side_effect = found
    result            = invoke("login", "--check")

    assert result.code == 1
    assert result.unwrapped.startswith(line)


def test_login_check_reports_a_rejection_earthaccess_left_unframed(login: MagicMock):
    """
    Asserts that `tidemark login --check` carries the whole rejection
    message into its own line when `earthaccess` raises one without the
    framing line it usually writes above Earthdata's answer.
    """
    login.side_effect = LoginAttemptFailure("rejected")
    result            = invoke("login", "--check")

    assert result.code == 1
    assert result.unwrapped.startswith(
        "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
        "EARTHDATA_PASSWORD pair supplies (rejected)."
    )


def test_login_check_reports_no_available_login(login: MagicMock):
    """
    Asserts that `tidemark login --check` exits 1 naming every source it
    read and the task that saves a login when none of them is set.
    """
    login.side_effect = LoginStrategyUnavailable("unset")
    result            = invoke("login", "--check")

    assert result.code == 1
    assert result.unwrapped.startswith(
        "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
        "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
        "urs.earthdata.nasa.gov entry in ~/.netrc."
    )


def test_login_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that `tidemark login --help` exits zero and prints the help
    text the fixture file holds, so a change to the `--check` help text is
    reviewed as a diff.
    """
    result = invoke("login", "--help")

    assert result.code == 0
    assert result.output == snapshot


def test_login_keeps_the_library_log_off_standard_error(
    capsys      : CaptureFixture[str],
    login       : MagicMock,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a record `earthaccess` writes while the command runs
    reaches the handler `tidemark.cli` attached to the library's logger
    rather than Python's handler of last resort, which writes the record to
    standard error along with a bare `NoneType: None` line. The root logger
    is emptied first, since pytest keeps its own log handler there and that
    handler would stand in for the one under test.
    """
    monkeypatch.setattr(getLogger(), "handlers", [])
    login.side_effect = logging_rejection

    assert invoke("login", "--check").code == 1
    assert capsys.readouterr().err == ""


@mark.parametrize(
    "found, line",
    [
        (account(username="jybbs"), "Logged in to NASA Earthdata as jybbs"),
        (
            account(token=unsigned({"exp": 4102444800})),
            "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
            "2100-01-01"
        )
    ],
    ids = ["account", "token"]
)
def test_login_names_the_account_or_the_token_expiry(
    found : SimpleNamespace,
    line  : str,
    login : MagicMock
):
    """
    Asserts that `tidemark login` prints the account it logged in as, or the
    date a token from `EARTHDATA_TOKEN` expires.
    """
    login.return_value = found
    result             = invoke("login")

    assert result.code == 0
    assert result.unwrapped == line


def test_login_prompts_again_after_a_rejected_login(login: MagicMock):
    """
    Asserts that `tidemark login` prompts for a login and saves it to
    `~/.netrc` when Earthdata rejects the one it found.
    """
    login.side_effect = [rejection(), login.return_value]

    assert invoke("login").code == 0
    assert login.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


@mark.parametrize("flags", [(), ("--check",)], ids=["login", "check"])
@mark.parametrize(
    "token",
    [
        unsigned({"exp": 946684800}),
        unsigned({}),
        "not-a-token"
    ],
    ids = ["expired", "no-expiry", "malformed"]
)
def test_login_refuses_an_unusable_token(
    flags : tuple[str, ...],
    login : MagicMock,
    token : str
):
    """
    Asserts that `tidemark login`, with or without `--check`, exits 1 with a
    message naming `EARTHDATA_TOKEN` when the token has expired, carries no
    expiry, or does not decode.
    """
    login.return_value = account(token=token)
    result             = invoke("login", *flags)

    assert result.code == 1
    assert result.output.startswith("The token in EARTHDATA_TOKEN is unusable")


def test_login_reports_a_second_rejection_without_prompting_again(login: MagicMock):
    """
    Asserts that `tidemark login` exits 1 naming what Earthdata answered
    when it rejected the login typed at the prompt, after the one reprompt a
    rejected login earns and with no traceback in place of that line.
    """
    login.side_effect = [rejection(), rejection()]
    result            = invoke("login")

    assert result.code == 1
    assert result.unwrapped.startswith(
        "NASA Earthdata rejected the login typed at the prompt (401 Unauthorized)."
    )
    assert login.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


def test_login_saves_a_prompted_login(login: MagicMock):
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    assert invoke("login").code == 0

    login.assert_called_once_with(persist=True)


@mark.parametrize("output", [app.console, app.error_console], ids=["out", "error"])
def test_neither_console_highlights_ordinary_prose(output: Console):
    """
    Asserts that both consoles the command writes through render a message
    with no style of their own, so the `~/.netrc` path, the `401` status
    code, and the parentheses around it print in the color of the text
    around them rather than in rich's syntax colors.
    """
    rendered = output.render_str(
        "rejected the login the urs.earthdata.nasa.gov entry in ~/.netrc supplies "
        "(401 Unauthorized)"
    )

    assert rendered.spans == []


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
