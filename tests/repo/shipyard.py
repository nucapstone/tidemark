"""
Pins how the shipyard routes every workflow's jobs and bounds how long a
container runs, the platform it reads its host as, how much of the host
it takes, how many runners it runs at once, and each container's share of
its CPUs, the name it gives each runner it mints, the image it builds and
tags by the pinned digest, the container it starts each runner in, the
doctor checks and the commands it requires before serving, the repository
it reads on each poll, the runners it mints for queued jobs alone and
the idle and stale ones it removes, how it recovers from a container, an
engine, and GitHub failing, how every stop removes what it started, the
lock that keeps one serve per machine, the podman machine and the pod it
opens and starts again, the login service it installs and removes, and the
runners and the switch it retires, with every command it runs answered by
`pytest-subprocess` or the step it takes recorded in place.
"""

from asyncio           import CancelledError, Event, TaskGroup, create_task, run, sleep, to_thread
from collections.abc   import Awaitable, Callable
from common.hooks      import MISE, ROOT
from common.tasks      import Lister, TreeWriter
from configparser      import ConfigParser
from contextlib        import AbstractContextManager, ExitStack, nullcontext, suppress
from datetime          import timedelta
from functools         import partial
from itertools         import islice
from json              import dumps, loads
from os                import getpid, kill
from pathlib           import Path
from plistlib          import loads as from_plist
from pydantic          import ValidationError
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.process_dispatcher import ProcessDispatcher
from re         import fullmatch
from signal     import SIGHUP, SIGINT, SIGTERM, Signals
from subprocess import CalledProcessError
from task_io    import GhCall
from tenacity   import AsyncRetrying
from threading  import Event as ThreadEvent
from tomllib    import loads as from_toml

from tidemark.repo            import shipyard
from tidemark.repo.exceptions import Unready
from tidemark.repo.shipyard   import Capacity, Fleet, Host, Image, LaunchAgent, PodmanMachine, PodmanPod, Runner
from tidemark.repo.shipyard   import Service, Shipyard, Survey, UserUnit, WorkflowJob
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
QUEUED   = WorkflowJob(labels=["shipyard"], status="queued")
RESHAPE  = ["--cpus=4", "--memory=8192"]
START    = ["podman", "machine", "start", PodmanMachine.name]
RUNNER   = Runner(config="encoded", id=1, name="shipyard-linux-1")
RUNNING  = WorkflowJob(labels=["shipyard"], status="in_progress")
STOP     = ["podman", "stop", "--ignore", RUNNER.name]
UNPOD    = ["podman", "pod", "rm", "--force", PodmanPod.name]
VARIABLE = ["gh", "variable", "list", "--json", "name,value"]
VISIBLE  = ["gh", "repo", "view", "--json", "visibility"]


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


def variables(**values: str) -> str:
    """
    Poses the variables the repository sets, as `gh variable list` writes
    them, each of `values` under its name.
    """
    return dumps([{"name": name, "value": value} for name, value in values.items()])


async def ending(self: Fleet, runner: Runner, together: int):
    """
    Ends as the container starts, before any job.
    """


def fleet(**fields) -> Fleet:
    """
    Poses the fleet a serve of `yard()` tends, each of `fields` taking the
    place of its own.
    """
    return Fleet(shipyard=yard(), **fields)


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


async def holding(self: Fleet, runner: Runner, together: int):
    """
    Waits for a job until its task is stopped.
    """
    await Event().wait()


@mark.parametrize(
    "visibility, held, read, survey",
    [
        param(
            "PUBLIC",
            variables(SHIPYARD="true"),
            [VISIBLE],
            Survey(public=True),
            id = "a public repository"
        ),
        param(
            "PRIVATE",
            variables(),
            [VISIBLE, VARIABLE, LISTING],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "no switch"
        ),
        param(
            "PRIVATE",
            variables(SHIPYARD="false"),
            [VISIBLE, VARIABLE, LISTING],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "the switch off"
        ),
        param(
            "PRIVATE",
            variables(OTHER="true"),
            [VISIBLE, VARIABLE, LISTING],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "another variable true"
        )
    ]
)
def test_a_poll_reads_no_job_while_the_repository_is_public_or_the_switch_off(
    fp         : FakeProcess,
    held       : str,
    listed     : Lister,
    read       : list[list[str]],
    survey     : Survey,
    visibility : str
):
    """
    Asserts that a poll reads nothing past the repository's visibility
    while it reads as public, and reads the runners but no job where the
    repository sets no `SHIPYARD` variable or sets it to anything but
    `true`, so a machine still serving once `shipyard:retire` deletes the
    variable mints nothing.
    """
    fp.register(VISIBLE, stdout=dumps({"visibility": visibility}))
    fp.register(VARIABLE, stdout=held)
    listed("actions/runners", page(RUNNER.name))

    assert (Survey.read(), list(fp.calls)) == (survey, read)


@mark.parametrize("value", [param("true", id="true"), param("TRUE", id="in capitals")])
def test_a_poll_reads_every_job_routed_to_the_shipyard_in_each_active_run(
    fp     : FakeProcess,
    listed : Lister,
    value  : str
):
    """
    Asserts that a poll finding the switch `true`, whatever its case as
    GitHub compares it, reads the queued runs and the runs in progress, then
    each run's jobs, keeping each job routed to the shipyard that has yet to
    complete, and counts those still queued.
    """
    fp.register(VISIBLE, stdout=dumps({"visibility": "PRIVATE"}))
    fp.register(VARIABLE, stdout=variables(SHIPYARD=value))
    listed(
        "actions/runs?status=queued&per_page=100",
        {"workflow_runs": [{"id": 7}]}
    )
    listed(
        "actions/runs?status=in_progress&per_page=100",
        {"workflow_runs": [{"id": 8}]}
    )
    listed(
        "actions/runs/7/jobs?per_page=100",
        {
            "jobs": [
                {"status": "queued", "labels": ["shipyard"]},
                {"status": "queued", "labels": ["ubuntu-26.04"]}
            ]
        }
    )
    listed(
        "actions/runs/8/jobs?per_page=100",
        {
            "jobs": [
                {"status": "completed", "labels": ["shipyard"]},
                {"status": "in_progress", "labels": ["shipyard"]},
                {"status": "queued", "labels": ["shipyard"]}
            ]
        }
    )
    listed("actions/runners", page())

    survey = Survey.read()

    assert (survey.jobs, survey.queued, survey.active) == (
        [QUEUED, RUNNING, QUEUED],
        2, True
    )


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
def test_every_workflow_routes_each_job_to_the_shipyard():
    """
    Asserts that every job of every workflow routes to the shipyard while
    `SHIPYARD` reads `true`, so a merge to `main` publishes the site,
    refreshes the release draft, and fills the caches on a single-use runner
    as a pull request's checks run on one.
    """
    assert {
        path.name: {job.runs_on == Shipyard.expression(
            job.image
        ) for job in jobs.values()}
        for path, jobs in Tree().jobs.items()
    } == {
        "ci.yml"    : {True},
        "draft.yml" : {True},
        "pages.yml" : {True},
        "site.yml"  : {True},
        "warm.yml"  : {True}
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
        "on: pull_request\njobs:\n  check:\n"
        f"    runs-on: \"{Shipyard.expression('ubuntu-26.04')}\"\n{timeouts}"
        "  other:\n    runs-on: ubuntu-26.04\n    timeout-minutes: 900\n"
    )

    assert yard().timeout == timedelta(minutes=longest)


@mark.parametrize(
    "host, vacant",
    [
        param(
            Host.MACOS,
            ["shipyard-macos-2", "shipyard-macos-4"],
            id = "the gap below a later runner"
        ),
        param(
            Host.LINUX,
            ["shipyard-linux-2", "shipyard-linux-3"],
            id = "past the one runner"
        ),
        param(Host.WSL, ["shipyard-wsl-1", "shipyard-wsl-2"], id="a host holding none")
    ]
)
def test_a_host_names_its_runners_by_the_lowest_numbers_no_runner_holds(
    host   : Host,
    vacant : list[str]
):
    """
    Asserts that each runner is named for its host and the lowest number no
    runner the repository registers under that host's prefix holds, the next
    taking the next such number.
    """
    taken = ["shipyard-macos-1", "shipyard-linux-1", "shipyard-macos-3", "tidemark-mac"]

    assert list(islice(yard(host).vacancies(taken), 2)) == vacant


@mark.parametrize(
    "host, together, container",
    [
        param(
            Host.MACOS,
            1,
            [
                "podman", "--connection", "shipyard",
                "run", "--env", "ACTIONS_RUNNER_INPUT_JITCONFIG",
                "--env", "PYTEST_XDIST_AUTO_NUM_WORKERS=4", "--env",
                "PYTHON_CPU_COUNT=4", "--env", "VITEST_MAX_WORKERS=4",
                "--name", RUNNER.name, "--replace",
                "--rm", BUILT, "./run.sh"
            ],
            id = "macos, alone"
        ),
        param(
            Host.LINUX,
            3,
            [
                "podman", "run",
                "--env", "ACTIONS_RUNNER_INPUT_JITCONFIG",
                "--env", "PYTEST_XDIST_AUTO_NUM_WORKERS=1",
                "--env", "PYTHON_CPU_COUNT=1",
                "--env", "VITEST_MAX_WORKERS=1",
                "--pod", "shipyard",
                "--name", RUNNER.name,
                "--replace", "--rm",
                BUILT, "./run.sh"
            ],
            id = "linux, beside two more"
        )
    ]
)
def test_a_container_holds_nothing_of_the_machine_and_ends_with_its_runner(
    container : list[str],
    host      : Host,
    together  : int
):
    """
    Asserts that a runner's container takes the runner's configuration by
    name, reads its share of the shipyard's CPUs as the count its workers,
    Vitest, and Python take, joins the pod holding it to those CPUs on Linux
    and reaches the podman machine on macOS, mounts nothing, is named for
    the runner, replacing one by that name, and is removed once it exits.
    """
    assert yard(host).container(RUNNER, together) == container


@mark.parametrize(
    "cpus, together, share",
    [
        param(8, 1, 8, id="one job alone"),
        param(8, 3, 2, id="three jobs, rounded down"),
        param(8, 13, 1, id="more jobs than CPUs, one at the least")
    ]
)
def test_each_container_takes_its_share_of_the_cpus(
    cpus     : int,
    share    : int,
    together : int
):
    """
    Asserts that a container's worker counts are the shipyard's CPUs divided
    among the containers running together, and one at the least, so the jobs
    running at once never claim more workers than the machine holds beyond
    that floor.
    """
    assert Capacity(cpus=cpus, memory=8192, runners=13).counts(together) == [
        "--env",
        f"PYTEST_XDIST_AUTO_NUM_WORKERS={share}",
        "--env",
        f"PYTHON_CPU_COUNT={share}",
        "--env",
        f"VITEST_MAX_WORKERS={share}"
    ]


async def inline[R](call: Callable[..., R], *arguments: object) -> R:
    """
    Runs `call` on the event loop's own thread, in place of
    `asyncio.to_thread`, so each step lands in the order the serve takes it.
    """
    return call(*arguments)


def page(*names: str) -> dict:
    """
    Poses one page of the repository's runners, a runner for each of
    `names`, numbered from 1 in the order given.
    """
    return {"runners": [{"id": id, "name": name} for id, name in enumerate(names, 1)]}


@mark.parametrize(
    "runner, stale",
    [
        param(
            Runner(id=1, name="shipyard-linux-1"),
            True,
            id = "an offline, idle runner"
        ),
        param(
            Runner(id=1, name="shipyard-linux-1", status="online"),
            False,
            id = "an online runner"
        ),
        param(
            Runner(busy=True, id=1, name="shipyard-linux-1"),
            False,
            id = "a busy runner"
        ),
        param(Runner(id=1, name="tidemark-mac"), False, id="another machine's runner")
    ]
)
def test_a_runner_is_stale_where_github_lists_it_offline_and_idle_under_the_label(
    runner : Runner,
    stale  : bool
):
    """
    Asserts that a runner reads as stale where it carries the shipyard's
    name and GitHub lists it as offline and running no job.
    """
    assert runner.stale is stale


def surveyed(queued: int = 0, *runners: Runner, **fields) -> Survey:
    """
    Poses a poll of a private repository whose switch reads `true`, finding
    `queued` jobs routed to the shipyard and listing `runners`, each of
    `fields` taking the place of its own.
    """
    return Survey(
        **{
            "jobs"     : [QUEUED] * queued,
            "public"   : False,
            "runners"  : list(runners),
            "switched" : True
        }
        | fields
    )


@fixture
def harbor(monkeypatch: MonkeyPatch, tmp_path: Path) -> Callable[..., list[str]]:
    """
    Stands in for GitHub, the engine, and each container a serve on Linux
    reaches, recording each step it takes in place, with no wait between
    its polls.

    Returns:
        A function serving through the polls it is given, then a public
        repository, each runner's job taken as `job` takes it and each
        removal GitHub answers as `refusing` names, and returning the steps
        the serve took.
    """
    steps = []
    monkeypatch.setattr(Shipyard, "interval", timedelta(0))
    monkeypatch.setattr(shipyard, "gettempdir", lambda: str(tmp_path))
    monkeypatch.setattr(shipyard, "to_thread", inline)
    monkeypatch.setattr(PodmanPod, "revive", lambda self: steps.append("revive"))

    def opened(self: Fleet):
        """
        Opens the engine as a stack closing it again.
        """
        steps.append("open")
        self.afloat = ExitStack()
        self.afloat.callback(steps.append, "close")

    monkeypatch.setattr(Fleet, "open", opened)

    def serve(
        *polls   : Survey,
        job      : Callable[[Fleet, Runner, int], Awaitable[None]],
        refusing : frozenset[str] = frozenset()
    ) -> list[str]:
        """
        Serves through `polls`.
        """
        read = iter(polls)
        monkeypatch.setattr(
            Survey,
            "read",
            classmethod(lambda cls: next(read, Survey(public=True)))
        )
        monkeypatch.setattr(
            Runner,
            "minted",
            classmethod(
                lambda cls, name: steps.append(f"mint {name}")
                or cls(config="encoded", id=int(name.rpartition("-")[2]), name=name)
            )
        )
        monkeypatch.setattr(
            Runner,
            "delete",
            lambda self: steps.append(
                f"delete {self.name}"
            ) or self.name not in refusing
        )

        async def take(self: Fleet, runner: Runner, together: int):
            """
            Records `runner`'s share before taking its job as `job` does.
            """
            steps.append(f"take {runner.name} with {together}")
            await job(self, runner, together)

        monkeypatch.setattr(Fleet, "take", take)
        with suppress(CancelledError):
            run(Fleet(shipyard=yard()).keep())
        return steps

    return serve


def test_a_container_is_stopped_once_the_task_stops(spawned: FakeProcess):
    """
    Asserts that a container still waiting for a job once the task stops is
    stopped before the stop reaches past the job's runner.
    """
    spawned.register(yard().container(RUNNER, 1), stdout=["Listening for Jobs"], wait=0)
    spawned.register(STOP)

    async def stopped():
        """
        Stops taking the job once its container starts.
        """
        taking = create_task(fleet().take(RUNNER, 1))
        await sleep(0)
        taking.cancel()
        await taking

    with raises(CancelledError):
        run(stopped())
    assert spawned.call_count(STOP) == 1


def test_a_refused_poll_is_tried_again_at_a_jittered_wait_that_doubles(
    capsys      : CaptureFixture,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a poll a GitHub call refuses, as a dropped connection or
    a rate limit refuses it, is tried again after a wait drawn at random
    from a window that opens at the interval and doubles with each refusal,
    printing the refusal and the wait, and serves on once a poll passes,
    each draw taken at the top of its window, so the waits read the window's
    doubling and its 5-minute ceiling.
    """
    waits, refusals = [], iter([CalledProcessError(1, ["gh"])] * 6)
    monkeypatch.setattr("tenacity.wait.random.uniform", lambda low, high: high)

    async def slept(seconds: float):
        """
        Records the wait without waiting.
        """
        waits.append(seconds)

    monkeypatch.setattr(shipyard, "AsyncRetrying", partial(AsyncRetrying, sleep=slept))
    passing = surveyed(0)

    def read(cls: type[Survey]) -> Survey:
        """
        Refuses the first six polls.
        """
        if refused := next(refusals, None):
            raise refused
        return passing

    monkeypatch.setattr(Survey, "read", classmethod(read))
    monkeypatch.setattr(shipyard, "gettempdir", lambda: str(tmp_path))
    serving = Fleet(shipyard=yard())

    async def polled() -> bool:
        """
        Polls once past the refusals.
        """
        async with TaskGroup() as group:
            return await serving.poll(group)

    assert run(polled()) is True
    assert waits == [15, 30, 60, 120, 240, 300]
    assert capsys.readouterr().out.count("The shipyard polls again in") == 6


def test_a_runner_hands_its_configuration_to_the_variable_the_runner_reads():
    """
    Asserts that a minted runner passes its configuration as the variable
    the runner reads its arguments from, which keeps it off the command
    line.
    """
    assert RUNNER.environment == {"ACTIONS_RUNNER_INPUT_JITCONFIG": "encoded"}


async def working(self: Fleet, runner: Runner, together: int):
    """
    Takes a job and holds it open until its task is stopped.
    """
    self.busy.add(runner.name)
    await Event().wait()


@mark.parametrize(
    "polls, job, steps",
    [
        param(
            [surveyed(0), surveyed(0, jobs=[RUNNING])],
            holding,
            [],
            id = "nothing queued"
        ),
        param(
            [surveyed(3)],
            holding,
            [
                "open", "mint shipyard-linux-1",
                "take shipyard-linux-1 with 2", "mint shipyard-linux-2",
                "take shipyard-linux-2 with 2", "delete shipyard-linux-1",
                "delete shipyard-linux-2", "close"
            ],
            id = "more queued than the capacity"
        ),
        param(
            [surveyed(1), surveyed(1), surveyed(2)],
            holding,
            [
                "open", "mint shipyard-linux-1", "take shipyard-linux-1 with 1",
                "revive", "mint shipyard-linux-2", "take shipyard-linux-2 with 2",
                "delete shipyard-linux-1", "delete shipyard-linux-2", "close"
            ],
            id = "one more queued once one waits"
        )
    ]
)
def test_serving_mints_a_runner_for_each_queued_job_alone(
    harbor : Callable[..., list[str]],
    job    : Callable[[Fleet, Runner, int], Awaitable[None]],
    polls  : list[Survey],
    steps  : list[str]
):
    """
    Asserts that a serve mints one runner for each queued job no idle runner
    waits for, as many at once as the capacity leaves room for, opening
    the engine before the first and starting it again before each later
    one, each container sized to its share among the runners then running,
    mints nothing and opens nothing while nothing is queued, and once the
    repository reads as public stops every runner, asks GitHub to remove
    each, and closes the engine.
    """
    assert harbor(*polls, job=job) == steps


@mark.parametrize(
    "job, refusing, steps",
    [
        param(
            holding,
            frozenset(),
            [
                "open", "mint shipyard-linux-1",
                "take shipyard-linux-1 with 2", "mint shipyard-linux-2",
                "take shipyard-linux-2 with 2", "delete shipyard-linux-2",
                "delete shipyard-linux-1", "close"
            ],
            id = "an idle runner beyond the queue"
        ),
        param(
            holding,
            frozenset({"shipyard-linux-2"}),
            [
                "open", "mint shipyard-linux-1", "take shipyard-linux-1 with 2",
                "mint shipyard-linux-2", "take shipyard-linux-2 with 2",
                "delete shipyard-linux-2", "delete shipyard-linux-1",
                "delete shipyard-linux-2", "close"
            ],
            id = "a runner GitHub refuses to remove, as one just handed a job"
        ),
        param(
            working,
            frozenset(),
            [
                "open", "mint shipyard-linux-1",
                "take shipyard-linux-1 with 2", "mint shipyard-linux-2",
                "take shipyard-linux-2 with 2", "delete shipyard-linux-1",
                "delete shipyard-linux-2", "close"
            ],
            id = "a busy runner"
        )
    ]
)
def test_serving_removes_each_idle_runner_beyond_the_jobs_queued(
    harbor   : Callable[..., list[str]],
    job      : Callable[[Fleet, Runner, int], Awaitable[None]],
    refusing : frozenset[str],
    steps    : list[str]
):
    """
    Asserts that once a poll finds fewer jobs queued than idle runners, as
    where another machine took one, the serve asks GitHub to remove each
    idle runner past the queue, newest first, and stops its container where
    GitHub removed it, leaving a busy runner and one GitHub refused to
    remove waiting.
    """
    assert harbor(surveyed(2), surveyed(1), job=job, refusing=refusing) == steps


def test_a_second_serve_on_the_machine_is_refused(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a serve holding the lock refuses a second serve on the same
    machine, as a hand-started serve beside the login service's, which a
    serve takes once the first lets it go.
    """
    monkeypatch.setattr(shipyard, "gettempdir", lambda: str(tmp_path))

    with yard().held(), raises(Unready, match="shipyard:install"), yard().held():
        pass
    with yard().held():
        assert yard().lock.parent == tmp_path


def test_a_stop_during_a_mint_removes_the_runner_github_registered(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a stop arriving while GitHub registers a runner waits for
    the registration and asks GitHub to remove that runner, rather than
    leaving it registered with no container to take a job.
    """
    removed, started, released = [], ThreadEvent(), ThreadEvent()

    def minted(cls: type[Runner], name: str) -> Runner:
        """
        Registers the runner once the stop has arrived.
        """
        started.set()
        released.wait()
        return cls(config="encoded", id=7, name=name)

    monkeypatch.setattr(Runner, "minted", classmethod(minted))
    monkeypatch.setattr(
        Runner,
        "delete",
        lambda self: removed.append(self.name) or True
    )

    async def stopped():
        """
        Stops the mint while GitHub registers the runner.
        """
        minting = create_task(fleet().mint(RUNNER.name))
        await to_thread(started.wait)
        minting.cancel()
        released.set()
        await minting

    with raises(CancelledError):
        run(stopped())
    assert removed == [RUNNER.name]


def test_a_stop_while_the_engine_opens_waits_for_it_and_closes_it(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a stop arriving while a serve opens the engine and builds
    the image waits for the opening to finish, then closes what it opened,
    so no machine or pod stays up past the serve.
    """
    steps = []

    def opened(self: Fleet):
        """
        Sends a stop partway through opening the engine.
        """
        kill(getpid(), SIGTERM)
        ThreadEvent().wait(0.1)
        steps.append("open")
        self.afloat = ExitStack()
        self.afloat.callback(steps.append, "close")

    async def poll(self: Fleet, group: shipyard.TaskGroup) -> bool:
        """
        Launches a runner for one queued job, which opens the engine.
        """
        await self.launch(group, surveyed(1))
        return True

    monkeypatch.setattr(Fleet, "open", opened)
    monkeypatch.setattr(Fleet, "poll", poll)

    with raises(CancelledError):
        run(fleet().keep())
    assert steps == ["open", "close"]


@mark.parametrize(
    "signal",
    [
        param(SIGINT, id="ctrl-c"),
        param(SIGTERM, id="sigterm"),
        param(SIGHUP, id="sighup")
    ]
)
def test_every_stop_removes_each_runner_and_container_before_the_engine_closes(
    harbor : Callable[..., list[str]],
    signal : Signals
):
    """
    Asserts that `SIGINT`, `SIGTERM`, and `SIGHUP` each stop a serve
    the same way, through `asyncio`'s handlers, stopping every runner's
    container and asking GitHub to remove each runner before the engine and
    the wake lock close, however many times the signal arrives.
    """

    started = []

    async def stopped(self: Fleet, runner: Runner, together: int):
        """
        Sends the signal twice once the last runner's job starts, then holds
        the job open.
        """
        started.append(runner)
        if len(started) == CAPACITY.runners:
            kill(getpid(), signal)
            kill(getpid(), signal)
        await Event().wait()

    assert harbor(surveyed(2), surveyed(2), surveyed(2), job=stopped) == [
        "open", "mint shipyard-linux-1",
        "take shipyard-linux-1 with 2", "mint shipyard-linux-2",
        "take shipyard-linux-2 with 2", "delete shipyard-linux-1",
        "delete shipyard-linux-2", "close"
    ]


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
    "signal",
    [param(SIGINT, id="ctrl-c"), param(SIGTERM, id="sigterm")]
)
def test_a_stop_arriving_twice_during_a_mint_still_removes_the_runner(
    monkeypatch : MonkeyPatch,
    signal      : Signals
):
    """
    Asserts that a signal arriving a second time while a stop waits for
    GitHub to register a runner leaves that wait in place, so the serve
    still asks GitHub to remove the runner, as mise sends a stop to the
    task twice.
    """
    removed = []

    def minted(cls: type[Runner], name: str) -> Runner:
        """
        Sends the signal twice while GitHub registers the runner.
        """
        for _ in range(2):
            kill(getpid(), signal)
            ThreadEvent().wait(0.1)
        return cls(config="encoded", id=7, name=name)

    async def poll(self: Fleet, group: shipyard.TaskGroup) -> bool:
        """
        Mints a runner, which the signals stop partway.
        """
        await self.mint(RUNNER.name)
        return True

    monkeypatch.setattr(Runner, "minted", classmethod(minted))
    monkeypatch.setattr(
        Runner,
        "delete",
        lambda self: removed.append(self.name) or True
    )
    monkeypatch.setattr(Fleet, "poll", poll)

    with raises(CancelledError):
        run(fleet().keep())
    assert removed == [RUNNER.name]


def test_minting_registers_the_runner_under_the_label_alone(fp: FakeProcess):
    """
    Asserts that minting registers a just-in-time runner under the name it
    is given in the default group, labeled `shipyard` alone, carrying the
    configuration GitHub encodes for it.
    """
    sent = []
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

    runner = Runner.minted("shipyard-linux-2")

    assert (runner.id, runner.name, runner.config.get_secret_value()) == (
        9, "shipyard-linux-2", "encoded"
    )
    assert [loads(body) for body in sent] == [
        {"name": "shipyard-linux-2", "runner_group_id": 1, "labels": ["shipyard"]}
    ]


def test_serving_closes_the_engine_once_nothing_runs_or_waits_to(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that a serve keeps the engine open while a job routed to the
    shipyard has yet to complete, as a run's later jobs wait on it, and
    closes it once a poll finds no such job and no runner it tends, opening
    it again for the next job queued.
    """
    assert harbor(
        surveyed(1),
        surveyed(0, jobs=[RUNNING]),
        surveyed(1),
        surveyed(0),
        surveyed(1),
        job = ending
    ) == [
        "open", "mint shipyard-linux-1", "take shipyard-linux-1 with 1",
        "delete shipyard-linux-1", "revive", "mint shipyard-linux-1",
        "take shipyard-linux-1 with 1", "delete shipyard-linux-1", "close",
        "open", "mint shipyard-linux-1", "take shipyard-linux-1 with 1",
        "delete shipyard-linux-1", "close"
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


@mark.parametrize(
    "built, opened, closing, outcome",
    [
        param(
            0,
            [Host.LINUX.waking, POD, BUILD],
            [UNPOD],
            nullcontext(),
            id = "a build passing"
        ),
        param(
            1,
            [Host.LINUX.waking, POD, BUILD, UNPOD],
            [],
            raises(CalledProcessError),
            id = "a build failing"
        )
    ]
)
def test_opening_holds_the_machine_awake_and_builds_on_the_engine(
    built   : int,
    closing : list[list[str]],
    fp      : FakeProcess,
    opened  : list[list[str]],
    outcome : AbstractContextManager
):
    """
    Asserts that opening the engine for a serve holds the machine awake,
    creates the pod, and builds the image on it, which closing removes
    and releases again, whereas a build Podman fails removes the pod and
    releases the wake lock at once, leaving nothing open and nothing for a
    close to remove.
    """
    fp.register(Host.LINUX.waking)
    fp.register(POD)
    fp.register(BUILD, returncode=built)
    fp.register(UNPOD)
    serving = Fleet(shipyard=yard())

    with outcome:
        serving.open()
    calls = list(fp.calls)
    serving.close()

    assert (
        calls,
        list(fp.calls)[len(calls):],
        serving.afloat
    ) == (opened, closing, None)


def test_serving_holds_the_lock_and_ends_cleanly_once_stopped(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that serving runs the fleet's loop once the host and its checks
    pass, holding the lock that refuses a second serve meanwhile, and ends
    without raising once a stop cancels the loop.
    """
    held = []
    monkeypatch.setattr(shipyard, "gettempdir", lambda: str(tmp_path))
    monkeypatch.setattr(Host, "require", lambda self: None)
    monkeypatch.setattr(Shipyard, "check", classmethod(lambda cls: None))

    async def keep(self: Fleet):
        """
        Records whether a second serve is refused, then stands for a stop.
        """
        with raises(Unready), yard().held():
            pass
        held.append(True)
        raise CancelledError

    monkeypatch.setattr(Fleet, "keep", keep)

    yard().serve()

    assert held == [True]


def test_serving_mints_again_for_a_job_whose_container_ended_without_it(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that a container ending before its runner finishes a job, as one
    an engine stopped by sleep ends, has its runner removed and frees its
    place, so the next poll still finding the job queued mints for it again.
    """
    assert harbor(surveyed(1), surveyed(1), job=ending) == [
        "open", "mint shipyard-linux-1", "take shipyard-linux-1 with 1",
        "delete shipyard-linux-1", "revive", "mint shipyard-linux-1",
        "take shipyard-linux-1 with 1", "delete shipyard-linux-1", "close"
    ]


def test_serving_prints_each_change_of_the_switch_and_the_stop_once_public(
    capsys : CaptureFixture,
    harbor : Callable[..., list[str]]
):
    """
    Asserts that a serve prints that it serves once a poll finds the switch
    on, prints the command that sets the switch once a poll finds it off,
    prints nothing while it stays as it was, and prints why it stops, naming
    `shipyard:retire`, once the repository reads as public.
    """
    harbor(
        surveyed(0),
        surveyed(0),
        surveyed(0, switched=False),
        surveyed(0, switched=False),
        surveyed(0),
        job = holding
    )

    assert capsys.readouterr().out.splitlines() == [
        "The shipyard serves each job routed to shipyard, polling every 0 s.",
        "The repository variable SHIPYARD does not read true, so the shipyard mints "
        "no runner. Run `gh variable set SHIPYARD --body true` to route the jobs to "
        "it.",
        "The shipyard serves each job routed to shipyard, polling every 0 s.",
        "The repository reads as public, so serving stops. Run `mise run "
        "shipyard:retire`."
    ]


def test_serving_removes_a_runner_whose_task_the_stop_cancelled_before_it_started(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a stop arriving between a mint and the start of its
    runner's task still asks GitHub to remove that runner before the serve
    ends.
    """
    removed = []
    monkeypatch.setattr(
        Runner,
        "delete",
        lambda self: removed.append(self.name) or True
    )

    async def poll(self: Fleet, group: shipyard.TaskGroup) -> bool:
        """
        Tends a runner, then stops the serve before its task starts.
        """
        self.tended[RUNNER] = group.create_task(self.tend(RUNNER, 1))
        raise CancelledError

    monkeypatch.setattr(Fleet, "poll", poll)

    with raises(CancelledError):
        run(fleet().keep())
    assert removed == [RUNNER.name]


def test_serving_removes_a_stale_runner_listed_in_two_polls_in_a_row(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that a serve asks GitHub to remove each offline, idle runner
    named `shipyard-` from any machine once two polls in a row list it,
    leaving one listed once, since another machine's runner lists offline
    until its container connects, a runner online, busy, or of another name,
    and each runner the serve tends itself.
    """
    stale  = Runner(id=21, name="shipyard-macos-3")
    others = [
        Runner(id=22, name="shipyard-macos-4", status="online"),
        Runner(busy=True, id=23, name="shipyard-wsl-1"),
        Runner(id=24, name="tidemark-mac")
    ]
    tending = Runner(id=1, name="shipyard-linux-1")

    assert harbor(
        surveyed(0, stale, *others, switched=False),
        surveyed(1, stale, *others),
        surveyed(1, stale, tending, Runner(id=25, name="shipyard-macos-5")),
        surveyed(0, tending),
        job = holding
    ) == [
        "delete shipyard-macos-3", "open", "mint shipyard-linux-1",
        "take shipyard-linux-1 with 1", "delete shipyard-macos-3",
        "delete shipyard-linux-1", "close"
    ]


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
def test_retiring_stops_serving_then_deletes_the_switch_and_each_shipyard_runner(
    deletes     : list[list[str]],
    fp          : FakeProcess,
    held        : str,
    listed      : Lister,
    monkeypatch : MonkeyPatch,
    refused     : list[str],
    removed     : list[str]
):
    """
    Asserts that retiring first uninstalls the login service serving from
    the checkout, then deletes the `SHIPYARD` variable where the repository
    sets it, asks GitHub to remove each runner named under the label alone,
    and names each runner GitHub removed apart from each it refused to.
    """
    uninstalled = []
    monkeypatch.setattr(
        Shipyard,
        "uninstall",
        classmethod(lambda cls: uninstalled.append(fp.calls))
    )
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
    assert (len(uninstalled), list(fp.calls)) == (
        1,
        [
            VARIABLE,
            *deletes,
            LISTING,
            GhCall.api("actions/runners/1", method="DELETE").argv,
            GhCall.api("actions/runners/2", method="DELETE").argv
        ]
    )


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


@mark.parametrize(
    "engine, answers, revived, count",
    [
        param(
            PodmanMachine,
            [(INSPECT, {"stdout": dumps([{"State": "running"}])})],
            START,
            0,
            id = "a running machine"
        ),
        param(
            PodmanMachine,
            [(INSPECT, {"stdout": dumps([{"State": "stopped"}])})],
            START,
            1,
            id = "a machine the Mac slept through"
        ),
        param(
            PodmanMachine,
            [(INSPECT, {"returncode": 125})],
            START,
            1,
            id = "a machine inspect reads as missing"
        ),
        param(
            PodmanPod,
            [(["podman", "pod", "exists", PodmanPod.name], {"returncode": 0})],
            POD,
            0,
            id = "a pod standing"
        ),
        param(
            PodmanPod,
            [(["podman", "pod", "exists", PodmanPod.name], {"returncode": 1})],
            POD,
            1,
            id = "a pod removed by hand"
        )
    ]
)
def test_the_engine_is_started_again_where_it_no_longer_runs(
    answers : list[tuple[list[str], dict]],
    count   : int,
    engine  : type[PodmanMachine | PodmanPod],
    fp      : FakeProcess,
    revived : list[str]
):
    """
    Asserts that reviving the engine starts the machine again where it no
    longer runs, as after the Mac slept or someone stopped it by hand, and
    creates the pod again where someone removed it, leaving an engine that
    runs as it stands.
    """
    for command, answer in answers:
        fp.register(command, **answer)
    fp.register(revived)

    engine(capacity=CAPACITY).revive()

    assert fp.call_count(revived) == count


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
    "limit, printed, lasting, stops, busy",
    [
        param(
            timedelta(minutes=15),
            ["Listening for Jobs", "2026-10-27 17:09:37Z: Running job: Audit"],
            {},
            [],
            {RUNNER.name},
            id = "a runner ending after its job"
        ),
        param(
            timedelta(0),
            ["Listening for Jobs", "2026-10-27 17:09:37Z: Running job: Audit"],
            {"wait": 0},
            [STOP],
            {RUNNER.name},
            id = "a job outliving the timeout"
        ),
        param(
            timedelta(0),
            [
                "Listening for Jobs",
                "2026-10-28 15:02:11Z: Runner connect error: The HTTP request "
                "timed out. Retrying until reconnected.",
                "2026-10-28 15:02:41Z: Runner reconnected."
            ],
            {},
            [],
            set(),
            id = "a runner losing GitHub's broker, left to reconnect"
        )
    ]
)
def test_a_container_is_stopped_once_it_outlives_the_timeout_past_its_job_starting(
    busy        : set[str],
    capsys      : CaptureFixture,
    lasting     : dict,
    limit       : timedelta,
    monkeypatch : MonkeyPatch,
    printed     : list[str],
    spawned     : FakeProcess,
    stops       : list[list[str]]
):
    """
    Asserts that taking a job prints each line the runner prints after the
    runner's name, marks the runner busy at its `Running job` line, and
    stops a container still running `timeout` after that line, whereas a
    runner ending on its own, or losing GitHub's broker before any job, ends
    with no stop.
    """
    monkeypatch.setattr(Shipyard, "timeout", limit)
    spawned.register(yard().container(RUNNER, 1), stdout=printed, **lasting)
    spawned.register(STOP)
    serving = fleet()

    run(serving.take(RUNNER, 1))

    assert capsys.readouterr().out.splitlines() == [
        f"shipyard-linux-1: {line}" for line in printed
    ]
    assert (
        [call for call in spawned.calls if call == STOP],
        serving.busy
    ) == (stops, busy)


def test_the_check_passes_where_each_shipyard_check_passed_or_was_skipped(
    reported: Callable[..., None]
):
    """
    Asserts that the check passes where each check the shipyard declares
    passed, or was skipped on a platform its `os` leaves out.
    """
    reported(cpuset="skipped", engine="pass", wsl="pass")

    Shipyard.check()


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
        Shipyard.check()
    assert str(refused.value) == (
        "shipyard:cpuset: shipyard:cpuset Fix cpuset.\n"
        "shipyard:wsl: shipyard:wsl Fix wsl."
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
    the least, and half its memory, running as many runners at once as the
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
    engine : type[PodmanMachine | PodmanPod],
    host   : Host
):
    """
    Asserts that the host names the podman machine on macOS and the pod on
    Linux and WSL 2, each sized to the capacity it is given.
    """
    assert host.engine(CAPACITY) == engine(capacity=CAPACITY)


def test_the_launch_agent_starts_serve_at_login_and_again_once_it_fails(homed: Path):
    """
    Asserts that the launchd agent runs `mise run shipyard:serve` from
    the checkout at login, again a minute after it fails but never after
    it exits cleanly, waits 90 seconds for it to stop, and writes what it
    prints under the checkout's `.cache/shipyard/`.
    """
    agent = LaunchAgent(checkout=homed / "work", label="fyi.tidemark.shipyard")

    assert (agent.path, from_plist(agent.definition.encode())) == (
        homed / "Library/LaunchAgents/fyi.tidemark.shipyard.plist",
        {
            "ExitTimeOut"          : 90,
            "Label"                : "fyi.tidemark.shipyard",
            "RunAtLoad"            : True,
            "ThrottleInterval"     : 60,
            "EnvironmentVariables" : {
                "PATH"             : "/opt/mise:/usr/bin:/bin",
                "PYTHONUNBUFFERED" : "1"
            },
            "KeepAlive"            : {"SuccessfulExit": False},
            "StandardErrorPath"    : str(homed / "work/.cache/shipyard/serve.log"),
            "StandardOutPath"      : str(homed / "work/.cache/shipyard/serve.log"),
            "ProgramArguments"     : ["/opt/mise/mise", "run", "shipyard:serve"],
            "WorkingDirectory"     : str(homed / "work")
        }
    )


@mark.parametrize(
    "host, kind",
    [
        param(Host.MACOS, LaunchAgent, id="macos"),
        param(Host.LINUX, UserUnit, id="linux"),
        param(Host.WSL, UserUnit, id="wsl")
    ]
)
@mark.usefixtures("audited")
def test_the_service_is_a_launch_agent_on_macos_and_a_user_unit_elsewhere(
    host : Host,
    kind : type[Service]
):
    """
    Asserts that the host names a launchd agent on macOS and a systemd user
    unit on Linux and WSL 2, each labeled by the reverse of the repository's
    domain followed by the shipyard's label.
    """
    assert host.service(Path("/work")) == kind(
        checkout = Path("/work"),
        label    = f"{'.'.join(reversed(Tree().domain.split('.')))}.shipyard"
    )


@fixture
def homed(found: None, monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points the user's home, and the XDG configuration home beneath it, at
    `tmp_path`, with `mise` found under `/opt/mise`.

    Returns:
        The home.
    """
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("XDG_CONFIG_HOME", raising=False)
    monkeypatch.setattr(shipyard, "confstr", lambda name: "/usr/bin:/bin")
    return tmp_path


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


def test_the_shipyard_reads_the_host_the_image_and_the_runs_one_event_queues(
    monkeypatch : MonkeyPatch,
    sized       : Callable[[int, int], None],
    tree        : TreeWriter
):
    """
    Asserts that the shipyard the task serves reads the platform it runs on,
    the image the variable mise sets for the task names, and as many runners
    as the most runs one event queues at once among the routed jobs waiting
    on no other job, each row of a matrix a run of its own, across the
    workflows a pull request or a push starts together, leaving out a job
    waiting on another, a job naming its image alone, and a dispatch, which
    starts one workflow alone.
    """
    routed = Shipyard.expression("ubuntu-26.04")
    tree(
        ".github/workflows/ci.yml",
        f'on: pull_request\njobs:\n  check:\n    runs-on: "{routed}"\n    strategy:\n'
        "      matrix:\n        include:\n          - name: a\n          - name: b\n"
        f'  gate:\n    needs: check\n    runs-on: "{routed}"\n'
        "  other:\n    runs-on: ubuntu-26.04\n"
    )
    tree(
        ".github/workflows/site.yml",
        "on: [pull_request, workflow_dispatch]\n"
        f'jobs:\n  lone:\n    runs-on: "{routed}"\n'
    )
    tree(
        ".github/workflows/pages.yml",
        f'on: [push, workflow_dispatch]\njobs:\n  build:\n    runs-on: "{routed}"\n'
    )
    sized(10, 32)
    monkeypatch.setenv(Image.variable, IMAGE.reference)
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: Host.LINUX))

    assert Shipyard.read() == yard(capacity=Capacity(cpus=8, memory=16384, runners=3))


@mark.parametrize(
    "kind, installing, uninstalling",
    [
        param(
            LaunchAgent,
            [
                ["launchctl", "bootout", "gui/501/fyi.tidemark.shipyard"],
                ["launchctl", "bootstrap", "gui/501", "{path}"]
            ],
            [["launchctl", "bootout", "gui/501/fyi.tidemark.shipyard"]],
            id = "launchd"
        ),
        param(
            UserUnit,
            [
                ["systemctl", "--user", "daemon-reload"],
                ["systemctl", "--user", "enable", "fyi.tidemark.shipyard.service"],
                ["systemctl", "--user", "restart", "fyi.tidemark.shipyard.service"]
            ],
            [
                [
                    "systemctl", "--user", "disable",
                    "--now", "fyi.tidemark.shipyard.service"
                ],
                ["systemctl", "--user", "daemon-reload"]
            ],
            id = "systemd"
        )
    ]
)
def test_the_service_is_written_and_started_then_stopped_and_removed(
    fp           : FakeProcess,
    homed        : Path,
    installing   : list[list[str]],
    kind         : type[LaunchAgent | UserUnit],
    monkeypatch  : MonkeyPatch,
    uninstalling : list[list[str]]
):
    """
    Asserts that installing writes the service's file and loads it through
    the platform's manager, which starts it, replacing one an earlier
    install loaded, and that uninstalling stops it through that manager and
    removes the file.
    """
    monkeypatch.setattr(shipyard, "getuid", lambda: 501)
    service = kind(checkout=homed / "work", label="fyi.tidemark.shipyard")
    sent    = [[str(
        service.path
    ) if word == "{path}" else word for word in call] for call in installing]
    for call in [*sent, *uninstalling]:
        fp.register(call)

    service.install()
    written = service.path.read_text(encoding="utf-8")
    service.uninstall()

    assert (list(fp.calls), written == service.definition, service.path.exists()) == (
        [*sent, *uninstalling],
        True, False
    )


def test_the_user_unit_refuses_where_systemd_runs_no_manager_for_the_user(
    fp    : FakeProcess,
    homed : Path
):
    """
    Asserts that installing the user unit stops, naming how WSL 2 turns
    systemd on, where systemd runs no manager for the user.
    """
    fp.register(["systemctl", "--user", "daemon-reload"], returncode=1)

    with raises(Unready, match="systemd=true"):
        UserUnit(checkout=homed / "work", label="fyi.tidemark.shipyard").install()


@mark.parametrize(
    "host, provisions",
    [
        param(Host.MACOS, [["mise", "install", "--include-task-tools"]], id="macos"),
        param(Host.LINUX, [], id="linux")
    ]
)
def test_installing_provisions_and_checks_the_machine_before_the_service_starts(
    fp          : FakeProcess,
    host        : Host,
    monkeypatch : MonkeyPatch,
    provisions  : list[list[str]],
    reported    : Callable[..., None]
):
    """
    Asserts that installing installs the shipyard task's tools on macOS,
    then runs the shipyard's doctor checks, and registers the service from
    the working directory once both pass, while uninstalling removes it.
    """
    steps = []
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: host))
    monkeypatch.setattr(
        Host,
        "service",
        lambda self, checkout: steps.append(checkout)
        or LaunchAgent(checkout=checkout, label="fyi.tidemark.shipyard")
    )
    monkeypatch.setattr(LaunchAgent, "install", lambda self: steps.append("install"))
    monkeypatch.setattr(
        LaunchAgent,
        "uninstall",
        lambda self: steps.append("uninstall")
    )
    for call in provisions:
        fp.register(call)
    reported(engine="pass")

    Shipyard.install()
    Shipyard.uninstall()

    assert (list(fp.calls), steps) == (
        [*provisions, ["mise", "doctor", "project", "--json"]],
        [Path.cwd(), "install", Path.cwd(), "uninstall"]
    )


def test_the_user_unit_starts_serve_with_the_session_and_again_once_it_fails(
    homed: Path
):
    """
    Asserts that the systemd user unit runs `mise run shipyard:serve` from
    the checkout with the user's session, again a minute after it fails, and
    waits 90 seconds for it to stop.
    """
    unit = UserUnit(checkout=homed / "work", label="fyi.tidemark.shipyard")
    parsed             = ConfigParser(interpolation=None)
    parsed.optionxform = str
    parsed.read_string(unit.definition)

    assert (unit.path, {name: dict(parsed[name]) for name in parsed.sections()}) == (
        homed / ".config/systemd/user/fyi.tidemark.shipyard.service",
        {
            "Install" : {"WantedBy": "default.target"},
            "Service" : {
                "Environment"      : "PATH=/opt/mise:/usr/bin:/bin PYTHONUNBUFFERED=1",
                "ExecStart"        : "/opt/mise/mise run shipyard:serve",
                "Restart"          : "on-failure",
                "RestartSec"       : "60",
                "TimeoutStopSec"   : "90",
                "WorkingDirectory" : str(homed / "work")
            },
            "Unit"    : {"Description": f"shipyard:serve in {homed / 'work'}"}
        }
    )


def yard(host: Host = Host.LINUX, **fields) -> Shipyard:
    """
    Poses the shipyard of `host` serving the pinned image at `CAPACITY`,
    each of `fields` taking the place of its own.
    """
    return Shipyard(**{"capacity": CAPACITY, "host": host, "image": IMAGE} | fields)
