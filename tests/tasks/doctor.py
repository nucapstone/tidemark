"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, and that each check the shipyard declares
passes a machine without Podman while the engine check fails one whose
Podman cannot answer.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, MISE, ROOT
from os           import getuid, pathsep
from pathlib      import Path
from pwd          import getpwuid
from pytest       import MonkeyPatch, TempPathFactory, fixture, mark, param
from shutil       import which

from tidemark.repo.shipyard import Shipyard


@fixture
def bare(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory) -> Path:
    """
    Points the path at a folder holding the commands the shipyard's checks
    run beside Podman, and nothing else, so no Podman the machine carries
    is found.

    Returns:
        The folder, into which a case may write a stand-in for Podman.
    """
    folder = tmp_path_factory.mktemp("bare")
    for command in ("git", "grep", "id", "sh"):
        (folder / command).symlink_to(which(command))
    monkeypatch.setenv("PATH", str(folder))
    return folder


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


@mark.usefixtures("bare")
@mark.parametrize(
    "check",
    [param(
        check,
        id = name
    ) for name, check in Command.checks().items() if name.startswith(
        f"{Shipyard.label}:"
    )]
)
def test_a_shipyard_check_passes_a_machine_without_podman(
    check    : Command,
    tmp_path : Path
):
    """
    Pins that each check the shipyard declares passes where no Podman is
    installed, as the `aviso` check passes a clone saving no login, since a
    machine serving no runner needs none of what they check.
    """
    assert check.ran(tmp_path).returncode == 0


def test_the_engine_check_fails_a_podman_that_cannot_answer(bare: Path, tmp_path: Path):
    """
    Pins that the engine check fails where Podman is installed but `podman
    info` exits nonzero, as it does where no engine answers for the user.
    """
    stand_in = bare / "podman"
    stand_in.write_text("#!/bin/sh\nexit 125\n", encoding="utf-8")
    stand_in.chmod(0o755)

    assert Command.checks()[f"{Shipyard.label}:engine"].ran(tmp_path).returncode != 0


@mark.parametrize(
    "name, asked",
    [
        param(
            "shipyard:cpuset",
            [
                "grep -qw cpuset /sys/fs/cgroup/user.slice/user-{uid}.slice/"
                "user@{uid}.service/cgroup.controllers"
            ],
            id = "cpuset"
        ),
        param(
            "shipyard:engine",
            [
                "podman info", "grep -q ^{user}: /etc/subuid",
                "grep -q ^{user}: /etc/subgid"
            ],
            id = "engine"
        ),
        param(
            "shipyard:wsl",
            [
                "grep -qi microsoft /proc/sys/kernel/osrelease",
                "git config --file /etc/wsl.conf --type bool interop.enabled",
                "git config --file /etc/wsl.conf --type bool automount.enabled"
            ],
            id = "wsl"
        )
    ]
)
def test_a_shipyard_check_reads_what_it_names_where_podman_is_installed(
    asked       : list[str],
    bare        : Path,
    monkeypatch : MonkeyPatch,
    name        : str,
    tmp_path    : Path
):
    """
    Pins that each check the shipyard declares, on a machine carrying Podman
    and reading as WSL 2, asks Podman, `grep`, and `git` for the files and
    keys its description names, and passes where each answers as a ready
    machine does.
    """
    stands = tmp_path / "stand-ins"
    stands.mkdir()
    for command, answer in {"git": "echo false", "grep": "", "podman": ""}.items():
        stand_in = stands / command
        stand_in.write_text(
            f'#!/bin/sh\necho "{command} $*" >> "${{0%/*}}/asked"\n{answer}\n',
            encoding = "utf-8"
        )
        stand_in.chmod(0o755)
    monkeypatch.setenv("PATH", f"{stands}{pathsep}{bare}")
    uid = getuid()

    assert Command.checks()[name].ran(tmp_path).returncode == 0
    assert (stands / "asked").read_text(encoding="utf-8").splitlines() == [
        line.format(uid=uid, user=getpwuid(uid).pw_name) for line in asked
    ]


def test_the_venv_hint_clears_the_environment_before_syncing():
    """
    Pins that the `venv` check's hint runs `uv venv --clear` ahead of `uv
    sync`, since `uv sync` alone keeps a `.venv` whose interpreter still
    meets `requires-python`.
    """
    hint = MISE["doctor"]["checks"]["venv"]["hint"]
    assert hint.index("uv venv --clear") < hint.index("uv sync")
