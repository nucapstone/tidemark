"""
Pins how the shipyard routes a job and bounds how long its container runs,
the platform it reads its host as, the name it gives each runner it mints,
the image it builds once per serve and tags by the pinned digest, the
container it starts each runner in, the doctor checks and the commands it
requires before minting, its refusal to mint while the repository reads as
public or the switch reads other than `true`, the podman machine it creates
and stops on macOS, and the runners and the switch it retires, with every
command it runs answered by `pytest-subprocess`.
"""

from collections.abc   import Callable
from common.hooks      import MISE, ROOT
from common.tasks      import Lister, TreeWriter
from contextlib        import AbstractContextManager, nullcontext
from datetime          import timedelta
from json              import dumps, loads
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from re                import fullmatch
from subprocess        import CalledProcessError
from task_io           import GhCall
from threading         import Timer
from tomllib           import loads as from_toml
from unittest.mock     import MagicMock, create_autospec

from tidemark.repo            import shipyard
from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Host, Image, PodmanMachine, Runner, Shipyard
from tidemark.repo.tree       import Tree

DIGEST = f"sha256:{'a' * 64}"
IMAGE  = Image(digest=DIGEST, name="ghcr.io/actions/actions-runner", tag="2.338.2")
BUILT  = f"localhost/shipyard:{'a' * 64}"
BUILD  = [
    "podman", "build", "--build-arg",
    f"SHIPYARD_IMAGE={IMAGE.reference}",
    "--tag", BUILT, ".mise/tasks/shipyard"
]
INSPECT = ["podman", "machine", "inspect", PodmanMachine.name]
LISTING = GhCall.listing("actions/runners").argv
SHAPED  = {
    "Mounts"    : [],
    "Resources" : {"CPUs": Shipyard.cpus, "Memory": PodmanMachine.memory}
}
MINTING = GhCall.api("actions/runners/generate-jitconfig", body={}, method="POST").argv
SWITCH_ON = "gh variable set SHIPYARD --body true"
VARIABLE  = ["gh", "variable", "list", "--json", "name,value"]
VISIBLE   = ["gh", "repo", "view", "--json", "visibility"]


@fixture
def found(monkeypatch: MonkeyPatch):
    """
    Answers every lookup of a command the shipyard starts containers through
    with a path under a folder named for that command.
    """
    monkeypatch.setattr(shipyard, "which", lambda command: f"/opt/{command}/{command}")


def page(*names: str) -> dict:
    """
    Poses one page of the repository's runners, a runner for each of
    `names`, numbered from 1 in the order given.
    """
    return {"runners": [{"id": id, "name": name} for id, name in enumerate(names, 1)]}


def variables(**values: str) -> str:
    """
    Poses the variables the repository sets, as `gh variable list` writes
    them, each of `values` under its name.
    """
    return dumps([{"name": name, "value": value} for name, value in values.items()])


@mark.parametrize(
    "os, architecture, kernel, host",
    [
        param("darwin", "arm64", "25.0.0", Host.MACOS, id="a Mac with Apple silicon"),
        param("linux", "x86_64", "6.8.0-48-generic", Host.LINUX, id="Linux"),
        param(
            "linux",
            "x86_64",
            "6.6.87.2-microsoft-standard-WSL2",
            Host.WSL,
            id = "WSL 2"
        )
    ]
)
def test_the_host_is_the_platform_the_interpreter_runs_on(
    architecture : str,
    host         : Host,
    kernel       : str,
    monkeypatch  : MonkeyPatch,
    os           : str
):
    """
    Asserts that the host reads macOS off the interpreter's platform, and
    WSL 2 apart from another Linux off the `microsoft` its kernel's release
    names.
    """
    monkeypatch.setattr(shipyard, "platform", os)
    monkeypatch.setattr(shipyard, "machine", lambda: architecture)
    monkeypatch.setattr(shipyard, "release", lambda: kernel)

    assert Host.current() is host


def test_a_runner_hands_its_configuration_to_the_variable_the_runner_reads():
    """
    Asserts that a minted runner passes its configuration as the variable
    the runner reads its arguments from, which keeps it off the command
    line.
    """
    runner = Runner(config="encoded", id=1, name="shipyard-linux-1")

    assert runner.environment == {"ACTIONS_RUNNER_INPUT_JITCONFIG": "encoded"}


def test_an_intel_mac_is_refused(monkeypatch: MonkeyPatch):
    """
    Asserts that a Mac without Apple silicon is refused, since Podman
    publishes its macOS build for Apple silicon alone.
    """
    monkeypatch.setattr(shipyard, "platform", "darwin")
    monkeypatch.setattr(shipyard, "machine", lambda: "x86_64")

    with raises(Unready, match="Apple silicon"):
        Host.current()


@mark.parametrize(
    "visibility, held, refusal, read",
    [
        param(
            "PUBLIC",
            variables(SHIPYARD="true"),
            "shipyard:retire",
            [VISIBLE],
            id = "a public repository"
        ),
        param("PRIVATE", variables(), SWITCH_ON, [VISIBLE, VARIABLE], id="no switch"),
        param(
            "PRIVATE",
            variables(SHIPYARD="false"),
            SWITCH_ON,
            [VISIBLE, VARIABLE],
            id = "the switch off"
        ),
        param(
            "PRIVATE",
            variables(OTHER="true"),
            SWITCH_ON,
            [VISIBLE, VARIABLE],
            id = "another variable true"
        )
    ]
)
def test_minting_refuses_before_it_lists_any_runner(
    fp         : FakeProcess,
    held       : str,
    read       : list[list[str]],
    refusal    : str,
    visibility : str
):
    """
    Asserts that minting stops before it lists or registers any runner while
    the repository reads as public, naming `shipyard:retire`, and where
    the repository sets no `SHIPYARD` variable or sets it to anything but
    `true`, naming the command that sets it, so a machine still serving once
    `shipyard:retire` deletes the variable mints nothing.
    """
    fp.register(VISIBLE, stdout=dumps({"visibility": visibility}))
    fp.register(VARIABLE, stdout=held)

    with raises(Unready, match=refusal):
        Shipyard(host=Host.LINUX, image=IMAGE).mint()
    assert list(fp.calls) == read


@mark.usefixtures("found")
def test_serving_on_wsl_refuses_before_minting_where_systemd_inhibit_is_missing(
    fp       : FakeProcess,
    reported : Callable[..., None]
):
    """
    Asserts that serving on WSL 2 stops at the inhibitor check where
    `systemd-inhibit` is missing, naming that check, before it holds the
    machine awake or reads anything of the repository's.
    """
    reported(
        cpuset  = "pass",
        engine  = "pass",
        inhibit = "fail",
        wsl     = "pass"
    )

    with raises(Unready, match="shipyard:inhibit: shipyard:inhibit Fix inhibit."):
        Shipyard(host=Host.WSL, image=IMAGE).serve()
    assert list(fp.calls) == [["mise", "doctor", "project", "--json"]]


@mark.usefixtures("audited")
def test_the_ci_and_site_jobs_alone_route_to_the_shipyard():
    """
    Asserts that every job of `🌊 CI` and `🌊 Site` routes to the shipyard
    and no job of another workflow does, since `🌊 Pages` and `🌊 Draft`
    hold write tokens and `🌊 Warm` fills GitHub's caches.
    """
    assert {
        path.name: {job.runs_on == Shipyard.expression(
            job.image
        ) for job in jobs.values()}
        for path, jobs in Tree().jobs.items()
    } == {
        "ci.yml"    : {True},
        "draft.yml" : {False},
        "pages.yml" : {False},
        "site.yml"  : {True},
        "warm.yml"  : {False}
    }


@mark.parametrize(
    "timeouts, longest",
    [
        param("    timeout-minutes: 20\n", 20, id="the routed job's"),
        param("", 360, id="GitHub's default")
    ]
)
def test_the_timeout_is_the_longest_a_routed_job_sets(
    longest  : int,
    timeouts : str,
    tree     : TreeWriter
):
    """
    Asserts that the timeout is the longest `timeout-minutes` a routed job
    sets, GitHub's default where it sets none, leaving out a job that names
    its image alone.
    """
    tree(
        ".github/workflows/ci.yml",
        "jobs:\n  check:\n"
        f"    runs-on: \"{Shipyard.expression('ubuntu-26.04')}\"\n{timeouts}"
        "  other:\n    runs-on: ubuntu-26.04\n    timeout-minutes: 900\n"
    )

    assert Shipyard(host=Host.LINUX, image=IMAGE).timeout == timedelta(minutes=longest)


@mark.parametrize(
    "host, vacant",
    [
        param(Host.MACOS, "shipyard-macos-2", id="the gap below a later runner"),
        param(Host.LINUX, "shipyard-linux-2", id="past the one runner"),
        param(Host.WSL, "shipyard-wsl-1", id="a host holding none")
    ]
)
def test_a_host_names_its_runner_by_the_lowest_number_no_runner_holds(
    host   : Host,
    vacant : str
):
    """
    Asserts that a runner is named for its host and the lowest number no
    runner the repository registers under that host's prefix holds.
    """
    runners = [
        Runner(id=id, name=name)
        for id, name in enumerate(
            ["shipyard-macos-1", "shipyard-linux-1", "shipyard-macos-3", "tidemark-mac"]
        )
    ]

    assert Shipyard(host=host, image=IMAGE).vacant(runners) == vacant


@mark.parametrize(
    "host, container",
    [
        param(
            Host.MACOS,
            [
                "podman", "--connection", "shipyard", "run",
                "--env", "ACTIONS_RUNNER_INPUT_JITCONFIG", "--name", "shipyard-1",
                "--rm", BUILT, "./run.sh"
            ],
            id = "macos"
        ),
        param(
            Host.LINUX,
            [
                "podman", "run", "--env", "ACTIONS_RUNNER_INPUT_JITCONFIG",
                "--cpuset-cpus", "0-3", "--env", "PYTEST_XDIST_AUTO_NUM_WORKERS=4",
                "--env", "PYTHON_CPU_COUNT=4", "--name", "shipyard-1",
                "--rm", BUILT, "./run.sh"
            ],
            id = "linux"
        )
    ]
)
def test_a_container_holds_nothing_of_the_machine_and_ends_with_its_runner(
    container : list[str],
    host      : Host
):
    """
    Asserts that a runner's container takes the runner's configuration by
    name, holds four CPUs on Linux and reaches the podman machine on macOS,
    mounts nothing, is named for the runner, and is removed once it exits.
    """
    assert Shipyard(host=host, image=IMAGE).container(
        Runner(id=1, name="shipyard-1")
    ) == container


@mark.parametrize("value", [param("true", id="true"), param("TRUE", id="in capitals")])
def test_minting_registers_the_lowest_free_name_under_the_label_alone(
    fp     : FakeProcess,
    listed : Lister,
    value  : str
):
    """
    Asserts that minting reads the repository's visibility, then the switch,
    which reads `true` whatever its case as GitHub compares it, then the
    repository's runners, and registers a just-in-time runner under the
    lowest free name in the default group, labeled `shipyard` alone.
    """
    sent = []
    fp.register(VISIBLE, stdout=dumps({"visibility": "PRIVATE"}))
    fp.register(VARIABLE, stdout=variables(SHIPYARD=value))
    listed("actions/runners", page("shipyard-linux-1"))
    fp.register(
        MINTING,
        stdin_callable = sent.append,
        stdout         = dumps(
            {
                "encoded_jit_config" : "encoded",
                "runner"             : {"id": 9, "name": "shipyard-linux-2"}
            }
        )
    )

    runner = Shipyard(host=Host.LINUX, image=IMAGE).mint()

    assert (runner.id, runner.name, runner.config.get_secret_value()) == (
        9, "shipyard-linux-2", "encoded"
    )
    assert [loads(body) for body in sent] == [
        {"name": "shipyard-linux-2", "runner_group_id": 1, "labels": ["shipyard"]}
    ]


@mark.parametrize(
    "held, takes, ending, minted",
    [
        param(
            [variables(SHIPYARD="true")] * 2,
            [None, KeyboardInterrupt],
            nullcontext(),
            2,
            id = "until the task is interrupted"
        ),
        param(
            [variables(SHIPYARD="true"), variables()],
            [None],
            raises(Unready, match=SWITCH_ON),
            1,
            id = "until retiring deletes the switch"
        )
    ]
)
def test_serving_removes_each_runner_its_container_ends_until_it_stops(
    ending      : AbstractContextManager,
    fp          : FakeProcess,
    held        : list[str],
    listed      : Lister,
    minted      : int,
    monkeypatch : MonkeyPatch,
    takes       : list
):
    """
    Asserts that serving holds the machine awake, builds the image once
    before its first mint, mints a runner and takes its job in turn, and
    asks GitHub to remove each runner once its container ends, until the
    task is interrupted, where it returns, or until the switch no longer
    reads `true` at the next mint, where it stops naming the command that
    sets the switch, having minted nothing more, as on a machine left
    serving once `shipyard:retire` runs.
    """
    readied = MagicMock()
    taken   = MagicMock(side_effect=takes)
    monkeypatch.setattr(Host, "require", lambda self: readied("require"))
    monkeypatch.setattr(Shipyard, "check", lambda self: readied("check"))
    monkeypatch.setattr(Shipyard, "take", lambda self, runner: taken(runner.name))
    fp.register(Host.LINUX.waking)
    fp.register(BUILD)
    fp.register(VISIBLE, occurrences=2, stdout=dumps({"visibility": "PRIVATE"}))
    for answer in held:
        fp.register(VARIABLE, stdout=answer)
    listed("actions/runners", page(), occurrences=2)
    fp.register(
        MINTING,
        occurrences = 2,
        stdout      = dumps(
            {
                "encoded_jit_config" : "encoded",
                "runner"             : {"id": 9, "name": "shipyard-linux-1"}
            }
        )
    )
    fp.register(GhCall.api("actions/runners/9", method="DELETE").argv, occurrences=2)

    with ending:
        Shipyard(host=Host.LINUX, image=IMAGE).serve()

    assert [call.args[0] for call in readied.call_args_list] == ["require", "check"]
    assert list(fp.calls)[:3] == [Host.LINUX.waking, BUILD, VISIBLE]
    assert (fp.call_count(Host.LINUX.waking), fp.call_count(BUILD)) == (1, 1)
    assert (
        fp.call_count(MINTING),
        taken.call_count,
        fp.call_count(GhCall.api("actions/runners/9", method="DELETE").argv)
    ) == (minted, minted, minted)


@mark.usefixtures("found")
def test_serving_mints_nothing_where_the_build_fails(
    fp       : FakeProcess,
    reported : Callable[..., None]
):
    """
    Asserts that serving stops at a build Podman fails, after the doctor
    checks and before it reads anything of the repository's or mints a
    runner.
    """
    reported()
    fp.register(Host.LINUX.waking)
    fp.register(BUILD, returncode=1)

    with raises(CalledProcessError):
        Shipyard(host=Host.LINUX, image=IMAGE).serve()
    assert list(fp.calls) == [
        ["mise", "doctor", "project", "--json"],
        Host.LINUX.waking, BUILD
    ]


@mark.parametrize(
    "host, missing, install",
    [
        param(
            Host.MACOS,
            "gvproxy, vfkit, podman",
            "Run `mise install --include-task-tools`, which installs them.",
            id = "macos"
        ),
        param(
            Host.LINUX,
            "podman",
            MISE["doctor"]["checks"]["shipyard:engine"]["hint"],
            id = "linux"
        )
    ]
)
def test_a_host_names_each_missing_command_beside_how_to_install_it(
    host        : Host,
    install     : str,
    missing     : str,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the host names every command it lacks beside the install
    the host takes, mise's install of the task's tools on macOS and the hint
    of the engine check elsewhere.
    """
    monkeypatch.setattr(shipyard, "which", lambda command: None)

    with raises(Unready) as refused:
        host.require()
    assert str(refused.value) == f"The machine lacks {missing}. {install}"


@fixture
def reported(fp: FakeProcess) -> Callable[..., None]:
    """
    Answers `mise doctor project --json` with a failing check of another
    kind beside the shipyard's checks.

    Returns:
        A function registering the report, each shipyard check it names in
        the status it is given, its description its own name and its hint
        the sentence asking to fix it.
    """

    def report(**statuses: str):
        """
        Registers the report holding the checks `statuses` names.
        """
        fp.register(
            ["mise", "doctor", "project", "--json"],
            returncode = 1,
            stdout     = dumps(
                {
                    "checks": [
                        {
                            "description" : "A login",
                            "hint"        : "Log in.",
                            "name"        : "earthdata",
                            "status"      : "fail"
                        },
                        *(
                            {
                                "description" : f"shipyard:{name}",
                                "hint"        : f"Fix {name}.",
                                "name"        : f"shipyard:{name}",
                                "status"      : status
                            }
                            for name, status in statuses.items()
                        )
                    ]
                }
            )
        )

    return report


def test_the_check_passes_where_each_shipyard_check_passed_or_was_skipped(
    reported: Callable[..., None]
):
    """
    Asserts that the check passes where each check the shipyard declares
    passed, or was skipped on a platform its `os` leaves out.
    """
    reported(cpuset="skipped", engine="pass", wsl="pass")

    Shipyard(host=Host.LINUX, image=IMAGE).check()


def test_the_check_refuses_each_shipyard_check_that_did_not_pass(
    reported: Callable[..., None]
):
    """
    Asserts that the check refuses each check the shipyard declares that
    neither passed nor was skipped, naming its description and its hint, and
    reads past a failing check of another kind.
    """
    reported(cpuset="fail", engine="pass", wsl="blocked")

    with raises(Unready) as refused:
        Shipyard(host=Host.LINUX, image=IMAGE).check()
    assert str(refused.value) == (
        "shipyard:cpuset: shipyard:cpuset Fix cpuset.\n"
        "shipyard:wsl: shipyard:wsl Fix wsl."
    )


@mark.parametrize(
    "held, deletes, removed, refused",
    [
        param(
            variables(SHIPYARD="true"),
            [["gh", "variable", "delete", "SHIPYARD"]],
            ["shipyard-macos-1"],
            ["shipyard-linux-2"],
            id = "the switch and a busy runner"
        ),
        param(
            variables(),
            [],
            ["shipyard-macos-1"],
            ["shipyard-linux-2"],
            id = "no switch"
        )
    ]
)
def test_retiring_deletes_the_switch_and_asks_github_to_remove_each_shipyard_runner(
    deletes : list[list[str]],
    fp      : FakeProcess,
    held    : str,
    listed  : Lister,
    refused : list[str],
    removed : list[str]
):
    """
    Asserts that retiring deletes the `SHIPYARD` variable where the
    repository sets it, asks GitHub to remove each runner named under the
    label alone, and names each runner GitHub removed apart from each it
    refused to.
    """
    fp.register(VARIABLE, stdout=held)
    for delete in deletes:
        fp.register(delete)
    listed(
        "actions/runners",
        page("shipyard-macos-1", "shipyard-linux-2", "tidemark-mac")
    )
    fp.register(GhCall.api("actions/runners/1", method="DELETE").argv)
    fp.register(GhCall.api("actions/runners/2", method="DELETE").argv, returncode=1)

    assert Shipyard.retire() == (removed, refused)
    assert list(fp.calls) == [
        VARIABLE,
        *deletes,
        LISTING,
        GhCall.api("actions/runners/1", method="DELETE").argv,
        GhCall.api("actions/runners/2", method="DELETE").argv
    ]


@mark.usefixtures("found")
def test_the_machine_settings_name_each_helpers_folder_and_mount_nothing():
    """
    Asserts that the machine's settings name the folder of `gvproxy` and of
    `vfkit` for Podman to find each in, beside four CPUs, the memory, the
    `applehv` provider, and no volume.
    """
    assert from_toml(PodmanMachine().configuration) == {
        "engine"  : {"helper_binaries_dir": ["/opt/gvproxy", "/opt/vfkit"]},
        "machine" : {
            "cpus"     : 4,
            "memory"   : PodmanMachine.memory,
            "provider" : "applehv",
            "volumes"  : []
        }
    }


@mark.usefixtures("found")
@mark.parametrize(
    "state, steps",
    [
        param(None, ["init", "start", "stop"], id="a machine created"),
        param("stopped", ["start", "stop"], id="a stopped machine"),
        param("running", ["stop"], id="a running machine")
    ]
)
def test_the_machine_is_created_where_missing_and_stopped_once_the_block_ends(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    state       : str | None,
    steps       : list[str],
    tmp_path    : Path
):
    """
    Asserts that the machine is created where none by its name exists,
    started where it is stopped, and stopped once the block ends, with its
    settings written where Podman is pointed at them.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "shipyard.json").write_text(dumps(SHAPED), encoding="utf-8")
    fp.register(
        INSPECT,
        **{"returncode": 125} if state is None else {
            "stdout": dumps([{"ConfigDir": {"Path": str(tmp_path)}, "State": state}])
        }
    )
    pointed = []
    for step in steps:
        fp.register(
            ["podman", "machine", step, PodmanMachine.name],
            callback = lambda process: pointed.append(
                process.kwargs["env"]["CONTAINERS_CONF_OVERRIDE"]
            )
        )

    with PodmanMachine().running():
        assert (tmp_path / PodmanMachine().settings).is_file()

    assert [call[2] for call in fp.calls if call[2] != "inspect"] == steps
    assert pointed == [str(PodmanMachine.settings.absolute())] * len(steps)


@mark.usefixtures("found")
@mark.parametrize(
    "kept",
    [
        param(SHAPED | {"Mounts": [{"Source": "/Users"}]}, id="a shared folder"),
        param(
            SHAPED | {"Resources": {"CPUs": Shipyard.cpus, "Memory": 2048}},
            id = "another memory"
        ),
        param(
            SHAPED | {"Resources": {"CPUs": 2, "Memory": PodmanMachine.memory}},
            id = "other CPUs"
        )
    ]
)
def test_a_machine_of_another_shape_is_refused(
    fp          : FakeProcess,
    kept        : dict,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a machine by the shipyard's name sharing a folder of the
    Mac's, or holding other memory or other CPUs, is refused before it
    starts.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "shipyard.json").write_text(dumps(kept), encoding="utf-8")
    fp.register(
        INSPECT,
        stdout = dumps([{"ConfigDir": {"Path": str(tmp_path)}, "State": "stopped"}])
    )

    with raises(Unready, match="podman machine rm shipyard"), PodmanMachine().running():
        pass
    assert list(fp.calls) == [INSPECT]


@mark.parametrize(
    "printed, started",
    [
        param(
            ["Listening for Jobs", "2026-10-27 17:09:37Z: Running job: Audit"],
            True,
            id = "a job"
        ),
        param(["Listening for Jobs"], False, id="no job")
    ]
)
def test_a_container_is_stopped_once_it_outlives_the_timeout_past_its_job_starting(
    capsys      : CaptureFixture,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    printed     : list[str],
    started     : bool
):
    """
    Asserts that taking a job prints what the runner prints and starts the
    stop that ends the container `timeout` after the runner's `Running job`
    line, never before that line, and cancels the stop once the container
    ends.
    """
    timer = create_autospec(Timer)
    timer.return_value.ident = None
    monkeypatch.setattr(shipyard, "Timer", timer)
    monkeypatch.setattr(Shipyard, "timeout", timedelta(minutes=15))
    yard   = Shipyard(host=Host.LINUX, image=IMAGE)
    runner = Runner(config="encoded", id=1, name="shipyard-linux-1")
    fp.register(yard.container(runner), stdout=printed)

    yard.take(runner)

    assert capsys.readouterr().out.splitlines() == printed
    assert timer.call_args.args[0] == 900
    assert timer.call_args.args[2] == [["podman", "stop", "shipyard-linux-1"]]
    assert (timer.return_value.start.called, timer.return_value.cancel.called) == (
        started, True
    )


def test_the_containerfile_starts_from_the_image_the_build_passes():
    """
    Asserts that the Containerfile takes its base from the variable the
    build passes, holding no image of its own.
    """
    assert [
        line
        for line in (
            (ROOT / Shipyard.containerfile)
            .read_text(encoding="utf-8")
            .splitlines()
        )
        if line.startswith(("ARG", "FROM"))
    ] == [f"ARG {Image.variable}", f"FROM ${{{Image.variable}}}"]


@mark.parametrize(
    "image, built",
    [
        param(IMAGE, BUILT, id="the pinned digest"),
        param(
            IMAGE.model_copy(update={"digest": f"sha256:{'b' * 64}", "tag": "2.339.0"}),
            f"localhost/shipyard:{'b' * 64}",
            id = "a lifted pin"
        ),
        param(
            IMAGE.model_copy(update={"tag": "latest"}),
            BUILT,
            id = "another tag on the same digest"
        )
    ]
)
def test_the_built_image_is_tagged_by_the_pinned_digest_alone(built: str, image: Image):
    """
    Asserts that the built image takes the hex of the pinned image's digest
    as its tag under the label, which a lifted pin changes and another tag
    on the same digest leaves as it stands.
    """
    assert Shipyard(host=Host.LINUX, image=image).built == built


@mark.parametrize(
    "host, build",
    [
        param(
            Host.MACOS,
            ["podman", "--connection", "shipyard", *BUILD[1:]],
            id = "macos"
        ),
        param(Host.LINUX, BUILD, id="linux")
    ]
)
def test_the_build_passes_the_pinned_image_and_tags_the_built_one(
    build : list[str],
    fp    : FakeProcess,
    host  : Host
):
    """
    Asserts that the build passes the pinned image to the Containerfile
    under the variable mise sets for the task, tags the image the shipyard
    serves, and reaches the podman machine on macOS.
    """
    fp.register(build)

    Shipyard(host=host, image=IMAGE).build()

    assert list(fp.calls) == [build]


def test_the_expression_routes_to_the_label_while_the_variable_reads_true():
    """
    Asserts that the expression names the shipyard's label while the
    repository variable reads `true` and falls back on the image it is
    given.
    """
    assert Shipyard.expression("ubuntu-26.04") == (
        "${{ vars.SHIPYARD == 'true' && 'shipyard' || 'ubuntu-26.04' }}"
    )


def test_the_image_reads_back_as_the_reference_it_was_read_from():
    """
    Asserts that an image read from its reference names its address, its
    tag, and its digest, and writes the same reference back.
    """
    reference = f"ghcr.io/actions/actions-runner:2.338.2@{DIGEST}"

    assert (
        Image.read(reference),
        Image.read(reference).reference
    ) == (IMAGE, reference)


@mark.parametrize(
    "host, waking",
    [
        param(Host.MACOS, ["caffeinate", "-i", "-w", "4321"], id="macos"),
        param(
            Host.LINUX,
            [
                "systemd-inhibit", "--what=idle:sleep", "--who=shipyard:serve",
                "--why=A runner waits for a job", "tail", "--pid=4321",
                "-f", "/dev/null"
            ],
            id = "linux"
        )
    ]
)
def test_the_host_holds_the_machine_awake_until_the_task_ends(
    host        : Host,
    monkeypatch : MonkeyPatch,
    waking      : list[str]
):
    """
    Asserts that the command holding the machine awake waits on the task's
    own process, so it ends with the task however the task ends.
    """
    monkeypatch.setattr(shipyard, "getpid", lambda: 4321)

    assert host.waking == waking


def test_the_repository_pins_the_runner_image_by_its_release_and_its_digest():
    """
    Asserts that `.mise/config.toml` pins GitHub's runner image at a runner
    release by the SHA-256 digest of its index, which Podman pulls exactly.
    """
    image = Image.pinned(MISE)

    assert (
        image.name,
        bool(fullmatch(r"\d+\.\d+\.\d+", image.tag)),
        bool(fullmatch(r"sha256:[0-9a-f]{64}", image.digest))
    ) == ("ghcr.io/actions/actions-runner", True, True)


def test_the_shipyard_reads_the_host_and_the_image_mise_sets(monkeypatch: MonkeyPatch):
    """
    Asserts that the shipyard the task serves reads the platform it runs on
    and the image the variable mise sets for the task names.
    """
    monkeypatch.setenv(Image.variable, IMAGE.reference)
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: Host.LINUX))

    assert Shipyard.read() == Shipyard(host=Host.LINUX, image=IMAGE)
