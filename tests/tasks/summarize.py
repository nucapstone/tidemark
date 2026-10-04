"""
Pins the verdict each workflow gate exits with and the sentence its template
holds for that verdict. Each case sets the `needs` context a gate reads
and the variables the runner sets for the workflow, then checks the status
`Gate.summarize` returns beside the line it prints.
"""

from collections.abc import Callable
from json            import dumps
from pathlib         import Path
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from task_io         import Result
from types           import ModuleType
from yaml            import safe_load

ATTACHED = "https://github.com/nucapstone/tidemark/actions/runs/1/artifacts/2"


def cut(state: str, result: str = "success") -> dict:
    """
    Poses a `needs` context whose `cut` job reported `state` for version
    0.2.0 and finished with `result`.

    Returns:
        That context, in the shape a workflow hands the summary.
    """
    release = "https://github.com/nucapstone/tidemark/releases/tag/0.2.0"
    return {"cut": job(result, {"state": state, "url": release, "version": "0.2.0"})}


def job(result: str, outputs: dict | None = None) -> dict:
    """
    Poses one job of a `needs` context.

    Returns:
        That job, finished with `result` and declaring `outputs`, or no
        output where none is given.
    """
    return {"outputs": outputs or {}, "result": result}


def jobs(**results: str) -> dict:
    """
    Poses a `needs` context holding one job per keyword.

    Returns:
        That context, each job finished with the result its value names
        and declaring no outputs.
    """
    return {name: job(result) for name, result in results.items()}


def pages(build: str = "success", deploy: str = "success") -> dict:
    """
    Poses a `needs` context for the pages workflow.

    Returns:
        That context, its `build` job, naming both coverage reports it
        attached and the history of two recent totals, finished with
        `build`, and its `deploy` job, naming the published address, with
        `deploy`.
    """
    history = [
        {"commit": "f" * 40, "total": 99.67},
        {"commit": "e" * 40, "total": 99.5}
    ]
    built = {
        "history"         : dumps(history),
        "python-coverage" : ATTACHED,
        "site-coverage"   : ATTACHED
    }
    return {
        "build"  : job(build, built),
        "deploy" : job(deploy, {"url": "https://tidemark.fyi/"})
    }


def running(monkeypatch: MonkeyPatch, workflow: str):
    """
    Sets `GITHUB_WORKFLOW` and `GITHUB_WORKFLOW_REF` the way the runner sets
    them for the workflow file `workflow` names, reading its display name
    from the file itself.
    """
    path = Path(".github/workflows") / f"{workflow}.yml"
    name = safe_load(path.read_text(encoding="utf-8"))["name"]
    monkeypatch.setenv("GITHUB_WORKFLOW", name)
    monkeypatch.setenv(
        "GITHUB_WORKFLOW_REF",
        f"nucapstone/tidemark/{path}@refs/heads/main"
    )


@fixture
def summarize(
    load_task    : Callable[[str], ModuleType],
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config
) -> ModuleType:
    """
    Loads the summarize task script with the variables every summary reads
    set as a push to `main` sets them and the worktree root entered, so the
    template loader resolves its directory.

    The pull-request variable is cleared, since the suite itself runs under
    a pull request on GitHub Actions, where the runner's own would otherwise
    reach the summary.
    """
    monkeypatch.chdir(pytestconfig.rootpath)
    monkeypatch.delenv("GITHUB_HEAD_REF", raising=False)
    monkeypatch.setenv("GITHUB_REF_NAME", "main")
    monkeypatch.setenv("GITHUB_REPOSITORY", "nucapstone/tidemark")
    monkeypatch.setenv("GITHUB_SERVER_URL", "https://github.com")
    monkeypatch.setenv("GITHUB_SHA", "0123456789abcdef")
    return load_task(".mise/tasks/gha/summarize.py")


@mark.parametrize(
    "workflow, needs, code, sentence",
    [
        param(
            "ci",
            jobs(check="success"),
            0,
            "✅ Workflow run [`0123456`]",
            id = "ci-passed"
        ),
        param(
            "ci",
            jobs(check="failure"),
            1,
            "❌ Workflow run [`0123456`]",
            id = "ci-failed"
        ),
        param(
            "ci",
            {"check": job("failure", {"python-coverage": ATTACHED})},
            1,
            "The coverage report this workflow run attached: "
            f"[`python-coverage`]({ATTACHED}).",
            id = "ci-failed-attached"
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
            "❌ Workflow run [`0123456`]",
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
            "is already published, so run `mise bump`",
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
            pages(),
            0,
            "✅ Deployed [`0123456`]",
            id = "pages-deployed"
        ),
        param(
            "pages",
            pages(),
            0,
            "The coverage reports this workflow run attached or reused: "
            f"[`python-coverage`]({ATTACHED}), [`site-coverage`]({ATTACHED}).",
            id = "pages-attached"
        ),
        param(
            "pages",
            pages(),
            0,
            "| **Commit** | **Pooled Total** | **Change** |\n"
            "|---|---|---|\n"
            "| [`fffffff`](https://github.com/nucapstone/tidemark/commit/"
            f"{'f' * 40}) | 99.67% | +0.17 |\n"
            "| [`eeeeeee`](https://github.com/nucapstone/tidemark/commit/"
            f"{'e' * 40}) | 99.50% |  |\n",
            id = "pages-trend"
        ),
        param(
            "pages",
            pages(deploy="failure"),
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
            "✅ Workflow run [`0123456`]",
            id = "warm-passed"
        ),
        param(
            "warm",
            jobs(prune="skipped", sweep="failure"),
            1,
            "❌ Workflow run [`0123456`]",
            id = "warm-sweep-failed"
        )
    ]
)
def test_gate_writes_the_outcome_and_exits_with_the_verdict(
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
    writes the sentence its template holds for that outcome.
    """
    running(monkeypatch, workflow)
    monkeypatch.setenv("NEEDS", dumps(needs))

    assert summarize.Gate.running().summarize() == code
    assert sentence in capsys.readouterr().out


def test_a_pull_request_summary_names_its_branch_and_head(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType
):
    """
    Asserts that a workflow run a pull request started names the head of
    its branch, which the workflow sets as `COMMIT`, and the branch itself,
    rather than the merge commit and the ref the runner checks out.
    """
    running(monkeypatch, "ci")
    monkeypatch.setenv("COMMIT", "fedcba9876543210")
    monkeypatch.setenv("GITHUB_HEAD_REF", "39/drawing-theme-order")
    monkeypatch.setenv("GITHUB_REF_NAME", "46/merge")
    monkeypatch.setenv("NEEDS", dumps(jobs(check="success")))

    assert summarize.Gate.running().summarize() == 0
    assert (
        "✅ Workflow run [`fedcba9`](https://github.com/nucapstone/tidemark/commit/"
        "fedcba9876543210) on `39/drawing-theme-order`."
    ) in capsys.readouterr().out


def test_a_result_outside_its_set_stops_the_gate(summarize: ModuleType):
    """
    Asserts that a job result `Result` does not declare raises rather than
    reading as a failure, so the gate never writes a verdict on a word
    GitHub did not document.
    """
    with raises(ValueError, match="neutral"):
        summarize.Need.read(job("neutral"))


@mark.parametrize(
    "workflow, needs, absent",
    [
        param(
            "site",
            {"check": job("cancelled", {"site-coverage": ""})},
            "attached",
            id = "upload-left-empty"
        ),
        param("pages", pages("failure", "skipped"), "Pooled Total", id="build-failed"),
        param("pages", pages(deploy="failure"), "Pooled Total", id="deploy-failed")
    ]
)
def test_a_summary_leaves_out_what_its_run_did_not_publish(
    absent      : str,
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    needs       : dict,
    summarize   : ModuleType,
    workflow    : str
):
    """
    Asserts that a summary names no report where an upload left its output
    empty, as it is on every row of a matrix but the one that attaches a
    report and on a row cancelled before its upload, and sets out no table
    of totals for a `🌊 Pages` workflow run that did not deploy, even where
    its build wrote a history, since that history leads with a total the
    site never published.
    """
    running(monkeypatch, workflow)
    monkeypatch.setenv("NEEDS", dumps(needs))

    assert summarize.Gate.running().summarize() == 1
    assert absent not in capsys.readouterr().out


@mark.parametrize("result", Result)
def test_a_need_succeeded_only_where_its_job_ended_in_success(
    result    : Result,
    summarize : ModuleType
):
    """
    Asserts that a job the gate waited on counts as succeeded only where
    it ended in success, so a skipped or cancelled job fails the gate as a
    failed one does.
    """
    assert summarize.Need.read(job(result)).succeeded is (result is Result.SUCCESS)


def test_a_template_names_a_job_s_result_through_its_set(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that a template compares a job's result against `Result`'s
    words, as it compares the cut's path against `Cut`'s.
    """
    (tmp_path / "ci.md.j2").write_text(
        "{{ needs.check.result == Result.SKIPPED }}",
        encoding = "utf-8"
    )
    monkeypatch.setattr(summarize.Summary, "folder", tmp_path)
    running(monkeypatch, "ci")
    monkeypatch.setenv("NEEDS", dumps(jobs(check="skipped")))

    summarize.Gate.running().summarize()

    assert capsys.readouterr().out == "True"


def test_summary_appends_to_the_workflow_step_summary_file(
    monkeypatch : MonkeyPatch,
    summarize   : ModuleType,
    tmp_path    : Path
):
    """
    Asserts that writing a summary appends it to the file that
    `$GITHUB_STEP_SUMMARY` names rather than printing it, which is how a
    gate's verdict appears on the workflow run's summary page.
    """
    page = tmp_path / "summary.md"
    running(monkeypatch, "ci")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(page))
    monkeypatch.setenv("NEEDS", dumps(jobs(check="success")))

    assert summarize.Gate.running().summarize() == 0
    assert "✅ Workflow run [`0123456`]" in page.read_text(encoding="utf-8")
