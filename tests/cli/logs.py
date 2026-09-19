"""
Pins what the `--verbose` flag leaves behind, which is the one place the
records the analysis steps write reach.
"""

from tidemark.cli.logs import listen


def test_a_sink_is_added_only_when_verbose_is_passed():
    """
    Asserts that `--verbose` leaves one place carrying the pipeline's
    records and that a quiet run leaves none, so a command prints only what
    it returns.
    """
    assert listen(verbose=True)  is not None
    assert listen(verbose=False) is None
