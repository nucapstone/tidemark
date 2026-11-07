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

from tidemark.cli.cache        import cache
from tidemark.cli.catalog      import catalog
from tidemark.cli.cite         import cite
from tidemark.cli.clean        import clean
from tidemark.cli.downloads    import downloads
from tidemark.cli.excerpt      import excerpt
from tidemark.cli.fetch        import coast, gauges, geoid, gnss, swot
from tidemark.cli.login        import aviso, earthdata, usgs
from tidemark.cli.pack         import pack
from tidemark.cli.present      import present
from tidemark.cli.run          import run
from tidemark.cli.schedule     import schedule
from tidemark.identity.schemas import Terminal

terminal = Terminal.shipped()

app = App(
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
app.command(downloads)
app.command(excerpt)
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
app.command(pack)
app.command(present)
app.command(run)
app.command(schedule)

app["fetch"].command(coast)
app["fetch"].command(gauges)
app["fetch"].command(geoid)
app["fetch"].command(gnss)
app["fetch"].command(swot)
app["login"].command(aviso)
app["login"].command(earthdata)
app["login"].command(usgs)
