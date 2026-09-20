"""
Pins `tidemark login`, covering the calls it makes into `earthaccess`, the
line it prints, the tokens it refuses, and the source `--check` names.

Pins how a reported failure reads as well:

- The one line it writes, and the sentence closing every one of them
- The console it goes to
- The one reprompt the command makes after a rejection
- That a record `earthaccess` logs never reaches standard error
- That a bracketed word in what Earthdata answered survives into the line
"""

from collections.abc        import Iterator
from common.cli             import invoke
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from jwt              import encode
from logging          import getLogger
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace
from typing           import NoReturn
from unittest.mock    import MagicMock, call, patch

from tidemark.cli.login import reason


def account(token: str | None = None, username: str | None = None) -> SimpleNamespace:
    """
    Returns a stand-in for the login `earthaccess.login` returns, carrying
    the account `username` and the access token `token`.
    """
    return SimpleNamespace(token={"access_token": token}, username=username)


@fixture
def authenticate() -> Iterator[MagicMock]:
    """
    Replaces the `authenticate` function that `tidemark.cli.login` imports
    from `earthaccess` with a mock built from its signature, and yields the
    mock, whose return values a test sets and whose calls a test reads.
    """
    with patch("tidemark.cli.login.authenticate", autospec=True) as authenticate:
        yield authenticate


def logging_rejection(**_: object) -> NoReturn:
    """
    Raises the rejection `earthaccess` raises, writing it to the library's
    own logger outside an exception handler first, which is the order
    `earthaccess.auth` does both in.
    """
    error = rejection()

    getLogger("earthaccess.auth").exception(error)
    raise error


def rejection(answered: str = "401 Unauthorized") -> LoginAttemptFailure:
    """
    Returns the rejection `earthaccess` raises when Earthdata turns a login
    down, carrying `answered` beneath the framing line the library writes
    above whatever Earthdata answered.
    """
    return LoginAttemptFailure(
        f"Authentication with Earthdata Login failed with:\n{answered}"
    )


def unavailable() -> LoginStrategyUnavailable:
    """
    Returns what `earthaccess` raises when a strategy has no login to
    read, which an unset variable pair and a missing `~/.netrc` entry both
    produce.
    """
    return LoginStrategyUnavailable("unset")


def unsigned(claims: dict[str, int]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login`
    decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


@mark.parametrize(
    "flags, found",
    [
        ((),           [account(token=unsigned({}))]),
        ((),           [rejection(), rejection()]),
        ((),           [EOFError("EOF when reading a line")]),
        (("--check",), [rejection()]),
        (("--check",), [unavailable(), unavailable()])
    ],
    ids = ["token", "prompt", "no-answer", "source", "unset"]
)
def test_every_login_failure_names_the_task_and_the_account_page(
    authenticate : MagicMock,
    flags        : tuple[str, ...],
    found        : list[SimpleNamespace | Exception]
):
    """
    Asserts that each failure `tidemark login` reports exits 1 and closes on
    the sentence naming the task that saves a login and the page a free NASA
    Earthdata account is registered on.
    """
    authenticate.side_effect = found
    result = invoke("login", *flags)

    assert result.code == 1
    assert result.reported.endswith(
        "Run `mise run data:login` to save a new login, or register a free account "
        "at https://urs.earthdata.nasa.gov."
    )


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
            [unavailable(), account(username="jybbs")],
            "A login to NASA Earthdata as jybbs comes from the urs.earthdata.nasa.gov "
            "entry in ~/.netrc"
        )
    ],
    ids = ["token", "pair", "netrc"]
)
def test_login_check_names_the_source_of_an_available_login(
    authenticate : MagicMock,
    found        : list[SimpleNamespace | Exception],
    line         : str
):
    """
    Asserts that `tidemark login --check` exits zero and names
    `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`
    pair, or the `urs.earthdata.nasa.gov` entry in `~/.netrc` as the source
    the login comes from, with a token's expiry date beside it.
    """
    authenticate.side_effect = found
    result = invoke("login", "--check")

    assert result.code == 0
    assert result.unwrapped == line


def test_login_check_never_prompts_or_writes_netrc(authenticate: MagicMock):
    """
    Asserts that `tidemark login --check` reads the environment and the
    `~/.netrc` strategies alone, never the interactive one that prompts, and
    passes no `persist`, so it leaves the `~/.netrc` entry as it found it.
    """
    authenticate.side_effect = unavailable()
    invoke("login", "--check")

    assert authenticate.call_args_list == [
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
            [unavailable(), rejection()],
            "NASA Earthdata rejected the login the urs.earthdata.nasa.gov entry in "
            "~/.netrc supplies (401 Unauthorized)."
        )
    ],
    ids = ["pair", "netrc"]
)
def test_login_check_reports_a_rejected_login(
    authenticate : MagicMock,
    found        : list[Exception],
    line         : str
):
    """
    Asserts that `tidemark login --check` exits 1 naming the source whose
    login Earthdata rejected and what Earthdata answered, rather than
    prompting for another or repeating the framing line `earthaccess` wrote
    above that answer.
    """
    authenticate.side_effect = found
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(line)
    assert "Authentication with Earthdata Login failed with" not in result.reported


def test_login_check_reports_a_rejection_earthaccess_left_unframed(
    authenticate: MagicMock
):
    """
    Asserts that `tidemark login --check` carries the whole rejection
    message into its own line when `earthaccess` raises one without the
    framing line it usually writes above Earthdata's answer.
    """
    authenticate.side_effect = LoginAttemptFailure("rejected")
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
        "EARTHDATA_PASSWORD pair supplies (rejected)."
    )


def test_login_check_reports_no_available_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login --check` exits 1 naming every source it
    read and the task that saves a login when none of them is set.
    """
    authenticate.side_effect = unavailable()
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(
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


def test_login_keeps_a_bracketed_answer_in_the_line_it_reports(authenticate: MagicMock):
    """
    Asserts that a bracketed word inside what Earthdata answered reaches the
    reported line whole, rather than being read as a style tag and dropped
    before the reader sees it.
    """
    authenticate.side_effect = rejection("[bold] 401 Unauthorized")
    result = invoke("login", "--check")

    assert result.code == 1
    assert "([bold] 401 Unauthorized)" in result.reported


def test_login_keeps_the_library_log_off_standard_error(
    authenticate : MagicMock,
    capsys       : CaptureFixture[str],
    monkeypatch  : MonkeyPatch
):
    """
    Asserts that a record `earthaccess` writes while the command runs
    reaches the handler `tidemark.cli.login` attached to the library's
    logger rather than Python's handler of last resort, which writes the
    record to standard error along with a bare `NoneType: None` line.
    """
    # pytest keeps its own log handler on the root logger, which would otherwise
    # satisfy the handler lookup in place of the one under test.
    monkeypatch.setattr(getLogger(), "handlers", [])
    authenticate.side_effect = logging_rejection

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
    authenticate : MagicMock,
    found        : SimpleNamespace,
    line         : str
):
    """
    Asserts that `tidemark login` prints the account it logged in as, or the
    date a token from `EARTHDATA_TOKEN` expires.
    """
    authenticate.return_value = found
    result = invoke("login")

    assert result.code      == 0
    assert result.unwrapped == line
    assert result.errors    == ""


def test_login_prompts_again_after_a_rejected_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login` prompts for a login and saves it to
    `~/.netrc` when Earthdata rejects the one it found.
    """
    authenticate.side_effect = [rejection(), account(username="jybbs")]

    assert invoke("login").code == 0
    assert authenticate.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


@mark.parametrize("flags", [(), ("--check",)], ids=["login", "check"])
@mark.parametrize(
    "token",
    [
        unsigned({"exp": 946684800}),
        unsigned({}),
        unsigned({"exp": 4102444800000}),
        unsigned({"exp": 10**18}),
        unsigned({"exp": 2**63}),
        "not-a-token"
    ],
    ids = [
        "expired", "no-expiry", "milliseconds", "unreadable", "overflowing", "malformed"
    ]
)
def test_login_refuses_an_unusable_token(
    authenticate : MagicMock,
    flags        : tuple[str, ...],
    token        : str
):
    """
    Asserts that `tidemark login`, with or without `--check`, exits 1 with a
    message naming `EARTHDATA_TOKEN` when the token has expired, carries no
    expiry, or does not decode.
    """
    authenticate.return_value = account(token=token)
    result = invoke("login", *flags)

    assert result.code == 1
    assert result.reported.startswith("The token in EARTHDATA_TOKEN is unusable")


def test_login_refuses_when_nothing_answers_the_prompt(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits 1 naming the two variables that
    carry a login when nothing answers the prompt, which is what happens
    when the command runs with no terminal behind it.
    """
    authenticate.side_effect = EOFError("EOF when reading a line")
    result = invoke("login")

    assert result.code == 1
    assert result.reported.startswith(
        "Nothing answered the prompt for a NASA Earthdata login, so set "
        "EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
        "log in where no terminal can answer."
    )


def test_login_reports_a_second_rejection_without_prompting_again(
    authenticate: MagicMock
):
    """
    Asserts that `tidemark login` exits 1 naming what Earthdata answered
    when it rejected the login typed at the prompt, after the one reprompt
    it makes and with no traceback in place of that line.
    """
    authenticate.side_effect = [rejection(), rejection()]
    result = invoke("login")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the login typed at the prompt (401 Unauthorized)."
    )
    assert authenticate.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


def test_login_saves_a_prompted_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    authenticate.return_value = account(username="jybbs")

    assert invoke("login").code == 0

    authenticate.assert_called_once_with(persist=True)


def test_login_writes_a_rejection_to_the_error_console(authenticate: MagicMock):
    """
    Asserts that a rejected login reaches the console the app writes errors
    through rather than the one a command returns its line on, so a shell
    reading standard output alone never takes a failure for a login.
    """
    authenticate.side_effect = rejection()
    result = invoke("login", "--check")

    assert result.code   == 1
    assert result.output == ""
    assert result.reported.startswith(
        "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
        "EARTHDATA_PASSWORD pair supplies (401 Unauthorized)."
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
        (LoginAttemptFailure(""),         "no reason given")
    ],
    ids = ["one-line", "several-lines", "empty", "blank", "unframed", "nothing"]
)
def test_reason_reads_what_earthdata_answered_as_one_line(
    raised : LoginAttemptFailure,
    read   : str
):
    """
    Asserts that `reason` returns what Earthdata answered with every run of
    whitespace collapsed, so a response body spanning several lines reaches
    the message as one line.

    Covers each of the three shapes the answer arrives in:

    - The body beneath the framing line `earthaccess` writes above it
    - The whole message, where `earthaccess` wrote no framing line
    - `no reason given`, where Earthdata answered with nothing at all
    """
    assert reason(raised) == read
