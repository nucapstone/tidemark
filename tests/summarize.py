"""
Pins the verdict each workflow gate exits with and the sentence its template
renders. Each case loads the summarize task, then reads the status a render
function returns beside the line it prints.
"""

from collections.abc import Callable
from json            import dumps
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param
from types           import ModuleType


@fixture
def summarize(
    load_task    : Callable[[str], ModuleType],
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
) -> ModuleType:
    """
    Loads the summarize task script with the variables every summary reads
    set, the step-summary file unset so a render prints to stdout, and the
    worktree root entered so the template loader resolves its directory.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    monkeypatch.setenv("GITHUB_SERVER_URL", "https://github.com")
    monkeypatch.setenv("REF", "main")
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

    assert summarize.render_ci() == code
    assert f"{glyph} Run [`0123456`]" in capsys.readouterr().out


@mark.parametrize(
    "state, sentence",
    [
        param("cut", "Cut [*Tidemark* 0.2.0]", id="cut"),
        param("drafted", "An existing draft for [*Tidemark* 0.2.0]", id="drafted"),
        param("published", "is already published. No draft cut.", id="published"),
        param("", "No version bump in [`0123456`]", id="unchanged-version")
    ]
)
def test_draft_summary_renders_every_cut_state(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    sentence    : str,
    state       : str,
    summarize   : ModuleType
):
    """
    Asserts that the Draft summary renders a different sentence for each
    state the cut job reports, under a passing verdict.
    """
    release = "https://github.com/nucapstone/tidemark/releases/tag/0.2.0"
    outputs = {"state": state, "url": release, "version": "0.2.0"}
    monkeypatch.setenv(
        "NEEDS",
        dumps({"cut": {"outputs": outputs, "result": "success"}})
    )

    assert summarize.render_draft() == 0
    assert sentence in (printed := capsys.readouterr().out)
    assert "✅" in printed


def test_draft_summary_reports_a_failed_cut(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType
):
    """
    Asserts that the Draft summary renders the failure sentence, rather than
    the unchanged-version one, when the cut job failed, and returns nonzero.
    """
    monkeypatch.setenv("NEEDS", dumps({"cut": {"result": "failure", "outputs": {}}}))

    assert summarize.render_draft() == 1
    printed = capsys.readouterr().out
    assert "❌ The job that cuts the draft failed at [`0123456`]" in printed


@mark.parametrize(
    "build, deploy, code, sentence",
    [
        param("success", "success", 0, "✅ Deployed [`0123456`]", id="deployed"),
        param(
            "success",
            "failure",
            1,
            "❌ The site did not deploy from",
            id = "deploy-failed"
        ),
        param(
            "failure",
            "skipped",
            1,
            "❌ The site did not deploy from",
            id = "build-failed"
        )
    ]
)
def test_pages_summary_carries_the_deploy_verdict(
    build       : str,
    capsys      : CaptureFixture[str],
    code        : int,
    deploy      : str,
    monkeypatch : MonkeyPatch,
    sentence    : str,
    summarize   : ModuleType
):
    """
    Asserts that the Pages summary fails whenever the build or the deploy
    did not succeed, including a build failure that causes the deploy to be
    skipped, and names the published address only when both succeeded.
    """
    address = {"url": "https://nucapstone.github.io/tidemark/"}
    monkeypatch.setenv(
        "NEEDS",
        dumps(
            {
                "build"  : {"result": build},
                "deploy" : {"outputs": address, "result": deploy}
            }
        )
    )

    assert summarize.render_pages() == code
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
    monkeypatch.setenv("NEEDS", dumps({"check": {"result": "success"}}))

    assert summarize.render_ci() == 0
    assert "✅ Run [`0123456`]" in page.read_text(encoding="utf-8")
