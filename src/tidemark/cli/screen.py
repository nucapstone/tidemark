"""
Opens the `Screen` every subcommand prints through, over the two consoles
the app carries for the command running now.
"""

lazy from tidemark.identity.logs     import route
lazy from tidemark.identity.terminal import Screen


def screen(verbose: bool = False) -> Screen:
    """
    Opens a screen over the console and the error console the app carries,
    which a test replaces for one invocation, in the styles the app's
    consoles print in, starting the clock a closing line reads its time
    taken from. Routes what Python's `logging` and `warnings` write through
    loguru, which writes each line the screen shows, the analysis steps'
    lines among them where `verbose` is set, to standard error. The app is
    imported inside the call, because the app imports every subcommand.
    """
    from tidemark.cli import app, terminal

    shown = Screen(
        console  = app.console,
        errors   = app.error_console,
        terminal = terminal,
        verbose  = verbose
    )
    route()
    shown.listen()

    return shown
