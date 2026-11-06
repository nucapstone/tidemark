"""
Pins that the `site:build` task builds the site unless `SITE_BUILT` is
set, and that under it the task leaves a site built from the commit checked
out in place and fails, building nothing, on a site missing or built from
another commit, beside the `🌊 Site` rows that take the site from the `🪚
Build` row.

Each case runs the task's own file from a scratch `docs/` folder, as mise
would run it past the install it depends on, behind stand-ins for `git`,
which names the commit checked out, and for `vitepress`, which prints each
argument it receives.
"""

from common.hooks import ROOT
from common.tasks import HEAD, Placer
from pathlib      import Path
from pytest       import MonkeyPatch, mark, param
from subprocess   import run

from tidemark.repo.tree import Tree


@mark.parametrize(
    ("given", "built", "status", "printed", "said"),
    [
        param(None, None, 0, "build --force\n", "", id="builds"),
        param(None, "0ldc0mm1", 0, "build --force\n", "", id="builds-over-another"),
        param("true", HEAD, 0, "", "", id="takes-this-commit"),
        param("true", None, 1, "", "No built site", id="fails-on-none"),
        param("true", "0ldc0mm1", 1, "", "comes from 0ldc0mm1", id="fails-on-another")
    ]
)
def test_the_task_builds_or_holds_the_built_site_to_the_commit(
    built       : str | None,
    given       : str | None,
    monkeypatch : MonkeyPatch,
    placed      : Placer,
    printed     : str,
    said        : str,
    status      : int,
    tmp_path    : Path
):
    """
    Pins the status, what `vitepress` receives, and what the task reports
    for what `SITE_BUILT` holds and the commit the built site names.
    """
    placed(f"echo {HEAD}\n", "git")

    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules/.bin").symlink_to(placed('echo "$@"\n', "vitepress"))

    if built:
        stamp = tmp_path / ".vitepress/dist/commit"
        stamp.parent.mkdir(parents=True)
        stamp.write_text(f"{built}\n", encoding="utf-8")

    monkeypatch.delenv("SITE_BUILT", raising=False)
    if given:
        monkeypatch.setenv("SITE_BUILT", given)

    ran = run(
        [ROOT / ".mise/tasks/site/build", "--force"],
        capture_output = True,
        cwd            = tmp_path,
        text           = True
    )

    assert (ran.returncode, ran.stdout, said in ran.stderr) == (status, printed, True)


def test_every_row_reading_the_built_site_takes_it_from_the_build_row():
    """
    Pins that each row whose task depends on `site:build` sits in the job
    that waits on the `🪚 Build` row, fetches the site that row attaches to
    the folder it attached it from, and sets `SITE_BUILT`, and that no other
    row does.
    """
    tree = Tree()
    jobs = tree.jobs[Path(".github/workflows/site.yml")]

    def artifact(job: str) -> dict:
        """
        Reads what the step of `job` handing the site between jobs names.
        """
        return next(
            step["with"]
            for step in jobs[job].steps
            if "-artifact@" in step.get("uses", "")
        )

    assert (
        {
            name
            for name, job in jobs.items()
            for task in job.tasks
            if "site:build" in tree.tasks[task].depends
        },
        jobs["built"].needs,
        [name for name, job in jobs.items() if "SITE_BUILT" in job.env],
        {key: artifact("built")[key] for key in ("name", "path")}
    ) == (
        {"built"},
        ["build"],
        ["built"],
        {key: artifact("build")[key] for key in ("name", "path")}
    )
