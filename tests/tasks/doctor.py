"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, which machines the `sandbox` check holds
to `bubblewrap` and `socat`, and which releases of Claude Code the `claude`
check passes.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from collections.abc import Callable
from common.hooks    import Command, MISE, ROOT
from common.tasks    import Placer
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from shutil          import which


@fixture
def confined(monkeypatch: MonkeyPatch, placed: Placer) -> Callable[..., Path]:
    """
    Points the path at the folder `placed` writes its stand-ins into, and at
    nothing else, so a check finds only the programs a case puts there.

    Returns:
        A function writing a stand-in into that folder for each keyword,
        which runs the shell line the keyword gives, linking each real tool
        it names beside them, and returning the folder.
    """
    def confine(*tools: str, **stand_ins: str) -> Path:
        """
        Fills the folder with the scripts `stand_ins` names and links to
        `tools`, and points the path at it alone.
        """
        folder = placed("")
        for name, line in stand_ins.items():
            placed(f"{line}\n", name)
        for name in tools:
            (folder / name).symlink_to(which(name))
        monkeypatch.setenv("PATH", str(folder))

        return folder

    return confine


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
    code      : int,
    confined  : Callable[..., Path],
    installed : tuple[str, ...],
    system    : str
):
    """
    Pins that the `sandbox` check passes any machine other than Linux, and
    passes Linux only where both `bwrap` and `socat` are on the path, run
    with a path holding the shell, a `uname` naming `system`, and a stand-in
    for each program in `installed`.
    """
    machine = confined("sh", uname=f"echo {system}", **dict.fromkeys(installed, ""))
    assert Command.checks()["sandbox"].ran(machine).returncode == code


@mark.parametrize(
    ("version", "code"),
    [
        param(None, 0, id="no-claude-code-installed"),
        param("2.1.289", 1, id="a-release-before-the-floor"),
        param("2.1.290", 0, id="the-floor-itself"),
        param("2.1.1000", 0, id="a-patch-number-past-three-digits"),
        param("2.2.0", 0, id="a-later-minor-release")
    ]
)
def test_the_claude_check_holds_claude_code_to_the_sandbox_floor(
    code     : int,
    confined : Callable[..., Path],
    version  : str | None
):
    """
    Pins that the `claude` check passes a machine without Claude Code,
    and otherwise holds the release `claude --version` prints to 2.1.290
    or later, compared as a version rather than as text, run with a path
    holding the shell, `cut`, `sort`, and a stand-in `claude` printing
    `version` the way Claude Code prints its own.
    """
    stand_ins = {"claude": f"echo '{version} (Claude Code)'"} if version else {}
    machine   = confined("cut", "sh", "sort", **stand_ins)

    assert Command.checks()["claude"].ran(machine).returncode == code
