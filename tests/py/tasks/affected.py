"""
Pins what the `py:affected` task hands `pytest` and the tests it reruns for
each change over a scratch suite, and the commit the `site:affected` task
hands `vitest --changed`, beside the tasks `repo:check` runs.

Each run reads the task's own file from a scratch repository, behind a
stand-in for `pytest` or `vitest` that prints what it receives, or behind
the environment's own `pytest`.
"""

from collections.abc import Callable, Mapping
from common.hooks    import ROOT
from common.reads    import SUITE, passed_modules
from common.tasks    import IDENTITY, Placer
from dataclasses     import dataclass
from functools       import cache
from os              import environ, pathsep, utime
from pathlib         import Path
from pytest          import MonkeyPatch, TempPathFactory, fixture, mark, param
from shutil          import copy2, copytree
from subprocess      import CompletedProcess, check_output, run

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads(
    ".mise",
    "src/tidemark/tooling/repo/objects.py",
    "src/tidemark/tooling/repo/reads.py",
    "src/tidemark/tooling/startup"
)
type FirstRuns = Callable[[str], tuple[Path, set[str]]]
MISE           = "[settings.task]\nsource_freshness_hash_contents = true\n"
PYTHON         = ".mise/tasks/py/affected"
SITE           = ".mise/tasks/site/affected"


@dataclass(frozen=True)
class Repository:
    """
    A scratch git repository at `root` ignoring `.cache/` as the project
    does, so what a task records there stays out of its tree.
    """

    root: Path

    def committed(self, files: Mapping[str, str]) -> str:
        """
        Writes `files` through `written` and commits every change.

        Returns:
            The commit's hash.
        """
        self.written(files)
        self.git("add", "--all")
        self.git(*IDENTITY, "commit", "--message", "change", "--quiet")

        return self.git("rev-parse", "HEAD")

    def git(self, *args: str) -> str:
        """
        Runs `git` in the repository.

        Returns:
            What `git` prints, stripped.
        """
        return check_output(["git", *args], cwd=self.root, text=True).strip()

    def rewritten(self, files: Mapping[str, str]):
        """
        Writes `files` over tracked files of the same size, as an edit made
        in the second git last wrote the index. Git checks an entry whose
        stat matches against the file's content only while the index file is
        no newer than the entry.

        Sets `core.trustCtime` to `false`, leaving the modification time,
        the size, the inode, and the owner as the fields git compares.
        Each file takes a whole-second time in September 2001 before `git
        update-index --refresh` caches it and again after the edit, which
        writes the file in place, and the index file then takes the same
        time. That time is older than any index the test writes.
        """
        cached = (10**9, 10**9)
        self.git("config", "core.trustCtime", "false")
        paths = [self.root / name for name in files]
        for path in paths:
            utime(path, cached)
        self.git("update-index", "--refresh")
        self.written(files)
        for path in [*paths, self.root / ".git/index"]:
            utime(path, cached)

    def written(self, files: Mapping[str, str | None]):
        """
        Writes the text each path in `files` maps to under `root`, removing
        the file at each path mapped to `None`.
        """
        for name, text in files.items():
            path = self.root / name
            if text is None:
                path.unlink()
            else:
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text(text, encoding="utf-8")


def passed(cwd: Path, *args: str) -> set[str]:
    """
    Runs the task from `cwd` with `args`.

    Returns:
        The test modules whose tests passed.
    """
    return passed_modules(ran(cwd, PYTHON, *args).stdout.splitlines())


@fixture
def repository(tmp_path: Path) -> Repository:
    """
    Lays out a scratch git repository in `tmp_path` through `initialized`.
    """
    return initialized(tmp_path)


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


def initialized(root: Path) -> Repository:
    """
    Lays out a scratch git repository in `root` on one commit holding its
    `.gitignore`.
    """
    made = Repository(root)
    made.git("init", "--quiet")
    made.committed({".gitignore": "/.cache/\n"})

    return made


@fixture(scope="module")
def first_runs(tmp_path_factory: TempPathFactory) -> FirstRuns:
    """
    Lays out the suite of `SUITE` once for each worker count a case asks for
    and runs `py:affected` over it, keeping the record each first run writes
    under its `.cache/`.

    Returns:
        The function taking a worker count and returning the scratch
        repository after its first run, which no case changes, and the test
        modules that run passed.
    """

    @cache
    def built(workers: str) -> tuple[Path, set[str]]:
        root = tmp_path_factory.mktemp("first")
        initialized(root).committed(
            {
                **SUITE,
                "pyproject.toml":
                    '[tool.pytest]\naddopts = ["-p", "no:randomly", "-rA"]\n'
            }
        )
        with MonkeyPatch.context() as patch:
            patch.setenv("TESTMON_DATAFILE", str(root / ".cache/testmon/data"))
            patch.setenv("PATH", str(ROOT / ".venv/bin"), prepend=pathsep)

            return root, passed(root, "-n", workers)

    return built


@fixture
def suite(
    first_runs  : FirstRuns,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    workers     : str
) -> Repository:
    """
    Copies the repository of a first run with `workers` workers to
    `tmp_path`, keeping its records under that copy's `.cache/` and running
    the environment's own `pytest`.
    """
    copytree(first_runs(workers)[0], tmp_path, dirs_exist_ok=True, symlinks=True)
    monkeypatch.setenv("TESTMON_DATAFILE", str(tmp_path / ".cache/testmon/data"))
    monkeypatch.setenv("PATH", str(ROOT / ".venv/bin"), prepend=pathsep)

    return Repository(tmp_path)


def mise(
    monkeypatch : MonkeyPatch,
    repository  : Repository,
    status      : str
) -> CompletedProcess:
    """
    Runs `mise run py:affected` over `repository`, keeping mise's state
    under its `.cache/` and its record there, whose `pytest` exits with
    `status`.
    """
    monkeypatch.setenv("MISE_STATE_DIR", str(repository.root / ".cache/state"))
    monkeypatch.setenv("MISE_TRUSTED_CONFIG_PATHS", str(repository.root))
    monkeypatch.setenv("STATUS", status)
    monkeypatch.setenv("TESTMON_DATAFILE", str(repository.root / ".cache/testmon/data"))

    return run(
        ["mise", "run", "py:affected"],
        capture_output = True,
        cwd            = repository.root,
        text           = True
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
        param({"listed/one.txt": None}, {"tests/test_spawner.py"}, id="removed"),
        param(
            {"tests/test_bystander.py": "def test_nothing(): assert True\n"},
            {"tests/test_bystander.py"},
            id = "python"
        ),
        param({"uv.lock": "locked\n"}, set(), id="manifest")
    ]
)
@mark.parametrize("workers", ["0", "1"], ids=["serial", "xdist"])
def test_a_change_reruns_the_tests_reading_it(
    change     : Mapping[str, str | None],
    first_runs : FirstRuns,
    selected   : set[str],
    suite      : Repository,
    workers    : str
):
    """
    Pins that the first run takes every test, and that the next takes, of
    the tests whose Python `pytest-testmon` finds unchanged, each module
    reading the changed file or listing its folder, the module starting
    a process once a path its `reads` mark declares changes, and only
    the module whose Python changed otherwise, a manifest included, since
    `py:whole` takes every test for it.
    """
    assert first_runs(workers)[1] == {
        "tests/test_bystander.py", "tests/test_lister.py",
        "tests/test_reader.py", "tests/test_spawner.py"
    }
    suite.written(change)

    assert passed(suite.root, "-n", workers) == selected


@mark.parametrize("change", [{}, {"README.md": "r\n"}], ids=["unchanged", "unread"])
@mark.parametrize("workers", ["0"])
def test_a_run_over_a_tree_reaching_no_test_starts_no_pytest_once_one_passed(
    change : Mapping[str, str],
    suite  : Repository
):
    """
    Pins that a run the task starts with no arguments records the tree it
    collects nothing from, so the next run over that tree reads the record
    and starts no `pytest`.
    """
    suite.written(change)
    ran(suite.root, PYTHON)
    second = ran(suite.root, PYTHON)

    assert (
        "test session starts" in second.stdout,
        "0 files changed since the last passing run" in second.stdout,
        second.returncode
    ) == (False, True, 0)


@mark.parametrize("workers", ["0"])
def test_a_passing_run_with_arguments_leaves_a_failed_test_to_the_next_run(
    suite: Repository
):
    """
    Pins that a run given arguments keeps no stamp of the record of
    `pytest-testmon`, so a plain run after it still takes a test the record
    holds as failing.
    """
    suite.written(
        {
            "tests/test_bystander.py" : "def test_nothing(): assert False\n",
            "tests/test_reader.py"    : "def test_read(): assert False\n"
        }
    )
    ran(suite.root, PYTHON)
    suite.written({"tests/test_reader.py": SUITE["tests/test_reader.py"]})
    ran(suite.root, PYTHON, "-k", "read")
    plain = ran(suite.root, PYTHON)

    assert (
        "FAILED tests/test_bystander.py" in plain.stdout,
        plain.returncode
    ) == (True, 1)


@mark.parametrize("workers", ["0"])
def test_a_run_given_arguments_starts_pytest_over_an_unchanged_tree(suite: Repository):
    """
    Pins that a run the task starts with arguments starts `pytest` where a
    plain run over the same tree starts none.
    """
    ran(suite.root, PYTHON)

    assert "test session starts" in ran(suite.root, PYTHON, "--testmon-noselect").stdout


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
    (repository.root / "docs/node_modules").mkdir(parents=True)
    (repository.root / "docs/node_modules/.bin").symlink_to(
        placed('echo "$*"\n', "vitest")
    )
    main = repository.committed({"docs/kit/a.ts": "1\n"})
    if tracked:
        repository.git("update-ref", "refs/remotes/origin/main", main)
        repository.committed({"docs/kit/a.ts": "2\n"})
    repository.committed({"docs/kit/a.ts": "3\n"})

    assert ran(repository.root, SITE).stdout == (
        f"run --changed {repository.git('rev-parse', base)} "
        "--config docs/.vitepress/config/vitest.config.ts\n"
    )


@fixture
def mised(placed: Placer, repository: Repository) -> Repository:
    """
    Copies the two tasks and the library they source into `repository`
    beside the `.mise/config.toml` setting mise to compare the contents of
    a task's `sources`, and places a `pytest` printing its arguments and
    exiting with the status in `STATUS`.
    """
    for name in (
        ".mise/tasks/repo/git.sh", ".mise/tasks/py/affected", ".mise/tasks/py/whole"
    ):
        target = repository.root / name
        target.parent.mkdir(exist_ok=True, parents=True)
        copy2(ROOT / name, target)
    repository.written({".mise/config.toml": MISE})
    placed('echo "$*"\nexit "${STATUS:-0}"\n', "pytest")
    repository.committed({})

    return repository


def test_a_failing_run_of_every_test_leaves_the_failed_tests_to_py_affected(
    mised       : Repository,
    monkeypatch : MonkeyPatch
):
    """
    Pins that `py:whole` ends on pytest's status for failed tests, leaving
    `py:affected` to rerun them and report the failure, while any other
    status, over a later change, stops the run before `py:affected`.
    """
    failed = mise(monkeypatch, mised, "1")
    mised.written({"uv.lock": "changed\n"})
    stopped = mise(monkeypatch, mised, "2")

    assert (
        failed.stdout.count("--testmon-noselect"),
        failed.stdout.count("--testmon-forceselect"),
        failed.returncode,
        stopped.returncode != 0,
        "--testmon-forceselect" in stopped.stdout
    ) == (1, 1, 1, True, False)


@mark.parametrize(
    ("change", "whole"),
    [
        param({"README.md": "r\n"}, False, id="unread"),
        param({"uv.lock": "u\n"}, True, id="lockfile"),
        param({"pyproject.toml": "p\n"}, True, id="manifest"),
        param({".mise/config.toml": f"{MISE}\n"}, True, id="mise"),
        param({"src/pkg/table.parquet": "t\n"}, True, id="table"),
        param({"src/pkg/font.ttf": "f\n"}, True, id="font"),
        param({".mise/tasks/gha/page.j2": "j\n"}, True, id="template")
    ]
)
def test_a_change_to_a_file_every_test_reads_runs_every_test_once(
    change      : Mapping[str, str],
    mised       : Repository,
    monkeypatch : MonkeyPatch,
    whole       : bool
):
    """
    Pins that mise runs `py:whole` before `py:affected`, each handing
    `pytest` the record, once the contents of a manifest, the lockfile,
    `.mise/config.toml`, or a file that compiled code reads change, and on
    no run after it, which prints that its sources are up to date.
    """
    mise(monkeypatch, mised, "0")
    mised.written(change)
    second = mise(monkeypatch, mised, "0")
    third  = mise(monkeypatch, mised, "0")

    assert (
        second.stdout.count("--testmon-noselect"),
        second.stdout.count("--testmon-forceselect"),
        second.stdout.count("-p tidemark.tooling.repo.reads --reads="),
        third.stdout.count("--testmon-noselect"),
        "[py:whole] sources up-to-date" in third.stderr
    ) == (int(whole), 1, int(whole) + 1, 0, True)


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
