"""
Pins which tasks skip a run whose sources hold, by what `mise tasks ls`
reads from the checkout, and when a skipped task runs again, running `py:lint`
and `py:test` through `mise run --skip-tools` over a scratch checkout holding
the task and the files its `sources` name, behind a stand-in for `prose` or
`pytest` that records each call in the checkout.
"""

from common.hooks    import ROOT
from common.tasks    import Placer
from json            import loads
from pathlib         import Path
from pytest          import fixture, mark, param
from shutil          import copy
from subprocess      import CompletedProcess, check_output, run

pytestmark = mark.reads(".mise")

FRESH = {
    "gha:lint", "py:cover", "py:lint", "py:test", "py:whole", "site:axe",
    "site:chromium", "site:cover", "site:draw", "site:install", "site:linkcheck",
    "site:lint", "site:proof", "site:reel", "site:scour", "site:test",
    "site:replay:build", "site:replay:check", "site:replay:compare",
    "site:replay:seed", "site:typecheck", "site:weigh"
}
SOURCES = (
    ".claude/a.py", ".mise/config.toml", "pyproject.toml", "src/a.py",
    "tests/a.py", "uv.lock"
)


def declared() -> set[str]:
    """
    Reads the name of each task declaring `sources`.
    """
    listed = check_output(["mise", "tasks", "ls", "--json"], cwd=ROOT, text=True)

    return {task["name"] for task in loads(listed) if task.get("sources")}


def test_only_the_tasks_reading_nothing_but_files_declare_sources():
    """
    Asserts that each task whose result rests on files alone declares its
    `sources`, and that the fetches, logins, `site:build`, `docs:render`, and
    `repo:tally` declare none, since a skip would hide what they read besides
    files.
    """
    assert declared() == FRESH


@fixture
def checkout(placed: Placer, tmp_path: Path) -> Path:
    """
    Copies `py:lint` and `py:test` into a checkout under `tmp_path` holding
    each file they read, with the settings that make mise compare contents,
    and stands in for `prose` and `pytest`, which append their arguments to
    the checkout's `calls`.

    Returns:
        The scratch checkout's root.
    """
    root = tmp_path / "checkout"
    for name in ("lint", "test"):
        task = root / f".mise/tasks/py/{name}"
        task.parent.mkdir(parents=True, exist_ok=True)
        copy(ROOT / f".mise/tasks/py/{name}", task)
    for path in map(root.joinpath, SOURCES):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("a\n", encoding="utf-8")
    (root / ".mise/config.toml").write_text(
        "[settings.task]\nsource_freshness_hash_contents = true\n",
        encoding="utf-8"
    )
    for command in ("prose", "pytest"):
        placed(f'echo "{command} $*" >> calls\n', command)

    return root


def calls(checkout: Path) -> list[str]:
    """
    Reads each call a stand-in received in the checkout.
    """
    path = checkout / "calls"

    return path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def run_task(checkout: Path, *words: str) -> CompletedProcess[str]:
    """
    Runs `mise run --skip-tools` in the checkout, after `words`.
    """
    return run(
        ["mise", "run", "--skip-tools", *words],
        capture_output = True,
        cwd            = checkout,
        text           = True
    )


def test_a_second_run_with_nothing_changed_runs_nothing(checkout: Path):
    """
    Asserts that `py:lint` and `py:test`, run again on a checkout whose
    sources hold, run neither stand-in a second time and exit 0.
    """
    for task in ("py:lint", "py:test"):
        run_task(checkout, task)

    assert [run_task(checkout, task).returncode for task in ("py:lint", "py:test")] == [0, 0]
    assert len(calls(checkout)) == 2


@mark.parametrize(
    "source",
    [param(source, id=source) for source in SOURCES if source != ".mise/config.toml"]
)
def test_lint_runs_again_once_a_file_it_reads_changes(checkout: Path, source: str):
    """
    Asserts that `py:lint` runs again once a folder it checks, the
    formatter's settings, or its pin changes.
    """
    run_task(checkout, "py:lint")
    (checkout / source).write_text("b\n", encoding="utf-8")
    run_task(checkout, "py:lint")

    assert len(calls(checkout)) == 2


@mark.parametrize(
    "words",
    [param(["--force"], id="forced"), param(["py:test", "-k", "case"], id="arguments")]
)
def test_a_task_runs_again_under_force_or_with_other_arguments(
    checkout : Path,
    words    : list[str]
):
    """
    Asserts that `py:test` runs again under `--force`, and again once a run
    hands it arguments the last run did not.
    """
    run_task(checkout, "py:test")
    run_task(checkout, *(words if words[0] != "--force" else [*words, "py:test"]))

    assert len(calls(checkout)) == 2


def test_a_failed_run_leaves_the_next_to_run_again(
    checkout : Path,
    placed   : Placer
):
    """
    Asserts that a `py:lint` whose `prose` exits 1 leaves the next run, with
    nothing changed, to run it again.
    """
    placed('echo "prose $*" >> calls\nexit 1\n', "prose")

    assert run_task(checkout, "py:lint").returncode == 1
    assert run_task(checkout, "py:lint").returncode == 1
    assert len(calls(checkout)) == 2

