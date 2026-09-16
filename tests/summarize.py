"""
Pins the verdict each gate's summary exits with, loading the summarize task
and reading the status `render_gate` returns and the lines it prints.
"""

from collections.abc import Callable
from json            import dumps
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark
from types           import ModuleType
from yaml            import safe_load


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


@mark.parametrize("job, title", [("check", "CI"), ("sweep", "Warm")])
@mark.parametrize("result, code, glyph", [("success", 0, "✅"), ("failure", 1, "❌")])
def test_gate_summary_carries_its_own_job_verdict(
    capsys      : CaptureFixture[str],
    code        : int,
    glyph       : str,
    job         : str,
    monkeypatch : MonkeyPatch,
    result      : str,
    summarize   : ModuleType,
    title       : str
):
    """
    Asserts that a gate summary returns the result of the job it names as
    its status, and marks the run with the matching glyph, its short commit,
    and its own title.
    """
    monkeypatch.setenv("NEEDS", dumps({job: {"result": result}}))
    monkeypatch.setenv("REF", "main")

    assert summarize.render_gate(job, title) == code

    rendered = capsys.readouterr().out
    assert f"🌊 Tidemark {title}" in rendered
    assert f"{glyph} Run [`0123456`]" in rendered


@mark.parametrize("workflow, summary", [("ci.yml", "ci"), ("warm.yml", "warm")])
def test_each_gate_reads_the_job_its_workflow_gates(
    pytestconfig : Config,
    summarize    : ModuleType,
    summary      : str,
    workflow     : str
):
    """
    Asserts that a gate subcommand reads the result of the job its own
    workflow's gate depends on.
    """
    spec = safe_load(
        (pytestconfig.rootpath / ".github/workflows" / workflow).read_text(
            encoding = "utf-8"
        )
    )

    assert summarize.renders()[summary].args[0] == spec["jobs"]["gate"]["needs"]
