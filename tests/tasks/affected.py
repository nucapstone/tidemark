"""
Pins what the `py:affected` task hands `pytest` and the tests it reruns for
each change over a scratch suite, and the commit the `site:affected` task
hands `vitest --changed`, beside the tasks `repo:check` runs.

Each run reads the task's own file from a scratch repository, behind a
stand-in for `pytest` or `vitest` that prints what it receives, or behind
the environment's own `pytest`.
"""

from collections.abc import Mapping
from common.hooks    import ROOT
from common.reads    import SUITE, passed_modules
from common.tasks    import Placer, Repository
from os              import environ, pathsep
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from subprocess      import CompletedProcess, run

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads(
    ".mise",
    "src/tidemark/tooling/repo/reads.py",
    "src/tidemark/tooling/startup"
)

PYTHON = ".mise/tasks/py/affected"
SITE   = ".mise/tasks/site/affected"


def passed(cwd: Path, *args: str) -> set[str]:
    """
    Runs the task from `cwd` with `args`.

    Returns:
        The test modules whose tests passed.
    """
    return passed_modules(ran(cwd, PYTHON, *args).stdout.splitlines())


@fixture
def tested(
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    repository  : Repository
) -> Repository:
    """
    Lays out a package with a test and a fixture on top of `repository`,
    keeps the record under its `.cache/`, and places a `pytest` printing its
    arguments, then the entry the index it is handed stages for the fixture.
    """
    monkeypatch.setenv("TESTMON_DATAFILE", str(repository.root / ".cache/testmon/data"))
    placed(
        'echo "$*"\nfor word; do case $word in --staged=*) '
        "GIT_INDEX_FILE=${word#--staged=} "
        "git ls-files --stage tests/fixtures/held.txt;; "
        "esac; done\n",
        "pytest"
    )
    repository.committed(
        {
            "tests/fixtures/held.txt" : "held\n",
            "tests/pkg/code.py"       : "def test_value(): ...\n"
        }
    )

    return repository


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


def test_an_edit_in_the_second_of_the_index_reaches_the_staged_tree(tested: Repository):
    """
    Pins that a same-size edit made in the second git last wrote the index
    reaches the tree the run reads.
    """
    tested.rewritten({"tests/fixtures/held.txt": "hold\n"})

    assert ran(tested.root, PYTHON).stdout.splitlines()[1].split()[1] == tested.git(
        "hash-object",
        "tests/fixtures/held.txt"
    )


@fixture
def suite(monkeypatch: MonkeyPatch, repository: Repository) -> Repository:
    """
    Lays out a suite of a reader, a lister, a module starting a process,
    and a bystander on top of `repository`, keeping the records under its
    `.cache/` and running the environment's own `pytest`.
    """
    monkeypatch.setenv("TESTMON_DATAFILE", str(repository.root / ".cache/testmon/data"))
    monkeypatch.setenv("PATH", str(ROOT / ".venv/bin"), prepend=pathsep)
    repository.committed(
        {
            **SUITE,
            "pyproject.toml": '[tool.pytest]\naddopts = ["-p", "no:randomly", "-rA"]\n'
        }
    )

    return repository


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


@mark.parametrize(
    ("change", "selected"),
    [
        param({"data/a.txt": "b\n"}, {"tests/test_reader.py"}, id="read"),
        param({"data/b.txt": "b\n"}, {"tests/test_lister.py"}, id="listed"),
        param({"README.md": "r\n"}, set(), id="unread"),
        param({"data/c.toml": "c = 2\n"}, {"tests/test_spawner.py"}, id="declared"),
        param(
            {"listed/two.txt": "two\n"},
            {"tests/test_spawner.py"},
            id = "declared-listing"
        ),
        param(
            {"tests/test_bystander.py": "def test_nothing(): assert True\n"},
            {"tests/test_bystander.py"},
            id = "python"
        ),
        param(
            {
                "pyproject.toml":
                    '[tool.pytest]\naddopts = ["-p", "no:randomly", "-rA", "-q"]\n'
            },
            {
                "tests/test_bystander.py", "tests/test_lister.py",
                "tests/test_reader.py", "tests/test_spawner.py"
            },
            id = "manifest"
        )
    ]
)
@mark.parametrize("workers", ["0", "1"], ids=["serial", "xdist"])
def test_a_change_reruns_the_tests_reading_it(
    change   : Mapping[str, str],
    selected : set[str],
    suite    : Repository,
    workers  : str
):
    """
    Pins that the first run takes every test, and that the next takes, of
    the tests whose Python `pytest-testmon` finds unchanged, each module
    reading the changed file or listing its folder, the module starting a
    process once a path its `reads` mark declares changes, every test once a
    manifest changes, and only the module whose Python changed otherwise.
    """
    assert passed(suite.root, "-n", workers) == {
        "tests/test_bystander.py", "tests/test_lister.py",
        "tests/test_reader.py", "tests/test_spawner.py"
    }
    suite.written(change)

    assert passed(suite.root, "-n", workers) == selected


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


def test_the_run_hands_pytest_the_record_and_the_tree_on_disk(tested: Repository):
    """
    Pins that the task loads the plugin keeping the record of each test's
    reads beside `pytest-testmon`'s own, hands it the index staging the
    files on disk, and passes further arguments to `pytest`.
    """
    data = tested.root / ".cache/testmon/data"
    tested.written({"tests/fixtures/held.txt": "moved\n"})
    lines = ran(tested.root, PYTHON, "-k", "value").stdout.splitlines()

    assert (lines[0], lines[1].split()[1]) == (
        f"-p tidemark.tooling.repo.reads --reads={data}.reads --staged={data}.index "
        "--testmon-forceselect -k value",
        tested.git("hash-object", "tests/fixtures/held.txt")
    )
