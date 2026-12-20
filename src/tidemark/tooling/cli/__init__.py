"""
Exposes the `tidemark` command, registering each subcommand from a module
of its own, so importing a subcommand never imports the app, and supplies
the package version through cyclopts as a `--version` flag. Both consoles
the app carries print in the styles `Terminal` declares, the error console
writing to standard error, and each turns off Rich's syntax highlighting,
its markup reader, and its emoji codes, so a line a command prints stays as
written even where a service's response holds a bracket or a word between
colons. Each picks its color system from its own stream, so where nothing
forces color on, neither writes a color code where its stream is not a
terminal, `NO_COLOR` is set, or `TERM` is `dumb`.
"""

from cyclopts           import App, Parameter
from importlib.metadata import metadata

from tidemark.site.identity.schemas import Terminal
from tidemark.tooling.cli.cache     import cache
from tidemark.tooling.cli.catalog   import catalog
from tidemark.tooling.cli.cite      import cite
from tidemark.tooling.cli.clean     import clean
from tidemark.tooling.cli.compare   import compare
from tidemark.tooling.cli.downloads import downloads
from tidemark.tooling.cli.fetch     import coast, gauges, geoid, gnss, swot, tides
from tidemark.tooling.cli.login     import aviso, earthdata, usgs
from tidemark.tooling.cli.measure   import measure
from tidemark.tooling.cli.pack      import pack
from tidemark.tooling.cli.present   import present
from tidemark.tooling.cli.release   import release
from tidemark.tooling.cli.replay    import replay
from tidemark.tooling.cli.run       import run
from tidemark.tooling.cli.schedule  import schedule
from tidemark.tooling.cli.tune      import tune
from tidemark.tooling.cli.update    import update

terminal = Terminal.shipped()
app      = App(
    console           = terminal.console(),
    default_parameter = Parameter(negative=()),
    error_console     = terminal.console(stderr=True),
    help              = metadata("tidemark")["Summary"],
    name              = "tidemark"
)

app.command(cache)
app.command(catalog)
app.command(cite)
app.command(clean)
app.command(compare)
app.command(downloads)
app.command(
    App(
        help = "Fetches what each source publishes into its directory under `data/`.",
        name = "fetch"
    )
)
app.command(
    App(
        help = (
            "Logs in to a service a fetch reads from, saving the login to "
            "`~/.netrc`."
        ),
        name = "login"
    )
)
app.command(measure)
app.command(pack)
app.command(present)
app.command(release)
app.command(replay)
app.command(run)
app.command(schedule)
app.command(tune)
app.command(update)

app["fetch"].command(coast)
app["fetch"].command(gauges)
app["fetch"].command(geoid)
app["fetch"].command(gnss)
app["fetch"].command(swot)
app["fetch"].command(tides)
app["login"].command(aviso)
app["login"].command(earthdata)
app["login"].command(usgs)
