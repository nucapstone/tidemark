"""
Pins that the `lock:check` task holds `uv.lock`, the lockfile beside
each task script declaring its own dependencies, and `docs/bun.lock`
to the published advisories as well as to their manifests, and holds
`.mise/mise.lock` to what a fresh `mise lock` writes against a snapshot it
restores, so a finding from any of them fails the task and no run leaves the
lockfile changed.

Each case runs the task over the scratch copy the `audited` fixture makes,
behind stand-ins for `mise`, `uv`, and `bun`, which write each call they
receive to a file, beside the variables `lock:check` sets on a `mise` call,
and answer as the case sets, so no case reaches the network or touches the
checkout's own lockfile.
"""

from collections.abc import Callable
from common.audit    import Copy
from common.hooks    import Command
from fnmatch         import fnmatchcase
from os              import pathsep
from pytest          import MonkeyPatch, TempPathFactory, fixture, mark, param
from re              import MULTILINE, search

type Calls = Callable[[], list[str]]
INSTALL    = "MISE_LOCKED_SCOPES=project mise install --dry-run --force --locked"
LOCK       = "MISE_LOG_LEVEL=warn MISE_QUIET=0 mise lock"


def checked(copy: Copy) -> int:
    """
    Runs the scratch copy's `lock:check` task from the copy's root.

    Returns:
        The status the task exits with.
    """
    return Command.read(copy.root / ".mise/tasks/lock/check").ran(copy.root).returncode


@fixture
def calls(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory) -> Calls:
    """
    Puts a stand-in for each of `mise`, `uv`, and `bun` ahead of the real
    ones on the path, and returns a reader of the calls they write, one
    line each.

    Each stand-in writes its name and arguments as one line, after whichever
    of `MISE_LOCKED_SCOPES`, `MISE_LOG_LEVEL`, and `MISE_QUIET` the call
    carries. On `mise lock` it runs the shell command `LOCKING` holds, from
    the copy's root, and it exits 1 where its call matches the shell pattern
    `FAILING` holds.
    """
    carried  = ("MISE_LOCKED_SCOPES", "MISE_LOG_LEVEL", "MISE_QUIET")
    folder   = tmp_path_factory.mktemp("stand-ins")
    received = folder / "calls"

    for name in ("bun", "mise", "uv"):
        stand_in = folder / name
        stand_in.write_text(
            "#!/bin/sh\n"
            'call="'
            + "".join(
                f"${{{variable}:+{variable}=${variable} }}" for variable in carried
            )
            + '${0##*/} $*"\n'
            'echo "$call" >> "$CALLS"\n'
            f'[ "$call" = "{LOCK}" ] && eval "$LOCKING"\n'
            '[ -n "$FAILING" ] && case "$call" in $FAILING) exit 1 ;; esac\n'
            "exit 0\n",
            encoding = "utf-8"
        )
        stand_in.chmod(0o755)

    for variable in carried:
        monkeypatch.delenv(variable, raising=False)
    monkeypatch.setenv("CALLS", str(received))
    monkeypatch.setenv("PATH", str(folder), prepend=pathsep)

    return lambda: received.read_text(encoding="utf-8").splitlines()


def test_a_missing_lockfile_fails_the_task_and_stays_missing(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task fails where `.mise/mise.lock` is missing, before
    `mise lock` runs, and leaves no lockfile behind even where an earlier
    run's snapshot still sits under `.cache/lock/`, since the task empties
    the snapshot before it copies the lockfile.
    """
    locked = audited.root / ".mise/mise.lock"
    stale  = audited.root / ".cache/lock/mise.lock"
    stale.parent.mkdir(parents=True)
    locked.rename(stale)

    assert (checked(audited), locked.exists(), LOCK in calls()) == (1, False, False)


@mark.parametrize(
    "failing",
    [
        param("bun audit --cwd docs", id="site"),
        param(INSTALL, id="install"),
        param(LOCK, id="lock"),
        param("uv audit --locked", id="package"),
        param("uv audit --locked --script *", id="script")
    ]
)
def test_a_failing_check_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    failing     : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task exits 1 and runs nothing further once a check it
    runs exits 1, which is how `uv audit` reports a published advisory
    against `uv.lock` or a task script's lockfile, `bun audit` one against
    `docs/bun.lock`, `mise lock` a lockfile it could not write, and the
    locked install a tool the lockfile holds no address for.
    """
    monkeypatch.setenv("FAILING", failing)

    assert checked(audited) == 1
    assert fnmatchcase(calls()[-1], failing)


@mark.parametrize(
    "locking, status, held",
    [
        param("", 0, "st_ctime_ns", id="unchanged"),
        param(
            "echo '[tools.added]' >> .mise/mise.lock",
            1,
            "st_mtime_ns",
            id = "rewritten"
        ),
        param(
            "echo 'mise WARN  failed to resolve gh' >&2",
            1,
            "st_mtime_ns",
            id = "unresolved"
        ),
        param(
            "echo 'mise WARN  Failed to resolve tool version list for gh' >&2",
            1,
            "st_mtime_ns",
            id = "unlisted"
        )
    ]
)
def test_the_task_leaves_the_lockfile_as_it_found_it(
    audited     : Copy,
    calls       : Calls,
    held        : str,
    locking     : str,
    monkeypatch : MonkeyPatch,
    status      : int
):
    """
    Pins that the task fails where `mise lock` rewrites `.mise/mise.lock`
    or reports a tool it failed to resolve while exiting 0, and that every
    run leaves the lockfile's bytes as it found them. A failed run keeps the
    time the file was last modified, and a run `mise lock` left unchanged
    writes nothing at all, so the time the file last changed stays as well.
    """
    locked = audited.root / ".mise/mise.lock"
    before = locked.read_bytes(), getattr(locked.stat(), held)
    monkeypatch.setenv("LOCKING", locking)

    assert checked(audited) == status
    assert (locked.read_bytes(), getattr(locked.stat(), held)) == before


def test_the_task_reads_each_lockfile_against_its_manifest_and_the_advisories(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task opens on `uv audit --locked` over `uv.lock`, runs it
    over the lockfile of each task script declaring its own dependencies,
    checks `docs/bun.lock` against the site's manifest, runs `bun audit`
    over it, locks the tools mise pins at the level that prints a failed
    resolution, and closes on a locked install of the tools the project
    pins.
    """
    scripts = [
        path.relative_to(audited.root).as_posix()
        for path in (audited.root / ".mise/tasks").rglob("*")
        if path.is_file()
        and search("^# /// script", path.read_text(encoding="utf-8"), MULTILINE)
    ]

    assert checked(audited) == 0
    made = calls()
    assert (made[0], made[-1]) == ("uv audit --locked", INSTALL)
    assert sorted(made) == sorted(
        [
            "bun audit --cwd docs",
            "bun install --cwd docs --dry-run --frozen-lockfile",
            INSTALL,
            LOCK,
            "uv audit --locked",
            *(f"uv audit --locked --script {script}" for script in scripts)
        ]
    )
