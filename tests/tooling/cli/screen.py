"""
Pins the screen each subcommand prints through, opened over the consoles
and the styles the app carries, the route it opens for the warnings Python
shows, and the bar each command computing the graph draws on it.
"""

from common.cli import Step, invoke
from loguru     import logger
from pytest     import CaptureFixture, mark, param
from warnings   import warn

from tidemark.site.identity.terminal import Unit
from tidemark.tooling.cli            import app, terminal
from tidemark.tooling.cli.screen     import screen

pytestmark = mark.reads()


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


@mark.filterwarnings("always::UserWarning")
def test_a_screen_routes_each_warning_python_shows_through_loguru(
    capsys: CaptureFixture
):
    """
    Asserts that opening a screen routes each warning Python shows through
    loguru, so it reaches standard error naming its category.
    """
    screen()
    warn("a warning a library raised", UserWarning, stacklevel=1)
    logger.complete()

    assert "UserWarning: a warning a library raised" in capsys.readouterr().err


@mark.parametrize(
    "argv",
    [param(("run", "stations"), id="run"), param(("schedule",), id="schedule")]
)
@mark.usefixtures("clone")
def test_each_command_computing_the_graph_counts_its_nodes_on_a_bar(
    argv   : tuple[str, ...],
    opened : list[Step]
):
    """
    Asserts that `tidemark run` and `tidemark schedule` each draw one bar
    from their first moment, which counts every node the graph runs under
    `Computing` once the graph starts.
    """
    invoke(*argv)

    assert [(word, unit) for word, _, unit in opened] == [("Computing", Unit.NODE)]
