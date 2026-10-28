"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, and that each check the shipyard declares
passes a machine without Podman while the engine check fails one whose
Podman cannot answer, the cpuset check one whose user's systemd delegates
the `cpuset` or the `memory` controller alone, and the inhibitor check one
lacking `systemd-inhibit`.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, MISE, ROOT
from common.tasks import Placer
from os           import getuid
from pathlib      import Path
from pwd          import getpwuid
from pytest       import MonkeyPatch, TempPathFactory, fixture, mark, param
from shutil       import which

from tidemark.repo.shipyard import Shipyard


@fixture
def bare(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory):
    """
    Points the path at a folder holding the commands the shipyard's checks
    run beside Podman, and nothing else, so a check finds no Podman the
    machine carries, only a stand-in `placed` writes ahead of the folder.
    """
    folder = tmp_path_factory.mktemp("bare")
    for command in ("git", "grep", "id", "sh"):
        (folder / command).symlink_to(which(command))
    monkeypatch.setenv("PATH", str(folder))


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


@mark.usefixtures("bare")
@mark.parametrize(
    "delegated, passes",
    [
        param("cpuset memory", True, id="both controllers"),
        param("cpuset", False, id="no memory controller"),
        param("memory", False, id="no cpuset controller")
    ]
)
def test_the_cpuset_check_fails_a_user_lacking_either_controller(
    delegated : str,
    passes    : bool,
    placed    : Placer,
    tmp_path  : Path
):
    """
    Pins that the cpuset check passes a machine carrying Podman whose user's
    systemd delegates both the `cpuset` and the `memory` controllers, and
    fails one delegating either alone, where the pod's limit on the other
    would go unapplied.
    """
    placed("", "podman")
    placed(f'case " {delegated} " in *" $2 "*) exit 0 ;; esac\nexit 1\n', "grep")

    assert (
        Command.checks()[f"{Shipyard.label}:cpuset"].ran(tmp_path).returncode == 0
    ) is passes


@mark.usefixtures("bare")
def test_the_engine_check_fails_a_podman_that_cannot_answer(
    placed   : Placer,
    tmp_path : Path
):
    """
    Pins that the engine check fails where Podman is installed but `podman
    info` exits nonzero, as it does where no engine answers for the user.
    """
    placed("exit 125\n", "podman")

    assert Command.checks()[f"{Shipyard.label}:engine"].ran(tmp_path).returncode != 0


@mark.usefixtures("bare")
@mark.parametrize(
    "installed, passes",
    [
        param(("podman", "systemd-inhibit"), True, id="systemd-inhibit present"),
        param(("podman",), False, id="systemd-inhibit missing")
    ]
)
def test_the_inhibit_check_fails_a_machine_with_podman_and_no_systemd_inhibit(
    installed : tuple[str, ...],
    passes    : bool,
    placed    : Placer,
    tmp_path  : Path
):
    """
    Pins that the inhibitor check, on Linux and WSL 2 alike, passes a
    machine carrying Podman beside `systemd-inhibit` and fails one carrying
    Podman alone, which `shipyard:serve` could not hold awake.
    """
    placed("", *installed)

    assert (
        Command.checks()[f"{Shipyard.label}:inhibit"].ran(tmp_path).returncode == 0
    ) is passes


@mark.usefixtures("bare")
@mark.parametrize(
    "name, asked",
    [
        param(
            "shipyard:cpuset",
            [
                f"grep -qw {controller} /sys/fs/cgroup/user.slice/user-{{uid}}.slice/"
                "user@{uid}.service/cgroup.controllers"
                for controller in ("cpuset", "memory")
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
    asked    : list[str],
    name     : str,
    placed   : Placer,
    tmp_path : Path
):
    """
    Pins that each check the shipyard declares, on a machine carrying Podman
    and reading as WSL 2, asks Podman, `grep`, and `git` for the files and
    keys its description names, and passes where each answers as a ready
    machine does.
    """
    for command, answer in {"git": "echo false", "grep": "", "podman": ""}.items():
        stands = placed(
            f'echo "{command} $*" >> "${{0%/*}}/asked"\n{answer}\n',
            command
        )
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
