"""
Pins the screen each subcommand prints through, opened over the consoles and
the styles the app carries.
"""

from tidemark.cli        import app, terminal
from tidemark.cli.screen import screen


def test_a_screen_prints_through_the_consoles_and_the_styles_the_app_carries():
    """
    Asserts that a subcommand's screen prints through the console and the
    error console the app carries, in the styles the app's consoles print
    in.
    """
    shown = screen()

    assert (shown.console, shown.errors, shown.terminal) == (
        app.console, app.error_console, terminal
    )
