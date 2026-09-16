"""
Pins the exit status each gate's summary returns. The tests load the
summarize task script with fixed values for the variables a workflow run
provides and set `NEEDS` to the job results each case describes.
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
    Loads the summarize task script after setting the variables that
    name the run's repository, commit, and branch, and after unsetting
    `GITHUB_STEP_SUMMARY` so that each summary prints to stdout.
    """
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    monkeypatch.setenv("GITHUB_SERVER_URL", "https://github.com")
    monkeypatch.setenv("REF", "main")
    monkeypatch.setenv("SHA", "0123456789abcdef")
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    return load_task(".mise/tasks/gha/summarize.py")


@mark.parametrize("title", ["CI", "Warm"])
@mark.parametrize("result, code, symbol", [("success", 0, "✅"), ("failure", 1, "❌")])
def test_gate_summary_returns_and_prints_its_job_result(
    capsys      : CaptureFixture[str],
    code        : int,
    monkeypatch : MonkeyPatch,
    result      : str,
    summarize   : ModuleType,
    symbol      : str,
    title       : str
):
    """
    Asserts that a gate's summary returns 0 when its job succeeded and 1
    when it failed, and prints a heading with the gate's title and a line
    with the matching symbol and the short commit hash.
    """
    monkeypatch.setenv("NEEDS", dumps({"check": {"result": result}}))

    assert summarize.render_gate(title) == code

    rendered = capsys.readouterr().out
    assert f"🌊 Tidemark {title}" in rendered
    assert f"{symbol} Run [`0123456`]" in rendered


@mark.parametrize(
    "needs, code",
    [
        ({"a": {"result": "success"}, "b": {"result": "success"}}, 0),
        ({"a": {"result": "success"}, "b": {"result": "failure"}}, 1),
        ({"sweep": {"result": "cancelled"}}, 1),
        ({}, 1)
    ],
    ids = [
        "every job succeeded", "one of two jobs failed",
        "a cancelled job does not count as succeeded",
        "a gate that depends on no job fails"
    ]
)
def test_gate_passes_only_when_every_job_it_depends_on_succeeded(
    code        : int,
    monkeypatch : MonkeyPatch,
    needs       : dict[str, dict[str, str]],
    summarize   : ModuleType
):
    """
    Asserts that a gate's summary returns 0 only when `NEEDS` lists at least
    one job and every job it lists succeeded.
    """
    monkeypatch.setenv("NEEDS", dumps(needs))

    assert summarize.render_gate("Warm") == code
