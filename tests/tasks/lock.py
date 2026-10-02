"""
Pins that the `lock:check` task holds `uv.lock`, the lockfile beside each
task script declaring its own dependencies, and `docs/bun.lock` to the
published advisories as well as to their manifests, and that a finding from
`uv audit` or `bun audit` fails the task.

Each case runs the task from the repository root behind stand-ins for
`mise`, `uv`, and `bun`, which write each call they receive to a file and
answer as the case sets, so no case reaches the network.
"""

from collections.abc import Callable
from common.hooks    import ROOT
from fnmatch         import fnmatchcase
from os              import pathsep
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark
from re              import MULTILINE, search
from subprocess      import run


def checked() -> int:
    """
    Runs the `lock:check` task from the repository root.

    Returns:
        The status the task exits with.
    """
    return run(
        [ROOT / ".mise/tasks/lock/check"],
        capture_output = True,
        cwd            = ROOT,
        text           = True
    ).returncode


@fixture
def calls(monkeypatch: MonkeyPatch, tmp_path: Path) -> Callable[[], list[str]]:
    """
    Puts a stand-in for each of `mise`, `uv`, and `bun` ahead of the real
    ones on the path, and returns a reader of the calls they write, one
    line each.

    Each stand-in writes its name and arguments as one line, prints the `[]`
    that `mise lock --dry-run --json` prints for a lockfile in step with
    the pins, and exits 1 where its call matches the shell pattern `FAILING`
    holds.
    """
    received = tmp_path / "calls"

    for name in ("bun", "mise", "uv"):
        stand_in = tmp_path / name
        stand_in.write_text(
            "#!/bin/sh\n"
            'call="${0##*/} $*"\n'
            'echo "$call" >> "$CALLS"\n'
            '[ -n "$FAILING" ] && case "$call" in $FAILING) exit 1 ;; esac\n'
            '[ "$*" = "lock --dry-run --json" ] && echo "[]"\n'
            "exit 0\n",
            encoding = "utf-8"
        )
        stand_in.chmod(0o755)

    monkeypatch.setenv("CALLS", str(received))
    monkeypatch.setenv("PATH", str(tmp_path), prepend=pathsep)

    return lambda: received.read_text(encoding="utf-8").splitlines()


@mark.parametrize(
    "failing",
    ["bun audit --cwd docs", "uv audit --locked", "uv audit --locked --script *"],
    ids = ["site", "package", "script"]
)
def test_a_published_advisory_fails_the_task(
    calls       : Callable[[], list[str]],
    failing     : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task exits 1 and runs nothing further once `uv audit`
    reports a published advisory against `uv.lock` or a task script's
    lockfile, or `bun audit` one against `docs/bun.lock`, which each reports
    by exiting 1.
    """
    monkeypatch.setenv("FAILING", failing)

    assert checked() == 1
    assert fnmatchcase(calls()[-1], failing)


def test_the_task_reads_each_lockfile_against_its_manifest_and_the_advisories(
    calls: Callable[[], list[str]]
):
    """
    Pins that the task checks the tool lockfile against the pins, runs `uv
    audit --locked` over `uv.lock` and over the lockfile of each task script
    declaring its own dependencies, checks `docs/bun.lock` against the
    site's manifest, and runs `bun audit` over it.
    """
    scripts = [
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / ".mise/tasks").rglob("*")
        if path.is_file()
        and search("^# /// script", path.read_text(encoding="utf-8"), MULTILINE)
    ]

    assert checked() == 0
    assert sorted(calls()) == sorted(
        [
            "bun audit --cwd docs",
            "bun install --cwd docs --dry-run --frozen-lockfile",
            "mise lock --dry-run --json",
            "uv audit --locked",
            *(f"uv audit --locked --script {script}" for script in scripts)
        ]
    )
