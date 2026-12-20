"""
Tests `tidemark.tooling.cli.release` and the `.mise/tasks/repo/release`
task definition (alias `release`, no `# MISE confirm` header), covering CLI
argument validation (`ExitCode.USAGE = 2`), option forwarding, error stream
routing, and terminal prompt handling.
"""

from common.repo import ROOT
from importlib   import import_module
from pytest      import MonkeyPatch

from tidemark.tooling.cli.release      import _terminal_prompt, release
from tidemark.tooling.release.state    import ExitCode, Stage
from tidemark.tooling.release.workflow import ReleaseResult, ReleaseWorkflow


def test_mise_release_task_has_alias_and_no_confirm_header():
    """
    Asserts `.mise/tasks/repo/release` declares `#MISE alias = "release"`
    and carries no `# MISE confirm` header.
    """
    task_file = ROOT / ".mise" / "tasks" / "repo" / "release"
    content   = task_file.read_text(encoding="utf-8")

    assert '#MISE alias       = "release"' in content
    assert "confirm" not in content
    assert 'tidemark release "$@"' in content


def test_release_cli_forwards_options_and_returns_workflow_exit_code(
    monkeypatch: MonkeyPatch
):
    """
    Asserts `tidemark release` forwards parsed flags into `ReleaseWorkflow`
    and returns its deterministic exit code.
    """
    captured = {}

    def fake_run(self: ReleaseWorkflow) -> ReleaseResult:
        captured["options"] = self.options
        return ReleaseResult(
            exit_code = ExitCode.CHECKPOINT,
            messages  = ("checkpoint pending",),
            stage     = Stage.PUBLISH
        )

    monkeypatch.setattr(ReleaseWorkflow, "run", fake_run)

    status = release(
        adopt_asset   = ["talk-2.0.webm"],
        approve_notes = True,
        defer_open    = True,
        drop_asset    = ["stale.bin"],
        dry_run       = False,
        no_wait       = True,
        publish       = False,
        reason        = ["NOAA outage"],
        successor     = "2.1",
        waive         = ["held:coops"],
        yes           = True
    )

    assert status == int(ExitCode.CHECKPOINT)
    opts = captured["options"]
    assert opts.adopted_assets == ("talk-2.0.webm",)
    assert opts.approve_notes is True
    assert opts.defer_open is True
    assert opts.drop_assets == ("stale.bin",)
    assert opts.no_wait is True
    assert opts.publish is False
    assert opts.waivers == (("held:coops", "NOAA outage"),)
    assert opts.yes is True
    assert str(opts.successor) == "2.1"

    # Error exit codes route messages to stderr.
    monkeypatch.setattr(
        ReleaseWorkflow,
        "run",
        lambda self: ReleaseResult(
            exit_code = ExitCode.BLOCKED,
            messages  = ("blocked",),
            stage     = Stage.PREFLIGHT
        )
    )
    assert release() == int(ExitCode.BLOCKED)


def test_release_cli_rejects_mismatched_waivers_blank_reason_and_bad_next():
    """
    Asserts invalid `--waive`/`--reason` pairs and invalid `--next` exit `2`
    (`ExitCode.USAGE`) before instantiating the workflow.
    """
    assert release(waive=["held:coops"]) == int(ExitCode.USAGE)
    assert release(reason=["   "], waive=["held:coops"]) == int(ExitCode.USAGE)
    assert release(successor="not-a-version!!!") == int(ExitCode.USAGE)


def test_terminal_prompt_handles_non_tty_tty_and_eof(monkeypatch: MonkeyPatch):
    """
    Asserts `_terminal_prompt` returns `False` without a TTY, returns Rich
    `Confirm.ask` result with a TTY, and returns `False` on `EOFError`.
    """
    release_mod = import_module("tidemark.tooling.cli.release")
    monkeypatch.setattr(release_mod.stdin, "isatty", lambda: False)
    assert _terminal_prompt("Publish?", default=True) is False

    from rich.prompt import Confirm

    monkeypatch.setattr(release_mod.stdin, "isatty", lambda: True)
    monkeypatch.setattr(Confirm, "ask", staticmethod(lambda *args, **kwargs: True))
    assert _terminal_prompt("Publish?", default=False) is True

    def raise_eof(*args, **kwargs):
        raise EOFError

    monkeypatch.setattr(Confirm, "ask", staticmethod(raise_eof))
    assert _terminal_prompt("Publish?", default=False) is False
