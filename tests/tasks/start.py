"""
Pins `docs/public/start`, the script the site serves at `/start`, covering a
second run that changes nothing, an account that cannot read the repository,
a missing prerequisite, a home path holding a space, a `~/tidemark` holding
something else or a clone over SSH, an option it does not take, the verdict
a replay ends on, a `mise` it installs, the `gh` it runs beside the one
`.mise/config.toml` pins, and the ledger, strip, and closing block it prints
in plain text off a terminal and in color on one, with every command it
runs answered by a stand-in or a system tool linked beside them, so no test
reaches GitHub or installs anything.
"""

from common.hooks import MISE, ROOT
from common.tasks import Placer
from fcntl        import ioctl
from os           import close, openpty, read
from pathlib      import Path
from pydantic     import BaseModel
from pytest       import FixtureRequest, fixture, mark, param
from re           import search, sub
from shutil       import which
from struct       import pack
from subprocess   import DEVNULL, Popen, run
from termios      import ECHO, ICANON, TIOCSCTTY, TIOCSWINSZ, tcgetattr
from tomllib      import loads
from typing       import Protocol

pytestmark = mark.reads("docs/public/start")

INDENT = " " * 14
"""
The indent that each ledger, Ready, and Next row after a block's first opens on.
"""


class Started(BaseModel, extra="forbid", frozen=True):
    """
    A finished run of the script, holding the local modes of the terminal it
    ran on as the run left them, or zero where it ran on none.
    """

    returncode : int
    stderr     : str
    stdout     : str
    modes      : int = 0


class Starting(Protocol):
    """
    The type of the function the `started` fixture returns.
    """

    def __call__(
        self,
        *argv    : str,
        cols     : int  = 0,
        terminal : bool = False,
        **posed  : str
    ) -> Started:
        """
        Runs the script with `argv` under the variables `posed` names, its
        output going to a terminal where `terminal` is set, `cols` columns
        wide where that is set.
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


@fixture(
    params = [
        param("/bin/sh", id="sh"),
        param(
            "/bin/dash",
            id    = "dash",
            marks = mark.skipif(not which("/bin/dash"), reason="dash is not installed")
        )
    ]
)
def shell(request: FixtureRequest) -> str:
    """
    Names the shell each run reads the script with, the system `/bin/sh` and
    dash, which is `/bin/sh` on Ubuntu.
    """
    return request.param


@fixture
def started(
    home     : Path,
    placed   : Placer,
    shell    : str,
    tmp_path : Path
) -> Starting:
    """
    Puts the stand-in `fixtures/stand-in.sh` in place of every command
    the script runs, which records each call in the file `CALLS` names
    and answers as the variables a case sets pose the machine, its `gh`
    writing the credential helper into `~/.helper` in place of the git
    configuration.

    Returns:
        A function running the script under `shell` with no terminal and
        no variable but the home directory, those a case poses, and a path
        holding the stand-ins and the system tools they and the script run,
        and emptying the record of calls before each run.
    """
    folder = placed(
        (Path(__file__).parent / "fixtures/stand-in.sh").read_text(encoding="utf-8"),
        "curl",
        "date",
        "dd",
        "dpkg-query",
        "gh",
        "git",
        "mise",
        "uname",
        "xcode-select"
    )
    calls, tools = tmp_path / "calls", tmp_path / "tools"
    tools.mkdir()

    for tool in ("cat", "cp", "grep", "mkdir", "mktemp", "rm", "sh", "sleep", "tee"):
        (tools / tool).symlink_to(which(tool))

    def start(
        *argv    : str,
        cols     : int  = 0,
        terminal : bool = False,
        **posed  : str
    ) -> Started:
        """
        Runs the script with `argv` under the variables `posed` names, its
        output going to a terminal where `terminal` is set, that terminal
        being the one `/dev/tty` opens, `cols` columns wide where that is
        set.
        """
        calls.write_text("", encoding="utf-8")
        command = [shell, str(ROOT / "docs/public/start"), *argv]
        env     = {
            "CALLS" : str(calls),
            "GH_AT" : str(home / "gh bin/gh"),
            "HOME"  : str(home),
            "PATH"  : f"{folder}:{tools}"
        } | posed

        if not terminal:
            ran = run(
                command,
                capture_output    = True,
                encoding          = "utf-8",
                env               = env,
                start_new_session = True,
                stdin             = DEVNULL
            )

            return Started(
                returncode = ran.returncode,
                stderr     = ran.stderr,
                stdout     = ran.stdout
            )

        lead, follower = openpty()
        ioctl(follower, TIOCSWINSZ, pack("HHHH", 24, cols, 0, 0))

        with Popen(
            command,
            env               = env,
            preexec_fn        = lambda: ioctl(1, TIOCSCTTY, 0),
            start_new_session = True,
            stderr            = follower,
            stdin             = DEVNULL,
            stdout            = follower
        ) as ran:
            close(follower)
            printed = b""

            try:
                while chunk := read(lead, 65536):
                    printed += chunk
            except OSError:
                pass

        finished = Started(
            modes      = tcgetattr(lead)[3],
            returncode = ran.returncode,
            stderr     = "",
            stdout     = printed.decode("utf-8")
        )
        close(lead)

        return finished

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


def flowed(printed: str) -> str:
    """
    Reads `printed` as one line, each run of whitespace a single space, so a
    row the script wraps at its width reads as the sentence it holds.
    """
    return " ".join(printed.split())


def held(home: Path) -> dict[str, bytes]:
    """
    Reads every file under `home` by its path below it.
    """
    return {
        path.relative_to(home).as_posix(): path.read_bytes()
        for path in home.rglob("*") if path.is_file()
    }


def ledger(detail: str, name: str, word: str, took: str = "") -> str:
    """
    Writes the plain-text ledger row for a step that finished as `word`, its
    `took` against the 80th column, or the row up to its detail where `took`
    is empty.
    """
    row = f"  {word:<10}  {name}  {detail}"

    return row.ljust(80 - len(took)) + took if took else row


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


def test_the_session_runs_the_pinned_gh():
    """
    Asserts that the session the site's terminals play runs the `gh`
    `.mise/config.toml` pins, as the setup script does.
    """
    session = (
        ROOT / "docs/.vitepress/lib/shared/reproduce/script.ts"
    ).read_text(encoding="utf-8")

    assert f"mise x gh@{MISE['tools']['gh']} -- gh" in session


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
    assert ledger("the clone at ~/tidemark", "Clone nucapstone/tidemark", "KEPT") in (
        ran.stdout
    )
    assert called(tmp_path, "git clone") == []


def test_a_command_failing_on_a_terminal_shows_its_output(started: Starting):
    """
    Asserts that on a color terminal, where a command fails, the output the
    script held back while it ran reaches the terminal.
    """
    ran = started(
        "--replay", "1.3.0", TERM="xterm-256color", TESTS="1", terminal=True
    )

    assert ran.returncode == 1
    assert "FAILED tests/sources/gauges.py" in ran.stdout


def test_a_failed_replay_on_a_narrow_terminal_names_its_step_in_red(
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that on a color terminal too narrow to label each segment, a
    failed replay ends the strip on a cross naming the replay in red.
    """
    (tmp_path / "tools" / "stty").symlink_to(which("stty"))

    ran = started(
        "--replay",
        "1.3.0",
        REPLAYS  = "1",
        TERM     = "xterm-256color",
        cols     = 40,
        terminal = True
    )

    assert "\x1b[1m\x1b[38;2;255;143;133m✗ 7 of 7  Replay" in ran.stdout


@mark.parametrize(
    "posed, red, ink",
    [
        param({}, "255;143;133", "26;26;26", id="dark"),
        param({"COLORFGBG": "0;15"}, "180;35;24", "248;248;246", id="light")
    ]
)
def test_a_failed_replay_on_a_terminal_draws_its_step_in_red(
    ink     : str,
    posed   : dict[str, str],
    red     : str,
    started : Starting
):
    """
    Asserts that on a color terminal a failed replay sets FAILED on a red
    badge in the ink of the ground, and draws its segment of the strip, its
    `7 Replay` label, and the time it took in that red, in the palette of
    the terminal's ground.
    """
    ran = started(
        "--replay",
        "1.3.0",
        REPLAYS  = "1",
        TERM     = "xterm-256color",
        terminal = True,
        **posed
    )

    assert f"\x1b[1;38;2;{ink};48;2;{red}m FAILED" in ran.stdout
    assert f"\x1b[38;2;{red}m▄▄" in ran.stdout
    assert f"\x1b[38;2;{red}m7 Replay" in ran.stdout
    assert search(rf"\x1b\[38;2;{red}m\d+s\x1b\[0m\r\n", ran.stdout)


def test_a_failed_replay_on_a_terminal_skips_the_closing_sweep(started: Starting):
    """
    Asserts that on a color terminal a failed replay ends on the strip as
    it stands, with no crest swept across the first cell as a passing run
    draws.
    """
    ran = started(
        "--replay",
        "1.3.0",
        REPLAYS  = "1",
        TERM     = "xterm-256color",
        terminal = True
    )

    assert ran.returncode == 1
    assert "\x1b[38;2;206;213;249m▄" not in ran.stdout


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
    assert ledger("the clone at ~/tidemark", "Clone nucapstone/tidemark", "KEPT") in (
        second.stdout
    )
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
    if tool := posed.get("UNLINK"):
        Path(which(tool)).unlink()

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


def test_a_login_on_a_terminal_names_what_to_do_and_hides_the_cursor_again(
    started: Starting
):
    """
    Asserts that on a color terminal, where `gh` holds no login, the script
    prints the NEXT row naming the code to copy before the login runs, and
    hides the cursor again once the login has shown it.
    """
    ran = started(STATUS="1", TERM="xterm-256color", terminal=True)

    assert ran.returncode == 0, ran.stdout
    assert "\x1b[?25l" in ran.stdout.partition(
        "copy the code gh prints, then press Enter"
    )[2]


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


@mark.parametrize("terminal", [param(False, id="plain"), param(True, id="terminal")])
@mark.parametrize(
    "failing, holder, verdict, rows",
    [
        param(
            "",
            "node (PID 4821)",
            "Replay of 1.3.0 passed every check, but a port it serves on is taken",
            [
                "Port 4173 is taken by node (PID 4821), so stop it and run the",
                "replay again",
                "Port 4174 is taken by node (PID 4821), so stop it and run the",
                "replay again"
            ],
            id = "checks passed"
        ),
        param(
            "compare",
            "vite",
            "Replay of 1.3.0 failed",
            [
                "Port 4173 is taken by vite, so stop it and run the replay again",
                "Port 4174 is taken by vite, so stop it and run the replay again"
            ],
            id = "check failed"
        )
    ]
)
def test_a_port_the_replay_finds_taken_stands_in_place_of_ready(
    failing  : str,
    holder   : str,
    rows     : list[str],
    started  : Starting,
    terminal : bool,
    verdict  : str
):
    """
    Asserts that where the replay prints that another process holds a port
    it serves on, the script prints each such line beside a FAILED chip in
    place of the Ready block, each row after the first opening under the
    chip, ends on a verdict naming whether every check passed, and exits 1,
    a terminal holding back the replay's own output only where every check
    passed, read with every escape code dropped.
    """
    ran = started(
        "--replay",
        "1.3.0",
        FAILING  = failing,
        HOLDER   = holder,
        REPLAYS  = "1",
        TERM     = "xterm-256color",
        terminal = terminal
    )
    lines = sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", ran.stdout + ran.stderr).splitlines()
    shown = not terminal or bool(failing)

    assert ran.returncode == 1
    assert lines[-1] == verdict
    assert (
        "Replay of 1.3.0 failed: compare"       in lines
        or "Replay of 1.3.0 passed every check" in lines
    ) == shown
    assert [line for line in lines if line.startswith("Port 4173")] == (
        [f"Port 4173 is taken by {holder}, so stop it and run the replay again"]
        if shown else []
    )
    assert lines[lines.index(f"  FAILED      {rows[0]}") :][: len(rows) + 1] == [
        f"  FAILED      {rows[0]}",
        *(f"{INDENT}{row}" for row in rows[1:]),
        "  NEXT        Serve the release's site beside its rebuild with:"
    ]
    assert "READY" not in ran.stdout
    assert (
        "\x1b[1;38;2;26;26;26;48;2;255;143;133m FAILED    \x1b[0m  Port 4173"
        in ran.stdout
    ) == terminal


def test_a_run_ends_on_the_next_commands_naming_the_newest_release(started: Starting):
    """
    Asserts that a run without `--replay` ends on the commands that test the
    clone and replay the newest published release.
    """
    assert started().stdout.splitlines()[-3:] == [
        "  NEXT        cd ~/tidemark",
        f"{INDENT}mise test",
        f"{INDENT}mise replay 1.3.0"
    ]


def test_a_run_off_a_terminal_prints_its_ledger_strip_and_close_as_plain_text(
    started: Starting
):
    """
    Asserts that a replay run whose output reaches no terminal prints the
    header, a ledger row per finished step with its time against the 80th
    column, the strip once with every step's label, and the Ready block,
    holding no escape code even where `TERM` names a color terminal.
    """
    ran = started(
        "--replay", "1.3.0", TERM="xterm-256color", TICK="13", UNAME="Darwin"
    )
    rows = [row for row in ran.stdout.splitlines() if not row.startswith("+")]

    assert ran.returncode == 0, ran.stderr
    assert "\x1b" not in ran.stdout + ran.stderr
    assert rows[:4] == [
        "",
        " tidemark ─ set up this Mac, then replay 1.3.0 " + "─" * 33,
        "",
        ledger(
            detail = "Command Line Tools",
            name   = "Check the Mac",
            took   = "26s",
            word   = "FOUND"
        )
    ]
    assert rows[6:] == [
        ledger(
            detail = "octocat on github.com",
            name   = "Log in to GitHub",
            took   = "2m 49s",
            word   = "LOGGED IN"
        ),
        ledger(
            detail = "into ~/tidemark",
            name   = "Clone nucapstone/tidemark",
            took   = "26s",
            word   = "CLONED"
        ),
        ledger(
            detail = "the versions .mise/config.toml pins",
            name   = "Install the tools",
            took   = "39s",
            word   = "INSTALLED"
        ),
        ledger(
            detail = "mise test",
            name   = "Run the tests",
            took   = "26s",
            word   = "PASSED"
        ),
        "Replay of 1.3.0 passed every check",
        ledger(
            detail = "the release and its rebuild",
            name   = "Replay 1.3.0",
            took   = "26s",
            word   = "PASSED"
        ),
        " " + " ".join(["▄" * 10] * 7),
        " 1 Mac      2 mise     3 GitHub   4 Clone    5 Tools    6 Tests    7 Replay  ",
        "",
        "  READY       Set up and replayed  in 7m 22s",
        "     Release  http://127.0.0.1:4173/",
        "     Rebuild  http://127.0.0.1:4174/",
        "  NEXT        Serve the release's site beside its rebuild with:",
        f"{INDENT}mise -C ~/tidemark replay 1.3.0",
        "Replay of 1.3.0 passed"
    ]


def test_a_run_on_a_terminal_draws_in_color_and_redraws_the_strip_in_place(
    started: Starting
):
    """
    Asserts that on a color terminal the script hides the cursor, draws in
    24-bit color, moves up over the strip to redraw it, sweeps the crest
    across the first cell once every step finishes, leaves each command's
    own output off the terminal, and shows the cursor again.
    """
    ran = started("--replay", "1.3.0", TERM="xterm-256color", terminal=True)

    assert ran.returncode == 0, ran.stdout
    assert ran.stdout.startswith("\x1b[?25l")
    assert ran.stdout.endswith("\x1b[?25h")
    assert "\x1b[38;2;" in ran.stdout
    assert "\x1b[1A\x1b[2K" in ran.stdout
    assert "\x1b[38;2;206;213;249m▄" in ran.stdout
    assert "+ mise" not in ran.stdout


@mark.parametrize(
    "posed, header, chip",
    [
        param({}, "155;171;211", "26;26;26;48;2;120;162;165", id="dark"),
        param(
            {"COLORFGBG": "0;15"},
            "55;73;123",
            "248;248;246;48;2;59;105;108",
            id = "light"
        )
    ]
)
def test_a_terminal_draws_in_the_palette_of_its_ground(
    chip    : str,
    header  : str,
    posed   : dict[str, str],
    started : Starting
):
    """
    Asserts that the script draws its header and its FOUND chip in the light
    palette where `COLORFGBG` names a light ground, and in the dark palette
    otherwise.
    """
    ran = started(TERM="xterm-256color", terminal=True, **posed)

    assert f"\x1b[1;38;2;{header}m" in ran.stdout
    assert f"\x1b[1;38;2;{chip}m FOUND" in ran.stdout


@mark.parametrize(
    "posed, installer, ahead",
    [
        param(
            {"SHELL": "/bin/zsh"},
            "https://mise.run/zsh",
            "Open a new terminal first, so the shell activates mise.",
            id = "zsh"
        ),
        param(
            {"SHELL": "/bin/dash"},
            "https://mise.run",
            "Add {home}/.local/bin to PATH in your shell's startup file first, "
            "so a new terminal finds mise.",
            id = "another shell"
        )
    ]
)
def test_a_machine_without_mise_installs_it_for_its_shell(
    ahead     : str,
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
    that terminal opens installs nothing, puts the `mise` it installed on
    the path the tests run under, and names the folder to add to `PATH`.
    """
    Path(which("mise")).unlink()

    ran = started(**posed)

    assert ran.returncode == 0, ran.stderr
    assert called(tmp_path, "curl") == [f"curl -fsSL {installer}"]
    assert (home / ".local/bin/mise").is_file()
    assert f"NEXT {ahead.format(home=home)} cd ~/tidemark" in flowed(ran.stdout)

    again = started("--replay", "1.3.0", **posed)

    assert again.returncode == 0, again.stderr
    assert called(tmp_path, "curl") == []
    assert f"mise -C {home}/tidemark test" in called(tmp_path)
    assert (
        f"NEXT Add {home}/.local/bin to PATH in your shell's startup file first, "
        "so a new terminal finds mise. Serve"
    ) in flowed(again.stdout)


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


def test_an_installer_that_installs_no_mise_stops_the_script(started: Starting):
    """
    Asserts that where the installer leaves no `mise` at
    `~/.local/bin/mise`, the script exits 1 naming the installer it ran.
    """
    Path(which("mise")).unlink()

    ran = started(INSTALLS="0", SHELL="/bin/dash")

    assert (ran.returncode, ran.stderr) == (
        1, "tidemark: the mise installer at https://mise.run did not install mise\n"
    )


@mark.parametrize(
    "posed",
    [
        param({"NO_COLOR": "1", "TERM": "xterm-256color"}, id="NO_COLOR"),
        param({"TERM": "dumb"}, id="dumb terminal")
    ]
)
def test_a_terminal_that_takes_no_color_gets_plain_text(
    posed   : dict[str, str],
    started : Starting
):
    """
    Asserts that on a terminal, where `NO_COLOR` is set or `TERM` is `dumb`,
    the script prints the plain rows it prints off a terminal, with no
    escape code.
    """
    ran = started("--replay", "1.3.0", terminal=True, **posed)

    assert ran.returncode == 0, ran.stdout
    assert "\x1b" not in ran.stdout
    assert "  READY       Set up and replayed  in 0s" in ran.stdout


def test_an_interrupt_while_the_terminal_answers_restores_its_modes(
    started  : Starting,
    tmp_path : Path
):
    """
    Asserts that an interrupt arriving while the script reads the terminal's
    answer to its background query, with echo and line editing off, exits
    130 and leaves the terminal echoing and editing lines again.
    """
    (tmp_path / "tools" / "stty").symlink_to(which("stty"))

    ran = started(INTERRUPT="1", TERM="xterm-256color", terminal=True)

    assert ran.returncode == 130
    assert ran.modes & (ECHO | ICANON) == ECHO | ICANON


def test_an_unknown_option_prints_the_usage_and_exits_2(started: Starting):
    """
    Asserts that an option the script does not take prints its usage to
    standard error and exits 2 before it checks anything.
    """
    ran = started("--tag", "1.3.0")

    assert (ran.returncode, ran.stderr.splitlines()[0]) == (
        2, "usage: curl -fsSL https://tidemark.fyi/start | sh"
    )
