"""
Pins the `tidemark` command's contract, covering the help text, the version
line, and `tidemark clean`, along with the calls `tidemark login` makes into
`earthaccess`, the line it prints, the tokens it refuses, and the source it
names under `--check` for a login it neither prompts for nor saves.
"""

from common.cli             import CliRun, invoke
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib.metadata     import version
from jwt              import encode
from pathlib          import Path
from pytest           import mark
from syrupy.assertion import SnapshotAssertion
from types            import SimpleNamespace
from unittest.mock    import call, patch


def account(token: str | None = None, username: str | None = None) -> SimpleNamespace:
    """
    Returns a stand-in for the login `earthaccess.login` returns, carrying
    the account `username` and the access token `token`.
    """
    return SimpleNamespace(token={"access_token": token}, username=username)


def invoke_login(*found: SimpleNamespace | Exception, check: bool = False) -> CliRun:
    """
    Runs `tidemark login` against a mock of `earthaccess.login` that answers
    each strategy it tries in turn with `found`, either a stand-in login
    or the exception that strategy raises, passing `--check` when `check`
    is set.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        login.side_effect = found
        return invoke("login", "--check") if check else invoke("login")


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
    line  : str
):
    """
    Asserts that `tidemark login --check` exits zero and names
    `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`
    pair, or the `urs.earthdata.nasa.gov` entry in `~/.netrc` as the source
    the login comes from, with a token's expiry date beside it.
    """
    result = invoke_login(*found, check=True)

    assert result.code == 0
    assert result.unwrapped == line


def test_login_check_never_prompts_or_writes_netrc():
    """
    Asserts that `tidemark login --check` reads the environment and the
    `~/.netrc` strategies alone, never the interactive one that prompts, and
    passes no `persist`, so it leaves the `~/.netrc` entry as it found it.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        login.side_effect = LoginStrategyUnavailable("unset")
        invoke("login", "--check")

    assert login.call_args_list == [
        call(strategy="environment"),
        call(strategy="netrc")
    ]


def test_login_check_refuses_an_unusable_token():
    """
    Asserts that `tidemark login --check` exits 1 with a message naming
    `EARTHDATA_TOKEN` when the token it reads has expired.
    """
    result = invoke_login(account(token=unsigned({"exp": 946684800})), check=True)

    assert result.code == 1
    assert result.output.startswith("The token in EARTHDATA_TOKEN is unusable")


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
    found : list[SimpleNamespace | Exception],
    line  : str
):
    """
    Asserts that `tidemark login --check` exits 1 naming the source whose
    login Earthdata rejected, rather than prompting for another.
    """
    result = invoke_login(*found, check=True)

    assert result.code == 1
    assert result.unwrapped == line


def test_login_check_reports_no_available_login():
    """
    Asserts that `tidemark login --check` exits 1 naming every source it
    read and the task that saves a login when none of them is set.
    """
    result = invoke_login(
        LoginStrategyUnavailable("unset"),
        LoginStrategyUnavailable("unset"),
        check = True
    )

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
    text the fixture file holds, so a change to what `--check` promises is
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
    found : SimpleNamespace,
    line  : str
):
    """
    Asserts that `tidemark login` prints the account it logged in as, or the
    date a token from `EARTHDATA_TOKEN` expires.
    """
    result = invoke_login(found)

    assert result.code == 0
    assert result.output.strip() == line


def test_login_prompts_again_after_a_rejected_login():
    """
    Asserts that `tidemark login` prompts for a login and saves it to
    `~/.netrc` when Earthdata rejects the one it found.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        login.side_effect = [LoginAttemptFailure("rejected"), login.return_value]
        assert invoke("login").code == 0

    assert login.call_args_list == [
        call(persist=True),
        call(persist=True, strategy="interactive")
    ]


@mark.parametrize(
    "token",
    [
        unsigned({"exp": 946684800}),
        unsigned({}),
        "not-a-token"
    ],
    ids = ["expired", "no-expiry", "malformed"]
)
def test_login_refuses_an_unusable_token(token: str):
    """
    Asserts that `tidemark login` exits 1 with a message naming
    `EARTHDATA_TOKEN` when the token has expired, carries no expiry, or does
    not decode.
    """
    result = invoke_login(account(token=token))

    assert result.code == 1
    assert result.output.startswith("The token in EARTHDATA_TOKEN is unusable")


def test_login_saves_a_prompted_login():
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        assert invoke("login").code == 0

    login.assert_called_once_with(persist=True)


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
