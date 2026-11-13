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
            (),
            Report(),
            (Path(".cache/roll/shipped.md"), Path(".cache/roll/next.md"), False, False),
            id = "defaults"
        ),
        param(
            ("--yes", "--refresh", "--closing", "a.md", "--opening", "b.md"),
            Report(changed=("a.parquet",)),
            (Path("a.md"), Path("b.md"), True, True),
            id = "flags"
        ),
        param(
            ("--yes",),
            Report(
                stop = Stop(
                    command = "mise run data:pack",
                    problem = "failed",
                    step    = "fetch"
                )
            ),
            (Path(".cache/roll/shipped.md"), Path(".cache/roll/next.md"), False, True),
            id = "stopped"
        )
    ]
)
def test_the_flags_reach_the_update_and_its_report_sets_the_status(
    argv        : tuple[str, ...],
    fields      : tuple[Path, Path, bool, bool],
    monkeypatch : MonkeyPatch,
    report      : Report
):
    """
    Asserts that `--closing`, `--opening`, `--refresh`, and `--yes` reach
    the update the command runs, and that the command exits with the status
    of the report the update ends on.
    """
    ran = []
    monkeypatch.setattr(Update, "report", lambda self: ran.append(self) or report)

    assert (
        invoke("update", *argv).code,
        [(each.closing, each.opening, each.refresh, each.yes) for each in ran]
    ) == (report.outcome, [fields])
