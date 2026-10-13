"""
Pins the screen each subcommand prints through, opened over the consoles
and the styles the app carries, and the bar each command computing the graph
draws on it.
"""

from common.cli import Step, invoke
from pytest     import mark, param

from tidemark.cli               import app, terminal
from tidemark.cli.screen        import screen
from tidemark.identity.terminal import Unit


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
