"""
Exposes the `tidemark` command, which reports the package version, logs in
to NASA Earthdata, removes the fetched files under `data/`, and lists the
pipeline stages as each one lands as a subcommand.
"""

from cyclopts           import App
from earthaccess        import login
from importlib.metadata import metadata

from tidemark.cache import clean

app = App(
    help = metadata("tidemark")["Summary"],
    name = "tidemark"
)
app.command(clean)


@app.command(name="login")
def authenticate():
    """
    Logs in to NASA Earthdata, saving a login typed at the prompt to
    `~/.netrc`.

    Reads the `EARTHDATA_TOKEN` variable, then the `EARTHDATA_USERNAME` and
    `EARTHDATA_PASSWORD` pair, then the `urs.earthdata.nasa.gov` entry in
    `~/.netrc`, and prompts only when none of them is set. A later fetch
    reads the saved entry without prompting.
    """
    login(persist=True)
