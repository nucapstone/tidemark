"""
Pins how the `py:affected` task chooses between the tests `pytest-testmon`
selects and every test, keyed on the files outside the record it keeps, and
the commit the `site:affected` task hands `vitest --changed`, beside the
tasks `repo:check` runs.

Each run reads the task's own file from a scratch repository, behind a
stand-in for `pytest` or `vitest` that prints what it receives.
"""

from collections.abc import Mapping
from common.hooks    import ROOT
from common.tasks    import Placer, Repository
from os              import environ
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from subprocess      import CompletedProcess, run

from tidemark.tooling.repo.tree import Tree

PYTHON = ".mise/tasks/py/affected"
SITE   = ".mise/tasks/site/affected"


def ran(cwd: Path, task: str, *args: str) -> CompletedProcess:
    """
    Runs the task file at `task` under `ROOT` from `cwd` with `args`, and
    with `MISE_PROJECT_ROOT` naming `ROOT` so the task reaches the library
    it sources.
    """
    return run(
        [ROOT / task, *args],
        capture_output = True,
        cwd            = cwd,
        env            = environ | {"MISE_PROJECT_ROOT": str(ROOT)},
        text           = True
    )


@fixture
def tested(
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    repository  : Repository
) -> Repository:
    """
    Lays out a package with a test, a fixture, and a manifest on top
    of `repository`, keeps the record under its `.cache/`, and places a
    `pytest` printing its arguments, exiting with `PYTEST_EXIT`.
    """
    monkeypatch.setenv("TESTMON_DATAFILE", str(repository.root / ".cache/testmon/data"))
    placed('echo "$*"\nexit "${PYTEST_EXIT:-0}"\n', "pytest")
    repository.committed(
        {
            "pyproject.toml"          : "[project]\n",
            "src/pkg/code.py"         : "VALUE = 1\n",
            "tests/fixtures/held.txt" : "held\n",
            "tests/pkg/code.py"       : "def test_value(): ...\n"
        }
    )

    return repository


@mark.parametrize(
    ("change", "selected"),
    [
        param({}, "--testmon-forceselect", id="nothing"),
        param({"src/pkg/code.py": "VALUE = 2\n"}, "--testmon-forceselect", id="source"),
        param({".claude/hooks/hook.py": "A = 1\n"}, "--testmon-forceselect", id="hook"),
        param(
            {"tests/fixtures/held.txt": "moved\n"},
            "--testmon-noselect",
            id = "snapshot"
        ),
        param(
            {"tests/fixtures/held.txt": None},
            "--testmon-noselect",
            id = "snapshot-removed"
        ),
        param({"pyproject.toml": "[tool]\n"}, "--testmon-noselect", id="manifest"),
        param({"uv.lock": "version = 1\n"}, "--testmon-noselect", id="lockfile"),
        param({".mise/tasks/py/test": "pytest\n"}, "--testmon-noselect", id="task"),
        param(
            {".mise/tasks/py/run.py": "A = 1\n"},
            "--testmon-noselect",
            id = "python-task"
        ),
        param({"docs/package.json": "{}\n"}, "--testmon-noselect", id="site-manifest"),
        param(
            {".github/workflows/ci.yml": "on: push\n"},
            "--testmon-noselect",
            id = "workflow"
        ),
        param(
            {".claude/hooks/advice.toml": "[form]\n"},
            "--testmon-noselect",
            id = "advice"
        ),
        param({"docs/pages/data.md": "# Data\n"}, "--testmon-noselect", id="page"),
        param({"src/pkg/tables/held.parquet": "PAR1"}, "--testmon-noselect", id="table")
    ]
)
def test_a_change_outside_the_record_runs_every_test_once(
    change   : Mapping[str, str | None],
    selected : str,
    tested   : Repository
):
    """
    Pins that the first run takes every test, and that the next selects
    through the record unless `change` reaches a file the record cannot
    trace, committed or not.
    """
    assert ran(tested.root, PYTHON).stdout == "--testmon-noselect\n"
    tested.written(change)
    second = ran(tested.root, PYTHON)

    assert (second.stdout, second.returncode) == (f"{selected}\n", 0)


def test_a_failed_run_keeps_every_test_in_the_next(
    monkeypatch : MonkeyPatch,
    tested      : Repository
):
    """
    Pins that a run failing on every test records nothing, so the run after
    it takes every test again, and that further arguments reach `pytest`.
    """
    monkeypatch.setenv("PYTEST_EXIT", "1")
    assert ran(tested.root, PYTHON).returncode == 1
    monkeypatch.setenv("PYTEST_EXIT", "0")

    assert ran(
        tested.root,
        PYTHON,
        "-k",
        "value"
    ).stdout == "--testmon-noselect -k value\n"


def test_an_edit_in_the_second_of_the_index_runs_every_test(tested: Repository):
    """
    Pins that every test runs after a same-size edit to a file the record
    cannot trace, made in the second git last wrote the index.
    """
    ran(tested.root, PYTHON)
    tested.rewritten({"tests/fixtures/held.txt": "hold\n"})

    assert ran(tested.root, PYTHON).stdout == "--testmon-noselect\n"


@mark.parametrize(
    ("tracked", "base"),
    [param(False, "HEAD^1", id="parent"), param(True, "HEAD~2", id="origin")]
)
def test_the_site_run_takes_the_commit_the_branch_left_main_at(
    base       : str,
    placed     : Placer,
    repository : Repository,
    tracked    : bool
):
    """
    Pins that `vitest --changed` receives the merge base with `origin/main`
    where that ref stands, and the parent commit where it does not.
    """
    vitest = placed('echo "$*"\n', "vitest")
    (repository.root / "docs/node_modules").mkdir(parents=True)
    (repository.root / "docs/node_modules/.bin").symlink_to(vitest)
    main = repository.committed({"docs/kit/a.ts": "1\n"})
    if tracked:
        repository.git("update-ref", "refs/remotes/origin/main", main)
        repository.committed({"docs/kit/a.ts": "2\n"})
    repository.committed({"docs/kit/a.ts": "3\n"})

    assert ran(repository.root / "docs", SITE).stdout == (
        f"run --changed {repository.git('rev-parse', base)} "
        "--config .vitepress/config/vitest.config.ts\n"
    )


def test_the_check_runs_the_lints_and_the_selected_tests():
    """
    Pins that `repo:check` runs the lints and the type check `repo:verify`
    runs, beside the two selected test runs in place of the full suites.
    """
    tasks = Tree().tasks
    lints = {"gha:lint", "lock:check", "py:lint", "site:lint", "site:typecheck"}

    assert (
        set(tasks["repo:check"].depends),
        lints <= set(tasks["repo:verify"].depends)
    ) == (
        lints | {"py:affected", "site:affected"},
        True
    )
