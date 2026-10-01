"""
Pins `tidemark login`, covering the calls it makes into `earthaccess`, the
line it prints, the tokens it refuses, the source `--check` names, and how
much of a token's life each line reports.
"""

from collections.abc        import Callable, Iterator
from common.cli             import invoke
from datetime               import UTC, date, datetime, timedelta
from earthaccess            import Auth
from earthaccess.auth       import netrc_path
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from earthaccess.system     import PROD
from importlib              import import_module
from jwt           import encode
from logging       import getLogger
from os            import environ
from pathlib       import Path
from pytest        import CaptureFixture, MonkeyPatch, fixture, mark, raises
from requests      import ConnectionError as Unreachable
from rich.prompt   import InvalidResponse
from tinynetrc     import Netrc
from types         import SimpleNamespace
from unittest.mock import MagicMock, call, patch

from tidemark.cli.login import Credential, Entered, Expiry, Login, Strategy, Unsaved, reason


def account(
    expires  : date | None = None,
    token    : str | None  = None,
    username : str | None  = None
) -> SimpleNamespace:
    """
    Poses the login `earthaccess.login` returns.

    Returns:
        A stand-in carrying the account `username`, the access token
        `token`, and `expires` written the way Earthdata's token response
        writes it.
    """
    return SimpleNamespace(
        token = {
            "access_token"    : token,
            "expiration_date" : expires and f"{expires:%m/%d/%Y}"
        },
        username = username
    )


def issued(days: int) -> str:
    """
    Encodes an unsigned JWT whose `exp` claim sits `days` from now, which is
    the shape a token in `EARTHDATA_TOKEN` carries.
    """
    return unsigned(
        claims = {"exp": int((datetime.now(UTC) + timedelta(days=days)).timestamp())}
    )


def rejection(answered: str = "rejected") -> LoginAttemptFailure:
    """
    Returns the rejection `earthaccess` raises when Earthdata turns a login
    down, carrying `answered` beneath the framing line the library writes
    above whatever Earthdata answered.
    """
    return LoginAttemptFailure(
        f"Authentication with Earthdata Login failed with:\n{answered}"
    )


@fixture
def authenticate() -> Iterator[MagicMock]:
    """
    Replaces the `authenticate` function that `tidemark.cli.login` imports
    from `earthaccess` with a mock built from its signature, and yields the
    mock, whose return values a test sets and whose calls a test reads.
    """
    with patch("tidemark.cli.login.authenticate", autospec=True) as mock:
        yield mock


@fixture
def machine() -> Callable[[], dict[str, str]]:
    """
    Writes an entry for another service into `~/.netrc` and returns a reader
    for it, so a test asserts that Earthdata's own login left it alone.
    """
    netrc_path().touch()

    with Netrc(netrc_path()) as entry:
        entry["github.com"] = {"login": "someone", "password": "elsewhere"}

    return lambda: Netrc(netrc_path())["github.com"]


@fixture
def prompted(authenticate: MagicMock, reads: MagicMock, typed: MagicMock) -> MagicMock:
    """
    Answers the environment and the `~/.netrc` strategies with nothing and
    accepts the credential typed at the prompt, which is the path every test
    of the prompt runs, and returns the `authenticate` mock so a test reads
    the strategies it asked for.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        account(expires=upcoming(60), username="jybbs")
    ]
    return authenticate


@fixture
def reads() -> Iterator[MagicMock]:
    """
    Replaces the `Auth` that `tidemark.cli.login` reads a written entry
    back through, and yields the mock, so a test reads the strategy that
    read-back asked for.

    `patch` resolves the module by import where `monkeypatch.setattr` would
    not, since registering the command rebinds the name `tidemark.cli.login`
    to the function.
    """
    with patch("tidemark.cli.login.Auth") as auth:
        auth.return_value.login.return_value = account(
            expires  = upcoming(60),
            username = "jybbs"
        )
        yield auth


@fixture
def typed() -> Iterator[MagicMock]:
    """
    Replaces the prompt with a mock answering a username then a password,
    and yields it, so a test reads how many fields were asked for.
    """
    with patch(
        "tidemark.cli.login.Entered.ask",
        side_effect = ["jybbs", "secret"]
    ) as ask:
        yield ask


def test_a_command_at_a_terminal_opens_the_login_prompt_where_none_is_saved(
    authenticate : MagicMock,
    monkeypatch  : MonkeyPatch
):
    """
    Asserts that `Strategy.obtained`, finding no login saved at a terminal,
    runs the prompt `tidemark login` opens and goes on once it logs in,
    whereas a prompt ending on a login Earthdata rejects stops the command.
    """
    authenticate.side_effect = unavailable()
    module = import_module("tidemark.cli.login")
    monkeypatch.setattr(module, "stdin", SimpleNamespace(isatty=lambda: True))

    monkeypatch.setattr(
        module,
        "login",
        lambda: "Logged in to NASA Earthdata as someone"
    )
    assert Strategy.obtained() is None

    monkeypatch.setattr(module, "login", lambda: 1)
    assert Strategy.obtained() == 1


def unavailable() -> LoginStrategyUnavailable:
    """
    Returns what `earthaccess` raises when a strategy has no login to
    read, which an unset variable pair and a missing `~/.netrc` entry both
    produce.
    """
    return LoginStrategyUnavailable("unset")


def unsigned(claims: dict[str, object]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login`
    decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


@mark.parametrize(
    "days, line, skipped, token",
    [
        (
            45,
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            "{day}, in 45 days",
            0,
            True
        ),
        (
            3,
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            "{day}, in 3 days, so generate a new one at "
            "https://urs.earthdata.nasa.gov and set EARTHDATA_TOKEN to it",
            0,
            True
        ),
        (
            60,
            "A login to NASA Earthdata as jybbs comes from the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair and expires on {day}, in 60 days",
            0,
            False
        ),
        (
            60,
            "A login to NASA Earthdata as jybbs comes from the urs.earthdata.nasa.gov "
            "entry in ~/.netrc and expires on {day}, in 60 days",
            1,
            False
        )
    ],
    ids = ["token", "expiring", "pair", "netrc"]
)
def test_login_check_names_the_source_of_an_available_login(
    authenticate : MagicMock,
    days         : int,
    line         : str,
    skipped      : int,
    token        : bool
):
    """
    Asserts that `tidemark login --check` exits zero and names
    `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`
    pair, or the `urs.earthdata.nasa.gov` entry in `~/.netrc` as the source
    the login comes from, with a token's expiry date beside it.

    Builds the token and the expected date here rather than in the case
    table, so the two are read from one clock rather than from collection
    and from this call.
    """
    supplied = (
        account(token=issued(days)) if token
        else account(expires=upcoming(days), username="jybbs")
    )

    authenticate.side_effect = [unavailable()] * skipped + [supplied]
    result = invoke("login", "--check")

    assert result.code == 0
    assert result.unwrapped == line.format(day=f"{upcoming(days):%Y-%m-%d}")


def test_a_command_goes_on_once_a_source_supplies_a_login(authenticate: MagicMock):
    """
    Asserts that `Strategy.obtained` returns nothing, and prompts for
    nothing, once a source already supplies a login.
    """
    authenticate.return_value = account(username="someone")

    assert Strategy.obtained() is None


@mark.parametrize(
    "found, line",
    [
        (
            [rejection()],
            "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair supplies (rejected), so correct or unset both "
            "variables."
        ),
        (
            [unavailable(), rejection()],
            "NASA Earthdata rejected the login the urs.earthdata.nasa.gov entry in "
            "~/.netrc supplies (rejected)."
        )
    ],
    ids = ["pair", "netrc"]
)
def test_login_check_reports_a_rejected_login(
    found        : list[Exception],
    line         : str,
    authenticate : MagicMock
):
    """
    Asserts that `tidemark login --check` exits 1 naming the source whose
    login Earthdata rejected, rather than prompting for another.
    """
    authenticate.side_effect = found
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(line)


def test_a_command_stops_on_a_saved_login_earthdata_rejects(
    authenticate : MagicMock,
    capsys       : CaptureFixture
):
    """
    Asserts that `Strategy.obtained` exits 1 naming what Earthdata answered
    where the saved login is rejected.
    """
    authenticate.side_effect = rejection()

    assert Strategy.obtained() == 1
    assert (
        "NASA Earthdata rejected the saved login (rejected), so nothing was downloaded."
        in " ".join(capsys.readouterr().err.split())
    )


def test_a_command_stops_without_a_login_where_no_terminal_can_answer(
    authenticate : MagicMock,
    capsys       : CaptureFixture,
    monkeypatch  : MonkeyPatch
):
    """
    Asserts that `Strategy.obtained` exits 1 naming the missing login where
    no source supplies one and no terminal is attached to type one at.
    """
    authenticate.side_effect = unavailable()
    monkeypatch.setattr(
        import_module("tidemark.cli.login"),
        "stdin",
        SimpleNamespace(isatty=lambda: False)
    )

    assert Strategy.obtained() == 1
    assert "No NASA Earthdata login is saved, so nothing was downloaded." in " ".join(
        capsys.readouterr().err.split()
    )


def test_a_login_leaves_another_machine_alone(
    machine  : Callable[[], dict[str, str]],
    prompted : MagicMock
):
    """
    Asserts that writing the `urs.earthdata.nasa.gov` entry keeps the login
    and password another machine holds in the same file, since `~/.netrc` is
    a file a reader shares with every other service they log in to.
    """
    assert invoke("login").code == 0

    kept = machine()

    assert kept["login"]    == "someone"
    assert kept["password"] == "elsewhere"
    assert netrc_path().stat().st_mode & 0o777 == 0o600


def test_a_malformed_netrc_ends_the_login_before_the_prompt(
    authenticate : MagicMock,
    typed        : MagicMock
):
    """
    Asserts that a `~/.netrc` the standard library cannot read ends the
    run naming the file and the line it broke on, rather than asking for a
    password the command could not save afterwards.
    """
    netrc_path().write_text("machine\n", encoding="utf-8")

    authenticate.side_effect = unavailable()
    result = invoke("login")

    assert result.code == 1
    typed.assert_not_called()
    assert "does not parse at line 2, so correct or remove that file." in (
        result.reported
    )


def test_a_password_the_file_cannot_carry_leaves_it_as_it_was(
    authenticate : MagicMock,
    machine      : Callable[[], dict[str, str]]
):
    """
    Asserts that a password no `~/.netrc` line can carry leaves the file
    holding exactly what it held before, since the entry written for it
    stops every machine in that file from being read, not just Earthdata's.
    """
    with raises(Unsaved):
        Credential(password="two words", username="jybbs").accepted()

    kept = machine()

    assert kept["login"]    == "someone"
    assert kept["password"] == "elsewhere"
    assert Netrc(netrc_path())[PROD.edl_hostname]["login"] is None


def test_a_password_the_file_cannot_carry_leaves_no_file_behind(
    authenticate: MagicMock
):
    """
    Asserts that the same password leaves no `~/.netrc` at all where none
    was there to restore, rather than one the library cannot read.
    """
    with raises(Unsaved):
        Credential(password="two words", username="jybbs").accepted()

    assert not netrc_path().exists()


@mark.parametrize(
    "days, line, token",
    [
        (
            60,
            "Logged in to NASA Earthdata as jybbs, with a token that expires on "
            "{day}, in 60 days",
            False
        ),
        (
            45,
            "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
            "{day}, in 45 days",
            True
        )
    ],
    ids = ["account", "token"]
)
def test_login_names_the_account_or_the_token_expiry(
    authenticate : MagicMock,
    days         : int,
    line         : str,
    token        : bool
):
    """
    Asserts that `tidemark login` prints the account it logged in as or the
    source its token came from, each beside the day that token expires and
    how much of its life is left.

    Builds the token and the expected date here rather than in the case
    table, so both come from one reading of the clock.
    """
    authenticate.return_value = (
        account(token=issued(days)) if token
        else account(expires=upcoming(days), username="jybbs")
    )
    result = invoke("login")

    assert result.code == 0
    assert result.unwrapped == line.format(day=f"{upcoming(days):%Y-%m-%d}")


def test_a_read_back_earthdata_rejects_leaves_the_file_as_it_was(
    authenticate : MagicMock,
    reads        : MagicMock
):
    """
    Asserts that a credential Earthdata accepts at the check and then turns
    down on the read-back raises `Unsaved` and restores the file, which is
    the arm of the guard a missing `~/.netrc` entry does not reach.
    """
    netrc_path().touch()

    with Netrc(netrc_path()) as entry:
        entry["github.com"] = {"login": "someone", "password": "elsewhere"}

    reads.return_value.login.side_effect = rejection()

    with raises(Unsaved):
        Credential(password="secret", username="jybbs").accepted()

    assert Netrc(netrc_path())["github.com"]["password"] == "elsewhere"


@mark.parametrize("flags", [(), ("--check",)], ids=["login", "check"])
@mark.parametrize(
    "token",
    [
        issued(-1),
        unsigned({}),
        "not-a-token"
    ],
    ids = ["expired", "no-expiry", "malformed"]
)
def test_login_refuses_an_unusable_token(
    flags        : tuple[str, ...],
    authenticate : MagicMock,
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


def test_a_rejected_credential_leaves_no_password_behind(authenticate: MagicMock):
    """
    Asserts that the environment is put back even where Earthdata rejects
    the credential, so a password never outlives the check that a later
    process could read it from.
    """
    authenticate.side_effect = rejection()

    with raises(LoginAttemptFailure):
        Credential(password="secret", username="jybbs").check()

    assert "EARTHDATA_PASSWORD" not in environ
    assert "EARTHDATA_USERNAME" not in environ


def test_a_rejected_credential_never_reaches_the_file(authenticate: MagicMock):
    """
    Asserts that a credential Earthdata rejects leaves no
    `urs.earthdata.nasa.gov` entry behind, since `accepted` checks the
    credential before it writes anything.
    """
    authenticate.side_effect = rejection()

    with raises(LoginAttemptFailure):
        Credential(password="secret", username="jybbs").accepted()

    assert not netrc_path().exists()


@mark.parametrize(
    "days, closing",
    [
        (60, "in 60 days"),
        (8,  "in 8 days"),
        (7,  "in 7 days, so do something about it"),
        (1,  "in 1 day, so do something about it"),
        (0,  "in 0 days, so do something about it")
    ],
    ids = ["fresh", "outside", "inside", "last", "today"]
)
def test_the_expiry_phrase_names_the_day_and_what_is_left(closing: str, days: int):
    """
    Asserts that the phrase names the day a token stops working beside the
    whole days left, reads one day as a day rather than as days, and closes
    on the task that saves a new login once a week or less remains.

    Poses the day it measures against rather than reading the clock, so a
    run straddling UTC midnight reads the same as any other.
    """
    anchor = date(2026, 9, 20)
    ending = anchor + timedelta(days=days)

    assert Expiry(
        day     = ending,
        renewal = "so do something about it",
        today   = anchor
    ).stated == f"expires on {ending:%Y-%m-%d}, {closing}"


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
    assert not netrc_path().exists()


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


def test_login_ends_on_a_rejected_variable_pair(
    authenticate : MagicMock,
    typed        : MagicMock
):
    """
    Asserts that `tidemark login` exits 1 naming the variable pair Earthdata
    rejected and never reaches the prompt, since `earthaccess.login` reads
    those variables first and raises on them in every later fetch, whatever
    the command might write to `~/.netrc`.
    """
    authenticate.side_effect = rejection()
    result = invoke("login")

    assert result.code == 1
    typed.assert_not_called()
    assert result.reported.startswith(
        "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
        "EARTHDATA_PASSWORD pair supplies (rejected), and every fetch reads those "
        "variables before ~/.netrc, so correct or unset both variables."
    )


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


@mark.parametrize("entry", ["", "   "], ids=["empty", "spaces"])
def test_the_prompt_refuses_an_entry_holding_only_whitespace(entry: str):
    """
    Asserts that the prompt raises the response `PromptBase.__call__`
    catches to ask again, rather than accepting a field Earthdata would
    reject.
    """
    with raises(InvalidResponse):
        Entered("Username").process_response(entry)


def test_login_keeps_the_library_log_off_standard_error(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a log line `earthaccess` writes while the command runs
    reaches the handler `tidemark.cli.login` attached to the library's
    logger rather than Python's handler of last resort, which writes the
    line to standard error along with a bare `NoneType: None` line.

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


def test_login_leaves_a_dodsrc_it_did_not_write_alone(prompted: MagicMock):
    """
    Asserts that a `~/.dodsrc` already on the machine keeps what it holds,
    since a reader may point it at paths of their own, and that the login
    writes that file only where none is there to read.
    """
    settings = Path.home() / ".dodsrc"

    settings.write_text("HTTP.VERBOSE=1\n", encoding="utf-8")

    assert invoke("login").code == 0
    assert settings.read_text(encoding="utf-8") == "HTTP.VERBOSE=1\n"


def test_login_names_the_kind_of_failure_it_could_not_reach_earthdata_with(
    authenticate: MagicMock
):
    """
    Asserts that an unreachable Earthdata reports the kind of failure rather
    than what `requests` raised, whose text runs to a few hundred characters
    of the library's own internals.
    """
    authenticate.side_effect = Unreachable(
        "HTTPSConnectionPool(host='urs.earthdata.nasa.gov', port=443): Max retries "
        "exceeded with url: /api/users/find_or_create_token"
    )
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata could not be reached (ConnectionError), so check"
    )
    assert "HTTPSConnectionPool" not in result.reported


def test_login_names_what_a_token_running_short_needs(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits zero and closes on what a reader of
    an account login can do once a week or less remains of the sixty days an
    Earthdata Login token lasts.
    """
    authenticate.return_value = account(expires=upcoming(7), username="jybbs")
    result = invoke("login")

    assert result.code == 0
    assert result.unwrapped.endswith(
        "in 7 days, and every later login asks Earthdata for a token again"
    )


def test_login_prompts_after_a_rejected_netrc_entry(
    prompted : MagicMock,
    typed    : MagicMock
):
    """
    Asserts that `tidemark login` reports a rejected
    `urs.earthdata.nasa.gov` entry and goes on to the prompt, since a
    changed Earthdata password is what usually rejects it and the typed
    login is what replaces it.
    """
    prompted.side_effect = [
        unavailable(),
        rejection(),
        account(expires=upcoming(60), username="jybbs")
    ]
    result = invoke("login")

    assert result.code == 0
    assert typed.call_count == 2
    assert "so the login typed below replaces it" in result.reported


def test_login_refuses_when_nothing_answers_the_prompt(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits 1 naming the two variables that
    carry a login when nothing answers the prompt, which is what happens
    where the command runs with no terminal behind it.

    Raises from the prompt rather than from `earthaccess`, since this
    command reads the credential itself.
    """
    authenticate.side_effect = [unavailable(), unavailable()]

    with patch("tidemark.cli.login.Entered.ask", side_effect=EOFError("EOF")):
        result = invoke("login")

    assert result.code == 1
    assert result.reported.startswith(
        "Nothing answered the prompt for a NASA Earthdata login, so set "
        "EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
        "log in where no terminal can answer."
    )


def test_login_reports_a_password_the_entry_cannot_carry(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits 1 naming what a reader can do when
    the password typed at the prompt cannot be written as a `~/.netrc` line,
    rather than ending on a traceback.

    Leaves `Auth` alone so the real library reads the entry back and reports
    what it found there.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        account(expires=upcoming(60), username="jybbs")
    ]

    with patch("tidemark.cli.login.Entered.ask", side_effect=["jybbs", "two words"]):
        result = invoke("login")

    assert result.code == 1
    assert result.reported.startswith(
        "The login typed at the prompt did not read back from the ~/.netrc entry "
        "written for it"
    )
    assert "so set EARTHDATA_TOKEN to a token instead" in result.reported


@mark.parametrize(
    "held, offered",
    [
        ({}, ""),
        ({"github.com": {"login": "someone", "password": "elsewhere"}}, ""),
        ({PROD.edl_hostname: {"login": "jybbs", "password": "secret"}}, "jybbs")
    ],
    ids = ["absent", "other-machine", "held"]
)
def test_the_prompt_offers_the_username_the_entry_already_holds(
    held    : dict[str, dict[str, str]],
    offered : str
):
    """
    Asserts that the credential reads back the username the
    `urs.earthdata.nasa.gov` entry holds, which the prompt offers as its
    default, and reports an empty string where no file, and where no entry
    of its own, is there to read.
    """
    if held:
        netrc_path().touch()

        with Netrc(netrc_path()) as entry:
            entry.update(held)

    assert Credential.remembered() == offered


def test_login_reports_a_typed_credential_earthdata_rejects(
    authenticate : MagicMock,
    typed        : MagicMock
):
    """
    Asserts that a mistyped password is reported as the typed login
    Earthdata rejected, since the check runs before anything is written and
    the file is never the reason.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        rejection()
    ]
    result = invoke("login")

    assert result.code == 1
    assert not netrc_path().exists()
    assert result.reported.startswith(
        "NASA Earthdata rejected the login typed at the prompt (rejected), so "
        "nothing was written."
    )


@mark.parametrize(
    "exp, reason",
    [
        (4102444800000, "the exp claim carries no time a date can be read from"),
        (10**18, "the exp claim carries no time a date can be read from"),
        (2**63, "the exp claim carries no time a date can be read from"),
        ("4102444800", "the exp claim carries no time a date can be read from"),
        (float("inf"), "Expiration Time claim (exp) must be an integer."),
        ([1], "Expiration Time claim (exp) must be an integer.")
    ],
    ids = [
        "milliseconds", "unreadable", "overflowing", "string", "infinite", "wrong-type"
    ]
)
def test_login_says_why_a_token_expiry_cannot_be_read(
    authenticate : MagicMock,
    exp          : object,
    reason       : str
):
    """
    Asserts that a token whose `exp` claim no date can be read from reports
    the reason, PyJWT's own where it refuses a claim that is not an integer,
    and the command's where the claim passes PyJWT as a number outside the
    range a date covers or as a numeric string.
    """
    authenticate.return_value = account(token=unsigned({"exp": exp}))

    assert f"is unusable ({reason})" in invoke("login").reported


def test_login_saves_a_prompted_login(prompted: MagicMock, reads: MagicMock):
    """
    Asserts that `tidemark login` checks a typed credential through
    the environment strategy before anything reaches disk, writes the
    `urs.earthdata.nasa.gov` entry itself at the path `earthaccess` reads,
    leaves that file readable by its owner alone, creates the two files a
    netCDF reader needs, and reads the entry back through the library.
    """
    assert invoke("login").code == 0
    assert prompted.call_args_list[-1] == call(strategy="environment")
    assert reads.return_value.login.call_args == call(strategy="netrc")

    saved = Netrc(netrc_path())[PROD.edl_hostname]

    assert saved["login"]    == "jybbs"
    assert saved["password"] == "secret"
    assert netrc_path().stat().st_mode & 0o777 == 0o600
    assert (Path.home() / ".dodsrc").is_file()
    assert (Path.home() / ".urs_cookies").is_file()


def test_the_check_hides_a_token_and_puts_the_environment_back(
    authenticate : MagicMock,
    monkeypatch  : MonkeyPatch
):
    """
    Asserts that checking a typed credential clears `EARTHDATA_TOKEN` for
    the length of the call, since `earthaccess` reads a token ahead of a
    username and password and would otherwise check the token, and that it
    leaves the environment as it found it afterwards.
    """
    def record(**_: object) -> SimpleNamespace:
        """
        Records the environment the check ran under and answers with an
        accepted login.
        """
        seen.update(environ)

        return account(expires=upcoming(60), username="jybbs")

    seen = {}

    monkeypatch.setenv("EARTHDATA_TOKEN", "held")
    authenticate.side_effect = record

    Credential(password="secret", username="jybbs").check()

    assert "EARTHDATA_TOKEN" not in seen
    assert seen["EARTHDATA_PASSWORD"]  == "secret"
    assert seen["EARTHDATA_USERNAME"]  == "jybbs"
    assert environ["EARTHDATA_TOKEN"]  == "held"
    assert "EARTHDATA_PASSWORD" not in environ
    assert "EARTHDATA_USERNAME" not in environ


def test_the_library_reads_back_the_entry_the_command_wrote(authenticate: MagicMock):
    """
    Asserts that `earthaccess` parses the `urs.earthdata.nasa.gov` entry
    the command wrote and logs in from it, against a real `Auth` rather than
    a stand-in.

    Answers the token request alone, so the netrc parse, the field lookup,
    and the login all run as the library wrote them.
    """
    answered = MagicMock(ok=True)
    answered.json.return_value = {
        "access_token"    : "issued",
        "expiration_date" : f"{upcoming(60):%m/%d/%Y}"
    }

    with patch.object(Auth, "get_session") as session:
        session.return_value.__enter__.return_value.post.return_value = answered

        read = Credential(password="secret", username="jybbs").accepted()

    assert read.username == "jybbs"
    assert read.password == "secret"


def test_the_prompt_keeps_an_entry_typed_with_spaces_around_it():
    """
    Asserts that the prompt returns what was typed without the whitespace
    around it, so a username pasted with a space after it still reaches
    Earthdata as the account name.
    """
    assert Entered("Username").process_response("  jybbs  ") == "jybbs"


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


@mark.parametrize(
    "flags, found",
    [
        ((),           [account(token=unsigned({}))]),
        ((),           [rejection()]),
        (("--check",), [rejection()]),
        (("--check",), [unavailable(), unavailable()]),
        (("--check",), [Unreachable()])
    ],
    ids = ["token", "pair", "source", "unset", "unreachable"]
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
    "carried, satisfies",
    [
        (Auth(), True),
        (account(username="jybbs"), True),
        (SimpleNamespace(username="jybbs"), False),
        (SimpleNamespace(token={}), False)
    ],
    ids = ["earthaccess", "stand-in", "no-token", "no-username"]
)
def test_the_login_contract_names_what_the_command_reads(
    carried   : object,
    satisfies : bool
):
    """
    Asserts that the object `earthaccess.login` returns and the stand-in
    these tests build both satisfy `Login`, and that an object carrying
    only one of the two attributes does not. The check reads whether each
    attribute is present and never what it holds.
    """
    assert isinstance(carried, Login) is satisfies


def test_the_prompt_keeps_the_password_off_the_screen(
    prompted : MagicMock,
    typed    : MagicMock
):
    """
    Asserts that the prompt reads the username with no password flag and
    the password with `password=True`, and that a first login offers rich's
    no-default sentinel rather than a username it does not have.
    """
    assert invoke("login").code == 0

    username, password = typed.call_args_list

    assert username.args               == ("Username",)
    assert username.kwargs["default"]  is ...
    assert "password" not in username.kwargs
    assert password.args               == ("Password",)
    assert password.kwargs["password"] is True


def test_the_prompt_offers_the_remembered_username_as_its_default(
    prompted : MagicMock,
    typed    : MagicMock
):
    """
    Asserts that a `urs.earthdata.nasa.gov` entry already naming an account
    reaches the prompt as its default, so someone whose password alone has
    changed fills in one field rather than two.
    """
    netrc_path().touch()

    with Netrc(netrc_path()) as entry:
        entry[PROD.edl_hostname] = {"login": "jybbs", "password": "stale"}

    assert invoke("login").code == 0

    assert typed.call_args_list[0].kwargs["default"] == "jybbs"


def test_the_prompt_opens_on_where_to_register(prompted: MagicMock):
    """
    Asserts that the prompt opens on the page a free account is registered
    on, above the two fields it then asks for.
    """
    result = invoke("login")

    assert result.code == 0
    assert "registering a free account at https://urs.earthdata.nasa.gov" in (
        result.unwrapped
    )


def test_the_sources_are_read_in_order_until_one_supplies_a_login(
    authenticate: MagicMock
):
    """
    Asserts that `Strategy.supplied` tries the variable pair before
    `~/.netrc` and returns the login the first source holding one supplies.
    """
    supplied                 = account(username="someone")
    authenticate.side_effect = [unavailable(), supplied]

    assert Strategy.supplied() is supplied
    assert authenticate.call_args_list == [
        call(strategy=Strategy.ENVIRONMENT),
        call(strategy=Strategy.NETRC)
    ]


def upcoming(days: int) -> date:
    """
    Returns the date `days` from now in UTC, which is how far off a token's
    expiry sits for a test reading the phrase naming what remains of it.
    """
    return datetime.now(UTC).date() + timedelta(days=days)
