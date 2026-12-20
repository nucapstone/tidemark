"""
Pins what a check in `mise doctor project` that runs through `uv run`
reports on a clone that has not built `.venv`, which is a failure that
leaves the clone as it found it, the checks each of them waits on, and the
settings and workflow rows that hold the clone and CI to the tools they
declare.

Each case runs its check out of `.mise/config.toml` as a `Command`, so a
case cannot drift from the declaration it is about.
"""

from common.repo import Command, MISE, ROOT
from pathlib     import Path
from pytest      import mark, param

from tidemark.tooling.repo.tree import Tree

pytestmark = mark.reads()


@mark.parametrize(
    "check",
    [param(
        check,
        id = name
    ) for name, check in Command.checks().items() if "uv run" in check.run
        and "depends" not in MISE["doctor"]["checks"][name]]
)
def test_a_check_running_uv_fails_a_clone_without_a_venv(
    check    : Command,
    tmp_path : Path
):
    """
    Pins that each check running `uv run` with no check to wait on fails
    a clone carrying the manifest but no `.venv`, and leaves no `.venv`
    behind, since `uv run` creates a missing project environment even under
    `--no-sync` and a doctor check only inspects the machine.
    """
    (ROOT / "pyproject.toml").copy_into(tmp_path)

    assert (check.ran(tmp_path).returncode, (tmp_path / ".venv").exists()) == (1, False)


def test_hk_installs_only_where_available_and_keeps_both_caches_in_the_checkout():
    """
    Keeps Intel Mac installs independent of hk and both of its caches local.
    """
    assert MISE["tools"]["aqua:jdx/hk"]["os"] == ["linux", "macos/arm64"]
    assert MISE["env"]["HK_CACHE_DIR"] == "{{config_root}}/.cache/hk"
    assert MISE["env"]["HK_PKL_CACHE_DIR"] == "{{config_root}}/.cache/pkl"


def test_jq_is_pinned_and_locked_for_each_platform_the_lockfile_records():
    """
    Pins that `.mise/config.toml` pins `jq` and that the lockfile records it
    for every platform it records for `gh`.
    """
    locked = Tree().parsed(".mise/mise.lock")["tools"]

    assert "aqua:jqlang/jq" in MISE["tools"]
    assert locked["aqua:jqlang/jq"][0].keys() == locked["gh"][0].keys()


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
    mise reports it as blocked rather than failed.
    """
    assert sorted(MISE["doctor"]["checks"][name]["depends"]) == depends


def test_only_the_venv_check_guards_itself_with_a_test_of_the_venv():
    """
    Pins that no check but `venv` opens on `test -d .venv`, since each other
    check that reads `.venv` waits on `venv` instead.
    """
    assert not {
        name for name, check in MISE["doctor"]["checks"].items()
        if name != "venv" and "test -d .venv" in check["run"]
    }


@mark.parametrize(
    "tools",
    [
        param(
            next(
                row["tools"] for row in Tree().jobs[
                    Path(".github/workflows/ci.yml")
                ]["check"].matrix if row["name"] == "🤿 Suite"
            ),
            id = "suite"
        ),
        param(
            Tree().jobs[Path(".github/workflows/site.yml")]["build"].env["TOOLS"],
            id = "site"
        )
    ]
)
def test_each_row_whose_tests_or_provisioning_start_jq_installs_it(tools: str):
    """
    Pins that the tool subset of the `🤿 Suite` row, whose `lock:check`
    tests start `jq`, and of the `🌊 Site` rows, whose provisioning reads
    `package.json` through it, names the pinned `jq`.
    """
    assert "aqua:jqlang/jq" in tools.split()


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
    assert steps["uv sync --locked --no-install-project"]["if"] == "${{ matrix.bare }}"
    assert steps["${{ matrix.command }}"]["env"]["UV_NO_SYNC"] == (
        "${{ matrix.bare && 1 || 0 }}"
    )


def test_the_tasks_compare_the_contents_of_their_sources():
    """
    Pins that `task.source_freshness_hash_contents` is set, so a task
    declaring `sources` reruns on a change of contents alone.
    """
    assert MISE["settings"]["task"]["source_freshness_hash_contents"] is True


@mark.parametrize(
    "workflow, job",
    [
        param("ci.yml", "check", id="ci-check"),
        param("ci.yml", "clone", id="ci-clone"),
        param("site.yml", "build", id="site-build"),
        param("site.yml", "check", id="site-check"),
        param("site.yml", "built", id="site-built")
    ]
)
def test_each_row_runs_its_task_to_the_end_and_attaches_the_report(
    job      : str,
    workflow : str
):
    """
    Pins that the job starts its command through `mise run -c --report-file`
    and attaches that report as an artifact even where the command failed.
    """
    steps = Tree().jobs[Path(".github/workflows", workflow)][job].steps

    assert any(
        "run -c --report-file" in step.get("run", "") for step in steps
    )
    assert all(
        row["command"].startswith("mise run ")
        for row in Tree().jobs[Path(".github/workflows", workflow)][job].matrix
    )
    assert all(
        step["run"] == 'mise run -c --report-file "$REPORT" ${COMMAND#mise run }'
        for step in steps if "COMMAND" in step.get("env", {})
    )
    assert any(
        step.get("uses", "").startswith("actions/upload-artifact")
        and "report.json"  in step["with"]["path"]
        and "!cancelled()" in step["if"]
        for step in steps
    )


def test_the_venv_hint_clears_the_environment_before_syncing():
    """
    Pins that the `venv` check's hint runs `uv venv --clear` ahead of `uv
    sync`, since `uv sync` alone keeps a `.venv` whose interpreter still
    meets `requires-python`.
    """
    hint = MISE["doctor"]["checks"]["venv"]["hint"]
    assert hint.index("uv venv --clear") < hint.index("uv sync")
