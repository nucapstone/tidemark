"""
Pins the `tidemark` command's contract, covering the help text, the version
line, and `tidemark clean`, along with the calls `tidemark login` makes into
`earthaccess`, the line it prints, and the tokens it refuses.
"""

from common.cli             import CliRun, invoke
from earthaccess.exceptions import LoginAttemptFailure
from importlib.metadata     import version
from jwt              import encode
from pathlib          import Path
from pytest           import mark
from syrupy.assertion import SnapshotAssertion
from unittest.mock    import call, patch


def invoke_login(token: str | None, username: str | None) -> CliRun:
    """
    Runs `tidemark login` against a mock of `earthaccess.login` that returns
    a login with the access token `token` and the account `username`.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        login.return_value.username = username
        login.return_value.token    = {"access_token": token}
        return invoke("login")


def unsigned(claims: dict[str, int]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login`
    decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


def test_clean_empties_the_data_root(tmp_path: Path):
    """
    Asserts that `tidemark clean`, which the `data:clean` task runs, exits
    zero and removes a fetched directory from `data/`.
    """
    (tmp_path / "swot").mkdir()

    with patch("tidemark.cache.data", tmp_path):
        assert invoke("clean").code == 0

    assert list(tmp_path.iterdir()) == []


def test_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that a bare invocation exits zero and prints the help text the
    fixture file holds.
    """
    result = invoke()

    assert result.code == 0
    assert result.output == snapshot


@mark.parametrize(
    "username, token, line",
    [
        ("jybbs", None, "Logged in to NASA Earthdata as jybbs"),
        (
            None,
            unsigned({"exp": 4102444800}),
            (
                "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
                "2100-01-01"
            )
        )
    ]
)
def test_login_names_the_account_or_the_token_expiry(
    line     : str,
    token    : str | None,
    username : str | None
):
    """
    Asserts that `tidemark login` prints the account it logged in as, or the
    date a token from `EARTHDATA_TOKEN` expires.
    """
    result = invoke_login(token, username)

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
    result = invoke_login(token, None)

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
