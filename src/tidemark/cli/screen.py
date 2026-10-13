"""
Opens the `Screen` every subcommand prints through, over the two consoles
the app carries for the command running now.
"""

from tidemark.identity.terminal import Screen


def screen() -> Screen:
    """
    Opens a screen over the console and the error console the app carries,
    which a test replaces for one invocation, in the styles the app's
    consoles print in, starting the clock a closing line reads its time
    taken from. The app is imported inside the call, because the app imports
    every subcommand.
    """
    from tidemark.cli import app, terminal

    return Screen(console=app.console, errors=app.error_console, terminal=terminal)
