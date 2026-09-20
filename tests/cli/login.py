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
from earthaccess.auth       import Auth
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from jwt              import encode
from logging          import getLogger
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark
from requests         import ConnectionError
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace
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
        (("--check",), [unavailable(), unavailable()]),
        (("--check",), [ConnectionError()])
    ],
    ids = ["token", "prompt", "no-answer", "source", "unset", "unreachable"]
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


def test_login_check_names_the_kind_of_failure_it_could_not_reach_earthdata_with(
    authenticate: MagicMock
):
    """
    Asserts that an unreachable Earthdata reports the kind of failure rather
    than what `requests` raised, whose text runs to a few hundred characters
    of the library's own internals and would restore the several-line report
    this command replaced.
    """
    authenticate.side_effect = ConnectionError(
        "HTTPSConnectionPool(host='urs.earthdata.nasa.gov', port=443): Max retries "
        "exceeded with url: /api/users/find_or_create_token"
    )
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata could not be reached (ConnectionError), so check"
    )
    assert "HTTPSConnectionPool" not in result.reported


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
            "EARTHDATA_PASSWORD pair supplies (401 Unauthorized), so correct "
            "or unset both variables."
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
        "EARTHDATA_PASSWORD pair supplies (rejected), so correct or unset "
        "both variables."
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
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a record `earthaccess` writes while the command runs
    reaches the handler `tidemark.cli.login` attached to the library's
    logger rather than Python's handler of last resort, which writes the
    record to standard error along with a bare `NoneType: None` line.

    Runs the library's own rejection path with the token request answered
    offline, rather than posing a record on the logger by hand, so the
    logger's name and the order it writes and raises in both come from
    `earthaccess` itself.

    Empties the root logger's handlers first, because pytest keeps its own
    there and `Logger.callHandlers` reaches the handler of last resort only
    when it finds none.
    """
    monkeypatch.setattr(getLogger(), "handlers", [])
    monkeypatch.setenv("EARTHDATA_USERNAME", "someone")
    monkeypatch.setenv("EARTHDATA_PASSWORD", "wrong")

    with patch.object(
        Auth,
        "_find_or_create_token",
        return_value = SimpleNamespace(ok=False, text="401 Unauthorized")
    ):
        assert invoke("login", "--check").code == 1

    assert capsys.readouterr().err == ""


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


@mark.parametrize(
    "token",
    [
        unsigned({"exp": 4102444800000}),
        unsigned({"exp": 10**18}),
        unsigned({"exp": 2**63}),
        unsigned({"exp": float("inf")}),
        unsigned({"exp": [1]})
    ],
    ids = ["milliseconds", "unreadable", "overflowing", "infinite", "wrong-type"]
)
def test_login_says_why_a_token_expiry_cannot_be_read(
    authenticate : MagicMock,
    token        : str
):
    """
    Asserts that a token whose `exp` claim no date can be read from reports
    that reason, whether the claim overflows the range a date covers or
    carries a value that is not a time at all.
    """
    authenticate.return_value = account(token=token)

    assert "carries no time a date can be read from" in invoke("login").reported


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


@mark.parametrize("flags", [(), ("--check",)], ids=["login", "check"])
@mark.parametrize(
    "token",
    [
        unsigned({"exp": 946684800}),
        unsigned({}),
        unsigned({"exp": 4102444800000}),
        unsigned({"exp": 10**18}),
        unsigned({"exp": 2**63}),
        unsigned({"exp": float("inf")}),
        unsigned({"exp": [1]}),
        "not-a-token"
    ],
    ids = [
        "expired", "no-expiry", "milliseconds", "unreadable",
        "overflowing", "infinite", "wrong-type", "malformed"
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
    expiry, carries one no date can be read from, or does not decode at all.
    """
    authenticate.return_value = account(token=token)
    result = invoke("login", *flags)

    assert result.code == 1
    assert result.reported.startswith("The token in EARTHDATA_TOKEN is unusable")
    assert "so replace it with a new token or unset it" in result.reported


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
        "NASA Earthdata rejected the login (401 Unauthorized), so enter another."
    )
    assert "rejected the login typed at the prompt (401 Unauthorized)." in (
        result.reported
    )
    assert authenticate.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


def test_login_reports_the_rejection_when_nothing_answers_the_reprompt(
    authenticate: MagicMock
):
    """
    Asserts that `tidemark login` names what Earthdata answered before
    it prompts, so a run with no terminal behind it still reports why the
    login it found was turned down rather than only that the prompt went
    unanswered.
    """
    authenticate.side_effect = [rejection(), EOFError("EOF when reading a line")]
    result = invoke("login")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the login (401 Unauthorized), so enter another."
    )
    assert "Nothing answered the prompt" in result.reported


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
        "EARTHDATA_PASSWORD pair supplies (401 Unauthorized), so correct or "
        "unset both variables."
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

    Covers each of the three shapes the answer arrives in:

    - The body beneath the framing line `earthaccess` writes above it
    - The whole message, where `earthaccess` wrote no framing line
    - `no reason given`, where Earthdata answered with nothing at all
    """
    assert reason(raised) == read
