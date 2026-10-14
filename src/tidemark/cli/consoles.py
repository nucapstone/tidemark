"""
Holds `cli`, which reaches the app every command is registered on, so a
command prints through the app's consoles, `console` for the line it returns
and `error_console` for each failure it names.
"""

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from cyclopts import App


def cli() -> App:
    """
    Reaches the app the commands are registered on, importing it inside the
    call because the app imports the module of each command to register it.
    """
    from tidemark.cli import app

    return app
