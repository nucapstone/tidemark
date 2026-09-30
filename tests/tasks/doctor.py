"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, and what the `scripts` check reports on a
`.mise/bin/` holding a command no shell runs as a script.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, ROOT
from pathlib      import Path
from pytest       import mark, param


@mark.parametrize(
    "check",
    [param(
        check,
        id = name
    ) for name, check in Command.checks().items() if "uv run" in check.run]
)
def test_a_check_running_uv_fails_a_clone_without_a_venv(
    check    : Command,
    tmp_path : Path
):
    """
    Pins that the check fails a clone carrying the manifest but no `.venv`,
    and leaves no `.venv` behind, since `uv run` creates a missing project
    environment even under `--no-sync` and a doctor check only inspects
    the machine.
    """
    (ROOT / "pyproject.toml").copy_into(tmp_path)

    assert (check.ran(tmp_path).returncode, (tmp_path / ".venv").exists()) == (1, False)


def test_the_scripts_check_passes_the_checkout_and_its_links():
    """
    Pins that the `scripts` check passes the checkout's own `.mise/bin/`,
    where each name other than `tidemark` is a link to that script.
    """
    assert Command.checks()["scripts"].ran(ROOT).returncode == 0


@mark.parametrize(
    "mode, text",
    [
        param(0o755, "tidemark", id="link-written-as-a-file"),
        param(0o644, "#!/bin/sh\n", id="script-not-executable")
    ]
)
def test_the_scripts_check_fails_a_command_no_shell_runs_as_a_script(
    mode     : int,
    text     : str,
    tmp_path : Path
):
    """
    Pins that the `scripts` check fails a `.mise/bin/` beside whose script
    sits a file holding only the name of the script it links to, which is
    how a clone with `core.symlinks` off writes a link, or a script that has
    lost its executable bit.
    """
    folder = tmp_path / ".mise/bin"
    folder.mkdir(parents=True)
    (ROOT / ".mise/bin/tidemark").copy_into(folder, preserve_metadata=True)
    (folder / "prose").write_text(text, encoding="utf-8")
    (folder / "prose").chmod(mode)

    assert Command.checks()["scripts"].ran(tmp_path).returncode == 1
