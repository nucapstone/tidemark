"""
Pins the step summary the workflows render, loading the summarize task and
reading what each subcommand prints and the status it returns.
"""

from collections.abc import Callable
from pathlib         import Path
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
    monkeypatch.setenv("NEEDS", f'{{"check": {{"result": "{result}"}}}}')
    monkeypatch.setenv("REF", "main")

    assert summarize.render_ci() == code
    assert f"{glyph} Run [`0123456`]" in capsys.readouterr().out


@mark.parametrize(
    "state, fragment",
    [
        ("cut", "Cut [*Tidemark* 0.1.0](https://example.test/r) draft"),
        ("drafted", "left untouched"),
        ("published", "already published"),
        ("", "No version bump")
    ]
)
def test_draft_summary_names_its_state(
    capsys      : CaptureFixture[str],
    fragment    : str,
    monkeypatch : MonkeyPatch,
    state       : str,
    summarize   : ModuleType
):
    """
    Asserts that the draft summary exits zero and describes the state the
    cut step reported.
    """
    monkeypatch.setenv("DRAFT_STATE", state)
    monkeypatch.setenv("DRAFT_URL", "https://example.test/r")
    monkeypatch.setenv("VERSION", "0.1.0")

    assert summarize.render_draft() == 0
    assert fragment in capsys.readouterr().out


def test_summary_appends_to_the_step_file(
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that a render appends its section to the file the runner names
    rather than printing it.
    """
    step = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(step))
    monkeypatch.setenv("NEEDS", '{"check": {"result": "success"}}')
    monkeypatch.setenv("REF", "main")

    summarize.render_ci()

    assert step.read_text(encoding="utf-8").startswith("## 🌊 Tidemark CI")
