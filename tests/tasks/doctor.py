"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, and which machines the `sandbox` check
holds to `bubblewrap` and `socat`.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, MISE, ROOT
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param
from shutil       import which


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


def test_the_venv_hint_clears_the_environment_before_syncing():
    """
    Pins that the `venv` check's hint runs `uv venv --clear` ahead of `uv
    sync`, since `uv sync` alone keeps a `.venv` whose interpreter still
    meets `requires-python`.
    """
    hint = MISE["doctor"]["checks"]["venv"]["hint"]
    assert hint.index("uv venv --clear") < hint.index("uv sync")


@mark.parametrize(
    ("system", "installed", "code"),
    [
        param("Darwin", (), 0, id="macos-with-neither"),
        param("Linux", ("bwrap", "socat"), 0, id="linux-with-both"),
        param("Linux", ("socat",), 1, id="linux-without-bubblewrap"),
        param("Linux", ("bwrap",), 1, id="linux-without-socat")
    ]
)
def test_the_sandbox_check_holds_linux_alone_to_bubblewrap_and_socat(
    code        : int,
    installed   : tuple[str, ...],
    monkeypatch : MonkeyPatch,
    system      : str,
    tmp_path    : Path
):
    """
    Pins that the `sandbox` check passes any machine other than Linux, and
    passes Linux only where both `bwrap` and `socat` are on the path, run
    with a path holding the shell, a `uname` naming `system`, and a stand-in
    for each program in `installed`.
    """
    for name in installed:
        (tmp_path / name).write_text("#!/bin/sh\n")
        (tmp_path / name).chmod(0o755)

    (tmp_path / "uname").write_text(f"#!/bin/sh\necho {system}\n")
    (tmp_path / "uname").chmod(0o755)
    (tmp_path / "sh").symlink_to(which("sh"))
    monkeypatch.setenv("PATH", str(tmp_path))

    assert Command.checks()["sandbox"].ran(tmp_path).returncode == code
