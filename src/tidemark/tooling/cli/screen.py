"""
Opens the `Screen` every subcommand prints through, over the two consoles
the app carries for the command running now.
"""

from tidemark.site.identity.logs     import route
from tidemark.site.identity.terminal import Screen
from tidemark.tooling.cli            import app, terminal


def screen(verbose: bool = False) -> Screen:
    """
    Opens a screen over the console and the error console the app carries,
    which a test replaces for one invocation, in the styles the app's
    consoles print in, starting the clock a closing line reads its time
    taken from. Routes what Python's `logging` and `warnings` write through
    loguru, which writes each line the screen shows, the analysis steps'
    lines among them where `verbose` is set, to standard error.
    """
    shown = Screen(
        console  = app.console,
        errors   = app.error_console,
        terminal = terminal,
        verbose  = verbose
    )
    route()
    shown.listen()

    return shown
