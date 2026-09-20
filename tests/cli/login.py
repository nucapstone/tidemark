"""
Pins `tidemark login`, covering the calls it makes into `earthaccess`, the
line it prints, the tokens it refuses, the source `--check` names, and the
two attributes the command reads off the object a login returns.
"""

from collections.abc        import Iterator
from common.cli             import invoke
from earthaccess            import Auth
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from jwt              import encode
from pytest           import fixture, mark
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace
from unittest.mock    import MagicMock, call, patch

from tidemark.cli.login import Login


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


def unsigned(claims: dict[str, int]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login`
    decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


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
    found        : list[SimpleNamespace | Exception],
    line         : str,
    authenticate : MagicMock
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
    authenticate.side_effect = LoginStrategyUnavailable("unset")
    invoke("login", "--check")

    assert authenticate.call_args_list == [
        call(strategy="environment"),
        call(strategy="netrc")
    ]


@mark.parametrize(
    "found, line",
    [
        (
            [LoginAttemptFailure("rejected")],
            "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair supplies (rejected)."
        ),
        (
            [LoginStrategyUnavailable("unset"), LoginAttemptFailure("rejected")],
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
    assert result.unwrapped == line


def test_login_check_reports_no_available_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login --check` exits 1 naming every source it
    read and the task that saves a login when none of them is set.
    """
    authenticate.side_effect = LoginStrategyUnavailable("unset")
    result = invoke("login", "--check")

    assert result.code == 1
    assert result.unwrapped == (
        "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
        "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
        "urs.earthdata.nasa.gov entry in ~/.netrc. Run `mise run data:login` to save "
        "one."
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
    found        : SimpleNamespace,
    line         : str,
    authenticate : MagicMock
):
    """
    Asserts that `tidemark login` prints the account it logged in as, or the
    date a token from `EARTHDATA_TOKEN` expires.
    """
    authenticate.return_value = found
    result = invoke("login")

    assert result.code == 0
    assert result.unwrapped == line


def test_login_prompts_again_after_a_rejected_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login` prompts for a login and saves it to
    `~/.netrc` when Earthdata rejects the one it found.
    """
    authenticate.side_effect = [
        LoginAttemptFailure("rejected"),
        authenticate.return_value
    ]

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
    assert result.output.startswith("The token in EARTHDATA_TOKEN is unusable")


def test_login_saves_a_prompted_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    assert invoke("login").code == 0

    authenticate.assert_called_once_with(persist=True)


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
    attribute is present rather than what it holds, so it pins the shape the
    command depends on rather than the token's contents.
    """
    assert isinstance(carried, Login) is satisfies
