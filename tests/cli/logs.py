"""
Pins what the `--verbose` flag leaves behind, which is the one place the
records the analysis steps write reach.
"""

from loguru import logger
from pytest import CaptureFixture

from tidemark.cli.logs import listen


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
