"""
Pins what the `--verbose` flag leaves behind, which is the one place the
records the analysis steps write reach, and that each command declaring the
flag hands it on.
"""

from common.cli import invoke
from loguru     import logger
from pytest     import CaptureFixture, mark

from tidemark.cli.logs      import listen
from tidemark.storage.cache import Store


def test_records_reach_standard_error_only_when_verbose_is_passed(
    capsys: CaptureFixture
):
    """
    Asserts that `--verbose` sends the records the analysis steps write to
    standard error and that a quiet run sends them nowhere, so a command
    prints only what it returns.
    """
    listen(verbose=True)
    logger.debug("A record a step wrote")

    assert "A record a step wrote" in capsys.readouterr().err

    listen(verbose=False)
    logger.debug("A record a quiet run drops")

    assert capsys.readouterr().err == ""


@mark.parametrize("argv", [("cache",), ("run", "stations")], ids=["cache", "run"])
def test_verbose_reaches_each_command_that_declares_it(
    argv   : tuple[str, ...],
    capsys : CaptureFixture,
    data   : Store
):
    """
    Asserts that `--verbose` puts the records the analysis steps write on
    standard error for each command that declares it, and that a run without
    it writes none, so a command prints only what it returns unless a reader
    asks for more.
    """
    assert invoke(*argv, "--verbose").code == 0
    assert "Building the graph" in capsys.readouterr().err

    assert invoke(*argv).code == 0
    assert capsys.readouterr().err == ""
