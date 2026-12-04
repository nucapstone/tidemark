"""
Pins that the `gha:lint` task runs zizmor over `.github/` in the format the
place it runs in reads, with any argument it receives ahead of the folder,
that a finding zizmor reports fails the task, that a change to a workflow
or to the composite action starts the `🌊 CI` workflow run, and that the row
running the task hands zizmor the workflow token its online audits read, as
the same step hands it to the `mise lock` the `🪝 Lockfile` row runs.

The cases that run the task do so from the repository root behind a stand-in
for `zizmor`, which prints the arguments it receives and exits with the
status the case sets, so no case reaches the network.
"""

from collections.abc import Callable
from common.hooks    import ROOT
from common.tasks    import Placer
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from subprocess      import CompletedProcess, run

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads(".mise/tasks/gha/lint")

type Linter = Callable[..., CompletedProcess]


@fixture
def linted(placed: Placer) -> Linter:
    """
    Puts a stand-in for `zizmor`, which exits with the status `STATUS`
    holds, ahead of the real one on the path, and returns a runner of the
    task from the repository root, which forwards the arguments it is given.
    """
    placed('echo "$*"\nexit "${STATUS:-0}"\n', "zizmor")

    return lambda *arguments: run(
        [ROOT / ".mise/tasks/gha/lint", *arguments],
        capture_output = True,
        cwd            = ROOT,
        text           = True
    )


@mark.parametrize(
    "actions, arguments, handed",
    [
        param("", [], "--format plain .github", id="terminal"),
        param("true", [], "--format github .github", id="runner"),
        param(
            "",
            ["--persona", "pedantic"],
            "--format plain --persona pedantic .github",
            id = "forwarded"
        )
    ]
)
def test_the_task_hands_zizmor_its_format_and_its_arguments(
    actions     : str,
    arguments   : list[str],
    handed      : str,
    linted      : Linter,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task runs zizmor over `.github/` with its cache under
    `.cache/zizmor`, as annotations wherever `GITHUB_ACTIONS` holds a value,
    as a GitHub Actions runner sets it, and as zizmor's plain report where
    it is empty, with any argument the task receives ahead of the folder.
    """
    monkeypatch.setenv("GITHUB_ACTIONS", actions)
    completed = linted(*arguments)

    assert completed.returncode == 0
    assert completed.stdout == f"--cache-dir .cache/zizmor {handed}\n"


@mark.parametrize(
    "status",
    [
        param(11, id="informational"),
        param(12, id="low"),
        param(13, id="medium"),
        param(14, id="high")
    ]
)
def test_a_finding_fails_the_task(
    linted      : Linter,
    monkeypatch : MonkeyPatch,
    status      : int
):
    """
    Pins that the task exits with the status zizmor exits with on a finding
    at each severity, so the row fails on any finding no ignore suppresses.
    """
    monkeypatch.setenv("STATUS", str(status))

    assert linted().returncode == status


@mark.parametrize(
    "path",
    [param(path, id=path.as_posix()) for path in [*Tree().workflows, *Tree().manifests]]
)
def test_a_change_to_a_file_zizmor_reads_starts_the_ci_workflow(path: Path):
    """
    Pins that a pull request changing `path`, a workflow or a composite
    action, starts the `🌊 CI` workflow run the `🗝️ Workflows` row sits in,
    reading the path filter the way GitHub does, where the last pattern
    matching a path decides and a pattern opening on `!` leaves out what
    it matches.
    """
    patterns = Tree().triggers(
        Path(".github/workflows/ci.yml")
    )["pull_request"]["paths"]

    assert next(
        (
            not pattern.startswith("!")
            for pattern in reversed(patterns)
            if path.full_match(pattern.removeprefix("!"))
        ),
        False
    )


@mark.parametrize(
    "command, variable",
    [
        param("mise run gha:lint", "ZIZMOR_GITHUB_TOKEN", id="zizmor"),
        param("mise run lock:check", "GH_TOKEN", id="gh"),
        param("mise run lock:check", "MISE_GITHUB_TOKEN", id="mise")
    ]
)
def test_the_row_step_hands_each_tool_the_workflow_token(command: str, variable: str):
    """
    Pins that a row of the `🌊 CI` matrix runs `command`, and that the step
    running each row's command hands the workflow token to the tool reading
    `variable`. A token zizmor never receives turns its online audits off
    with nothing failing, `jdx/mise-action` keeps its own token inside its
    own step, so `mise lock` would otherwise read GitHub's API with none,
    and `gh` holds no login on the runner, so `lock:check` would fail on
    reading each advisory `AUDIT_IGNORE` lists.
    """
    check = Tree().jobs[Path(".github/workflows/ci.yml")]["check"]
    step  = next(
        step for step in check.steps
        if step.get("env", {}).get("COMMAND") == "${{ matrix.command }}"
    )

    assert command in {row["command"] for row in check.matrix}
    assert step["env"][variable] == "${{ github.token }}"
