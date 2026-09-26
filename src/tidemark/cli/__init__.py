"""
Exposes the `tidemark` command, whose subcommands:

- Log in to NASA Earthdata, or name the source that already supplies a
  login
- Remove the fetched files under `data/`
- Fetch each gauge's water level series from the NERACOOS ERDDAP, and
  each SWOT pass over the box from NASA Earthdata
- Rebuild the station catalog from the services that publish the gauge
  metadata
- Compute the analysis steps that follow the fetch
- Report the results those steps have kept

cyclopts supplies the package version as a `--version` flag. Each subcommand
is a function in its own module, registered here, so importing a subcommand
never imports the app.

The console built here leaves rich's syntax highlighting, its markup reader,
and its emoji codes off, and the error console cyclopts derives from it
inherits all three, so a line a command returns and a message it writes both
print as ordinary prose, a bracket or a colon-wrapped word in what a service
answered included.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata
from rich.console       import Console

from tidemark.cli.cache   import cache
from tidemark.cli.catalog import catalog
from tidemark.cli.clean   import clean
from tidemark.cli.fetch   import gauges, swot
from tidemark.cli.login   import login
from tidemark.cli.run     import run

app = App(
    console           = Console(emoji=False, highlight=False, markup=False),
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

fetch = App(
    help = "Fetches each source's records into its directory under `data/`.",
    name = "fetch"
)
fetch.command(gauges)
fetch.command(swot)

app.command(cache)
app.command(catalog)
app.command(clean)
app.command(fetch)
app.command(login)
app.command(run)
