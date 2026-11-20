"""
Pins the `--verbose` flag, covering where the log lines the analysis steps
write reach with the flag and without it, for each command that declares it.
"""

from common.cli import invoke
from pytest     import CaptureFixture, mark, param

pytestmark = [mark.reads(), mark.usefixtures("shelved")]


@mark.parametrize(
    "argv, code",
    [
        param(("cache",), 0, id="cache"),
        param(("run", "stations"), 0, id="run"),
        param(("schedule",), 1, id="schedule")
    ]
)
@mark.usefixtures("clone")
def test_verbose_reaches_each_command_that_declares_it(
    argv   : tuple[str, ...],
    capsys : CaptureFixture,
    code   : int
):
    """
    Asserts that `--verbose` puts the log lines the analysis steps write on
    standard error for each command that declares it, whatever the command
    exits with, as `schedule` exits 1 over a fetch that kept no pass, and
    that a run without it writes none, so a command prints only what it
    returns unless a reader asks for more.
    """
    assert invoke(*argv, "--verbose").code == code
    assert "Building the graph" in capsys.readouterr().err

    assert invoke(*argv).code == code
    assert capsys.readouterr().err == ""
