"""
Pins the `tidemark` command's contract, covering the help text, the
version line, `tidemark clean`, and the calls `tidemark login` makes into
`earthaccess`, beside what `tidemark run` computes, what `tidemark cache`
reports, and the sink `--verbose` leaves behind.
"""

from common                 import graph
from common.cli             import CliRun, invoke
from earthaccess.exceptions import LoginAttemptFailure
from hamilton.driver        import Driver
from importlib.metadata     import version
from jwt              import encode
from pathlib          import Path
from pytest           import mark
from syrupy.assertion import SnapshotAssertion
from unittest.mock    import call, patch

from tidemark.cli      import listen
from tidemark.config   import PipelineConfig
from tidemark.pipeline import build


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


def staged(config: PipelineConfig, *_) -> Driver:
    """
    Builds the driver over the test graph, standing in for the stage modules
    `tidemark run` passes until each one lands.

    Args:
        config: The analytic choices every node reads.
    """
    return build(config, graph)


def test_a_config_flag_reaches_the_driver(root: Path):
    """
    Asserts that `--config.radius-m`, which cyclopts renders from the
    `radius_m` field, sets the value on the configuration `tidemark run`
    builds its driver with.
    """
    received = []

    def recording(config: PipelineConfig, *_) -> Driver:
        """
        Records the configuration `tidemark run` built its driver with.
        """
        received.append(config)
        return build(config, graph)

    with patch("tidemark.cli.build", recording):
        assert invoke("run", "granules", "--config.radius-m", "99").code == 0

    assert received[0].radius_m == 99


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


def test_a_sink_is_added_only_when_verbose_is_passed():
    """
    Asserts that `--verbose` leaves one sink carrying the pipeline's records
    and that a quiet run leaves none, so a command prints only what it
    returns.
    """
    assert listen(verbose=True) is not None
    assert listen(verbose=False) is None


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


def test_cache_lists_each_node_and_the_recomputed_set(root: Path):
    """
    Asserts that `tidemark cache` prints one line per cached node beside
    the file holding its result, and names the nodes the most recent run
    recomputed.
    """
    with patch("tidemark.cli.build", staged):
        assert invoke("run", "saved_samples").code == 0
        result = invoke("cache")

    assert result.code == 0
    assert "samples_raw" in result.output
    assert "Recomputed by the most recent run:" in result.output


def test_cache_reports_no_run_before_one_has_happened(root: Path):
    """
    Asserts that `tidemark cache` names the cache directory and says it
    holds no run rather than failing on an empty metadata store.
    """
    result = invoke("cache")

    assert result.code == 0
    assert "holds no run yet" in result.output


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


def test_login_saves_a_prompted_login():
    """
    Asserts that `tidemark login` exits zero after one call to
    `earthaccess.login` with `persist=True`, which the installed signature
    accepts and which saves a login typed at the prompt to `~/.netrc`.
    """
    with patch("tidemark.cli.login", autospec=True) as login:
        assert invoke("login").code == 0

    login.assert_called_once_with(persist=True)


def test_run_computes_the_nodes_it_is_given(root: Path):
    """
    Asserts that `tidemark run` computes the nodes named on the command line
    and reports where their results were written.
    """
    with patch("tidemark.cli.build", staged):
        result = invoke("run", "granules")

    assert result.code == 0
    assert result.output.strip().startswith("Computed 1 of the graph's nodes")


def test_run_reports_an_empty_graph(root: Path):
    """
    Asserts that `tidemark run` says the graph declares no node rather than
    reporting that it computed nothing, since no stage module has landed.
    """
    result = invoke("run")

    assert result.code == 0
    assert result.output.strip() == (
        "The graph declares no node yet, so nothing was computed."
    )


def test_version_reports_installed_package():
    """
    Asserts that `--version` exits zero and names the installed version.
    """
    result = invoke("--version")

    assert result.code == 0
    assert result.output.strip() == version("tidemark")
