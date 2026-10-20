"""
Pins the `gh` commands the sweep task sends, covering each artifact of the
run it deletes, the line it prints for each, and the run it reads off its
command line, with every `gh` command answered by `pytest-subprocess`, so no
test reaches GitHub.
"""

import sys

from common.tasks      import Lister, TaskLoader
from pytest            import CaptureFixture, MonkeyPatch, fixture
from pytest_subprocess import FakeProcess
from types             import ModuleType


@fixture
def sweep(load_task: TaskLoader) -> ModuleType:
    """
    Loads the sweep task as a module.
    """
    return load_task(".mise/tasks/gha/sweep.py")


def test_sweeping_deletes_each_artifact_the_run_uploaded(
    capsys : CaptureFixture[str],
    fp     : FakeProcess,
    listed : Lister,
    sweep  : ModuleType
):
    """
    Asserts that each artifact on every page of the run's listing is deleted
    through `gh api` with the `DELETE` method, in the order GitHub lists
    them, with a line naming each and the bytes it held.
    """
    listed(
        "actions/runs/77/artifacts",
        {"artifacts": [{"id": 3, "name": "gauges", "size_in_bytes": 1024}]},
        {"artifacts": [{"id": 5, "name": "unsmoothed", "size_in_bytes": 7}]}
    )
    fp.register(
        ["gh", "api", fp.any(max=1, min=1), "--method", "DELETE"],
        occurrences = 2
    )

    sweep.Sweep(run="77").apply()

    assert [call[2] for call in list(fp.calls)[1:]] == [
        "repos/{owner}/{repo}/actions/artifacts/3",
        "repos/{owner}/{repo}/actions/artifacts/5"
    ]
    assert capsys.readouterr().out.splitlines() == [
        "deleted gauges, 1,024 bytes, from run 77",
        "deleted unsmoothed, 7 bytes, from run 77"
    ]


def test_sweeping_reads_the_run_from_the_command_line(
    monkeypatch : MonkeyPatch,
    sweep       : ModuleType
):
    """
    Asserts that the task reads the number of the run from its command line.
    """
    monkeypatch.setattr(sys, "argv", ["sweep.py", "77"])

    assert sweep.Sweep.read() == sweep.Sweep(run="77")
