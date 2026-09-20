"""
Exposes the `tidemark` command, which reports the package version, logs in
to NASA Earthdata or names the source that already supplies a login, removes
the fetched files under `data/`, and rebuilds the station catalog from the
services that publish the gauge metadata. Each subcommand is a function in
its own module, registered here, so importing a subcommand never imports
the app.

The console built here leaves rich's syntax highlighting, its markup reader,
and its emoji codes off, and the error console cyclopts derives from it
inherits all three, so a line a command returns and a message it writes both
print as ordinary prose, a bracket or a colon-wrapped word in what a service
answered included.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata
from rich.console       import Console

from tidemark.cli.catalog import catalog
from tidemark.cli.clean   import clean
from tidemark.cli.login   import login

app = App(
    console           = Console(emoji=False, highlight=False, markup=False),
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

app.command(catalog)
app.command(clean)
app.command(login)
