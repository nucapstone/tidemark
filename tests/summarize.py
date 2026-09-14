"""
Pins the verdict the CI gate's summary exits with, loading the summarize
task and reading the status `render_ci` returns and the line it prints.
"""

from collections.abc import Callable
from json            import dumps
from pytest          import CaptureFixture, MonkeyPatch, fixture, mark
from types           import ModuleType


@fixture
def summarize(
    load_task   : Callable[[str], ModuleType],
    monkeypatch : MonkeyPatch
) -> ModuleType:
    """
    Loads the summarize task script with the variables every summary reads
    set and the step-summary file unset, so a render prints to stdout.
    """
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    monkeypatch.setenv("GITHUB_SERVER_URL", "https://github.com")
    monkeypatch.setenv("SHA", "0123456789abcdef")
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    return load_task(".mise/tasks/gha/summarize.py")


@mark.parametrize("result, code, glyph", [("success", 0, "✅"), ("failure", 1, "❌")])
def test_ci_summary_carries_the_matrix_verdict(
    capsys      : CaptureFixture[str],
    code        : int,
    glyph       : str,
    monkeypatch : MonkeyPatch,
    result      : str,
    summarize   : ModuleType
):
    """
    Asserts that the CI summary returns the matrix result as its status and
    marks the run with the matching glyph and its short commit.
    """
    monkeypatch.setenv("NEEDS", dumps({"check": {"result": result}}))
    monkeypatch.setenv("REF", "main")

    assert summarize.render_ci() == code
    assert f"{glyph} Run [`0123456`]" in capsys.readouterr().out
