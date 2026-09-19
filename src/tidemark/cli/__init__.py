"""
Exposes the `tidemark` command, which reports the package version, logs
in to NASA Earthdata or names the source that already supplies a login,
removes the fetched files under `data/`, rebuilds the station catalog from
the services that publish the gauge metadata, and rewrites the generated
block on each reference page under `docs/`. Each subcommand is a function
in its own module, registered here, so importing a subcommand never imports
the app.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata

from tidemark.cli.catalog import catalog
from tidemark.cli.clean   import clean
from tidemark.cli.login   import login
from tidemark.cli.render  import render

app = App(
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

app.command(catalog)
app.command(clean)
app.command(login)
app.command(render)
