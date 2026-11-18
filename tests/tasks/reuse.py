"""
Pins which coverage reports the reuse task unpacks for the tree a push to
`main` deploys, loading the task with every `git` and `gh` command it runs
answered by `pytest-subprocess`. Each case poses the runs on the head of
the pull request that merged the commit and the artifacts each run attached,
then reads the outputs the task emits and the downloads it runs.
"""

from collections.abc   import Callable
from common.tasks      import TaskLoader
from json              import dumps
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from shlex             import split
from subprocess        import CalledProcessError
from types             import ModuleType

from tidemark.tooling.repo.tree import Tree

type Poser = Callable[..., ModuleType]
COMMIT     = "c" * 40
HEAD       = "a" * 40
RUNS       = "https://github.com/nucapstone/tidemark/actions/runs"
TREE       = "e" * 40


def artifact(name: str, number: int, *, expired: bool = False) -> dict:
    """
    Poses one artifact a run attached, as GitHub's listing of a run's
    artifacts describes it.

    Returns:
        That artifact, numbered `number` and named `name`.
    """
    return {"expired": expired, "id": number, "name": name}


def attached() -> dict[str, str]:
    """
    Reads the report each pull-request row of `🌊 CI` and `🌊 Site` attaches
    beside the command that row runs.

    Returns:
        Each report's name mapped to its row's command.
    """
    return {
        row["report"]: row["command"]
        for name in ("ci.yml", "site.yml")
        for row in Tree().jobs[Path(".github/workflows", name)]["check"].matrix
        if "report" in row
    }


def build() -> dict:
    """
    Reads the `🪸 Build` job of the `🌊 Pages` workflow as its file declares
    it.
    """
    return Tree().workflows[Path(".github/workflows/pages.yml")]["build"]


def run(
    number     : int,
    workflow   : str,
    *,
    conclusion : str | None = "success",
    tree       : str        = TREE
) -> dict:
    """
    Poses one workflow run on the merged head, as GitHub's listing of
    workflow runs describes it.

    Returns:
        That run, numbered `number`, of the workflow file named `workflow`,
        ending in `conclusion` on a commit whose tree is `tree`.
    """
    return {
        "conclusion"  : conclusion,
        "html_url"    : f"{RUNS}/{number}",
        "id"          : number,
        "path"        : f".github/workflows/{workflow}.yml",
        "head_commit" : {"tree_id": tree}
    }


@fixture
def merged(
    fp          : FakeProcess,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Poser:
    """
    Sets `COMMIT` as the `🌊 Pages` workflow sets it, with every `git` and
    `gh` command the task runs answered by `fp`.

    Returns:
        A function that registers the pull requests merging the commit, the
        runs on their heads, and the artifacts the runs it is given
        attached, then imports the reuse task.
    """
    monkeypatch.setenv("COMMIT", COMMIT)

    def pose(
        attached : dict[int, list[dict]],
        runs     : list[dict],
        *,
        heads    : tuple[str, ...] = (HEAD,)
    ) -> ModuleType:
        """
        Registers the stdout each command returns, then imports the task.
        """
        fp.register(["git", "rev-parse", f"{COMMIT}^{{tree}}"], stdout=f"{TREE}\n")
        fp.register(
            ["gh", "api", f"repos/{{owner}}/{{repo}}/commits/{COMMIT}/pulls"],
            stdout = dumps([{"head": {"sha": head}} for head in heads])
        )
        for head in heads:
            fp.register(
                [
                    "gh", "api",
                    f"repos/{{owner}}/{{repo}}/actions/runs?head_sha={head}"
                    "&per_page=100"
                ],
                stdout = dumps({"workflow_runs": runs})
            )

        for number, artifacts in attached.items():
            fp.register(
                [
                    "gh", "api",
                    f"repos/{{owner}}/{{repo}}/actions/runs/{number}/artifacts"
                ],
                stdout = dumps({"artifacts": artifacts})
            )

        fp.register(["gh", "run", "download", fp.any()], occurrences=2)
        return load_task(".mise/tasks/gha/reuse.py")

    return pose


@mark.parametrize(
    "runs, attached, reused",
    [
        param(
            [run(2, "site"), run(1, "ci")],
            {1: [artifact("python-coverage", 11)], 2: [artifact("site-coverage", 12)]},
            {"python-coverage": (1, 11), "site-coverage": (2, 12)},
            id = "both-measured"
        ),
        param(
            [run(3, "ci", conclusion="failure"), run(2, "site"), run(1, "ci")],
            {2: [artifact("site-coverage", 12)]},
            {"site-coverage": (2, 12)},
            id = "newest-run-failed"
        ),
        param(
            [run(1, "ci"), run(2, "site"), run(3, "ci", conclusion="failure")],
            {2: [artifact("site-coverage", 12)]},
            {"site-coverage": (2, 12)},
            id = "listed-oldest-first"
        ),
        param(
            [run(2, "site"), run(1, "ci", conclusion=None)],
            {2: [artifact("site-coverage", 12)]},
            {"site-coverage": (2, 12)},
            id = "newest-run-unfinished"
        ),
        param(
            [run(2, "site"), run(1, "ci", tree="f" * 40)],
            {2: [artifact("site-coverage", 12)]},
            {"site-coverage": (2, 12)},
            id = "another-tree"
        ),
        param(
            [run(2, "site"), run(1, "ci")],
            {
                1 : [artifact("python-coverage", 11, expired=True)],
                2 : [artifact("site-coverage", 12)]
            },
            {"site-coverage": (2, 12)},
            id = "report-expired"
        ),
        param(
            [run(2, "site"), run(1, "ci")],
            {1: [artifact("another-report", 13)], 2: [artifact("site-coverage", 12)]},
            {"site-coverage": (2, 12)},
            id = "report-unnamed"
        ),
        param(
            [run(2, "site"), run(1, "ci")],
            {
                1 : [artifact("python-coverage", 11), artifact("site-coverage", 13)],
                2 : [artifact("site-coverage", 12)]
            },
            {"python-coverage": (1, 11), "site-coverage": (2, 12)},
            id = "one-name-attached-twice"
        ),
        param([], {}, {}, id="filters-skipped-both-workflows")
    ]
)
def test_only_the_newest_successful_run_of_a_workflow_has_its_report_reused(
    attached    : dict[int, list[dict]],
    fp          : FakeProcess,
    merged      : Poser,
    monkeypatch : MonkeyPatch,
    reused      : dict[str, tuple[int, int]],
    runs        : list[dict],
    tmp_path    : Path
):
    """
    Asserts the task unpacks each named report that the newest run of its
    workflow on the merged tree attached where that run succeeded, emitting
    the report's address under its name, and leaves every other report for
    its suite to measure again, whether the newest run failed or has not
    finished, a run measured another tree, the report expired, or no run
    attached it.
    """
    output = tmp_path / "output"
    into   = tmp_path / "reused"
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))

    merged(attached, runs).main("python-coverage", "site-coverage", into=into)

    assert sorted(output.read_text(encoding="utf-8").splitlines()) == [
        f"{name}={RUNS}/{number}/artifacts/{identifier}"
        for name, (number, identifier) in sorted(reused.items())
    ]
    assert sorted(
        command for command in fp.calls if command[:3] == ["gh", "run", "download"]
    ) == [
        [
            "gh", "run", "download",
            str(number),
            "--dir",
            str(into / name),
            "--name", name
        ]
        for name, (number, _) in sorted(reused.items())
    ]


def test_a_commit_no_pull_request_merged_has_no_report_reused(
    capsys   : CaptureFixture[str],
    merged   : Poser,
    tmp_path : Path
):
    """
    Asserts a commit that reached `main` through no pull request, whose
    suites therefore ran on no head, has no report reused, so both suites
    run again.
    """
    merged({}, [], heads=()).main("python-coverage", "site-coverage", into=tmp_path)

    assert capsys.readouterr().out == ""


def test_a_failed_download_stops_the_task(
    fp       : FakeProcess,
    merged   : Poser,
    tmp_path : Path
):
    """
    Asserts that a download `gh` refuses stops the task, so a report it
    could not unpack never reaches the build as reused. The failing answer
    is registered before the fixture's, so it is the first one the task
    reads.
    """
    fp.register(["gh", "run", "download", fp.any()], returncode=1)

    with raises(CalledProcessError):
        merged({1: [artifact("python-coverage", 11)]}, [run(1, "ci")]).main(
            "python-coverage",
            into = tmp_path
        )


def test_a_failed_read_of_the_merged_pull_request_stops_the_task(
    fp       : FakeProcess,
    merged   : Poser,
    tmp_path : Path
):
    """
    Asserts a refused read of the pull request that merged the commit stops
    the task, so a token missing a permission fails the build rather than
    running every suite again unnoticed.
    """
    fp.register(
        ["gh", "api", f"repos/{{owner}}/{{repo}}/commits/{COMMIT}/pulls"],
        returncode = 1
    )

    with raises(CalledProcessError):
        merged({}, []).main("python-coverage", into=tmp_path)


def test_the_build_job_holds_the_reads_the_reuse_task_makes():
    """
    Asserts the `🪸 Build` job holds the read permissions the reuse task
    reads the merged pull request and its runs through, and that only the
    reuse step and the site build, which lists the releases a replay can
    rebuild, hand `gh` the job's token, since a read GitHub answers with
    an empty listing rather than a refusal would leave every suite running
    again on every deploy with nothing failing.
    """
    job    = build()
    steps  = job["steps"]
    reused = next(step for step in steps if step.get("id") == "reused")

    assert job["permissions"] == {
        "actions"       : "read",
        "contents"      : "read",
        "pull-requests" : "read"
    }
    assert reused["env"] == {"GH_TOKEN": "${{ github.token }}"}
    tokened = [step["name"] for step in steps if "GH_TOKEN" in step.get("env", {})]
    assert tokened == [reused["name"], "Build the site"]


def test_the_build_reuses_every_report_a_pull_request_row_attaches(
    load_task: TaskLoader
):
    """
    Asserts the names the `🪸 Build` job passes the reuse task, the report
    each pull-request row attaches, and the artifact each summary the tally
    reads are one set, since a report renamed in one of them would be reused
    nowhere and both suites would run on every deploy unnoticed.
    """
    reports = attached().keys()
    reused  = next(step for step in build()["steps"] if step.get("id") == "reused")
    tally   = load_task(".mise/tasks/repo/tally.py")

    assert set(split(reused["run"])[-len(reports):]) == reports
    assert {tally.CoverageSummary.artifact, tally.VitestSummary.artifact} == reports


@mark.parametrize(
    ("report", "command"),
    [param(report, command, id=report) for report, command in attached().items()]
)
def test_the_build_runs_and_attaches_only_the_suites_whose_report_was_not_reused(
    command : str,
    report  : str
):
    """
    Asserts each `🪸 Build` step that runs a suite or attaches its report is
    skipped wherever the reuse task emitted that report, and that the job's
    output for the report names the reused address ahead of the one its own
    upload attached, so a reused suite never runs again, and the summary
    links the run that measured it.
    """
    job    = build()
    attach = next(
        step for step in job["steps"] if step.get("with", {}).get("name") == report
    )
    gated = [
        step["if"]
        for step in job["steps"]
        if step.get("run") == command or step.get("with", {}).get("name") == report
    ]

    assert len(gated) == 2
    assert set(gated) <= {
        f"${{{{ !cancelled() && !steps.reused.outputs.{report} }}}}",
        f"${{{{ !steps.reused.outputs.{report} }}}}"
    }
    assert job["outputs"][report] == (
        f"${{{{ steps.reused.outputs.{report} || "
        f"steps.{attach['id']}.outputs.artifact-url }}}}"
    )


def test_the_outputs_reach_stdout_without_a_runner(
    capsys   : CaptureFixture[str],
    merged   : Poser,
    tmp_path : Path
):
    """
    Asserts the task prints each output to stdout where no `$GITHUB_OUTPUT`
    is set, as on a laptop.
    """
    merged({1: [artifact("python-coverage", 11)]}, [run(1, "ci")]).main(
        "python-coverage",
        into = tmp_path
    )

    assert capsys.readouterr().out == f"python-coverage={RUNS}/1/artifacts/11\n"


def test_the_tally_reads_the_directory_the_reuse_task_unpacks_into():
    """
    Asserts the `🪸 Build` step totaling both suites reads each reused
    report from the directory the reuse step unpacked it into.
    """
    steps = {step.get("id"): split(step.get("run", "")) for step in build()["steps"]}

    assert (
        steps["reused"][steps["reused"].index("--into") + 1]
        == steps["total"][steps["total"].index("--reused") + 1]
    )
