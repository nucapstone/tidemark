"""
Pins `docs/public/start`, the script the site serves at `/start`,
and the two files it downloads beside it, `docs/public/mise` and
`docs/public/bootstrap.toml`, covering a run under each shell, the step a
failing command stops it at, a download cut short, the arguments it hands
the setup, and the pins each file shares with the repository, with every
command the script runs answered by a stand-in or a system tool linked
beside them, so no test reaches the network or installs anything.
"""

from common.hooks import MISE, ROOT
from common.tasks import Placer
from itertools    import takewhile
from json         import loads as parsed
from os           import environ, killpg, mkfifo
from pathlib      import Path
from pydantic     import BaseModel
from pytest       import FixtureRequest, ParameterSet, fixture, mark, param
from re           import MULTILINE, findall
from shutil       import which
from signal       import SIGINT, SIGKILL
from subprocess   import DEVNULL, PIPE, Popen, TimeoutExpired, run
from tomllib      import loads
from typing       import Protocol

from tidemark.sources.services.schemas import Fetched

pytestmark = mark.reads(".mise", "docs/public/bootstrap.toml", "docs/public/start")

INSTALLED = f"{MISE['min_version']} macos-arm64 (2026-11-21)"
"""
The line the `mise` stand-in in `fixtures/stand-in.sh` prints for `--version`,
which `started` passes it as `STAND_IN_VERSION`.
"""
YEAR, MONTH, PATCH = map(int, MISE["min_version"].split("."))
"""
The parts of the pinned `mise` version, from which the cases build the older
and newer versions they hold it against.
"""
PUBLIC = ROOT / "docs/public"
"""
The folder the site serves at its root, holding the script and its downloads.
"""


class Started(BaseModel, extra="forbid", frozen=True):
    """
    A finished run of the script, by its status, what it printed, and each
    call its stand-ins recorded, in order.
    """

    calls      : list[str]
    returncode : int
    stderr     : str
    stdout     : str


class Starting(Protocol):
    """
    The type of the function the `started` fixture returns.
    """

    def __call__(
        self,
        *argv     : str,
        interrupt : bool = False,
        script    : Path = PUBLIC / "start",
        **posed   : str
    ) -> Started:
        """
        Runs `script` with `argv` under the variables `posed` names, sending
        its process group SIGINT once the setup starts where `interrupt`
        is set.
        """
        ...


def installed(shell: str) -> ParameterSet:
    """
    Names `shell` as a case under its program's name, skipped where the
    machine has no such shell.
    """
    name = shell.rpartition("/")[2]

    return param(
        shell,
        id    = name,
        marks = mark.skipif(not which(shell), reason=f"{name} is not installed")
    )


@fixture(params=[param("/bin/sh", id="sh"), installed("/bin/dash")])
def shell(request: FixtureRequest) -> str:
    """
    Names the shell each run reads the script with, the system `/bin/sh`,
    which is bash 3.2 on macOS and dash on Ubuntu, and dash itself.
    """
    return request.param


@fixture
def started(placed: Placer, shell: str, tmp_path: Path) -> Starting:
    """
    Puts the stand-in `fixtures/stand-in.sh` in place of `curl` and
    `mise`, which records each call in the file `CALLS` names and fails
    the call holding `FAILS` with the status `STATUS` names, 1 where it
    names none, its `curl` writing an installer that copies the stand-in
    `mise` to `MISE_INSTALL_PATH` where no file is there yet, saying so
    unless `MISE_QUIET` is 1, and runs what is there through `exec -a`,
    as the installer `mise generate install-script` writes does, and its
    setup printing `held` and waiting on the fifo `HOLD` names, where one
    is named.

    Returns:
        A function running a script under `shell` in a UTF-8 locale with no
        variable but a home directory whose path holds a space, those a case
        poses, and a path holding the stand-ins and the system tools the
        script and its installer run.
    """
    folder = placed(
        (Path(__file__).parent / "fixtures/stand-in.sh").read_text(encoding="utf-8"),
        "curl",
        "mise"
    )
    calls, home, tools = tmp_path / "calls", tmp_path / "home dir", tmp_path / "tools"
    hold               = tmp_path / "hold"
    home.mkdir()
    tools.mkdir()
    mkfifo(hold)

    for tool in ("awk", "bash", "cp", "mkdir", "mktemp", "mv", "rm", "sh"):
        (tools / tool).symlink_to(which(tool))

    def start(
        *argv     : str,
        interrupt : bool = False,
        script    : Path = PUBLIC / "start",
        **posed   : str
    ) -> Started:
        """
        Runs `script` with `argv` under the variables `posed` names, its
        standard input closed, as a pipe to `sh` leaves it once the script
        is read, in a session of its own, so SIGINT reaches the script and
        each command it runs, as Ctrl-C does.
        """
        calls.write_text("", encoding="utf-8")

        with Popen(
            [shell, str(script), *argv],
            encoding = "utf-8",
            env      = {
                "CALLS"            : str(calls),
                "HOME"             : str(home),
                "LC_ALL"           : "C.UTF-8",
                "PATH"             : f"{folder}:{tools}",
                "STAND_IN_VERSION" : INSTALLED
            } | ({"HOLD": str(hold)} if interrupt else {}) | posed,
            start_new_session = True,
            stderr            = PIPE,
            stdin             = DEVNULL,
            stdout            = PIPE
        ) as ran:
            printed = []
            if interrupt:
                printed = list(takewhile("held\n".__ne__, ran.stdout))
                killpg(ran.pid, SIGINT)
            try:
                stdout, stderr = ran.communicate(timeout=60)
            except TimeoutExpired:
                killpg(ran.pid, SIGKILL)
                raise

        return Started(
            calls      = calls.read_text(encoding="utf-8").splitlines(),
            returncode = ran.returncode,
            stderr     = stderr,
            stdout     = "".join(printed) + stdout
        )

    return start


def held(found: str | None, home: Path) -> str:
    """
    Writes a `mise` at `~/.local/bin/mise` under `home` that prints `found`
    as its version, or exits 1 printing nothing where `found` is `None`.

    Returns:
        The text written.
    """
    existing = home / ".local/bin/mise"
    text     = "#!/bin/sh\n" + (
        f"echo '{found} macos-arm64 (2026-11-01)'\n" if found else "exit 1\n"
    )
    existing.parent.mkdir(parents=True)
    existing.write_text(text, encoding="utf-8")
    existing.chmod(0o755)

    return text


def info(task: str) -> dict[str, object]:
    """
    Reads what `mise tasks info` reports for `task` in the checkout.
    """
    return parsed(
        run(
            ["mise", "tasks", "info", "--json", task],
            capture_output = True,
            check          = True,
            cwd            = ROOT,
            encoding       = "utf-8"
        ).stdout
    )


def test_the_bootstrap_config_clones_the_repository_at_no_ref():
    """
    Asserts that the bootstrap config clones the repository the package's
    metadata names into `~/tidemark` at no `ref`, so an existing clone stays
    on the branch it holds.
    """
    repos = loads((PUBLIC / "bootstrap.toml").read_text(encoding="utf-8"))["bootstrap"][
        "repos"
    ]

    assert repos == {"~/tidemark": {"url": f"{Fetched.addresses()['Repository']}.git"}}


def test_the_bootstrap_config_runs_the_pinned_gh():
    """
    Asserts that every `gh` the bootstrap config runs is the version
    `.mise/config.toml` pins.
    """
    config = (PUBLIC / "bootstrap.toml").read_text(encoding="utf-8")

    assert set(findall(r"gh@(\S+)", config)) == {MISE["tools"]["gh"]}


def test_the_installer_and_the_script_pin_the_minimum_mise():
    """
    Asserts that the version `docs/public/mise` installs where no
    `MISE_VERSION` is set and the one the script holds an existing `mise` to
    are both the `min_version` `.mise/config.toml` sets, while `lock:check`
    holds the rest of the installer to what `mise generate install-script`
    writes for that version.
    """
    installer = (PUBLIC / "mise").read_text(encoding="utf-8")
    script    = (PUBLIC / "start").read_text(encoding="utf-8")

    assert [
        *findall(r"MISE_VERSION:-([^}]+)}", installer),
        *findall(r"^ *pinned=(\S+)$", script, MULTILINE)
    ] == [MISE["min_version"]] * 2


@mark.parametrize(
    "failing, step",
    [
        param("tidemark.fyi/mise", "download", id="installer"),
        param("tidemark.fyi/bootstrap.toml", "download", id="config"),
        param("mise --version", "mise", id="mise"),
        param("bootstrap --only", "setup", id="setup")
    ]
)
def test_a_failing_step_exits_nonzero_naming_the_step(
    failing : str,
    started : Starting,
    step    : str
):
    """
    Asserts that a command failing under each shell stops the script, which
    exits nonzero on one line naming the step that failed, runs nothing
    after it, and removes its temporary folder.
    """
    ran = started(FAILS=failing)

    assert ran.returncode != 0
    assert not Path(ran.calls[0].rpartition(" -o ")[2]).parent.exists()
    assert ran.stderr.splitlines()[-1:] == [f"tidemark: {step} failed"]
    assert failing in ran.calls[-1]
    assert "Next" not in ran.stdout


def test_the_script_holds_only_ascii_inside_one_group():
    """
    Asserts that the script holds only ASCII bytes and that everything after
    its shebang sits inside one `{ ... }` group, so a shell reading it from
    a pipe runs nothing until the group closes.
    """
    script = (PUBLIC / "start").read_bytes()
    lines  = script.decode("ascii").splitlines()

    assert script.isascii()
    assert (lines[0], lines[1], lines[-1]) == ("#!/bin/sh", "{", "}")
    assert [line for line in lines[2:-1] if line[:1] not in {" ", ""}] == []


def test_the_setup_installs_before_it_replays_on_the_terminal():
    """
    Asserts that `setup` runs `setup:install` first and its own replay with
    the terminal connected, so the replay starts only once the tools and
    the site's dependencies are in place, and its prompt and its exit status
    reach the reader.
    """
    setup = info("setup")

    assert (setup["depends"], setup["raw"]) == (["setup:install"], True)


@mark.parametrize(
    "found, replaced",
    [
        param(f"{YEAR - 1}.{MONTH}.{PATCH}", True, id="older"),
        param(f"{YEAR}.{MONTH}.{PATCH - 1}", True, id="older-patch"),
        param(f"{YEAR}.{MONTH - 1}.{PATCH + 20}", True, id="older-minor"),
        param(None, True, id="broken"),
        param(MISE["min_version"], False, id="same"),
        param(f"{YEAR}.{MONTH}.{PATCH + 1}", False, id="newer")
    ]
)
def test_a_run_replaces_only_an_older_mise(
    found    : str | None,
    replaced : bool,
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that a run replaces a `mise` at `~/.local/bin/mise` older than
    the pinned version, comparing each part as a number, or printing no
    version, with the pinned one, and keeps one at that version or newer,
    since `min_version` is a floor, printing the version of the `mise` it
    leaves there either way.
    """
    text = held(found, tmp_path / "home dir")

    ran = started()

    assert ran.returncode == 0, ran.stderr
    assert (
        (tmp_path / "home dir/.local/bin/mise").read_text(encoding="utf-8") != text
    ) == replaced
    assert ran.stdout.splitlines()[0] == (
        INSTALLED if replaced
        else f"{found} macos-arm64 (2026-11-01)"
    )
    assert ran.stderr == ""


def test_a_download_cut_short_runs_nothing(started: Starting, tmp_path: Path):
    """
    Asserts that the first half of the script, as a download cut short
    leaves it, runs no command and exits nonzero, since its group never
    closes.
    """
    script = (PUBLIC / "start").read_text(encoding="utf-8")
    cut    = tmp_path / "start"
    cut.write_text(script[: len(script) // 2], encoding="utf-8")

    ran = started(script=cut)

    assert (ran.returncode != 0, ran.calls) == (True, [])


def test_a_failed_install_keeps_the_older_mise(started: Starting, tmp_path: Path):
    """
    Asserts that a run whose install of the pinned `mise` fails leaves an
    older `mise` at `~/.local/bin/mise` as it found it, since the pinned
    one installs into the temporary folder and moves over it only once
    installed.
    """
    text = held(f"{YEAR - 1}.{MONTH}.{PATCH}", tmp_path / "home dir")

    assert started(FAILS="mise --version").returncode != 0
    assert (tmp_path / "home dir/.local/bin/mise").read_text(encoding="utf-8") == text


def test_a_run_downloads_from_the_site_tidemark_site_names(started: Starting):
    """
    Asserts that `TIDEMARK_SITE` names the site the script downloads the
    installer and the bootstrap config from, as the `🪼 Clone` job sets it
    to the checkout's own `docs/public`.
    """
    ran = started(TIDEMARK_SITE="file:///checkout/docs/public")

    assert [call.rpartition(" -o ")[0] for call in ran.calls[:2]] == [
        "curl -fsSL file:///checkout/docs/public/mise",
        "curl -fsSL file:///checkout/docs/public/bootstrap.toml"
    ]


def test_a_run_hands_its_arguments_to_the_setup(started: Starting):
    """
    Asserts that the arguments the script is given reach the bootstrap task
    through `TIDEMARK_START`, since `mise bootstrap` passes none to its
    task.
    """
    assert started("--replay", "1.4.0").calls[-1] == "TIDEMARK_START=--replay 1.4.0"


def test_a_run_installs_mise_and_hands_the_rest_to_bootstrap(
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that a run downloads the installer and the bootstrap config into
    one temporary folder, installs `mise` at `~/.local/bin/mise` through
    `bash`, runs `mise bootstrap` from that folder on that config, and ends
    on the one line naming what to run next, printing no status line.
    """
    ran    = started()
    folder = ran.calls[0].rpartition(" -o ")[2].rpartition("/")[0]

    assert ran.returncode == 0, ran.stderr
    assert ran.calls == [
        f"curl -fsSL https://tidemark.fyi/mise -o {folder}/mise",
        f"curl -fsSL https://tidemark.fyi/bootstrap.toml -o {folder}/bootstrap.toml",
        "mise --version",
        (
            f"mise -q -C {folder} bootstrap --only "
            "dotfiles,mise-shell-activate,repos,task --update --skip-dirty --yes"
        ),
        f"MISE_GLOBAL_CONFIG_FILE={folder}/bootstrap.toml",
        "TIDEMARK_START="
    ]
    assert ran.stdout.splitlines() == [
        INSTALLED,
        (
            "Set up ~/tidemark and mise. Next, in a new terminal: cd ~/tidemark && "
            "mise test"
        )
    ]
    assert ran.stderr.splitlines() == [
        f"mise: installed successfully to {tmp_path}/home dir/.local/bin/mise"
    ]
    assert not Path(folder).exists()


@mark.parametrize("shell", [installed("bash"), installed("zsh")])
def test_the_bootstrap_config_finds_mise_in_a_new_shell(shell: str, tmp_path: Path):
    """
    Asserts that the dotfiles and shell activation the bootstrap config
    declares, applied into an empty home, let a new interactive `shell`
    started with no `~/.local/bin` on its path find the `mise` installed
    there, since the activation block calls `mise` by name.
    """
    home  = tmp_path / "home"
    local = home / ".local/bin"
    local.mkdir(parents=True)
    (local / "mise").write_text("#!/bin/sh\n", encoding="utf-8")
    (local / "mise").chmod(0o755)
    isolated = {
        f"MISE_{part}_DIR": str(tmp_path / part) for part in (
            "CACHE", "CONFIG", "DATA", "STATE"
        )
    }

    run(
        [
            "mise", "-C",
            str(tmp_path),
            "bootstrap", "--only", "dotfiles,mise-shell-activate", "--yes"
        ],
        capture_output = True,
        check          = True,
        env            = environ | isolated | {
            "HOME": str(home),
            "MISE_GLOBAL_CONFIG_FILE": str(PUBLIC / "bootstrap.toml")
        }
    )
    found = run(
        [which(shell), "-i", "-c", "command -v mise"],
        capture_output = True,
        encoding       = "utf-8",
        env   = isolated | {"HOME": str(home), "PATH": "/usr/bin:/bin", "TERM": "dumb"},
        stdin = DEVNULL
    ).stdout

    assert found.splitlines()[-1:] == [str(local / "mise")]


@mark.parametrize(
    "task",
    [
        "py:test", "site:build", "site:install",
        "site:replay", "site:replay:build", "site:replay:check",
        "site:replay:compare", "site:replay:seed"
    ]
)
def test_each_task_the_page_lists_next_prints_no_command_line(task: str):
    """
    Asserts that each task the page lists after the start sets `quiet`, so
    `mise` prints no command line ahead of the task's own output.
    """
    assert info(task)["quiet"]


def test_an_interrupted_setup_exits_without_naming_a_step(started: Starting):
    """
    Asserts that a setup exiting 130, as `mise` does once the reader presses
    Ctrl-C during a replay, stops the script under each shell with that
    status and prints neither a failed step nor the closing line, on a
    second run, which finds `mise` installed and prints no install line.
    """
    started()

    ran = started(FAILS="bootstrap --only", STATUS="130")

    assert (ran.returncode, ran.stderr) == (130, "")
    assert not Path(ran.calls[0].rpartition(" -o ")[2]).parent.exists()
    assert "Next" not in ran.stdout


def test_ctrl_c_during_the_setup_exits_130_removing_the_folder(started: Starting):
    """
    Asserts that SIGINT sent to the script's process group while the setup
    runs, as Ctrl-C sends it, stops the script under each shell with status
    130, printing nothing on stderr and removing its temporary folder, since
    dash ends on SIGINT without running an `EXIT` trap of its own, on a
    second run, which finds `mise` installed and prints no install line.
    """
    started()

    ran = started(interrupt=True)

    assert (ran.returncode, ran.stderr) == (130, "")
    assert not Path(ran.calls[0].rpartition(" -o ")[2]).parent.exists()
    assert "Next" not in ran.stdout
