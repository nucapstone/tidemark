"""
Pins that the `gha:save` task hands `gh` every argument after the file it
names first, writes what `gh` prints into that file, replacing what the file
held, and exits with the status `gh` returns.

Each case runs the task behind a stand-in for `gh`, which prints the
arguments it receives and exits with the status the case sets, so no case
reaches GitHub.
"""

from common.hooks import ROOT
from common.tasks import Placer
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param
from subprocess   import run


@mark.parametrize(
    "status",
    [param(0, id="a-read-gh-answers"), param(1, id="a-read-gh-refuses")]
)
def test_the_task_saves_what_gh_prints_to_the_file_named_first(
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    status      : int,
    tmp_path    : Path
):
    """
    Pins that the file named first holds what `gh` printed for the words
    after it in place of an earlier read, and that the task's exit status is
    the one `gh` returned.
    """
    placed('echo "$*"\nexit "$STATUS"\n', "gh")
    monkeypatch.setenv("STATUS", str(status))
    saved = tmp_path / "body.md"
    saved.write_text(
        "an earlier read, longer than the one replacing it\n",
        encoding = "utf-8"
    )

    completed = run(
        [ROOT / ".mise/tasks/gha/save", saved, "issue", "view", "12", "--jq", ".body"],
        capture_output = True,
        text           = True
    )

    assert (completed.returncode, saved.read_text()) == (
        status, "issue view 12 --jq .body\n"
    )
