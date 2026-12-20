"""
Checks the site lint task through a stand-in for each command it runs.
"""

from common.repo import ROOT
from pathlib     import Path
from pytest      import MonkeyPatch, mark, param
from subprocess  import run

pytestmark = mark.reads(".mise/tasks/site/lint")


@mark.parametrize("failure", [param("", id="clean"), "oxlint", "stylelint"])
def test_each_linter_runs_once_and_a_failure_stops_the_task(
    failure     : str,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Checks that Oxlint reads the full configuration on every invocation,
    with no second pass or record of previously clean files.
    """
    folder = tmp_path / "docs/node_modules/.bin"
    folder.mkdir(parents=True)
    monkeypatch.setenv("FAIL", failure)
    for tool in ("oxlint", "stylelint"):
        executable = folder / tool
        executable.write_text(
            '#!/bin/sh\necho "${0##*/} $*" >> calls\n[ "$FAIL" != "${0##*/}" ]\n'
        )
        executable.chmod(0o755)

    for _ in range(2):
        result = run([ROOT / ".mise/tasks/site/lint"], cwd=tmp_path)
        assert result.returncode == bool(failure)
    calls = (tmp_path / "calls").read_text().splitlines()
    assert [call.split()[0] for call in calls] == (
        ["oxlint"] if failure == "oxlint" else ["oxlint", "stylelint"]
    ) * 2
    assert "--config docs/.vitepress/config/.oxlintrc.json" in calls[0]
    assert "--type-aware" in calls[0]
    assert not (tmp_path / ".cache/site-lint").exists()
