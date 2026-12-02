"""
Holds the fixtures the identity tests share, the terminal's shipped styles
and a printer drawing what a command prints through them.
"""

from common.cli   import Drawn
from io           import StringIO
from pytest       import fixture
from rich.console import RenderableType

from tidemark.site.identity.schemas import Terminal


@fixture
def drawn(styled: Terminal) -> Drawn:
    """
    Hands a test the means to print what it is given through a console built
    the way the app builds its own, eighty columns wide unless a case names
    another width.

    Returns:
        A function printing its arguments and returning what the console
        wrote, with every escape code a terminal reads where `terminal` is
        set, and as a pipe reads it otherwise.
    """
    def draw(*shown: RenderableType, terminal: bool = False, width: int = 80) -> str:
        """
        Prints `shown` and returns what the console wrote.
        """
        console = styled.console(
            color_system   = "truecolor" if terminal else None,
            file           = StringIO(),
            force_terminal = terminal,
            width          = width
        )
        console.print(*shown)
        return console.file.getvalue()

    return draw


@fixture(scope="session")
def styled() -> Terminal:
    """
    Reads the terminal's shipped styles once for the session, for every case
    that only reads them.
    """
    return Terminal.shipped()
