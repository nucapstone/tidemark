"""
Pins the `gh` commands the attach task sends, covering each tar it uploads
to the draft carrying the version, each it leaves because the draft already
holds it, and the version no draft carries, with every `gh` command answered
by `pytest-subprocess`, so no test reaches GitHub. It also pins the jobs of
the `🌊 Data` workflow that runs the task, the tars they pack, and the cache
the provisioning action restores for them.
"""

import sys

from common.tasks      import Lister, TaskLoader
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from types             import ModuleType

from tidemark.repo.tree        import Tree
from tidemark.storage.releases import Pack


@fixture
def attach(load_task: TaskLoader) -> ModuleType:
    """
    Loads the attach task as a module.
    """
    return load_task(".mise/tasks/gha/attach.py")


@fixture
def tars(tmp_path: Path) -> Path:
    """
    Writes the tars `tidemark pack` writes into one directory, the
    Unsmoothed file's in two pieces.
    """
    for name in (
        "coops.tar.zst", "erddap.tar.zst",
        "swot-expert.tar.zst", "swot-l3-unsmoothed.tar.zst",
        "swot-unsmoothed.tar.zst.1", "swot-unsmoothed.tar.zst.2"
    ):
        (tmp_path / name).write_bytes(name.encode())

    return tmp_path


def test_attaching_reads_the_version_and_the_directory_from_the_command_line(
    attach      : ModuleType,
    monkeypatch : MonkeyPatch,
    tars        : Path
):
    """
    Asserts that the task reads the version and then the directory from its
    command line.
    """
    monkeypatch.setattr(sys, "argv", ["attach.py", "0.4.0", str(tars)])

    assert attach.Attachment.read() == attach.Attachment(
        directory = tars,
        version   = "0.4.0"
    )


@mark.parametrize(
    "releases",
    [
        param([], id="no release"),
        param([False], id="published")
    ]
)
def test_attaching_to_a_version_no_draft_carries_uploads_nothing(
    attach   : ModuleType,
    fp       : FakeProcess,
    listed   : Lister,
    releases : list[bool],
    tars     : Path
):
    """
    Asserts that where no draft carries the version, as before the draft
    exists or once its release is published, the task stops before it
    uploads anything.
    """
    listed(
        "releases",
        [
            {
                "draft"            : draft,
                "html_url"         : "u",
                "tag_name"         : "0.4.0",
                "target_commitish" : "main",
                "assets"           : []
            }
            for draft in releases
        ]
    )

    with raises(SystemExit, match="No draft carries 0.4.0"):
        attach.Attachment(directory=tars, version="0.4.0").apply()

    assert len(fp.calls) == 1


def test_attaching_uploads_each_tar_the_draft_lacks_and_leaves_the_rest(
    attach : ModuleType,
    capsys : CaptureFixture[str],
    fp     : FakeProcess,
    listed : Lister,
    tars   : Path
):
    """
    Asserts that each tar the draft carrying the version does not hold is
    uploaded through `gh release upload` without `--clobber`, each piece of
    a tar as a file of its own, in the order of their names, and that each
    it already holds is left as it is, with a line for each.
    """
    listed(
        "releases",
        [
            {
                "draft"            : True,
                "html_url"         : "u",
                "tag_name"         : "0.4.0",
                "target_commitish" : "main",
                "assets"           : [{"name": "erddap.tar.zst"}]
            }
        ]
    )
    fp.register(
        ["gh", "release", "upload", "0.4.0", fp.any(max=1, min=1)],
        occurrences = 5
    )

    attach.Attachment(directory=tars, version="0.4.0").apply()

    assert list(fp.calls)[1:] == [
        ["gh", "release", "upload", "0.4.0", str(tars / name)]
        for name in (
            "coops.tar.zst", "swot-expert.tar.zst", "swot-l3-unsmoothed.tar.zst",
            "swot-unsmoothed.tar.zst.1", "swot-unsmoothed.tar.zst.2"
        )
    ]
    assert capsys.readouterr().out.splitlines() == [
        "attached coops.tar.zst to 0.4.0", "0.4.0 already holds erddap.tar.zst",
        "attached swot-expert.tar.zst to 0.4.0",
        "attached swot-l3-unsmoothed.tar.zst to 0.4.0",
        "attached swot-unsmoothed.tar.zst.1 to 0.4.0",
        "attached swot-unsmoothed.tar.zst.2 to 0.4.0"
    ]


@mark.parametrize(
    "job, permissions, environment, restores, secrets",
    [
        param("gauges", {"contents": "read"}, None, ["false"], [], id="gauges"),
        *(
            param(
                job,
                {"contents": "read"},
                "earthdata",
                ["false"],
                ["EARTHDATA_PASSWORD", "EARTHDATA_USERNAME"],
                id = job
            )
            for job in ("expert", "unsmoothed")
        ),
        param(
            "level3",
            {"contents": "read"},
            "aviso",
            ["false"],
            ["TIDEMARK_AVISO_PASSWORD", "TIDEMARK_AVISO_USERNAME"],
            id = "level3"
        ),
        param("attach", {"contents": "write"}, None, [], [], id="attach"),
        param(
            "sweep",
            {"actions": "write", "contents": "read"},
            None,
            [],
            [],
            id = "sweep"
        )
    ]
)
def test_each_data_job_holds_only_the_permissions_and_the_secrets_it_reads(
    environment : str | None,
    job         : str,
    permissions : dict[str, str],
    restores    : list[str],
    secrets     : list[str]
):
    """
    Asserts that each fetch job of the `🌊 Data` workflow reads `contents`
    alone and passes the provisioning action `restore: 'false'`, that the
    two Level 2 jobs alone run in the `earthdata` environment and read the
    Earthdata username and password from its secrets, as the Level 3 job
    alone does in the `aviso` environment with the AVISO+ pair, and that
    the job attaching the tars alone holds `contents: write`, and the job
    deleting the run's artifacts alone `actions: write`, each provisioning
    nothing.
    """
    declared = Tree().workflows[Path(".github/workflows/data.yml")][job]
    steps    = declared["steps"]

    assert (declared["permissions"], declared.get("environment")) == (
        permissions, environment
    )
    assert [
        step["with"]["restore"]
        for step in steps
        if step.get("uses") == "$/.github/actions/provision"
    ] == restores
    assert sorted(
        name
        for step in steps
        for name, value in step.get("env", {}).items()
        if "secrets." in value
    ) == secrets


def test_the_attach_job_waits_on_every_fetch_job():
    """
    Asserts that the job attaching the tars starts only once every fetch job
    has finished, so it attaches every source's tar or none.
    """
    assert Tree().workflows[Path(".github/workflows/data.yml")]["attach"]["needs"] == [
        "gauges", "expert", "unsmoothed", "level3"
    ]


def test_the_fetch_jobs_pack_the_tar_of_every_source_a_release_carries():
    """
    Asserts that the fetch jobs of the `🌊 Data` workflow pack, between
    them, the tar of every `Pack` once, the ERDDAP gauges' included.
    """
    jobs   = Tree().workflows[Path(".github/workflows/data.yml")]
    packed = [
        name
        for job in jobs["attach"]["needs"]
        for step in jobs[job]["steps"]
        if step.get("run", "").startswith("mise run data:pack -- ")
        for name in step["run"].removeprefix("mise run data:pack -- ").split()
        if not name.startswith("--")
    ]

    assert sorted(packed) == sorted(pack.value for pack in Pack)


def test_the_provisioning_action_restores_no_cache_where_its_restore_is_false():
    """
    Asserts that the provisioning action turns the mise action's `cache` off
    wherever its `restore` input is `'false'`, as each `🌊 Data` fetch job
    passes it.
    """
    steps = Tree().parsed(".github/actions/provision/action.yml")["runs"]["steps"]

    assert [
        step["with"]["cache"] for step in steps if "mise-action" in step.get("uses", "")
    ] == ["${{ inputs.restore != 'false' }}"]


def test_the_sweep_job_deletes_the_runs_artifacts_once_the_attach_job_succeeds():
    """
    Asserts that the job deleting the run's artifacts waits on the job
    attaching their tars alone, so an attach that fails leaves the artifacts
    for a rerun of that job, and that it names the run it sweeps.
    """
    declared = Tree().workflows[Path(".github/workflows/data.yml")]["sweep"]

    assert (declared["needs"], [step.get("run") for step in declared["steps"]]) == (
        ["attach"],
        [None, 'python3 .mise/tasks/gha/sweep.py "$RUN"']
    )


@mark.parametrize(
    "job, runs",
    [
        param(
            "expert",
            [
                "mise run data:fetch:swot -- --variant expert --yes",
                "mise run data:pack -- swot-expert"
            ],
            id = "expert"
        ),
        param(
            "unsmoothed",
            [
                "mise run data:fetch:swot -- --yes",
                "mise run data:pack -- swot-unsmoothed --remove"
            ],
            id = "unsmoothed"
        ),
        param(
            "level3",
            [
                "mise run data:fetch:swot -- l3 --yes",
                "mise run data:pack -- swot-l3-unsmoothed"
            ],
            id = "level3"
        )
    ]
)
def test_each_swot_job_fetches_and_packs_one_file_past_the_prompt(
    job  : str,
    runs : list[str]
):
    """
    Asserts that each SWOT job of the `🌊 Data` workflow fetches with
    `--yes`, so it answers the prompt a gigabyte of passes raises, and
    packs the tar of one file alone: the Expert job fetching the Expert file
    alone, the Unsmoothed job both Level 2 files, since its samples read
    the Expert parts, packing under `--remove` so the runner never holds the
    file and its tar whole at once, and the Level 3 job the Level 3 file.
    """
    steps = Tree().workflows[Path(".github/workflows/data.yml")][job]["steps"]

    assert [step["run"] for step in steps if "run" in step] == runs
