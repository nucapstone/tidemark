"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, MISE, ROOT
from pathlib      import Path
from pytest       import mark, param

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads()


@mark.parametrize(
    "check",
    [param(
        check,
        id = name
    ) for name, check in Command.checks().items()
        if "uv run" in check.run and not MISE["doctor"]["checks"][name].get("depends")]
)
def test_a_check_running_uv_fails_a_clone_without_a_venv(
    check    : Command,
    tmp_path : Path
):
    """
    Pins that each check running `uv run` with no check to wait on fails a
    clone carrying the manifest but no `.venv`, and leaves no `.venv` behind, since `uv run` creates a missing project
    environment even under `--no-sync` and a doctor check only inspects
    the machine.
    """
    (ROOT / "pyproject.toml").copy_into(tmp_path)

    assert (check.ran(tmp_path).returncode, (tmp_path / ".venv").exists()) == (1, False)


def test_the_venv_hint_clears_the_environment_before_syncing():
    """
    Pins that the `venv` check's hint runs `uv venv --clear` ahead of `uv
    sync`, since `uv sync` alone keeps a `.venv` whose interpreter still
    meets `requires-python`.
    """
    hint = MISE["doctor"]["checks"]["venv"]["hint"]
    assert hint.index("uv venv --clear") < hint.index("uv sync")


@mark.parametrize(
    "name, depends",
    [
        param("aviso", ["venv"], id="aviso"),
        param("earthdata", ["urs", "venv"], id="earthdata"),
        param("lockfile", ["jq"], id="lockfile")
    ]
)
def test_a_check_waits_on_the_checks_it_reads_the_machine_through(
    depends : list[str],
    name    : str
):
    """
    Pins that the check names each check whose failure it would repeat, so
    mise reports it as blocked rather than failed, and that no `uv run`
    check but `venv` guards itself with a `test -d .venv` prefix.
    """
    checks = MISE["doctor"]["checks"]

    assert sorted(checks[name]["depends"]) == depends
    assert not {
        other for other, check in checks.items()
        if other != "venv" and "test -d .venv" in check["run"]
    }


def test_the_tasks_compare_the_contents_of_their_sources():
    """
    Pins that `task.source_freshness_hash_contents` is set, so a task
    declaring `sources` reruns on a change of contents alone.
    """
    assert MISE["settings"]["task"]["source_freshness_hash_contents"] is True


def test_jq_is_pinned_and_locked_for_each_platform_the_lockfile_records():
    """
    Pins that `.mise/config.toml` pins `jq` and that the lockfile records
    it for every platform it records for `gh`.
    """
    locked = Tree().parsed(".mise/mise.lock")["tools"]

    assert "aqua:jqlang/jq" in MISE["tools"]
    assert locked["aqua:jqlang/jq"][0].keys() == locked["gh"][0].keys()


@mark.parametrize("workflow", ["ci.yml", "site.yml"])
def test_each_row_runs_its_task_to_the_end_and_attaches_the_report(workflow: str):
    """
    Pins that each job running a matrix row's command starts it through
    `mise run -c --report-file` and attaches that report as an artifact
    even where the row failed.
    """
    jobs = Tree().jobs[Path(".github/workflows", workflow)]
    runs = [
        job for job in jobs.values() if any(
            step.get("env", {}).get("COMMAND") for step in job.steps
        )
    ]

    assert runs
    for job in runs:
        assert any(
            step.get("run", "").startswith('mise run -c --report-file "$REPORT"')
            for step in job.steps
        )
        assert any(
            step.get("uses", "").startswith("actions/upload-artifact")
            and "report.json" in step["with"]["path"]
            and "!cancelled()" in step["if"]
            for step in job.steps
        )


def test_the_prose_row_syncs_without_installing_the_project():
    """
    Pins that the `🪻 Prose` row syncs `.venv` through `uv sync --locked
    --no-install-project` and lints with `uv run` syncing nothing further.
    """
    check = Tree().jobs[Path(".github/workflows/ci.yml")]["check"]
    row   = next(row for row in check.matrix if row["name"] == "🪻 Prose")
    steps = {step["name"]: step for step in check.steps}

    assert row["bare"] is True
    assert steps["uv sync --locked --no-install-project"]["run"] == (
        "uv sync --locked --no-install-project"
    )
    assert "UV_NO_SYNC" in steps["${{ matrix.command }}"]["env"]
