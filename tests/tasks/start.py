"""
Pins `docs/public/start`, the script the site serves at `/start`, covering a
second run that changes nothing, an account that cannot read the repository,
a missing prerequisite, a home path holding a space, a `~/tidemark` holding
something else or a clone over SSH, an option it does not take, the verdict
a replay ends on, a `mise` it installs, and the `gh` it runs beside the one
`.mise/config.toml` pins, with every command it runs answered by a stand-in
or a system tool linked beside them, so no test reaches GitHub or installs
anything.
"""

from common.hooks import MISE, ROOT
from common.tasks import Placer
from pathlib      import Path
from pytest       import fixture, mark, param
from re           import search
from shutil       import which
from subprocess   import CompletedProcess, DEVNULL, run
from tomllib      import loads
from typing       import Protocol


class Starting(Protocol):
    """
    The type of the function the `started` fixture returns.
    """

    def __call__(self, *argv: str, **posed: str) -> CompletedProcess[str]:
        """
        Runs the script with `argv` under the variables `posed` names.
        """
        ...


@fixture
def home(tmp_path: Path) -> Path:
    """
    Makes the home directory each run starts from, its path holding a space.
    """
    home = tmp_path / "home dir"
    home.mkdir()

    return home


@fixture
def started(home: Path, placed: Placer, tmp_path: Path) -> Starting:
    """
    Puts the stand-in `fixtures/stand-in.sh` in place of every command
    the script runs, which records each call in the file `CALLS` names
    and answers as the variables a case sets pose the machine, its `gh`
    writing the credential helper into `~/.helper` in place of the git
    configuration.

    Returns:
        A function running the script under `/bin/sh` with no terminal and
        no variable but the home directory, those a case poses, and a path
        holding the stand-ins and the system tools they and the script run,
        and emptying the record of calls before each run.
    """
    folder = placed(
        (Path(__file__).parent / "fixtures/stand-in.sh").read_text(encoding="utf-8"),
        "curl",
        "dpkg-query",
        "gh",
        "git",
        "mise",
        "uname",
        "xcode-select"
    )
    calls, tools = tmp_path / "calls", tmp_path / "tools"
    tools.mkdir()

    for tool in ("cat", "cp", "grep", "mkdir", "sh"):
        (tools / tool).symlink_to(which(tool))

    def start(*argv: str, **posed: str) -> CompletedProcess[str]:
        """
        Runs the script with `argv` under the variables `posed` names.
        """
        calls.write_text("", encoding="utf-8")

        return run(
            ["/bin/sh", str(ROOT / "docs/public/start"), *argv],
            capture_output = True,
            encoding       = "utf-8",
            env            = {
                "CALLS" : str(calls),
                "GH_AT" : str(home / "gh bin/gh"),
                "HOME"  : str(home),
                "PATH"  : f"{folder}:{tools}"
            } | posed,
            start_new_session = True,
            stdin             = DEVNULL
        )

    return start


def called(tmp_path: Path, opening: str | tuple[str, ...] = "") -> list[str]:
    """
    Reads each call the last run made opening on `opening`, or on any of
    them, as its command and its arguments.
    """
    return [
        call
        for call in (tmp_path / "calls").read_text(encoding="utf-8").splitlines()
        if call.startswith(opening)
    ]


def held(home: Path) -> dict[str, bytes]:
    """
    Reads every file under `home` by its path below it.
    """
    return {
        path.relative_to(home).as_posix(): path.read_bytes()
        for path in home.rglob("*") if path.is_file()
    }


@mark.parametrize(
    "name, declared",
    [
        param("gh_version", MISE["tools"]["gh"], id="gh"),
        param(
            "repo",
            loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"][
                "urls"
            ]["Repository"].removeprefix("https://github.com/"),
            id = "repository"
        )
    ]
)
def test_the_script_holds_what_the_repository_declares(declared: str, name: str):
    """
    Asserts that the `gh` the script runs before any clone is the
    version `.mise/config.toml` pins, and that it clones the repository
    `pyproject.toml` names.
    """
    script = (ROOT / "docs/public/start").read_text(encoding="utf-8")

    assert search(rf"(?m)^{name}=(\S+)$", script)[1] == declared


def test_a_login_without_a_terminal_names_the_terminal_it_needs(started: Starting):
    """
    Asserts that where `gh` holds no login and no terminal is attached, the
    script exits 1 saying the login needs one.
    """
    ran = started(STATUS="1")

    assert (ran.returncode, ran.stderr) == (
        1,
        "tidemark: logging in to GitHub needs a terminal, so run this command "
        "from one\n"
    )


def test_a_run_ends_on_the_next_commands_naming_the_newest_release(started: Starting):
    """
    Asserts that a run without `--replay` ends on the commands that test the
    clone and replay the newest published release.
    """
    assert started().stdout.splitlines()[-4:] == [
        "Next:", "  cd ~/tidemark", "  mise test", "  mise replay 1.3.0"
    ]


@mark.parametrize(
    "gh_at",
    [
        param("/opt/gh bin/gh", id="spaced path"),
        param("/opt/gh/bin/gh", id="plain path")
    ]
)
def test_a_second_run_changes_nothing(
    gh_at    : str,
    home     : Path,
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that a first run clones the repository into `~/tidemark`, trusts
    and installs its tools, and points git at the `gh` it runs, quoting the
    path only where it holds a character `gh` quotes, whereas a second run
    keeps both and writes nothing.
    """
    first = started(GH_AT=gh_at)

    assert first.returncode == 0, first.stderr
    assert {
        "gh auth setup-git --hostname github.com",
        f"git clone https://github.com/nucapstone/tidemark.git {home}/tidemark",
        f"mise -C {home}/tidemark install",
        f"mise trust {home}/tidemark"
    } <= set(called(tmp_path))

    before, second = held(home), started(GH_AT=gh_at)

    assert second.returncode == 0, second.stderr
    assert f"Keeping the clone at {home}/tidemark" in second.stdout
    assert called(tmp_path, ("gh auth setup", "git clone")) == []
    assert held(home) == before


@mark.parametrize(
    "posed, named",
    [
        param(
            {"LACKING": "build-essential"},
            "sudo apt install -y build-essential",
            id = "build-essential"
        ),
        param(
            {"LACKING": "xcode", "UNAME": "Darwin"},
            "the Xcode Command Line Tools, which xcode-select --install installs",
            id = "xcode"
        ),
        param({"UNLINK": "curl"}, "sudo apt install -y curl", id="curl"),
        param({"UNLINK": "git"}, "sudo apt install -y git", id="git"),
        param(
            {"UNAME": "FreeBSD"},
            "this script runs on macOS and on Linux, Ubuntu under WSL 2 included",
            id = "another system"
        )
    ]
)
def test_a_missing_prerequisite_is_named_before_anything_runs(
    named    : str,
    posed    : dict[str, str],
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that a missing prerequisite stops the script, exiting 1 and
    naming what is missing and how to install it, before it runs `mise`.
    """
    if "UNLINK" in posed:
        Path(which(posed.pop("UNLINK"))).unlink()

    ran = started(**posed)

    assert ran.returncode == 1
    assert named in ran.stderr
    assert called(tmp_path, "mise") == []


@mark.parametrize(
    "argv, posed, status, verdict, replayed",
    [
        param(
            ("--replay", "1.3.0"),
            {},
            0,
            "Replay of 1.3.0 passed",
            True,
            id = "passing"
        ),
        param(
            ("--replay=1.3.0",),
            {},
            0,
            "Replay of 1.3.0 passed",
            True,
            id = "equals form"
        ),
        param(
            ("--replay", "1.3.0"),
            {"REPLAYS": "1"},
            1,
            "Replay of 1.3.0 failed",
            True,
            id = "failing"
        ),
        param(
            ("--replay", "1.3.0"),
            {"TESTS": "1"},
            1,
            "tidemark: the tests failed, so the replay of 1.3.0 did not run",
            False,
            id = "tests failing"
        )
    ]
)
def test_a_replay_runs_after_the_tests_and_ends_on_its_verdict(
    argv     : tuple[str, ...],
    home     : Path,
    posed    : dict[str, str],
    replayed : bool,
    started  : Starting,
    status   : int,
    tmp_path : Path,
    verdict  : str
):
    """
    Asserts that `--replay` runs `mise test` and then `mise replay` on the
    tag without serving it, ending on a line stating whether the replay
    passed and exiting 1 where it or the tests failed.
    """
    ran = started(*argv, **posed)

    assert ran.returncode == status
    assert (ran.stdout + ran.stderr).splitlines()[-1] == verdict
    assert (
        f"mise -C {home}/tidemark replay --no-serve 1.3.0" in called(tmp_path)
    ) == replayed


def test_an_account_that_cannot_read_the_repository_stops_before_the_clone(
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that where the account cannot read the repository, the script
    exits 1 naming the account and how to log in to another, and clones
    nothing.
    """
    ran = started(READABLE="1")

    assert ran.returncode == 1
    assert "the GitHub account octocat cannot read nucapstone/tidemark" in ran.stderr
    assert "gh auth login --git-protocol https --web" in ran.stderr
    assert called(tmp_path, "git clone") == []


@mark.parametrize(
    "origin, stopped",
    [
        param(
            "https://github.com/someone/other.git",
            "holds another repository (https://github.com/someone/other.git)",
            id = "another repository"
        ),
        param(None, "exists but is not a clone of nucapstone/tidemark", id="no clone")
    ]
)
def test_a_home_holding_something_else_at_tidemark_stops_before_the_clone(
    home     : Path,
    origin   : str | None,
    started  : Starting,
    stopped  : str,
    tmp_path : Path
):
    """
    Asserts that where `~/tidemark` holds another repository or anything but
    a clone, the script exits 1 naming what it found and clones nothing.
    """
    (home / "tidemark").mkdir()

    if origin is not None:
        (home / "tidemark" / ".git").mkdir()
        (home / "tidemark" / ".git" / "origin").write_text(origin, encoding="utf-8")

    ran = started()

    assert ran.returncode == 1
    assert stopped in ran.stderr
    assert called(tmp_path, "git clone") == []


@mark.parametrize(
    "origin",
    [
        param("git@github.com:nucapstone/tidemark.git", id="suffixed"),
        param("git@github.com:nucapstone/tidemark", id="bare")
    ]
)
def test_a_clone_over_ssh_is_kept(
    home     : Path,
    origin   : str,
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that a `~/tidemark` cloned over SSH, its origin written in the
    scp form, is kept as the clone and not cloned again.
    """
    (home / "tidemark" / ".git").mkdir(parents=True)
    (home / "tidemark" / ".git" / "origin").write_text(origin, encoding="utf-8")

    ran = started()

    assert ran.returncode == 0, ran.stderr
    assert f"Keeping the clone at {home}/tidemark" in ran.stdout
    assert called(tmp_path, "git clone") == []


def test_an_unknown_option_prints_the_usage_and_exits_2(started: Starting):
    """
    Asserts that an option the script does not take prints its usage to
    standard error and exits 2 before it checks anything.
    """
    ran = started("--tag", "1.3.0")

    assert (ran.returncode, ran.stderr.splitlines()[0]) == (
        2, "usage: curl -fsSL https://tidemark.fyi/start | sh"
    )


@mark.parametrize(
    "posed, installer, ahead",
    [
        param(
            {"SHELL": "/bin/zsh"},
            "https://mise.run/zsh",
            ["Open a new terminal first, so the shell activates mise."],
            id = "zsh"
        ),
        param(
            {"SHELL": "/bin/dash"},
            "https://mise.run",
            [
                "Add {home}/.local/bin to PATH in your shell's startup file first,",
                "so a new terminal finds mise."
            ],
            id = "another shell"
        )
    ]
)
def test_a_machine_without_mise_installs_it_for_its_shell(
    ahead     : list[str],
    home      : Path,
    installer : str,
    posed     : dict[str, str],
    started   : Starting,
    tmp_path  : Path
):
    """
    Asserts that where no `mise` is on the path or at `~/.local/bin/mise`,
    the script installs it through the installer for the shell `SHELL`
    names, or the plain one for a shell with none, and says what a new
    terminal needs before the next commands, whereas a second run before
    that terminal opens installs nothing and puts the `mise` it installed on
    the path the tests run under.
    """
    Path(which("mise")).unlink()

    ran = started(**posed)

    assert ran.returncode == 0, ran.stderr
    assert called(tmp_path, "curl") == [f"curl -fsSL {installer}"]
    assert (home / ".local/bin/mise").is_file()
    assert ran.stdout.splitlines()[-5 - len(ahead):-4] == [
        *(line.format(home=home) for line in ahead),
        ""
    ]

    again = started("--replay", "1.3.0", **posed)

    assert again.returncode == 0, again.stderr
    assert called(tmp_path, "curl") == []
    assert f"mise -C {home}/tidemark test" in called(tmp_path)
