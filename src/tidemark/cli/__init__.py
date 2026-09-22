"""
Exposes the `tidemark` command, whose subcommands:

- Log in to NASA Earthdata, or name the source that already supplies a
  login
- Remove the fetched files under `data/`
- Rebuild the station catalog from the services that publish the gauge
  metadata
- Compute the analysis steps that follow the fetch
- Report the results those steps have kept

cyclopts supplies the package version as a `--version` flag. Each subcommand
is a function in its own module, registered here, so importing a subcommand
never imports the app.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata

from tidemark.cli.cache   import cache
from tidemark.cli.catalog import catalog
from tidemark.cli.clean   import clean
from tidemark.cli.login   import login
from tidemark.cli.run     import run

app = App(
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

app.command(cache)
app.command(catalog)
app.command(clean)
app.command(login)
app.command(run)
