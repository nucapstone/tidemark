"""
Pins the `tidemark cache` command, covering what it reports after a run and
what it says before one has happened.
"""

from common.cli import invoke
from pytest     import mark


@mark.usefixtures("clone")
def test_cache_leaves_out_the_nodes_the_check_adds():
    """
    Asserts that the report names the steps a reader asked for without the
    unchecked result and the check's own outcome Hamilton files beside each
    one.
    """
    assert invoke("run", "stations").code == 0
    output = invoke("cache").output

    assert "stations_raw" not in output
    assert "pandera"      not in output


@mark.usefixtures("clone")
def test_cache_names_the_directory_and_says_no_step_keeps_a_result():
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


@mark.usefixtures("data")
def test_cache_reports_no_run_before_one_has_happened():
    """
    Asserts that `tidemark cache` names the cache directory and says it
    holds no run rather than failing on an empty metadata store.
    """
    result = invoke("cache")

    assert result.code == 0
    assert "holds no run yet" in result.unwrapped
