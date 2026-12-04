"""
Pins `tidemark update`, covering how its flags reach the `Update` it runs
and the status its report exits with, the run itself standing in for one
that reaches no source.
"""

from common.cli import invoke
from pathlib    import Path
from pytest     import MonkeyPatch, mark, param

from tidemark.tooling.repo.updates import Report, Stop, Update


@mark.parametrize(
    ("argv", "report", "fields"),
    [
        param(
            ("--issue", "455"),
            Report(),
            (455, None, None, False, False),
            id = "defaults"
        ),
        param(
            (
                "--issue", "12", "--yes", "--refresh",
                "--closing", "a.md", "--opening", "b.md"
            ),
            Report(changed=("a.parquet",)),
            (12, Path("a.md"), Path("b.md"), True, True),
            id = "flags"
        ),
        param(
            ("--issue", "455", "--yes"),
            Report(
                stop = Stop(
                    command = "mise run data:pack",
                    problem = "failed",
                    step    = "fetch"
                )
            ),
            (455, None, None, False, True),
            id = "stopped"
        )
    ]
)
def test_the_flags_reach_the_update_and_its_report_sets_the_status(
    argv        : tuple[str, ...],
    fields      : tuple[int, Path | None, Path | None, bool, bool],
    monkeypatch : MonkeyPatch,
    report      : Report
):
    """
    Asserts that `--issue`, `--closing`, `--opening`, `--refresh`, and
    `--yes` reach the update the command runs, and that the command exits
    with the status of the report the update ends on.
    """
    ran = []
    monkeypatch.setattr(Update, "report", lambda self: ran.append(self) or report)

    assert (
        invoke("update", *argv).code,
        [
            (each.issue, each.closing, each.opening, each.refresh, each.yes)
            for each in ran
        ]
    ) == (report.outcome, [fields])


def test_an_update_naming_no_issue_runs_nothing(monkeypatch: MonkeyPatch):
    """
    Asserts that `tidemark update` without `--issue` exits nonzero before
    any update runs.
    """
    ran = []
    monkeypatch.setattr(Update, "report", lambda self: ran.append(self) or Report())

    assert (bool(invoke("update", "--yes").code), ran) == (True, [])
