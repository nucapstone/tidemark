"""
Pins which tasks skip a run whose sources hold, by what `mise tasks ls`
reads from the checkout, and when a skipped task runs again, running
`py:lint` and `py:test` through `mise run --skip-tools` over a scratch
checkout holding the task and the files its `sources` name, behind a
stand-in for `prose` or `pytest` that records each call in the checkout.
"""

from common.repo  import MISE as CONFIG, ROOT
from common.tasks import MISE, Placer
from json         import loads
from os           import environ
from pathlib      import Path
from pytest       import MonkeyPatch, fixture, mark, param
from shutil       import copy
from subprocess   import CompletedProcess, check_output, run
from tomlkit      import dumps

pytestmark = mark.reads(".mise")
DRAWN      = (
    "docs/.vitepress/lib/a.ts", "docs/bun.lock", "docs/classroom/a.md",
    "docs/kit/a.ts", "docs/package.json", "docs/pages/a.md",
    "src/tidemark/site/identity/fonts/a.ttf", "tests/site/a.ts"
)
FRESH = {
    "gha:lint", "py:cover", "py:lint", "py:test", "py:whole",
    "site:axe", "site:build", "site:cover", "site:draw",
    "site:install", "site:linkcheck", "site:lint", "site:reel",
    "site:replay:build", "site:replay:check", "site:replay:compare", "site:replay:seed",
    "site:scour", "site:test", "site:typecheck", "site:weigh"
}
READS = {
    "gha:lint"       : {".mise/config.toml"},
    "py:cover"       : {".gitattributes", ".gitignore", "LICENSE.md"},
    "site:axe"       : {"bun.lock", "package.json"},
    "site:cover"     : {".gitignore"},
    "site:linkcheck" : {"../.mise/config.toml"},
    "site:reel"      : {
        "../src/tidemark/site/identity/fonts/**", ".vitepress/theme/tailwind/**",
        "kit/**"
    },
    "site:test"      : {".gitignore"},
    "site:weigh"     : {"bun.lock", "package.json"}
}
SOURCES = (
    ".mise/config.toml", "pyproject.toml", "src/a.py", "tests/a.py", "uv.lock"
)
TESTED = (
    ".gitattributes", ".gitignore", ".github/a.yml", "CITATION.cff",
    "LICENSE.md", "docs/a.md", "docs/bun.lock", "docs/package.json",
    "pyproject.toml", "src/a.py", "tests/a.py", "uv.lock"
)


def calls(checkout: Path) -> list[str]:
    """
    Reads each call a stand-in received in the checkout.
    """
    path = checkout / "calls"

    return path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def declared() -> set[str]:
    """
    Reads the name of each task declaring `sources`.
    """
    return {task["name"] for task in listed() if task.get("sources")}


def listed() -> list[dict]:
    """
    Reads each task `mise tasks ls` lists from the checkout.
    """
    return loads(check_output(["mise", "tasks", "ls", "--json"], cwd=ROOT, text=True))


def run_task(checkout: Path, *words: str) -> CompletedProcess[str]:
    """
    Runs `mise run --skip-tools` in the checkout, after `words`, keeping
    mise's state under the checkout.
    """
    return run(
        ["mise", "run", "--skip-tools", *words],
        capture_output = True,
        cwd            = checkout,
        env            = {
            **environ,
            "MISE_STATE_DIR"            : str(checkout / ".cache/state"),
            "MISE_TRUSTED_CONFIG_PATHS" : str(checkout)
        },
        text = True
    )


@fixture
def checkout(placed: Placer, tmp_path: Path) -> Path:
    """
    Copies `py:lint`, `py:test`, and `site:draw` into a checkout under
    `tmp_path` holding each file they read, with the settings that make mise
    compare contents, and stands in for `prose`, `pytest`, and the `vitest`
    of the checkout's `node_modules`, which append their arguments to the
    checkout's `calls` and, for `vitest`, write the files `site:draw` names
    as `outputs`.

    Returns:
        The scratch checkout's root.
    """
    root = tmp_path / "checkout"
    for name in ("py/lint", "py/test", "site/draw"):
        task = root / f".mise/tasks/{name}"
        task.parent.mkdir(exist_ok=True, parents=True)
        copy(ROOT / f".mise/tasks/{name}", task)
    for path in map(root.joinpath, {*SOURCES, *TESTED, *DRAWN}):
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text("a\n", encoding="utf-8")
    (root / ".mise/config.toml").write_text(
        MISE + dumps(
            {"task_config": CONFIG["task_config"], "settings": {"experimental": True}}
        ),
        encoding = "utf-8"
    )
    for command in ("prose", "pytest"):
        placed(f'echo "{command} $*" >> calls\n', command)
    vitest = root / "docs/node_modules/.bin/vitest"
    vitest.parent.mkdir(exist_ok=True, parents=True)
    vitest.write_text(
        '#!/bin/sh\necho "vitest $*" >> calls\n'
        "mkdir -p docs/assets/seals docs/.vitepress/lib/rendered "
        "docs/pages/figures docs/public/terrain\n"
        "touch docs/assets/seals/a.svg docs/.vitepress/lib/rendered/still-a.html "
        "docs/pages/figures/a.svg docs/public/terrain/a\n",
        encoding = "utf-8"
    )
    vitest.chmod(0o755)

    return root


def test_a_failed_run_leaves_the_next_to_run_again(checkout: Path, placed: Placer):
    """
    Asserts that a `py:lint` whose `prose` exits 1 leaves the next run, with
    nothing changed, to run it again.
    """
    placed('echo "prose $*" >> calls\nexit 1\n', "prose")

    assert run_task(checkout, "py:lint").returncode == 1
    assert run_task(checkout, "py:lint").returncode == 1
    assert len(calls(checkout)) == 2


def test_a_second_run_with_nothing_changed_runs_nothing(checkout: Path):
    """
    Asserts that `py:lint` and `py:test`, run again on a checkout whose
    sources hold, run neither stand-in a second time, print that their
    sources are up to date, and exit 0.
    """
    for task in ("py:lint", "py:test"):
        run_task(checkout, task)

    again = [run_task(checkout, task) for task in ("py:lint", "py:test")]

    assert [done.returncode for done in again] == [0, 0]
    assert all("sources up-to-date" in done.stderr for done in again)
    assert len(calls(checkout)) == 2


def test_only_the_tasks_reading_nothing_but_files_declare_sources():
    """
    Asserts that each task whose result rests on files alone declares its
    `sources`, and that the fetches, logins, `site:proof`, `docs:render`,
    and `repo:tally` declare none, since a skip would hide what they read
    besides files.
    """
    assert declared() == FRESH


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
    [
        param(["--force", "py:test"], id="forced"),
        param(["py:test", "-k", "case"], id="arguments")
    ]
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
    run_task(checkout, *words)

    assert len(calls(checkout)) == 2


@mark.parametrize("source", [param(source, id=source) for source in TESTED])
def test_test_runs_again_once_a_file_it_reads_changes(checkout: Path, source: str):
    """
    Asserts that `py:test` runs again once a file it reads changes.
    """
    run_task(checkout, "py:test")
    (checkout / source).write_text("b\n", encoding="utf-8")
    run_task(checkout, "py:test")

    assert len(calls(checkout)) == 2


@mark.parametrize("source", [param(source, id=source) for source in DRAWN])
def test_draw_runs_again_once_a_file_a_drawing_reads_changes(
    checkout : Path,
    source   : str
):
    """
    Asserts that `site:draw` runs again once a module, a font, or a page
    that a drawing reads changes, and not while they hold.
    """
    run_task(checkout, "--skip-deps", "site:draw")
    run_task(checkout, "--skip-deps", "site:draw")
    assert len(calls(checkout)) == 1

    (checkout / source).write_text("b\n", encoding="utf-8")
    run_task(checkout, "--skip-deps", "site:draw")

    assert len(calls(checkout)) == 2


@mark.parametrize("task", [param(task, id=task) for task in sorted(READS)])
def test_each_task_names_the_files_outside_its_folders_it_reads(task: str):
    """
    Asserts that `task` names among its `sources` each root file, pin, or
    font its tool reads outside the folders it covers.
    """
    sources = next(t for t in listed() if t["name"] == task)["sources"]
    assert READS[task] <= {source.removeprefix(f"{ROOT}/") for source in sources}


@mark.parametrize("suite", ["py", "site"])
def test_tests_and_coverage_read_the_same_inputs(suite: str):
    """
    Pins the shared input group of each test and coverage pair.
    """
    tasks = {task["name"]: task for task in listed()}
    assert tasks[f"{suite}:test"]["sources"] == tasks[f"{suite}:cover"]["sources"]


def test_site_build_tracks_pages_inputs_and_commit(
    checkout    : Path,
    monkeypatch : MonkeyPatch,
    placed      : Placer
):
    """
    Runs a scratch build twice and checks that an absent page, a changed
    input or a new commit invalidates it. CI still checks the supplied site.
    """
    site = checkout / ".mise/tasks/site"
    for name in ("build", "revision"):
        copy(ROOT / ".mise/tasks/site" / name, site / name)
    placed('echo "$REVISION"\n', "git")
    monkeypatch.setenv("REVISION", "first")
    monkeypatch.delenv("SITE_BUILT", raising=False)
    build = checkout / "docs/node_modules/.bin/vitepress"
    build.write_text(
        "#!/bin/sh\necho built >> ../calls\nmkdir -p .vitepress/dist/nested\n"
        "echo home > .vitepress/dist/index.html\n"
        "echo page > .vitepress/dist/nested/page.html\n"
        "echo style > .vitepress/dist/site.css\n"
        'echo "$REVISION" > .vitepress/dist/commit\n'
    )
    build.chmod(0o755)
    install = site / "install"
    install.write_text("#!/bin/sh\nexit 0\n")
    install.chmod(0o755)
    built = run_task(checkout, "site:build")
    assert built.returncode == 0, built.stderr
    assert run_task(checkout, "site:build").returncode == 0
    assert calls(checkout) == ["built"]
    (checkout / "docs/.vitepress/dist/nested/page.html").unlink()
    assert run_task(checkout, "site:build").returncode == 0
    assert len(calls(checkout)) == 2
    for count, name in enumerate(
        ("docs/.vitepress/lib/data.json", "pyproject.toml", "docs/bun.lock"),
        start = 3
    ):
        (checkout / name).write_text("changed")
        assert run_task(checkout, "site:build").returncode == 0
        assert len(calls(checkout)) == count
    monkeypatch.setenv("REVISION", "next")
    assert run_task(checkout, "site:build").returncode == 0
    assert len(calls(checkout)) == 6
    monkeypatch.setenv("SITE_BUILT", "true")
    assert run_task(checkout, "site:build").returncode == 0
    for name in ("index.html", "nested/page.html", "site.css", "files.json"):
        output = checkout / "docs/.vitepress/dist" / name
        output.rename(checkout / "held")
        assert run_task(checkout, "site:build").returncode != 0
        (checkout / "held").rename(output)
    (checkout / "docs/.vitepress/dist/commit").write_text("first")
    assert run_task(checkout, "site:build").returncode != 0
    assert len(calls(checkout)) == 6


def test_the_tasks_writing_files_name_them_as_outputs():
    """
    Asserts that `site:build`, `site:draw`, and `site:reel` name the files
    they write as `outputs`, so a missing file runs each again.
    """
    assert {"site:build", "site:draw", "site:reel"} <= written()


def written() -> set[str]:
    """
    Reads the name of each task naming its `outputs` as a list of files,
    which leaves out the `auto` record mise gives a task with `sources`
    alone.
    """
    return {task["name"] for task in listed() if isinstance(task.get("outputs"), list)}
