"""
Pins when `site:install` runs `bun`, running the task through `mise run
--skip-tools` over a scratch checkout holding the task and the files its
`sources` name, all written an hour before the first run, behind a stand-in
for `bun` that records each call and makes `node_modules/` as an install
does, so no case reaches the registry.
"""

from collections.abc import Callable
from common.hooks    import ROOT
from common.tasks    import Placer
from os              import utime
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from shutil          import copy2
from subprocess      import CompletedProcess, run
from time            import time

pytestmark = mark.reads(".mise")

INSTALLED = [
    "install --frozen-lockfile --ignore-scripts --silent", "prune --silent"
]


@fixture
def checkout(monkeypatch: MonkeyPatch, placed: Placer, tmp_path: Path) -> Path:
    """
    Copies the task into `tmp_path` beside a `docs/` holding the two
    manifests and the lockfile, written an hour back with the task, trusts
    the folder for mise, and stands in for `bun`, which appends each call to
    `calls` and exits with `STATUS` where a case sets it.

    Returns:
        The scratch checkout's `docs/`.
    """
    docs = tmp_path / "docs"
    task = tmp_path / ".mise/tasks/site/install"
    (docs / "kit").mkdir(parents=True)
    task.parent.mkdir(parents=True)
    copy2(ROOT / ".mise/tasks/site/install", task)
    written = [task]
    for source in ("bun.lock", "kit/package.json", "package.json"):
        written.append(docs / source)
        written[-1].write_text("{}\n", encoding="utf-8")
    for path in written:
        utime(path, (time() - 3600, time() - 3600))

    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(tmp_path))
    placed(
        f'echo "$*" >> {tmp_path / "calls"}\n'
        "mkdir -p node_modules\n"
        'exit "${STATUS:-0}"\n',
        "bun"
    )

    return docs


def calls(docs: Path) -> list[str]:
    """
    Reads each call the stand-in for `bun` received in the checkout holding
    `docs`.
    """
    return (docs.parent / "calls").read_text(encoding="utf-8").splitlines()


def installed(docs: Path, *words: str) -> CompletedProcess[str]:
    """
    Runs `site:install` in the checkout holding `docs`, after `words`.
    """
    return run(
        ["mise", "run", "--skip-tools", *words, "site:install"],
        capture_output = True,
        cwd            = docs.parent,
        text           = True
    )


def rewritten(source: str) -> Callable[[Path], object]:
    """
    Returns a change writing `source` under a checkout's `docs/` again with
    other bytes.
    """
    return lambda docs: (docs / source).write_text("{ }\n", encoding="utf-8")


def test_a_failed_install_runs_again_on_the_next_run(
    checkout    : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that an install whose `bun install` fails stops before `bun
    prune` and leaves the next run, with nothing changed, to install again.
    """
    monkeypatch.setenv("STATUS", "1")
    assert installed(checkout).returncode == 1
    monkeypatch.delenv("STATUS")

    assert installed(checkout).returncode == 0
    assert calls(checkout) == INSTALLED[:1] + INSTALLED


@mark.parametrize(
    "change, words",
    [
        param(rewritten(source), [], id=source)
        for source in ("bun.lock", "kit/package.json", "package.json")
    ] + [
        param(
            lambda docs: (docs / "node_modules").rename(docs.parent / "moved"),
            [],
            id = "node_modules missing"
        ),
        param(lambda docs: None, ["--force"], id="forced")
    ]
)
def test_the_install_runs_again_once_a_source_or_its_output_changes(
    change   : Callable[[Path], object],
    checkout : Path,
    words    : list[str]
):
    """
    Asserts that a run after an install that passed installs again once a
    manifest or the lockfile is written, once `node_modules/` is missing, or
    under `--force`.
    """
    installed(checkout)
    change(checkout)

    assert installed(checkout, *words).returncode == 0
    assert calls(checkout) == INSTALLED * 2


def test_a_second_run_with_nothing_changed_installs_nothing(checkout: Path):
    """
    Asserts that a run after an install that passed, with neither manifest,
    the lockfile, nor `node_modules/` changed since, runs no `bun` command
    and exits 0.
    """
    installed(checkout)

    assert installed(checkout).returncode == 0
    assert calls(checkout) == INSTALLED
