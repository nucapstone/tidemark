"""
Pins the `gh` commands the placing task runs and the lines it prints,
running it through `mise run --yes`, which answers its confirm prompt,
behind a stand-in for `gh` that records each call it receives and answers
the read of the open milestone and of the open items without one, so no
case reaches GitHub. The calls are compared against a plain snapshot under
`fixtures/place/`, so a change to what the task sends GitHub reads as
a diff.
"""

from common.hooks     import ROOT
from common.tasks     import Placer
from pathlib          import Path
from pytest           import MonkeyPatch, mark, param
from subprocess       import run
from syrupy.assertion import SnapshotAssertion

pytestmark = mark.reads(".mise")


@mark.parametrize(
    "words, milestones, items, status",
    [
        param([], 'echo "5 0.5"', "99 64", 0, id="placed"),
        param(["--dry-run"], 'echo "5 0.5"', "99 64", 0, id="dry-run"),
        param([], 'echo "5 0.5"', "", 0, id="none-to-place"),
        param(
            [],
            'echo "not one open milestone" >&2; exit 1',
            "99 64",
            1,
            id = "not-one-open"
        )
    ]
)
def test_the_task_places_each_item_without_a_milestone_in_the_open_one(
    items       : str,
    milestones  : str,
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    snapshot    : SnapshotAssertion,
    status      : int,
    tmp_path    : Path,
    words       : list[str]
):
    """
    Asserts that the task reads the one open milestone and every open issue
    and pull request without a milestone, then prints and sends a write
    placing each in the open milestone by number, which a dry run prints
    without sending, a run with nothing to place says so, and a read naming
    no single open milestone stops before any write.
    """
    calls = tmp_path / "calls"
    monkeypatch.setenv("CALLS", str(calls))
    placed(
        'echo "gh $*" >> "$CALLS"\n'
        'case "$*" in\n'
        f"  *milestones) {milestones} ;;\n"
        f"  *state=open) printf '%s\\n' {items} ;;\n"
        "esac\n",
        "gh"
    )

    ran = run(
        ["mise", "run", "--skip-deps", "--skip-tools", "--yes", "gha:place", *words],
        capture_output = True,
        cwd            = ROOT,
        text           = True
    )

    assert (ran.returncode, ran.stdout + calls.read_text(encoding="utf-8")) == (
        status, snapshot
    )
