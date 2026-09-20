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
    Returns a `needs` context whose `cut` job reported `state` for version
    0.2.0 and finished with `result`.
    """
    release = "https://github.com/nucapstone/tidemark/releases/tag/0.2.0"
    outputs = {"state": state, "url": release, "version": "0.2.0"}
    return {"cut": {"outputs": outputs, "result": result}}


def jobs(**results: str) -> dict:
    """
    Returns a `needs` context holding one job per keyword, each finished
    with the result its value names and declaring no outputs.
    """
    return {job: {"result": result, "outputs": {}} for job, result in results.items()}


def pages(build: str, deploy: str) -> dict:
    """
    Returns a `needs` context whose `build` job finished with `build`
    and whose `deploy` job, naming the published address, finished with
    `deploy`.
    """
    address = {"url": "https://nucapstone.github.io/tidemark/"}
    return jobs(build=build) | {"deploy": {"outputs": address, "result": deploy}}


def surfaced(package: str, site: str, touched: set[str]) -> dict:
    """
    Returns the `needs` context of a `🌊 CI` run whose `package` and `site`
    jobs finished with the results given, beside a `changes` job that
    succeeded and reported the surfaces in `touched` as touched and the rest
    as not.
    """
    return jobs(check="success", package=package, site=site) | {
        "changes": {
            "outputs" : {
                surface: str(surface in touched).lower() for surface in ("package", "site")
            },
            "result"  : "success"
        }
    }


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
            "ci",
            surfaced("success", "skipped", {"package"}),
            0,
            "The `site` rows were skipped",
            id = "ci-site-untouched"
        ),
        param(
            "ci",
            surfaced("skipped", "success", {"site"}),
            0,
            "The `package` rows were skipped",
            id = "ci-package-untouched"
        ),
        param(
            "ci",
            surfaced("success", "skipped", {"package", "site"}),
            1,
            "❌ Run [`0123456`]",
            id = "ci-skipped-a-touched-surface"
        ),
        param(
            "ci",
            jobs(
                changes = "failure",
                check   = "success",
                package = "skipped",
                site    = "skipped"
            ),
            1,
            "❌ Run [`0123456`]",
            id = "ci-surfaces-job-failed"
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
