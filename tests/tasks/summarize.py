"""
Pins the verdict each workflow gate exits with and the sentence its template
renders. Each case sets the `needs` context a gate reads, then checks the
status `gate` returns beside the line it prints.
"""

from collections.abc import Callable
from json            import dumps
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param
from types           import ModuleType


def cut(state: str, result: str = "success") -> dict:
    """
    Poses a `needs` context whose `cut` job reported `state` for version
    0.2.0 and finished with `result`.

    Returns:
        That context, in the shape a workflow hands the summary.
    """
    release = "https://github.com/nucapstone/tidemark/releases/tag/0.2.0"
    outputs = {"state": state, "url": release, "version": "0.2.0"}
    return {"cut": {"outputs": outputs, "result": result}}


def jobs(**results: str) -> dict:
    """
    Poses a `needs` context holding one job per keyword.

    Returns:
        That context, each job finished with the result its value names
        and declaring no outputs.
    """
    return {job: {"result": result, "outputs": {}} for job, result in results.items()}


def pages(build: str, deploy: str) -> dict:
    """
    Poses a `needs` context for the pages workflow.

    Returns:
        That context, its `build` job finished with `build` and its
        `deploy` job, naming the published address, with `deploy`.
    """
    address = {"url": "https://tidemark.fyi/"}
    return jobs(build=build) | {"deploy": {"outputs": address, "result": deploy}}


@fixture
def summarize(
    load_task    : Callable[[str], ModuleType],
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
) -> ModuleType:
    """
    Loads the summarize task script with the variables every summary reads
    set and the worktree root entered, so the template loader resolves its
    directory.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    monkeypatch.setenv("GITHUB_SERVER_URL", "https://github.com")
    monkeypatch.setenv("REF", "main")
    monkeypatch.setenv("SHA", "0123456789abcdef")
    return load_task(".mise/tasks/gha/summarize.py")


@mark.parametrize(
    "workflow, needs, code, sentence",
    [
        param(
            "ci",
            jobs(check="success"),
            0,
            "✅ Run [`0123456`]",
            id = "ci-passed"
        ),
        param(
            "ci",
            jobs(check="failure"),
            1,
            "❌ Run [`0123456`]",
            id = "ci-failed"
        ),
        param(
            "site",
            jobs(check="success"),
            0,
            "🌊 Tidemark Site",
            id = "site-passed"
        ),
        param(
            "site",
            jobs(check="failure"),
            1,
            "❌ Run [`0123456`]",
            id = "site-failed"
        ),
        param(
            "draft",
            cut("created"),
            0,
            "✅ Created the [*Tidemark* 0.2.0]",
            id = "draft-created"
        ),
        param(
            "draft",
            cut("refreshed"),
            0,
            "✅ Refreshed the [*Tidemark* 0.2.0]",
            id = "draft-refreshed"
        ),
        param(
            "draft",
            cut("denied", result="failure"),
            1,
            "is already published, so bump `[project].version`",
            id = "draft-denied"
        ),
        param(
            "draft",
            cut("", result="failure"),
            1,
            "❌ The job that cuts the draft failed at [`0123456`]",
            id = "draft-failed"
        ),
        param(
            "pages",
            pages("success", "success"),
            0,
            "✅ Deployed [`0123456`]",
            id = "pages-deployed"
        ),
        param(
            "pages",
            pages("success", "failure"),
            1,
            "❌ The site did not deploy from",
            id = "pages-deploy-failed"
        ),
        param(
            "pages",
            pages("failure", "skipped"),
            1,
            "❌ The site did not deploy from",
            id = "pages-build-failed"
        ),
        param(
            "warm",
            jobs(prune="success", sweep="success"),
            0,
            "✅ Run [`0123456`]",
            id = "warm-passed"
        ),
        param(
            "warm",
            jobs(prune="skipped", sweep="failure"),
            1,
            "❌ Run [`0123456`]",
            id = "warm-sweep-failed"
        )
    ]
)
def test_gate_renders_the_outcome_and_exits_with_the_verdict(
    capsys      : CaptureFixture[str],
    code        : int,
    monkeypatch : MonkeyPatch,
    needs       : dict,
    sentence    : str,
    summarize   : ModuleType,
    workflow    : str
):
    """
    Asserts that each gate returns the verdict of the jobs it waited on and
    renders the sentence its template holds for that outcome.
    """
    monkeypatch.setenv("NEEDS", dumps(needs))

    assert summarize.gate(workflow) == code
    assert sentence in capsys.readouterr().out


def test_summary_appends_to_the_step_summary_file(
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that rendering a summary appends it to the file that
    `$GITHUB_STEP_SUMMARY` names rather than printing it, which is how a
    gate's verdict appears on the run's summary page.
    """
    page = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(page))
    monkeypatch.setenv("NEEDS", dumps(jobs(check="success")))

    assert summarize.gate("ci") == 0
    assert "✅ Run [`0123456`]" in page.read_text(encoding="utf-8")
