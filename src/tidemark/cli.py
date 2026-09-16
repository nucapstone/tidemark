"""
Exposes the `tidemark` command, which reports the package version, logs
in to NASA Earthdata, removes the fetched files under `data/`, runs the
analysis steps, and reports the results those steps have kept. Each fetch
gains a subcommand of its own as it is added.
"""

from cyclopts               import App
from datetime               import UTC, datetime
from earthaccess            import login
from earthaccess.exceptions import LoginAttemptFailure
from importlib.metadata     import metadata
from jwt    import InvalidTokenError, decode
from loguru import logger
from sys    import stderr

from tidemark.cache    import clean
from tidemark.config   import PipelineConfig
from tidemark.pipeline import build, compute, directory, entries

app = App(
    help = metadata("tidemark")["Summary"],
    name = "tidemark"
)
app.command(clean)


@app.command(name="login")
def authenticate() -> int | str:
    """
    Logs in to NASA Earthdata, saving a login typed at the prompt to
    `~/.netrc`.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, and prompts when none of them is set or Earthdata rejects
    the login it found, the typed login replacing the `~/.netrc` entry.
    Prints the account it logged in as, or the expiry date of a token from
    `EARTHDATA_TOKEN`, and exits 1 when that token has expired, carries no
    expiry, or does not decode.
    """
    try:
        auth = login(persist=True)
    except LoginAttemptFailure:
        auth = login(persist=True, strategy="interactive")

    if auth.username:
        return f"Logged in to NASA Earthdata as {auth.username}"

    try:
        # Earthdata verifies the signature when a request carries the token.
        claims = decode(
            auth.token["access_token"],
            options = {
                "verify_exp"       : True,
                "verify_signature" : False,
                "require"          : ["exp"]
            }
        )
    except InvalidTokenError as error:
        app.error_console.print(
            f"The token in EARTHDATA_TOKEN is unusable ({error}). Generate a new one "
            "at https://urs.earthdata.nasa.gov, or unset EARTHDATA_TOKEN to log in "
            "through ~/.netrc."
        )
        return 1

    return (
        "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
        f"{datetime.fromtimestamp(claims['exp'], UTC):%Y-%m-%d}"
    )


def listen(verbose: bool) -> int | None:
    """
    Removes every place loguru writes its records, then, when `verbose` is
    set, adds standard error as the one place it writes them. Returns the
    identifier loguru returns for that place, or `None` when `verbose` is
    not set.

    Args:
        verbose: Whether the records the analysis steps write reach the
                 terminal.
    """
    logger.remove()
    return logger.add(stderr, level="DEBUG") if verbose else None


@app.command(name="cache")
def report(*, config: PipelineConfig | None = None, verbose: bool = False) -> str:
    """
    Lists the file under `.cache/hamilton/` holding each step's kept result,
    and the steps the most recent run computed again.

    Args:
        config  : The settings every step reads.
        verbose : Prints the records the analysis steps write to standard
                  error.
    """
    listen(verbose)
    records = entries(build(config or PipelineConfig()))

    if not records:
        return f"The cache at {directory()} holds no run yet."

    width      = max(len(record.node) for record in records)
    recomputed = ", ".join(record.node for record in records if record.recomputed)

    return "\n".join(
        [
            f"Cache: {directory()}",
            *(f"  {record.node:<{width}}  {record.path.name}" for record in records),
            "",
            f"Recomputed by the most recent run: {recomputed or 'nothing'}"
        ]
    )


@app.command
def run(
    *targets : str,
    config   : PipelineConfig | None = None,
    verbose  : bool = False
) -> str:
    """
    Computes every analysis step, or only the steps named on the command
    line, reusing each result Hamilton has already kept rather than
    computing it again.

    Args:
        targets : The names of the steps to compute, or none for every step.
        config  : The settings every step reads.
        verbose : Prints the records the analysis steps write to standard
                  error.
    """
    listen(verbose)
    settings = config or PipelineConfig()
    results  = compute(config=settings, driver=build(settings), targets=list(targets))

    if not results:
        return "The graph declares no node yet, so nothing was computed."

    return (
        f"Computed {len(results)} of the graph's nodes, "
        f"with every result under {directory()}"
    )
