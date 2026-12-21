"""
Pins when `site:install` runs `bun`, running the task through `mise run
--skip-tools` over a scratch checkout holding the task and the files
its `sources` name, all written an hour before the first run, behind
a stand-in for `bun` that records each call in the checkout and makes
`docs/node_modules/` as an install does, so no case reaches the registry.
"""

from collections.abc import Callable
from common.repo     import ROOT
from common.tasks    import Placer
from os              import environ, utime
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from shutil          import copy, copytree
from subprocess      import CompletedProcess, run
from time            import time

pytestmark = mark.reads(".mise")

INSTALLED = [
    (
        "install --cwd docs --minimum-release-age=259200 --frozen-lockfile "
        "--ignore-scripts --no-orphans --silent"
    ),
    "prune --no-orphans --cwd docs --silent"
]
SOURCES = (
    "docs/bun.lock", "docs/kit/package.json",
    "docs/package.json", "tests/site/package.json"
)


@fixture
def checkout(placed: Placer, tmp_path: Path) -> Path:
    """
    Copies the task into a checkout under `tmp_path` holding the two
    manifests and the lockfile, written an hour back with the task, and
    stands in for `bun`, which appends each call to the checkout's `calls`
    and exits 1 on the subcommand `FAILS` names where a case sets it.

    Returns:
        The scratch checkout's root.
    """
    root     = tmp_path / "checkout"
    task     = root / ".mise/tasks/site/install"
    hour_ago = time() - 3600
    (root / "docs/kit").mkdir(parents=True)
    (root / "tests/site").mkdir(parents=True)
    task.parent.mkdir(parents=True)
    copy(ROOT / ".mise/tasks/site/install", task)
    for path in map(root.joinpath, SOURCES):
        path.write_text("{}\n", encoding="utf-8")
    for path in (task, *map(root.joinpath, SOURCES)):
        utime(path, (hour_ago, hour_ago))

    placed(
        'echo "$*" >> calls\n'
        "mkdir -p docs/node_modules\n"
        '[ "$1" != "${FAILS:-}" ]\n',
        "bun"
    )

    return root


def bun_calls(checkout: Path) -> list[str]:
    """
    Reads each call the stand-in for `bun` received in the checkout.
    """
    return (checkout / "calls").read_text(encoding="utf-8").splitlines()


def changing(source: str) -> Callable[[Path], object]:
    """
    Builds the change a case makes to `source` under a checkout.

    Returns:
        A function writing `source` again with other bytes.
    """
    return lambda checkout: (checkout / source).write_text("{ }\n", encoding="utf-8")


def rerun_after(checkout: Path, failing: str, monkeypatch: MonkeyPatch) -> list[str]:
    """
    Runs `site:install` with the stand-in exiting 1 on the `failing`
    subcommand, then again with nothing failing, asserting each run's exit
    status.

    Returns:
        Each call the stand-in for `bun` received across both runs.
    """
    monkeypatch.setenv("FAILS", failing)
    assert run_install(checkout).returncode == 1
    monkeypatch.delenv("FAILS")
    assert run_install(checkout).returncode == 0

    return bun_calls(checkout)


def run_install(checkout: Path, *words: str) -> CompletedProcess[str]:
    """
    Runs `site:install` in the checkout, after `words`.
    """
    return run(
        ["mise", "run", "--skip-tools", *words, "site:install"],
        capture_output = True,
        cwd            = checkout,
        env            = {**environ, "BUN_RELEASE_AGE": "259200"},
        text           = True
    )


def test_a_failed_install_runs_again_on_the_next_run(
    checkout    : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that an install whose `bun install` fails stops before `bun
    prune` and leaves the next run, with nothing changed, to install again.
    """
    assert rerun_after(checkout, "install", monkeypatch) == INSTALLED[:1] + INSTALLED


def test_a_failed_prune_runs_again_on_the_next_run(
    checkout    : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that an install whose `bun prune` fails after `bun install`
    passed leaves the next run, with nothing changed, to install again.
    """
    assert rerun_after(checkout, "prune", monkeypatch) == INSTALLED * 2


@mark.parametrize(
    "change, words",
    [param(changing(source), [], id=source) for source in SOURCES] + [
        param(
            lambda checkout: (checkout / "docs/node_modules").rename(
                checkout.parent / "moved"
            ),
            [],
            id = "node_modules missing"
        ),
        param(
            lambda checkout: (checkout / ".mise/tasks/site/install").write_bytes(
                (ROOT / ".mise/tasks/site/install").read_bytes()
            ),
            [],
            id = "task file"
        ),
        param(lambda checkout: None, ["--force"], id="forced")
    ]
)
def test_the_install_runs_again_once_a_source_or_its_output_changes(
    change   : Callable[[Path], object],
    checkout : Path,
    words    : list[str]
):
    """
    Asserts that a run after an install that passed installs again
    once a manifest, the lockfile, or the task file is written, once
    `docs/node_modules/` is missing, or under `--force`.
    """
    run_install(checkout)
    change(checkout)

    assert run_install(checkout, *words).returncode == 0
    assert bun_calls(checkout) == INSTALLED * 2


def test_a_second_run_with_nothing_changed_installs_nothing(checkout: Path):
    """
    Asserts that a run after an install that passed, with no manifest,
    no lockfile, and no `docs/node_modules/` changed since, runs no `bun`
    command and exits 0.
    """
    run_install(checkout)

    assert run_install(checkout).returncode == 0
    assert bun_calls(checkout) == INSTALLED


def test_each_checkout_installs_on_its_own(checkout: Path, tmp_path: Path):
    """
    Asserts that an install that passed in one checkout leaves a copy of it
    made beforehand, its files as old, to install on its first run.
    """
    other = copytree(checkout, tmp_path / "copy")
    run_install(checkout)

    assert run_install(other).returncode == 0
    assert (bun_calls(checkout), bun_calls(other)) == (INSTALLED, INSTALLED)
