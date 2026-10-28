"""
Pins how the shipyard routes a job and bounds how long its container runs,
the platform it reads its host as, how much of the host it takes and how
many runners it keeps waiting at once, the name it gives each runner it
mints, the image it builds once per serve and tags by the pinned digest, the
container it starts each runner in, the doctor checks and the commands it
requires before minting, its refusal to mint while the repository reads as
public or the switch reads other than `true`, the podman machine it creates,
reshapes, and stops on macOS, the pod it creates and removes on Linux and
WSL 2, and the runners and the switch it retires, with every command it runs
answered by `pytest-subprocess`.
"""

from asyncio           import CancelledError, Event, create_task, run, sleep
from collections.abc   import Awaitable, Callable
from common.hooks      import MISE, ROOT
from common.tasks      import Lister, TreeWriter
from contextlib        import AbstractContextManager, nullcontext, suppress
from datetime          import timedelta
from json              import dumps, loads
from pathlib           import Path
from pydantic          import ValidationError
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.process_dispatcher import ProcessDispatcher
from re         import fullmatch
from subprocess import CalledProcessError
from task_io    import GhCall
from time       import sleep as pause
from tomllib    import loads as from_toml

from tidemark.repo            import shipyard
from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Capacity, Host, Image, PodmanMachine, PodmanPod, Runner, Shipyard
from tidemark.repo.tree       import Tree

CAPACITY = Capacity(cpus=4, memory=8192, runners=2)
DIGEST   = f"sha256:{'a' * 64}"
IMAGE    = Image(digest=DIGEST, name="ghcr.io/actions/actions-runner", tag="2.338.2")
BUILT    = f"localhost/shipyard:{'a' * 64}"
BUILD    = [
    "podman", "build", "--build-arg",
    f"SHIPYARD_IMAGE={IMAGE.reference}",
    "--tag", BUILT, ".mise/tasks/shipyard"
]
INSPECT = ["podman", "machine", "inspect", PodmanMachine.name]
LISTING = GhCall.listing("actions/runners").argv
MINTING = GhCall.api("actions/runners/generate-jitconfig", body={}, method="POST").argv
POD     = [
    "podman", "pod", "create", "--replace", "--share=none",
    "--cpuset-cpus=0-3", "--memory=8192m", "--name", PodmanPod.name
]
RESHAPE   = ["--cpus=4", "--memory=8192"]
RUNNER    = Runner(config="encoded", id=1, name="shipyard-linux-1")
STOP      = ["podman", "stop", "--ignore", RUNNER.name]
SWITCH_ON = "gh variable set SHIPYARD --body true"
UNPOD     = ["podman", "pod", "rm", "--force", PodmanPod.name]
VARIABLE  = ["gh", "variable", "list", "--json", "name,value"]
VISIBLE   = ["gh", "repo", "view", "--json", "visibility"]


@fixture
def found(monkeypatch: MonkeyPatch):
    """
    Answers every lookup of a command the shipyard starts containers through
    with a path under a folder named for that command.
    """
    monkeypatch.setattr(shipyard, "which", lambda command: f"/opt/{command}/{command}")


@fixture
def spawned(fp: FakeProcess, monkeypatch: MonkeyPatch) -> FakeProcess:
    """
    Answers each command the shipyard starts through asyncio from `fp`,
    which replaces `asyncio.create_subprocess_exec` but leaves the name the
    module imports from asyncio bound to the original.

    Returns:
        The `fp` that answers those commands.
    """
    monkeypatch.setattr(
        shipyard,
        "create_subprocess_exec",
        ProcessDispatcher.async_exec
    )
    return fp


async def ending(taken: list[str]):
    """
    Ends a job as it starts.
    """


def variables(**values: str) -> str:
    """
    Poses the variables the repository sets, as `gh variable list` writes
    them, each of `values` under its name.
    """
    return dumps([{"name": name, "value": value} for name, value in values.items()])


def page(*names: str) -> dict:
    """
    Poses one page of the repository's runners, a runner for each of
    `names`, numbered from 1 in the order given.
    """
    return {"runners": [{"id": id, "name": name} for id, name in enumerate(names, 1)]}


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


async def stopping(taken: list[str]):
    """
    Holds a job until the task stops, which the last of `taken` stops.
    """
    if len(taken) < CAPACITY.runners:
        await Event().wait()
    raise KeyboardInterrupt


def test_a_container_is_stopped_once_the_task_stops(spawned: FakeProcess):
    """
    Asserts that a container still waiting for a job once the task stops is
    stopped before the stop reaches past the job's runner.
    """
    spawned.register(yard().container(RUNNER), stdout=["Listening for Jobs"], wait=0)
    spawned.register(STOP)

    async def stopped():
        """
        Stops taking the job once its container starts.
        """
        taking = create_task(yard().take(RUNNER))
        await sleep(0)
        taking.cancel()
        await taking

    with raises(CancelledError):
        run(stopped())
    assert spawned.call_count(STOP) == 1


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
        yard().mint()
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
        yard(Host.WSL).serve()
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

    assert yard().timeout == timedelta(minutes=longest)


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

    assert yard(host).vacant(runners) == vacant


@mark.parametrize(
    "host, container",
    [
        param(
            Host.MACOS,
            [
                "podman", "--connection", "shipyard",
                "run", "--env", "ACTIONS_RUNNER_INPUT_JITCONFIG",
                "--env", "PYTEST_XDIST_AUTO_NUM_WORKERS=4", "--env",
                "PYTHON_CPU_COUNT=4", "--name", RUNNER.name,
                "--rm", BUILT, "./run.sh"
            ],
            id = "macos"
        ),
        param(
            Host.LINUX,
            [
                "podman", "run", "--env",
                "ACTIONS_RUNNER_INPUT_JITCONFIG", "--env",
                "PYTEST_XDIST_AUTO_NUM_WORKERS=4", "--env",
                "PYTHON_CPU_COUNT=4", "--pod",
                "shipyard", "--name",
                RUNNER.name, "--rm",
                BUILT, "./run.sh"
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
    name, reads the shipyard's CPUs as the count its workers and Python
    take, joins the pod holding it to those CPUs on Linux and reaches the
    podman machine on macOS, mounts nothing, is named for the runner, and is
    removed once it exits.
    """
    assert yard(host).container(RUNNER) == container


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

    runner = yard().mint()

    assert (runner.id, runner.name, runner.config.get_secret_value()) == (
        9, "shipyard-linux-2", "encoded"
    )
    assert [loads(body) for body in sent] == [
        {"name": "shipyard-linux-2", "runner_group_id": 1, "labels": ["shipyard"]}
    ]


@fixture
def serving(fp: FakeProcess, listed: Lister, monkeypatch: MonkeyPatch) -> list[str]:
    """
    Readies serving on Linux past the commands it requires and its doctor
    checks, answering its wake lock, its pod, and its build, and GitHub
    answering as a private repository listing no runner for each of
    `CAPACITY`'s runners, minting each as runner 9, and removing it.

    Returns:
        The order serving ran in, the readiness checks first, then the pod's
        creation, each removal GitHub was asked for, and the pod's removal.
    """
    ran = []
    monkeypatch.setattr(Host, "require", lambda self: ran.append("require"))
    monkeypatch.setattr(Shipyard, "check", lambda self: ran.append("check"))
    fp.register(Host.LINUX.waking)
    fp.register(POD, callback=lambda process: ran.append("open"))
    fp.register(BUILD)
    fp.register(UNPOD, callback=lambda process: ran.append("close"))
    fp.register(
        VISIBLE,
        occurrences = 2 * CAPACITY.runners,
        stdout      = dumps({"visibility": "PRIVATE"})
    )
    listed("actions/runners", page(), occurrences=CAPACITY.runners)
    fp.register(
        MINTING,
        occurrences = CAPACITY.runners,
        stdout      = dumps(
            {
                "encoded_jit_config" : "encoded",
                "runner"             : {"id": 9, "name": "shipyard-linux-1"}
            }
        )
    )
    fp.register(
        GhCall.api("actions/runners/9", method="DELETE").argv,
        callback    = lambda process: ran.append("remove"),
        occurrences = CAPACITY.runners
    )
    return ran


def test_a_runner_hands_its_configuration_to_the_variable_the_runner_reads():
    """
    Asserts that a minted runner passes its configuration as the variable
    the runner reads its arguments from, which keeps it off the command
    line.
    """
    assert RUNNER.environment == {"ACTIONS_RUNNER_INPUT_JITCONFIG": "encoded"}


def test_an_intel_mac_is_refused(monkeypatch: MonkeyPatch):
    """
    Asserts that a Mac without Apple silicon is refused, since Podman
    publishes its macOS build for Apple silicon alone.
    """
    monkeypatch.setattr(shipyard, "platform", "darwin")
    monkeypatch.setattr(shipyard, "machine", lambda: "x86_64")

    with raises(Unready, match="Apple silicon"):
        Host.current()


def test_runners_mint_one_at_a_time(monkeypatch: MonkeyPatch):
    """
    Asserts that the runners waiting at once mint one after another, so no
    two read the same runners and take one name, each runner ending at its
    own refused mint.
    """
    minting, peaks = [], []

    def mint(self: Shipyard) -> Runner:
        """
        Records how many mints are under way once this one starts, then
        refuses it.
        """
        minting.append(self)
        peaks.append(len(minting))
        pause(0.01)
        minting.pop()
        raise Unready("Refused.")

    monkeypatch.setattr(Shipyard, "mint", mint)

    with raises(Unready, match="Refused."):
        run(yard(capacity=CAPACITY.model_copy(update={"runners": 3})).waiting())
    assert peaks == [1, 1, 1]


@mark.parametrize(
    "job, readings, outcome",
    [
        param(
            ending,
            [variables(SHIPYARD="true"), variables()],
            raises(Unready, match=SWITCH_ON),
            id = "each next mint refused"
        ),
        param(
            stopping,
            [variables(SHIPYARD="true")],
            nullcontext(),
            id = "the task stopped"
        )
    ]
)
def test_serving_removes_every_runner_before_the_engine_closes(
    fp          : FakeProcess,
    job         : Callable[[list[str]], Awaitable[None]],
    monkeypatch : MonkeyPatch,
    outcome     : AbstractContextManager,
    readings    : list[str],
    serving     : list[str]
):
    """
    Asserts that serving holds the machine awake and builds the image once,
    keeps `CAPACITY`'s runners waiting, takes each one's job, and asks
    GitHub to remove each once its container ends, before the engine closes
    once, whether each runner's next mint finds the switch unset, as on a
    machine left serving once `shipyard:retire` runs, naming the command
    that sets it, or the task is stopped while every runner holds a job,
    which returns.
    """
    taken = []

    async def take(self: Shipyard, runner: Runner):
        """
        Takes the job of `runner` as `job` does.
        """
        taken.append(runner.name)
        await job(taken)

    monkeypatch.setattr(Shipyard, "take", take)
    for held in readings:
        fp.register(VARIABLE, occurrences=CAPACITY.runners, stdout=held)

    with outcome:
        yard().serve()

    assert list(fp.calls)[:4] == [Host.LINUX.waking, POD, BUILD, VISIBLE]
    assert (
        fp.call_count(Host.LINUX.waking),
        fp.call_count(BUILD),
        fp.call_count(MINTING),
        len(taken),
        fp.call_count(VARIABLE)
    ) == (1, 1, CAPACITY.runners, CAPACITY.runners, len(readings) * CAPACITY.runners)
    assert serving == [
        "require", "check", "open",
        *["remove"] * CAPACITY.runners,
        "close"
    ]


@mark.usefixtures("found")
def test_serving_mints_nothing_where_the_build_fails(
    fp       : FakeProcess,
    reported : Callable[..., None]
):
    """
    Asserts that serving stops at a build Podman fails, after the doctor
    checks and before it reads anything of the repository's or mints a
    runner, removing the pod it created.
    """
    reported()
    fp.register(Host.LINUX.waking)
    fp.register(POD)
    fp.register(BUILD, returncode=1)
    fp.register(UNPOD)

    with raises(CalledProcessError):
        yard().serve()
    assert list(fp.calls) == [
        ["mise", "doctor", "project", "--json"],
        Host.LINUX.waking, POD, BUILD, UNPOD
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

    yard().check()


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
        yard().check()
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
    `vfkit` for Podman to find each in, beside the CPUs and the memory the
    capacity sizes, the `applehv` provider, and no volume.
    """
    assert from_toml(PodmanMachine(capacity=CAPACITY).configuration) == {
        "engine"  : {"helper_binaries_dir": ["/opt/gvproxy", "/opt/vfkit"]},
        "machine" : {
            "cpus"     : CAPACITY.cpus,
            "memory"   : CAPACITY.memory,
            "provider" : "applehv",
            "volumes"  : []
        }
    }


@mark.usefixtures("found")
@mark.parametrize(
    "state, steps",
    [
        param(None, [["init"], ["start"], ["stop"]], id="a machine created"),
        param(
            "stopped",
            [["stop"], ["set", *RESHAPE], ["start"], ["stop"]],
            id = "a stopped machine"
        ),
        param(
            "running",
            [["stop"], ["set", *RESHAPE], ["start"], ["stop"]],
            id = "a running machine"
        )
    ]
)
def test_the_machine_is_created_or_reshaped_then_stopped_once_the_block_ends(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    state       : str | None,
    steps       : list[list[str]],
    tmp_path    : Path
):
    """
    Asserts that the machine is created where none by its name exists, and
    otherwise stopped and set to the CPUs and the memory the capacity sizes
    whether it runs or not, then started, and stopped once the block ends,
    with its settings written where Podman is pointed at them.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "shipyard.json").write_text(dumps({"Mounts": []}), encoding="utf-8")
    fp.register(
        INSPECT,
        **{"returncode": 125} if state is None else {
            "stdout": dumps([{"ConfigDir": {"Path": str(tmp_path)}, "State": state}])
        }
    )
    pointed = []
    for step in steps:
        fp.register(
            ["podman", "machine", *step, PodmanMachine.name],
            callback = lambda process: pointed.append(
                process.kwargs["env"]["CONTAINERS_CONF_OVERRIDE"]
            )
        )
    machine = PodmanMachine(capacity=CAPACITY)

    with machine.running():
        assert (tmp_path / machine.settings).is_file()

    assert [call[2:-1] for call in fp.calls if call[2] != "inspect"] == steps
    assert pointed == [str(PodmanMachine.settings.absolute())] * len(steps)


@mark.usefixtures("found")
def test_a_machine_sharing_a_folder_is_refused(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a machine by the shipyard's name sharing a folder of the
    Mac's, which `podman machine set` cannot remove, is refused before it is
    stopped, set, or started, naming the command that removes it.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "shipyard.json").write_text(
        dumps({"Mounts": [{"Source": "/Users"}]}),
        encoding = "utf-8"
    )
    fp.register(
        INSPECT,
        stdout = dumps([{"ConfigDir": {"Path": str(tmp_path)}, "State": "stopped"}])
    )

    with (
        raises(Unready, match="podman machine rm shipyard"),
        PodmanMachine(capacity=CAPACITY).running()
    ):
        pass
    assert list(fp.calls) == [INSPECT]


@mark.parametrize(
    "limit, lasting, stops",
    [
        param(timedelta(minutes=15), {}, [], id="a runner ending after its job"),
        param(timedelta(0), {"wait": 0}, [STOP], id="a job outliving the timeout")
    ]
)
def test_a_container_is_stopped_once_it_outlives_the_timeout_past_its_job_starting(
    capsys      : CaptureFixture,
    lasting     : dict,
    limit       : timedelta,
    monkeypatch : MonkeyPatch,
    spawned     : FakeProcess,
    stops       : list[list[str]]
):
    """
    Asserts that taking a job prints each line the runner prints after the
    runner's name, and stops a container still running `timeout` after the
    runner's `Running job` line, whereas a runner ending on its own ends
    with no stop.
    """
    monkeypatch.setattr(Shipyard, "timeout", limit)
    printed = ["Listening for Jobs", "2026-10-27 17:09:37Z: Running job: Audit"]
    spawned.register(yard().container(RUNNER), stdout=printed, **lasting)
    spawned.register(STOP)

    run(yard().take(RUNNER))

    assert capsys.readouterr().out.splitlines() == [
        f"shipyard-linux-1: {line}" for line in printed
    ]
    assert [call for call in spawned.calls if call == STOP] == stops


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


def test_the_expression_routes_to_the_label_while_the_variable_reads_true():
    """
    Asserts that the expression names the shipyard's label while the
    repository variable reads `true` and falls back on the image it is
    given.
    """
    assert Shipyard.expression("ubuntu-26.04") == (
        "${{ vars.SHIPYARD == 'true' && 'shipyard' || 'ubuntu-26.04' }}"
    )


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
    assert yard(image=image).built == built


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

    yard(host).build()

    assert list(fp.calls) == [build]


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


def test_the_shipyard_reads_the_host_the_image_and_the_runs_a_push_queues(
    monkeypatch : MonkeyPatch,
    sized       : Callable[[int, int], None],
    tree        : TreeWriter
):
    """
    Asserts that the shipyard the task serves reads the platform it runs on,
    the image the variable mise sets for the task names, and as many runners
    as the routed jobs waiting on no other job run at once, each row of a
    matrix a run of its own, leaving out a job waiting on another and a job
    naming its image alone.
    """
    routed = Shipyard.expression("ubuntu-26.04")
    tree(
        ".github/workflows/ci.yml",
        f'jobs:\n  check:\n    runs-on: "{routed}"\n    strategy:\n      matrix:\n'
        "        include:\n          - name: a\n          - name: b\n"
        f'  gate:\n    needs: check\n    runs-on: "{routed}"\n'
        f'  lone:\n    runs-on: "{routed}"\n'
        "  other:\n    runs-on: ubuntu-26.04\n"
    )
    sized(10, 32)
    monkeypatch.setenv(Image.variable, IMAGE.reference)
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: Host.LINUX))

    assert Shipyard.read() == yard(capacity=Capacity(cpus=8, memory=16384, runners=3))


@fixture
def sized(monkeypatch: MonkeyPatch) -> Callable[[int, int], None]:
    """
    Poses the host the shipyard is sized from.

    Returns:
        A function giving the host the CPUs and the GiB of memory it is
        given.
    """

    def size(cpus: int, gib: int):
        """
        Gives the host `cpus` CPUs and `gib` GiB of memory in 16 KiB pages.
        """
        monkeypatch.setattr(shipyard, "process_cpu_count", lambda: cpus)
        monkeypatch.setattr(
            shipyard,
            "sysconf",
            {"SC_PAGE_SIZE": 2**14, "SC_PHYS_PAGES": gib * 2**16}.get
        )

    return size


@mark.parametrize(
    "cpus, gib, flagged, capacity",
    [
        param(
            10,
            32,
            "",
            Capacity(cpus=8, memory=16384, runners=13),
            id = "10 CPUs, 32 GiB"
        ),
        param(
            32,
            128,
            "",
            Capacity(cpus=30, memory=65536, runners=13),
            id = "32 CPUs, 128 GiB"
        ),
        param(2, 8, "", Capacity(cpus=1, memory=4096, runners=13), id="2 CPUs, 8 GiB"),
        param(10, 32, "3", Capacity(cpus=8, memory=16384, runners=3), id="the flag")
    ]
)
def test_the_shipyard_takes_every_cpu_but_two_and_half_the_memory(
    capacity    : Capacity,
    cpus        : int,
    flagged     : str,
    gib         : int,
    monkeypatch : MonkeyPatch,
    sized       : Callable[[int, int], None]
):
    """
    Asserts that the shipyard takes every CPU of the host's but two, one at
    the least, and half its memory, keeping as many runners waiting as the
    `--runners` flag names, or otherwise one for each of the 13 jobs a push
    queues at once, whatever the host's size.
    """
    sized(cpus, gib)
    monkeypatch.setenv(Capacity.variable, flagged)

    assert Capacity.read(13) == capacity


@mark.parametrize(
    "flagged",
    [
        param("0", id="none"),
        param("-1", id="fewer than none"),
        param("many", id="no count")
    ]
)
def test_the_shipyard_refuses_a_flag_naming_no_count_of_runners(
    flagged     : str,
    monkeypatch : MonkeyPatch,
    sized       : Callable[[int, int], None]
):
    """
    Asserts that a `--runners` flag naming fewer than one runner, or no
    whole number at all, is refused naming the runners.
    """
    sized(10, 32)
    monkeypatch.setenv(Capacity.variable, flagged)

    with raises(ValidationError, match="runners"):
        Capacity.read(13)


@mark.parametrize(
    "raised",
    [
        param(None, id="a block ending"),
        param(RuntimeError("Stopped."), id="a block raising")
    ]
)
def test_the_pod_holds_every_container_to_the_capacity_until_the_block_ends(
    fp     : FakeProcess,
    raised : RuntimeError | None
):
    """
    Asserts that the pod is created holding every container together to
    the capacity's CPUs and memory, sharing no namespace among them and
    replacing one an earlier serve left, and is removed beside any container
    still in it once the block ends, however it ends.
    """
    fp.register(POD)
    fp.register(UNPOD)

    with suppress(RuntimeError), PodmanPod(capacity=CAPACITY).running():
        assert list(fp.calls) == [POD]
        if raised:
            raise raised

    assert list(fp.calls) == [POD, UNPOD]


@mark.parametrize(
    "host, engine",
    [
        param(Host.MACOS, PodmanMachine, id="macos"),
        param(Host.LINUX, PodmanPod, id="linux"),
        param(Host.WSL, PodmanPod, id="wsl")
    ]
)
def test_the_engine_is_the_machine_on_macos_and_the_pod_elsewhere(
    engine      : type[PodmanMachine | PodmanPod],
    host        : Host,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the host opens the podman machine on macOS and the pod on
    Linux and WSL 2, each sized to the capacity it is given.
    """
    opened = []
    monkeypatch.setattr(
        engine,
        "running",
        lambda self: opened.append(self) or nullcontext()
    )

    with host.engine(CAPACITY):
        pass

    assert opened == [engine(capacity=CAPACITY)]


def yard(host: Host = Host.LINUX, **fields) -> Shipyard:
    """
    Poses the shipyard of `host` serving the pinned image at `CAPACITY`,
    each of `fields` taking the place of its own.
    """
    return Shipyard(**{"capacity": CAPACITY, "host": host, "image": IMAGE} | fields)
