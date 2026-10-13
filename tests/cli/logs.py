"""
Pins the `--verbose` flag and the route into loguru, covering where the
log lines the analysis steps write reach with the flag and without it, each
command that declares it, and the warnings Python's `logging` and `warnings`
write.
"""

from common.cli import invoke
from logging    import WARNING, getLogger
from pytest     import CaptureFixture, MonkeyPatch, mark, param
from warnings   import warn

from tidemark.cli.logs import route


@mark.parametrize("argv", [("cache",), ("run", "stations")], ids=["cache", "run"])
@mark.usefixtures("clone")
def test_verbose_reaches_each_command_that_declares_it(
    argv   : tuple[str, ...],
    capsys : CaptureFixture
):
    """
    Asserts that `--verbose` puts the log lines the analysis steps write on
    standard error for each command that declares it, and that a run without
    it writes none, so a command prints only what it returns unless a reader
    asks for more.
    """
    assert invoke(*argv, "--verbose").code == 0
    assert "Building the graph" in capsys.readouterr().err

    assert invoke(*argv).code == 0
    assert capsys.readouterr().err == ""


@mark.parametrize(
    "level, named",
    [param(WARNING, "WARNING", id="warning"), param(35, "Level 35", id="unnamed")]
)
def test_a_library_warning_no_handler_takes_reaches_loguru_from_its_own_line(
    level       : int,
    logged      : list[str],
    monkeypatch : MonkeyPatch,
    named       : str
):
    """
    Asserts that a warning a library's logger writes where no handler takes
    it, which Python's handler of last resort would write to standard error,
    reaches loguru from the function that wrote it, at loguru's level of the
    same name or, where loguru names none, at the same number, and that a
    debug line still reaches nothing.

    Empties the root logger's handlers first, because pytest keeps its own
    there and `Logger.callHandlers` reaches the handler of last resort only
    when it finds none.
    """
    monkeypatch.setattr(getLogger(), "handlers", [])
    route()
    getLogger("library").debug("a line no handler takes")
    getLogger("library").log(level, "a warning no handler takes")

    [line] = logged

    assert (line.record["level"].name, line.record["function"]) == (
        named,
        "test_a_library_warning_no_handler_takes_reaches_loguru_from_its_own_line"
    )
    assert line.record["message"] == "a warning no handler takes"


@mark.filterwarnings("always::UserWarning")
def test_a_warning_python_shows_reaches_loguru_naming_its_category(logged: list[str]):
    """
    Asserts that a warning Python shows reaches loguru at its warning level
    as its category beside its message, from the function that raised it,
    rather than standard error.
    """
    route()
    warn("a warning a library raised", UserWarning, stacklevel=1)

    [line] = logged

    assert (line.record["level"].name, line.record["function"]) == (
        "WARNING", "test_a_warning_python_shows_reaches_loguru_naming_its_category"
    )
    assert line.record["message"] == "UserWarning: a warning a library raised"
