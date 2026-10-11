"""
Exposes the `tidemark` command, registering each subcommand from a module of
its own, so importing a subcommand never imports the app, and supplies the
package version through cyclopts as a `--version` flag. The console built
here turns off rich's syntax highlighting, its markup reader, and its emoji
codes, and the error console cyclopts derives from it inherits all three
settings. A line a command returns and a message it writes therefore print
as plain text, even where a service's response holds a bracket or a word
between colons.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata
from rich.console       import Console

from tidemark.cli.cache    import cache
from tidemark.cli.catalog  import catalog
from tidemark.cli.cite     import cite
from tidemark.cli.clean    import clean
from tidemark.cli.fetch    import gauges, swot
from tidemark.cli.login    import aviso, earthdata
from tidemark.cli.publish  import gauges as published
from tidemark.cli.run      import run
from tidemark.cli.schedule import schedule

app = App(
    console           = Console(emoji=False, highlight=False, markup=False),
    default_parameter = Parameter(negative=()),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

fetch = App(
    help = "Fetches what each source publishes into its directory under `data/`.",
    name = "fetch"
)
fetch.command(gauges)
fetch.command(swot)

login = App(
    help = "Logs in to a service a fetch reads from, saving the login to `~/.netrc`.",
    name = "login"
)
login.command(aviso)
login.command(earthdata)

publish = App(
    help = "Publishes what a fetch gathered for a teammate's clone to start from.",
    name = "publish"
)
publish.command(published, name="gauges")

app.command(cache)
app.command(catalog)
app.command(cite)
app.command(clean)
app.command(fetch)
app.command(login)
app.command(publish)
app.command(run)
app.command(schedule)
