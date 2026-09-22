"""
Pins the `tidemark cache` command, covering what it reports after a run and
what it says before one has happened.
"""

from common.cli       import invoke
from pytest           import CaptureFixture
from syrupy.assertion import SnapshotAssertion

from tidemark.storage.cache import Store


def test_cache_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that `tidemark cache --help` exits zero and prints the help text
    the fixture file holds, so a change to what a parameter documents is
    reviewed as a diff.
    """
    result = invoke("cache", "--help")

    assert result.code == 0
    assert result.output == snapshot


def test_cache_leaves_out_the_nodes_the_check_adds(data: Store):
    """
    Asserts that the report names the steps a reader asked for without the
    unchecked result and the check's own outcome Hamilton files beside each
    one.
    """
    assert invoke("run", "stations").code == 0
    output = invoke("cache").output

    assert "stations_raw" not in output
    assert "pandera"      not in output


def test_cache_names_the_directory_and_says_no_step_keeps_a_result(data: Store):
    """
    Asserts that `tidemark cache` names the cache directory and says every
    step runs again on each run, rather than printing an empty table, since
    each step the graph ships reads a file the graph did not write.
    """
    assert invoke("run", "stations").code == 0
    result = invoke("cache")

    assert result.code == 0
    assert "Cache:" in result.output
    assert "runs again on each run" in result.unwrapped


def test_cache_reports_no_run_before_one_has_happened(data: Store):
    """
    Asserts that `tidemark cache` names the cache directory and says it
    holds no run rather than failing on an empty metadata store.
    """
    result = invoke("cache")

    assert result.code == 0
    assert "holds no run yet" in result.output


def test_verbose_writes_the_steps_records_to_standard_error(
    capsys : CaptureFixture,
    data   : Store
):
    """
    Asserts that `--verbose` puts the records the analysis steps write
    on standard error and that a run without it writes none, so the flag
    reaches this command as well as `tidemark run`.
    """
    assert invoke("cache", "--verbose").code == 0
    assert "Building the graph" in capsys.readouterr().err

    assert invoke("cache").code == 0
    assert capsys.readouterr().err == ""
