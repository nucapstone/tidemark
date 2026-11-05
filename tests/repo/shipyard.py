"""
Pins how the shipyard routes every workflow's jobs and bounds how long a
container runs, the platform it reads its host as, how much of the host
it takes, how many runners it runs at once, and each container's share of
its CPUs, the name and the tag it gives each runner it mints, the image it
builds and tags by the pinned digest, the container it starts each runner
in, the doctor checks and the commands it requires before serving, the
repository it reads on each poll, the jobs it takes at once and the ones
it takes once they have waited, the idle and leftover runners it removes,
how it recovers from a container, an engine, and GitHub failing, how every
stop removes what it started, the drain, the idle exit, and the exit from a
checkout git no longer reads that end a serve, the lock, the marker, and the
tag every serve of the user's shares, the stop that holds the lock through
its command and starts the drained serve again, the start the pre-push hook
makes, the podman machine and the pod it opens, reuses, and starts again,
the hook it turns on and off in place of the login service it removes, and
the runners and the switch it retires, with every command it runs answered
by `pytest-subprocess` or the step it takes recorded in place.
"""

from asyncio           import CancelledError, Event, TaskGroup, create_task, run, sleep, to_thread
from collections       import deque
from collections.abc   import Awaitable, Callable, Iterator
from common.hooks      import MISE, ROOT
from common.tasks      import Lister, TreeWriter
from contextlib        import AbstractContextManager, ExitStack, contextmanager, nullcontext, suppress
from dataclasses       import dataclass
from datetime          import UTC, datetime, timedelta
from functools         import partial
from json              import dumps, loads
from os                import getpid, kill, utime
from pathlib           import Path
from pydantic          import ValidationError
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen         import FakePopen
from pytest_subprocess.process_dispatcher import ProcessDispatcher
from re            import fullmatch
from signal        import SIGHUP, SIGINT, SIGTERM, SIGUSR1, Signals
from subprocess    import CalledProcessError, DEVNULL, STDOUT, TimeoutExpired, check_call
from task_io       import GhCall
from tenacity      import AsyncRetrying
from threading     import Event as ThreadEvent, Thread
from tomllib       import loads as from_toml
from unittest.mock import Mock

from tidemark.repo            import shipyard
from tidemark.repo.exceptions import Taken, Unready
from tidemark.repo.shipyard   import Berth, Capacity, Fleet, Holder, Host, Image, LaunchAgent, PodmanMachine, PodmanPod
from tidemark.repo.shipyard   import Runner, Service, Shipyard, Survey, UserUnit, WorkflowJob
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
LOGIN   = Shipyard.login
MINTING = GhCall.api("actions/runners/generate-jitconfig", body={}, method="POST").argv
OCCUPANTS = ["podman", "ps", "--quiet", "--filter", f"pod={PodmanPod.name}"]
POD       = [
    "podman", "pod", "create", "--replace", "--share=none",
    "--cpuset-cpus=0-3", "--memory=8192m", "--name", PodmanPod.name
]
TAG    = "0a1b2c3d"
PREFIX = f"shipyard-linux-{TAG}-"
QUEUED = WorkflowJob(
    actor  = "jybbs",
    id     = 1,
    labels = ["shipyard"],
    status = "queued"
)
REMOVAL = ["git", "-C", "/bare", "worktree", "remove", "../worktrees/12-gone"]
RESHAPE = ["--cpus=4", "--memory=8192"]
START   = ["podman", "machine", "start", PodmanMachine.name]
RUNNER  = Runner(config="encoded", id=1, name=f"{PREFIX}1")
RUNNING = WorkflowJob(
    actor       = "kaylee",
    id          = 90,
    labels      = ["shipyard"],
    runner_name = "shipyard-macos-ffffffff-1",
    status      = "in_progress"
)
LEFTOVER = RUNNING.model_copy(update={"runner_name": f"{PREFIX}7"})
STOP     = ["podman", "stop", "--ignore", RUNNER.name]
HALT     = ["podman", "machine", "stop", PodmanMachine.name]
UNPOD    = ["podman", "pod", "rm", "--force", PodmanPod.name]
VARIABLE = ["gh", "variable", "list", "--json", "name,value"]
VISIBLE  = ["gh", "repo", "view", "--json", "visibility"]


@fixture(autouse=True)
def signed(monkeypatch: MonkeyPatch):
    """
    Answers the login `gh` holds as `jybbs` for every case, so no case asks
    GitHub who the user is.
    """
    monkeypatch.setattr(Shipyard, "login", "jybbs")


@fixture
def deleted(monkeypatch: MonkeyPatch) -> list[str]:
    """
    Records each runner GitHub is asked to remove, answering that it removed
    each.

    Returns:
        The name of each runner, in the order GitHub was asked.
    """
    removed = []
    monkeypatch.setattr(
        Runner,
        "delete",
        lambda self: removed.append(self.name) or True
    )
    return removed


@fixture
def switch(fp: FakeProcess) -> Callable[..., None]:
    """
    Answers the reads of the repository's visibility and its variables.

    Returns:
        A function answering that the repository reads as `visibility`
        and its variables as `held`, or that `gh` failed where `refused`.
    """

    def answer(
        held       : str  = variables(SHIPYARD="true"),
        refused    : bool = False,
        visibility : str  = "PRIVATE"
    ):
        """
        Registers both answers.
        """
        fp.register(
            VISIBLE,
            returncode = int(refused),
            stdout     = dumps({"visibility": visibility})
        )
        fp.register(VARIABLE, stdout=held)

    return answer


@fixture
def found(monkeypatch: MonkeyPatch):
    """
    Answers every lookup of a command the shipyard starts containers through
    with a path under a folder named for that command.
    """
    monkeypatch.setattr(shipyard, "which", lambda command: f"/opt/{command}/{command}")


@dataclass
class Checked:
    """
    Answers git's read of the working directory as a checkout through `fp`,
    naming the command git is asked, so a test reads it back among the calls
    it expects.
    """

    fp: FakeProcess

    def __call__(self, status: int = 0):
        """
        Registers git's answer, reading the working directory as a checkout,
        or as none where `status` is nonzero.
        """
        self.fp.register(self.command, returncode=status)

    @property
    def command(self) -> list[str]:
        """
        Names the command git is asked, at the working directory.
        """
        return ["git", "-C", str(Path.cwd()), "rev-parse", "--git-dir"]


@fixture
def checked(fp: FakeProcess) -> Checked:
    """
    Answers git's read of the working directory as a checkout, as `Checked`
    sets out.
    """
    return Checked(fp)


@fixture
def checkout(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Enters `tmp_path` as a checkout git reads, as the checkout a serve runs
    from.

    Returns:
        The checkout.
    """
    check_call(["git", "init", "--quiet"], cwd=tmp_path)
    monkeypatch.chdir(tmp_path)
    return tmp_path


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
            [VISIBLE, LISTING, VARIABLE],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "no switch"
        ),
        param(
            "PRIVATE",
            variables(SHIPYARD="false"),
            [VISIBLE, LISTING, VARIABLE],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "the switch off"
        ),
        param(
            "PRIVATE",
            variables(OTHER="true"),
            [VISIBLE, LISTING, VARIABLE],
            Survey(public=False, runners=[RUNNER.model_copy(update={"config": None})]),
            id = "another variable true"
        )
    ]
)
def test_a_poll_reads_no_job_while_the_repository_is_public_or_the_switch_off(
    checked    : Checked,
    fp         : FakeProcess,
    held       : str,
    listed     : Lister,
    read       : list[list[str]],
    survey     : Survey,
    switch     : Callable[..., None],
    visibility : str
):
    """
    Asserts that a poll reads nothing past the repository's visibility while
    it reads as public, and reads the runners and then the variable but
    no job where the repository sets no `SHIPYARD` variable or sets it to
    anything but `true`, so a machine still serving once `shipyard:retire`
    deletes the variable mints nothing.
    """
    checked()
    switch(held=held, visibility=visibility)
    listed("actions/runners", page(RUNNER.name))

    assert (Survey.read(), list(fp.calls)) == (survey, [checked.command, *read])


@mark.parametrize("value", [param("true", id="true"), param("TRUE", id="in capitals")])
def test_a_poll_reads_every_job_routed_to_the_shipyard_in_each_active_run(
    checked : Checked,
    fp      : FakeProcess,
    listed  : Lister,
    switch  : Callable[..., None],
    value   : str
):
    """
    Asserts that a poll finding the switch `true`, whatever its case as
    GitHub compares it, reads the runners first, then the queued runs and
    the runs in progress and each run's jobs, keeping each job routed to the
    shipyard that has yet to complete beside its id, the runner that took
    it, and the login that started its run, and counts those still queued.
    """
    checked()
    switch(held=variables(SHIPYARD=value))
    listed(
        "actions/runs?status=queued&per_page=100",
        {"workflow_runs": [{"id": 7, "triggering_actor": {"login": "jybbs"}}]}
    )
    listed(
        "actions/runs?status=in_progress&per_page=100",
        {"workflow_runs": [{"id": 8, "triggering_actor": None}]}
    )
    listed(
        "actions/runs/7/jobs?per_page=100",
        {
            "jobs": [
                {"id": 1, "status": "queued", "labels": ["shipyard"]},
                {"id": 2, "status": "queued", "labels": ["ubuntu-26.04"]}
            ]
        }
    )
    listed(
        "actions/runs/8/jobs?per_page=100",
        {
            "jobs": [
                {"id": 3, "status": "completed", "labels": ["shipyard"]},
                {
                    "id"          : 4,
                    "runner_name" : RUNNER.name,
                    "status"      : "in_progress",
                    "labels"      : ["shipyard"]
                },
                {"id": 5, "status": "queued", "labels": ["shipyard"]}
            ]
        }
    )
    listed("actions/runners", page())

    survey = Survey.read()

    assert (survey.jobs, survey.queued, list(fp.calls)[2]) == (
        [
            QUEUED,
            WorkflowJob(
                id          = 4,
                labels      = ["shipyard"],
                runner_name = RUNNER.name,
                status      = "in_progress"
            ),
            WorkflowJob(id=5, labels=["shipyard"], status="queued")
        ],
        2, LISTING
    )


async def inline[R](call: Callable[..., R], *arguments: object) -> R:
    """
    Runs `call` on the event loop's own thread, in place of
    `asyncio.to_thread`, so each step lands in the order the serve takes it.
    """
    return call(*arguments)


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


def moored(berth: Berth):
    """
    Records a serve from the checkout `/elsewhere` in the lock file of
    `berth`, as the serve holding it.
    """
    berth.lock.write_text(
        Holder(checkout=Path("/elsewhere"), pid=1).model_dump_json(),
        encoding = "utf-8"
    )


def page(*names: str) -> dict:
    """
    Poses one page of the repository's runners, a runner for each of
    `names`, numbered from 1 in the order given.
    """
    return {"runners": [{"id": id, "name": name} for id, name in enumerate(names, 1)]}


def surveyed(queued: int = 0, *runners: Runner, **fields) -> Survey:
    """
    Poses a poll of a private repository whose switch reads `true`, finding
    `queued` jobs routed to the shipyard in runs the serve's own user
    started, numbered from 1, and listing `runners`, each of `fields` taking
    the place of its own.
    """
    return Survey(
        **{
            "jobs"     : [
                QUEUED.model_copy(update={"id": number})
                for number in range(1, queued + 1)
            ],
            "public"   : False,
            "runners"  : list(runners),
            "switched" : True
        }
        | fields
    )


def test_a_berth_reads_no_holder_until_a_serve_holds_its_lock(
    checkout    : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the lock under the home directory reads no holder while no
    serve holds it, the serve holding it while it does, and none once that
    serve lets it go, whatever folder the reader runs in.
    """
    assert Berth().holder() is None
    with Berth().held(timedelta(0)):
        monkeypatch.chdir(Path.home())
        assert Berth().holder() == Holder(checkout=checkout, pid=getpid())
    assert (Berth().holder(), Berth().lock.parent) == (
        None,
        Path.home() / ".local/state/tidemark"
    )


@fixture
def harbor(monkeypatch: MonkeyPatch) -> Callable[..., list[str]]:
    """
    Stands in for GitHub, the engine, and each container a serve on Linux
    reaches, recording each step it takes in place, with no wait between
    its polls.

    Returns:
        A function serving through the polls it is given, then a public
        repository, each runner's job taken as `job` takes it, each removal
        GitHub answers as `refusing` names, and each mint of a name `taken`
        holds refused as taken, the read after each opening of the engine
        answering the next of `afresh`, or the poll it opened in again,
        returning the steps the serve took, each runner of its own named by
        its number alone.
    """
    steps = []
    monkeypatch.setattr(Shipyard, "interval", timedelta(0))
    monkeypatch.setattr(shipyard, "to_thread", inline)
    monkeypatch.setattr(PodmanPod, "revive", lambda self: steps.append("revive"))

    def serve(
        *polls   : Survey,
        job      : Callable[[Fleet, Runner, int], Awaitable[None]],
        afresh   : tuple[Survey, ...] = (),
        refusing : frozenset[str]     = frozenset(),
        taken    : frozenset[str]     = frozenset()
    ) -> list[str]:
        """
        Serves through `polls`, the read after each opening of the engine
        answering the next of `afresh`, or the poll it opened in again.
        """
        reads, rereads, current = deque(polls), iter(afresh), Survey(public=True)

        def answered(cls: type[Survey]) -> Survey:
            """
            Answers the next read.
            """
            nonlocal current
            current = reads.popleft() if reads else Survey(public=True)
            return current

        def opened(self: Fleet):
            """
            Opens the engine as a stack closing it again.
            """
            steps.append("open")
            self.afloat = ExitStack()
            self.afloat.callback(steps.append, "close")
            reads.appendleft(next(rereads, current))

        monkeypatch.setattr(Survey, "read", classmethod(answered))
        monkeypatch.setattr(Fleet, "open", opened)

        def minted(cls: type[Runner], name: str) -> Runner:
            """
            Records the mint, refusing a name `taken` holds.
            """
            number = name.removeprefix(PREFIX)
            steps.append(f"mint {number}")
            if number in taken:
                raise Taken(name)
            return cls(config="encoded", id=int(name.rpartition("-")[2]), name=name)

        monkeypatch.setattr(Runner, "minted", classmethod(minted))
        monkeypatch.setattr(
            Runner,
            "delete",
            lambda self: steps.append(
                f"delete {self.name.removeprefix(PREFIX)}"
            ) or self.name.removeprefix(PREFIX) not in refusing
        )

        async def take(self: Fleet, runner: Runner, together: int):
            """
            Records `runner`'s share before taking its job as `job` does.
            """
            steps.append(f"take {runner.name.removeprefix(PREFIX)} with {together}")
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


def test_a_drain_asked_again_keeps_its_start(capsys: CaptureFixture):
    """
    Asserts that a drain asked for again, as `shipyard:stop` run twice asks,
    keeps the instant the first began, from which the timeout counts, and
    prints nothing more.
    """
    began   = datetime(2026, 10, 28, 12, tzinfo=UTC)
    serving = fleet(draining=began)

    serving.drain()

    assert (serving.draining, capsys.readouterr().out) == (began, "")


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
                "open", "mint 1", "take 1 with 2", "mint 2",
                "take 2 with 2", "delete 1", "delete 2", "close"
            ],
            id = "more queued than the capacity"
        ),
        param(
            [surveyed(1), surveyed(1), surveyed(2)],
            holding,
            [
                "open", "mint 1", "take 1 with 1", "revive", "mint 2",
                "take 2 with 2", "delete 1", "delete 2", "close"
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
                "open", "mint 1", "take 1 with 2", "mint 2",
                "take 2 with 2", "delete 2", "delete 1", "close"
            ],
            id = "an idle runner beyond the queue"
        ),
        param(
            holding,
            frozenset({"2"}),
            [
                "open", "mint 1", "take 1 with 2", "mint 2", "take 2 with 2",
                "delete 2", "delete 1", "delete 2", "close"
            ],
            id = "a runner GitHub refuses to remove, as one just handed a job"
        ),
        param(
            working,
            frozenset(),
            [
                "open", "mint 1", "take 1 with 2", "mint 2",
                "take 2 with 2", "delete 1", "delete 2", "close"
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


def test_a_failed_runner_ends_only_its_own_job(
    capsys : CaptureFixture,
    harbor : Callable[..., list[str]]
):
    """
    Asserts that a runner whose container fails to start ends alone, its
    failure printed and the runner removed, while the serve keeps serving
    and mints again for the job still queued.
    """

    async def failing(self: Fleet, runner: Runner, together: int):
        """
        Fails as a container the engine refuses to start fails.
        """
        raise FileNotFoundError("podman")

    assert harbor(surveyed(1), surveyed(1), job=failing) == [
        "open", "mint 1", "take 1 with 1", "delete 1", "revive",
        "mint 2", "take 2 with 1", "delete 2", "close"
    ]
    assert f"{PREFIX}1: podman" in capsys.readouterr().out


def test_a_job_keeps_the_instant_the_serve_first_saw_it_queued():
    """
    Asserts that each poll keeps the instant the serve first saw a job
    queued and forgets a job no longer queued, so another user's job seen
    the grace period ago is taken now.
    """
    seen     = datetime.now(UTC) - Shipyard.grace
    teammate = QUEUED.model_copy(update={"actor": "kaylee", "id": 2})
    survey   = surveyed(0, jobs=[teammate])
    serving  = fleet(sighted={2: seen, 3: seen})

    serving.sight(survey)

    assert (serving.sighted, serving.taking(survey)) == ({2: seen}, [teammate])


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
        "open", "mint 1", "take 1 with 2", "mint 2",
        "take 2 with 2", "delete 1", "delete 2", "close"
    ]


def test_a_poll_the_machine_is_unready_for_ends_the_serve(monkeypatch: MonkeyPatch):
    """
    Asserts that a poll refused because the machine is not ready to serve,
    as where the podman machine shares a folder of the Mac's, ends the serve
    naming why rather than trying the poll again.
    """

    def read(cls: type[Survey]) -> Survey:
        """
        Refuses as an engine sharing a folder refuses.
        """
        raise Unready("Remove the podman machine.")

    monkeypatch.setattr(Survey, "read", classmethod(read))

    with raises(ExceptionGroup) as ended:
        run(fleet().keep())
    assert ended.group_contains(Unready, match="Remove the podman machine.")


@mark.parametrize(
    "signal",
    [param(SIGINT, id="ctrl-c"), param(SIGTERM, id="sigterm")]
)
def test_a_stop_arriving_twice_during_a_mint_still_removes_the_runner(
    deleted     : list[str],
    monkeypatch : MonkeyPatch,
    signal      : Signals
):
    """
    Asserts that a signal arriving a second time while a stop waits for
    GitHub to register a runner leaves that wait in place, so the serve
    still asks GitHub to remove the runner, as mise sends a stop to the
    task twice.
    """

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
        await self.mint()
        return True

    monkeypatch.setattr(Runner, "minted", classmethod(minted))
    monkeypatch.setattr(Fleet, "poll", poll)

    with raises(CancelledError):
        run(fleet().keep())
    assert deleted == [RUNNER.name]


@mark.parametrize(
    "answer, outcome",
    [
        param(
            {
                "stdout": dumps(
                    {
                        "encoded_jit_config" : "encoded",
                        "runner"             : {"id": 9, "name": RUNNER.name}
                    }
                )
            },
            nullcontext(),
            id = "a name GitHub registers"
        ),
        param(
            {"returncode": 1, "stderr": "gh: Conflict (HTTP 409)"},
            raises(Taken, match=RUNNER.name),
            id = "a name another runner holds"
        ),
        param(
            {"returncode": 1, "stderr": "gh: Validation Failed (HTTP 422)"},
            raises(CalledProcessError),
            id = "a refusal of another kind"
        )
    ]
)
def test_minting_registers_the_runner_under_the_label_alone(
    answer  : dict,
    fp      : FakeProcess,
    outcome : AbstractContextManager
):
    """
    Asserts that minting registers a just-in-time runner under the name it
    is given in the default group, labeled `shipyard` alone, carrying the
    configuration GitHub encodes for it, and tells a name GitHub answers is
    taken apart from any other refusal.
    """
    sent = []
    fp.register(MINTING, stdin_callable=sent.append, **answer)

    with outcome:
        runner = Runner.minted(RUNNER.name)
        assert (runner.id, runner.name, runner.config.get_secret_value()) == (
            9, RUNNER.name, "encoded"
        )
    assert [loads(body) for body in sent] == [
        {"name": RUNNER.name, "runner_group_id": 1, "labels": ["shipyard"]}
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
            [Host.LINUX.waking, OCCUPANTS, POD, BUILD],
            [UNPOD],
            nullcontext(),
            id = "a build passing"
        ),
        param(
            1,
            [Host.LINUX.waking, OCCUPANTS, POD, BUILD, UNPOD],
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
    fp.register(OCCUPANTS)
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


def test_a_runner_hands_its_configuration_to_the_variable_the_runner_reads():
    """
    Asserts that a minted runner passes its configuration as the variable
    the runner reads its arguments from, which keeps it off the command
    line.
    """
    assert RUNNER.environment == {"ACTIONS_RUNNER_INPUT_JITCONFIG": "encoded"}


def test_a_runners_name_carries_its_host_the_tag_and_a_number():
    """
    Asserts that every runner a serve mints opens on the label, the host,
    and the machine's tag, so a serve tells its own runners from another
    machine's and from one of another name.
    """
    assert (
        yard(Host.MACOS).prefix,
        [
            yard().owns(name)
            for name in (
                f"{PREFIX}12",
                "shipyard-linux-ffffffff-1", "tidemark-mac", None
            )
        ]
    ) == (f"shipyard-macos-{TAG}-", [True, False, False, False])


def test_a_stop_during_a_mint_removes_the_runner_github_registered(
    deleted     : list[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a stop arriving while GitHub registers a runner waits for
    the registration and asks GitHub to remove that runner, rather than
    leaving it registered with no container to take a job.
    """
    started, released = ThreadEvent(), ThreadEvent()

    def minted(cls: type[Runner], name: str) -> Runner:
        """
        Registers the runner once the stop has arrived.
        """
        started.set()
        released.wait()
        return cls(config="encoded", id=7, name=name)

    monkeypatch.setattr(Runner, "minted", classmethod(minted))

    async def stopped():
        """
        Stops the mint while GitHub registers the runner.
        """
        minting = create_task(fleet().mint())
        await to_thread(started.wait)
        minting.cancel()
        released.set()
        await minting

    with raises(CancelledError):
        run(stopped())
    assert deleted == [RUNNER.name]


def test_a_stop_while_the_engine_opens_waits_for_it_closes_it_and_ends_the_serve(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a stop arriving while a poll opens the engine and builds
    the image waits for the opening to finish, then closes what it opened
    and ends the serve rather than being taken for a failed poll and tried
    again, so no machine or pod stays up past the serve.
    """
    steps, reads = [], deque([surveyed(1)])
    monkeypatch.setattr(Shipyard, "interval", timedelta(0))

    def read(cls: type[Survey]) -> Survey:
        """
        Records each read, answering one queued job, then a public
        repository.
        """
        steps.append("read")
        return reads.popleft() if reads else Survey(public=True)

    def opened(self: Fleet):
        """
        Sends a stop partway through opening the engine.
        """
        kill(getpid(), SIGTERM)
        ThreadEvent().wait(0.1)
        steps.append("open")
        self.afloat = ExitStack()
        self.afloat.callback(steps.append, "close")

    monkeypatch.setattr(Survey, "read", classmethod(read))
    monkeypatch.setattr(Fleet, "open", opened)

    with raises(CancelledError):
        run(fleet().keep())
    assert steps == ["read", "open", "close"]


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
    Asserts that retiring first turns the hook off and removes the login
    service, then drains the serve and holds the machine's lock while it
    deletes the `SHIPYARD` variable where the repository sets it and asks
    GitHub to remove each runner named under the label alone, and names each
    runner GitHub removed apart from each it refused to.
    """
    steps = []
    monkeypatch.setattr(
        Shipyard,
        "uninstall",
        classmethod(lambda cls: steps.append(("uninstall", len(fp.calls))))
    )

    @contextmanager
    def stopped(self: Berth) -> Iterator[None]:
        """
        Records when the drain starts and when the hold ends.
        """
        steps.append(("drain", len(fp.calls)))
        yield
        steps.append(("let go", len(fp.calls)))

    monkeypatch.setattr(Berth, "stopped", stopped)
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
    assert (steps, list(fp.calls)) == (
        [("uninstall", 0), ("drain", 0), ("let go", len(fp.calls))],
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
        f"{RUNNER.name}: {line}" for line in printed
    ]
    assert (
        [call for call in spawned.calls if call == STOP],
        serving.busy
    ) == (stops, busy)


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
    "waiting, records",
    [
        param(lambda berth: berth.held(timedelta(seconds=30)), True, id="a serve"),
        param(Berth.stopped, False, id="a second stop")
    ]
)
def test_what_waits_for_the_stop_takes_the_lock_only_once_the_stop_lets_it_go(
    checkout    : Path,
    monkeypatch : MonkeyPatch,
    records     : bool,
    waiting     : Callable[[Berth], AbstractContextManager]
):
    """
    Asserts that a serve waiting for the lock while `shipyard:stop` holds
    it, as while its command removes a worktree, takes the lock and records
    itself only once the stop's block ends, and that a second stop meanwhile
    signals nothing, since the lock file records no serve, and holds the
    lock only then.
    """
    berth, steps, held = Berth(), [], ThreadEvent()
    monkeypatch.setattr(shipyard, "kill", lambda pid, signal: steps.append("signal"))

    def stopping():
        """
        Holds the lock through a block lasting a moment.
        """
        with berth.stopped():
            held.set()
            ThreadEvent().wait(0.2)
            steps.append("stopped")

    stop = Thread(target=stopping)
    stop.start()
    held.wait()
    with waiting(berth):
        steps.append(berth.recorded)
    stop.join()

    assert steps == [
        "stopped",
        Holder(checkout=checkout, pid=getpid()) if records else None
    ]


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


def test_installing_refuses_a_clone_sending_its_hooks_elsewhere(
    fp     : FakeProcess,
    hooked : Callable[[str | None], None]
):
    """
    Asserts that installing refuses before anything else where the clone's
    `core.hooksPath` already names another folder, naming that folder.
    """
    hooked(".husky")

    with raises(Unready, match=r"sends its hooks to \.husky"):
        Shipyard.install()
    assert list(fp.calls) == [["git", "config", "--get", "core.hooksPath"]]


def test_serving_holds_the_lock_and_ends_cleanly_once_stopped(monkeypatch: MonkeyPatch):
    """
    Asserts that serving runs the fleet's loop once the host and its
    checks pass, holding the lock that refuses a second serve meanwhile and
    recording its own process and checkout there, and ends without raising
    once a stop cancels the loop.
    """
    held = []
    monkeypatch.setattr(Host, "require", lambda self: None)
    monkeypatch.setattr(Shipyard, "check", classmethod(lambda cls: None))

    async def keep(self: Fleet):
        """
        Records whether a second serve is refused and who holds the lock,
        then stands for a stop.
        """
        with raises(Unready), Berth().held(timedelta(0)):
            pass
        held.append(Berth().holder())
        raise CancelledError

    monkeypatch.setattr(Fleet, "keep", keep)

    yard().serve()

    assert held == [Holder(checkout=Path.cwd(), pid=getpid())]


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


def test_serving_mints_again_for_a_job_whose_container_ended_without_it(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that a container ending before its runner finishes a job, as one
    an engine stopped by sleep ends, has its runner removed and frees its
    place, so the next poll still finding the job queued mints for it again
    under the next number.
    """
    assert harbor(surveyed(1), surveyed(1), job=ending) == [
        "open", "mint 1", "take 1 with 1", "delete 1", "revive",
        "mint 2", "take 2 with 1", "delete 2", "close"
    ]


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
@mark.parametrize(
    "containers, created",
    [
        param("", [POD], id="an empty pod"),
        param("f00d\n", [], id="a pod still running a job")
    ]
)
def test_the_pod_holds_every_container_to_the_capacity_until_the_block_ends(
    containers : str,
    created    : list[list[str]],
    fp         : FakeProcess,
    raised     : RuntimeError | None
):
    """
    Asserts that the pod is created holding every container together to
    the capacity's CPUs and memory, sharing no namespace among them and
    replacing one an earlier serve left, unless a container still runs in
    it, as one a serve stopped without its cleanup left mid-job, and is
    removed beside any container still in it once the block ends, however
    it ends.
    """
    fp.register(OCCUPANTS, stdout=containers)
    fp.register(POD)
    fp.register(UNPOD)

    with suppress(RuntimeError), PodmanPod(capacity=CAPACITY).running():
        assert list(fp.calls) == [OCCUPANTS, *created]
        if raised:
            raise raised

    assert list(fp.calls) == [OCCUPANTS, *created, UNPOD]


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
    assert host.service() == kind(
        label = f"{'.'.join(reversed(Tree().domain.split('.')))}.shipyard"
    )


@fixture
def hooked(fp: FakeProcess) -> Callable[[str | None], None]:
    """
    Answers the read of the clone's `core.hooksPath`.

    Returns:
        A function answering it with the folder it is given, or as unset
        where it is given none.
    """

    def answer(folder: str | None):
        """
        Answers the read with `folder`.
        """
        fp.register(
            ["git", "config", "--get", "core.hooksPath"],
            returncode = 0 if folder else 1,
            stdout     = folder or ""
        )

    return answer


@fixture
def homed(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points the user's home, and the XDG configuration home beneath it, at
    `tmp_path`.

    Returns:
        The home.
    """
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("XDG_CONFIG_HOME", raising=False)
    return tmp_path


def test_serving_names_each_runner_by_the_next_number_github_registers_none_under(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that each runner a serve mints takes the next number upward for
    the life of the serve, moving past a number whose name GitHub answers
    another runner already holds, as one a serve that was killed left, in
    place of trying the whole poll again.
    """
    assert harbor(
        surveyed(1),
        surveyed(0),
        surveyed(1),
        job   = ending,
        taken = frozenset({"1"})
    ) == [
        "open", "mint 1", "mint 2", "take 2 with 1", "delete 2", "close",
        "open", "mint 3", "take 3 with 1", "delete 3", "close"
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


def test_serving_reads_the_repository_afresh_once_the_engine_opens(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that a serve reads the repository again once the engine has
    opened, before it mints, so a job another machine took while the engine
    opened gets no runner.
    """
    assert harbor(surveyed(2), afresh=(surveyed(1),), job=holding) == [
        "open", "mint 1", "take 1 with 1", "delete 1", "close"
    ]


@mark.parametrize(
    "failure",
    [
        param(CalledProcessError(1, ["gh"]), id="a refused command"),
        param(RuntimeError("Lost the connection."), id="any other failure")
    ]
)
def test_a_failed_poll_is_tried_again_at_a_jittered_wait_that_doubles(
    capsys      : CaptureFixture,
    failure     : Exception,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a poll a GitHub call refuses, as a dropped connection or a
    rate limit refuses it, or that fails any other way, is tried again after
    a wait drawn at random from a window that opens at the interval and
    doubles with each failure, printing the failure and the wait, and serves
    on once a poll passes, each draw taken at the top of its window, so the
    waits read the window's doubling and its 5-minute ceiling.
    """
    waits, failures = [], iter([failure] * 6)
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
        Fails the first six polls.
        """
        if failed := next(failures, None):
            raise failed
        return passing

    monkeypatch.setattr(Survey, "read", classmethod(read))
    serving = Fleet(shipyard=yard())

    async def polled() -> bool:
        """
        Polls once past the failures.
        """
        async with TaskGroup() as group:
            return await serving.poll(group)

    assert run(polled()) is True
    assert waits == [15, 30, 60, 120, 240, 300]
    assert capsys.readouterr().out.count("The shipyard polls again in") == 6


def test_serving_removes_a_runner_whose_task_the_stop_cancelled_before_it_started(
    deleted     : list[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a stop arriving between a mint and the start of its
    runner's task still asks GitHub to remove that runner before the serve
    ends.
    """

    async def poll(self: Fleet, group: shipyard.TaskGroup) -> bool:
        """
        Tends a runner, then stops the serve before its task starts.
        """
        self.tended[RUNNER] = group.create_task(self.tend(RUNNER, 1))
        raise CancelledError

    monkeypatch.setattr(Fleet, "poll", poll)

    with raises(CancelledError):
        run(fleet().keep())
    assert deleted == [RUNNER.name]


@mark.parametrize(
    "wait, released, outcome",
    [
        param(
            timedelta(0),
            None,
            raises(Unready, match="from /elsewhere"),
            id = "by hand"
        ),
        param(timedelta(seconds=30), 0.2, nullcontext(), id="from the hook")
    ]
)
def test_a_serve_takes_the_lock_another_holds_only_once_it_lets_go(
    checkout : Path,
    outcome  : AbstractContextManager,
    released : float | None,
    wait     : timedelta
):
    """
    Asserts that a serve started by hand refuses at once while another serve
    holds the machine's lock, naming the checkout that serve runs from,
    whereas a serve the hook starts waits for the lock and takes it once the
    other lets it go, then records its own process and checkout.
    """
    berth, taken, freed = Berth(), ThreadEvent(), ThreadEvent()

    def other():
        """
        Holds the lock as a serve from another checkout, until `released`.
        """
        with berth.held(timedelta(0)):
            moored(berth)
            taken.set()
            freed.wait(released)

    serving = Thread(target=other)
    serving.start()
    taken.wait()
    try:
        with outcome, berth.held(wait):
            assert berth.recorded == Holder(checkout=checkout, pid=getpid())
    finally:
        freed.set()
        serving.join()


def test_serving_removes_each_idle_runner_under_its_tag_that_it_does_not_tend(
    harbor: Callable[..., list[str]]
):
    """
    Asserts that each poll asks GitHub to remove each runner under the
    serve's own tag that runs no job and that the serve does not tend,
    online or offline, as one a serve that was killed left, leaving a busy
    one, one the serve tends, and every runner another machine or another
    user minted.
    """
    others = [
        Runner(id=21, name="shipyard-macos-ffffffff-3"),
        Runner(id=22, name="shipyard-linux-ffffffff-4"),
        Runner(busy=True, id=23, name=f"{PREFIX}5"),
        Runner(id=24, name="tidemark-mac")
    ]
    left = [
        Runner(id=25, name=f"{PREFIX}6"),
        Runner(id=26, name=f"{PREFIX}7")
    ]

    assert harbor(
        surveyed(0, *others, *left, switched=False),
        surveyed(1, *others),
        surveyed(1, *others, Runner(id=1, name=f"{PREFIX}1")),
        job = holding
    ) == [
        "delete 6", "delete 7", "open", "mint 1", "take 1 with 1", "delete 1", "close"
    ]


def test_stopping_drains_the_serve_holding_the_lock_and_holds_it_through_the_block(
    capsys      : CaptureFixture,
    checkout    : Path,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that stopping sends `SIGUSR1` to the serve holding the lock,
    which the lock file records, prints the checkout it drains, and runs its
    block only once that serve lets the lock go, holding the lock through
    the block with the lock file recording no serve, so a serve started
    by hand meanwhile refuses, whereas stopping with no serve holding it
    signals nothing and holds the lock at once.
    """
    berth, signaled, steps = Berth(), [], []
    taken, released        = ThreadEvent(), ThreadEvent()
    monkeypatch.setattr(
        shipyard,
        "kill",
        lambda pid, signal: signaled.append((pid, signal)) or released.set()
    )

    def serving():
        """
        Holds the lock until a moment past the drain's signal, as a serve
        holds it while it stops.
        """
        with berth.held(timedelta(0)):
            taken.set()
            released.wait()
            ThreadEvent().wait(0.2)
            steps.append("let go")

    def stopping() -> Holder | None:
        """
        Stops, recording what the block finds.
        """
        with berth.stopped() as drained:
            with raises(Unready, match="shipyard:stop holds the lock"):
                with berth.held(timedelta(0)):
                    pass
            steps.append(("held", berth.holder()))
        return drained

    holder = Thread(target=serving)
    holder.start()
    taken.wait()

    assert stopping() == Holder(checkout=checkout, pid=getpid())

    holder.join()

    assert (stopping(), signaled, steps) == (
        None,
        [(getpid(), SIGUSR1)],
        ["let go", ("held", None), ("held", None)]
    )
    assert f"Draining shipyard:serve from {checkout}" in capsys.readouterr().out


def test_stopping_starts_the_drained_serve_again_where_the_command_fails_to_start(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a command that cannot start raises as it came only once the
    drained serve has started again from the checkout it ran from, where git
    still reads that checkout.
    """
    def missing(process: object):
        """
        Raises what the system raises for a program it cannot find.
        """
        raise FileNotFoundError(2, "No such file or directory", REMOVAL[0])

    monkeypatch.setattr(
        Berth,
        "stopped",
        lambda self: nullcontext(Holder(checkout=tmp_path, pid=1))
    )
    fp.register(REMOVAL, callback=missing)
    fp.register(["git", "-C", str(tmp_path), "rev-parse", "--git-dir"])
    fp.register(["git", "rev-parse", "--local-env-vars"])
    fp.register(["mise", "run", "shipyard:serve", "--", "--wait"])

    with raises(FileNotFoundError):
        Shipyard.stop(REMOVAL)

    assert list(fp.calls)[-1] == ["mise", "run", "shipyard:serve", "--", "--wait"]


@mark.parametrize(
    "git",
    [
        param(None, id="no .git"),
        param(
            "gitdir: /nowhere/.bare/worktrees/gone\n",
            id = "a .git naming a missing gitdir"
        )
    ]
)
def test_a_serve_where_git_reads_no_checkout_lets_the_lock_go(
    git         : str | None,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a serve taking the lock from a folder git reads as no
    checkout, as from a worktree removed while it waited for the lock,
    refuses and lets the lock go with its record as it was.
    """
    berth = Berth()
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path.parent))
    if git:
        (tmp_path / ".git").write_text(git, encoding="utf-8")
    berth.folder.mkdir(parents=True)
    moored(berth)

    with raises(Unready, match="Git reads no checkout"), berth.held(timedelta(0)):
        pass
    assert (berth.holder(), berth.recorded.checkout) == (None, Path("/elsewhere"))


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
    "running, steps",
    [
        param(
            RUNNING,
            [
                "open", "mint 1", "take 1 with 1", "delete 1", "close",
                "open", "mint 2", "take 2 with 1", "delete 2", "close"
            ],
            id = "a teammate's job running on another machine"
        ),
        param(
            LEFTOVER,
            [
                "open", "mint 1", "take 1 with 1", "delete 1", "revive",
                "mint 2", "take 2 with 1", "delete 2", "close"
            ],
            id = "a job running on a runner under the tag"
        )
    ]
)
def test_serving_closes_the_engine_once_it_has_no_work_of_its_own(
    harbor  : Callable[..., list[str]],
    running : WorkflowJob,
    steps   : list[str]
):
    """
    Asserts that a serve keeps the engine open while a job runs on a runner
    under its own tag, as one a serve stopped without its cleanup left, and
    closes it once a poll finds no job it would take, no job running under
    its tag, and no runner it tends, whatever runs on another machine.
    """
    assert harbor(
        surveyed(1),
        surveyed(0, jobs=[running]),
        surveyed(1),
        job = ending
    ) == steps


@mark.parametrize(
    "grace, steps",
    [
        param(
            timedelta(minutes=2),
            [
                "open", "mint 1", "take 1 with 1", "delete 1", "close"
            ],
            id = "inside the grace period"
        ),
        param(
            timedelta(0),
            [
                "open", "mint 1", "take 1 with 1", "revive", "mint 2",
                "take 2 with 2", "delete 1", "delete 2", "close"
            ],
            id = "past the grace period"
        )
    ]
)
def test_serving_takes_another_users_run_only_once_it_has_waited(
    grace       : timedelta,
    harbor      : Callable[..., list[str]],
    monkeypatch : MonkeyPatch,
    steps       : list[str]
):
    """
    Asserts that a serve mints at once for a job of a run its own user
    started, and for a job of a run another user started only once it has
    seen that job queued for the grace period, so the machine of whoever
    pushed serves their jobs first.
    """
    monkeypatch.setattr(Shipyard, "grace", grace)
    teammate = QUEUED.model_copy(update={"actor": "kaylee", "id": 2})

    assert harbor(
        surveyed(1),
        surveyed(1, jobs=[QUEUED, teammate]),
        job = holding
    ) == steps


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
    "marked, running",
    [
        param(None, [], id="no push"),
        param(None, [RUNNING], id="a teammate's job running elsewhere"),
        param(timedelta(hours=1), [], id="a push since")
    ]
)
def test_serving_stops_once_it_has_had_nothing_of_its_own_to_serve(
    capsys  : CaptureFixture,
    harbor  : Callable[..., list[str]],
    marked  : timedelta | None,
    running : list[WorkflowJob]
):
    """
    Asserts that a serve stops once it has had no work of its own for the
    window, cleaning up as a stop does, whatever runs on another machine,
    whereas a push marking the berth since its last work holds it serving
    until the polls run out, the window counting from the later of the two.
    """
    if marked:
        Berth().mark()
        later = (datetime.now(UTC) + marked).timestamp()
        utime(Berth().marker, (later, later))

    async def idled(self: Fleet, runner: Runner, together: int):
        """
        Ends the job, moving the serve's last work back past the window.
        """
        self.active = datetime.now(UTC) - timedelta(hours=1)
        await ending(self, runner, together)

    assert harbor(
        surveyed(1),
        surveyed(0, jobs=running),
        surveyed(0, jobs=running),
        job = idled
    ) == ["open", "mint 1", "take 1 with 1", "delete 1", "close"]
    assert (
        "nothing of its own to serve for 30 minutes" in capsys.readouterr().out
    ) is (marked is None)


@mark.parametrize(
    "job, lasting, reason",
    [
        param(
            working,
            timedelta(days=1),
            "outlived the longest timeout-minutes",
            id = "runners past their jobs' timeout"
        ),
        param(
            working,
            timedelta(0),
            "reads as public",
            id = "runners busy inside the timeout"
        ),
        param(holding, timedelta(0), "has drained", id="runners waiting for jobs")
    ]
)
def test_a_drain_mints_nothing_and_stops_once_its_runners_finish(
    capsys  : CaptureFixture,
    harbor  : Callable[..., list[str]],
    job     : Callable[[Fleet, Runner, int], Awaitable[None]],
    lasting : timedelta,
    reason  : str
):
    """
    Asserts that once `SIGUSR1` asks a serve to drain it mints no runner for
    a job still queued and removes each runner waiting for a job, and stops
    once no runner it tends runs, or once its runners' jobs outlive the
    timeout, stopping each runner's container as a stop does, whereas busy
    runners inside the timeout keep it polling.
    """

    async def draining(self: Fleet, runner: Runner, together: int):
        """
        Sends the drain once the second runner starts and waits for the
        serve to take it, while the polls go on, then takes the job as `job`
        does, the drain moved `lasting` into the past.
        """
        if runner.name.endswith("-2"):
            kill(getpid(), SIGUSR1)
            while self.draining is None:
                await sleep(0)
            self.draining -= lasting
        await job(self, runner, together)

    assert harbor(*[surveyed(2)] * 8, job=draining) == [
        "open", "mint 1", "take 1 with 2", "mint 2",
        "take 2 with 2", "delete 1", "delete 2", "close"
    ]
    assert reason in capsys.readouterr().out


@mark.parametrize(
    "running, reason",
    [
        param(LEFTOVER, None, id="a job running on a runner under the tag"),
        param(
            RUNNING,
            "The shipyard has drained, so it stops.",
            id = "a teammate's job running on another machine"
        )
    ]
)
def test_a_drain_waits_for_each_job_running_on_a_runner_under_its_tag(
    reason  : str | None,
    running : WorkflowJob
):
    """
    Asserts that a drain holds the serve while a job runs on a runner
    under its tag that it does not tend, as one a serve stopped without
    its cleanup left, and stops it once no such job runs, whatever runs on
    another machine.
    """
    assert fleet(draining=datetime.now(UTC)).ending(
        surveyed(0, jobs=[running])
    ) == reason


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


def test_the_login_is_the_one_gh_holds(fp: FakeProcess):
    """
    Asserts that the serve reads its user's login from `gh`, which a run's
    `triggering_actor` names where the user started it.
    """
    fp.register(["gh", "api", "user", "--jq", ".login"], stdout="jybbs\n")

    assert LOGIN.func(yard()) == "jybbs"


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


@fixture
def started(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    switch      : Callable[..., None],
    tmp_path    : Path
) -> Callable[..., str]:
    """
    Answers the reads the start makes of the repository and of git, in
    `tmp_path` as the checkout pushing.

    Returns:
        A function starting a serve where the repository reads as
        `visibility` and the switch as `held`, or failing where `refused`,
        and returning the line the hook prints.
    """
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("GIT_DIR", "/elsewhere/.git")
    monkeypatch.setenv("GIT_EDITOR", "vi")

    def start(
        held       : str  = variables(SHIPYARD="true"),
        refused    : bool = False,
        visibility : str  = "PRIVATE"
    ) -> str:
        """
        Starts the serve.
        """
        switch(held=held, refused=refused, visibility=visibility)
        fp.register(
            ["git", "rev-parse", "--local-env-vars"],
            stdout = "GIT_DIR\nGIT_WORK_TREE\n"
        )
        return Shipyard.start()

    return start


@mark.parametrize(
    "answers, line",
    [
        param(
            {"refused": True},
            "gh could not read the repository, so the push started no serve.",
            id = "gh refused"
        ),
        param(
            {"visibility": "PUBLIC"},
            "The repository reads as public, so the push started no serve.",
            id = "a public repository"
        ),
        param(
            {"held": variables(SHIPYARD="false")},
            "The repository variable SHIPYARD does not read true, so the push started "
            "no serve.",
            id = "the switch off"
        )
    ]
)
def test_a_push_starts_no_serve_where_the_shipyard_does_not_serve(
    answers : dict,
    fp      : FakeProcess,
    line    : str,
    started : Callable[..., str]
):
    """
    Asserts that a push starts no serve and leaves the marker alone where
    gh cannot read the repository, the repository reads as public, or the
    switch does not read `true`, saying which in its one line.
    """
    assert (started(**answers), Berth().marked) == (line, None)
    assert ["mise", "run", "shipyard:serve", "--", "--wait"] not in fp.calls


@mark.parametrize(
    "holding, line",
    [
        param(
            False,
            "The push started shipyard:serve, which writes to {log}.",
            id = "none serving"
        ),
        param(
            True,
            "shipyard:serve already serves from /elsewhere, and the serve this push "
            "started takes over should it exit.",
            id = "a serve serving"
        )
    ]
)
def test_a_push_starts_a_waiting_serve_in_a_session_of_its_own(
    checked  : Checked,
    fp       : FakeProcess,
    holding  : bool,
    line     : str,
    started  : Callable[..., str],
    tmp_path : Path
):
    """
    Asserts that a push where the shipyard serves touches the marker and
    starts a serve from the checkout pushing that waits for the lock, in
    a session of its own reading nothing from the terminal, writing to the
    serve log there, and without the variables git sets for the repository,
    then names the checkout already serving where one serves.
    """
    launched = []
    fp.register(
        ["mise", "run", "shipyard:serve", "--", "--wait"],
        callback = lambda process: launched.append(process.kwargs)
    )
    with ExitStack() as serving:
        if holding:
            checked()
            serving.enter_context(Berth().held(timedelta(0)))
            moored(Berth())
        printed = started()

    sent = launched[0]
    assert (printed, Berth().marked is not None) == (
        line.format(log=Shipyard.log),
        True
    )
    assert (
        sent["cwd"],
        sent["start_new_session"],
        sent["stdin"],
        sent["stderr"],
        Path(sent["stdout"].name),
        {"GIT_DIR", "GIT_EDITOR"} & set(sent["env"])
    ) == (tmp_path, True, DEVNULL, STDOUT, tmp_path / Shipyard.log, {"GIT_EDITOR"})


@mark.parametrize(
    "serving, command, standing, status, restarted",
    [
        param(True, REMOVAL, 0, 0, True, id="a serve from another checkout"),
        param(True, REMOVAL, 128, 0, False, id="a serve from the checkout removed"),
        param(True, REMOVAL, 0, 3, True, id="a removal git refused"),
        param(False, REMOVAL, None, 0, False, id="no serve"),
        param(True, [], None, 0, False, id="no command")
    ]
)
def test_stopping_runs_the_command_and_starts_the_drained_serve_where_it_stands(
    capsys      : CaptureFixture,
    command     : list[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    restarted   : bool,
    serving     : bool,
    standing    : int | None,
    status      : int,
    tmp_path    : Path
):
    """
    Asserts that stopping runs the command it is given while it holds the
    lock and returns the status that command exits with, then starts the
    drained serve again from the checkout it ran from where git still reads
    that checkout, as where the command removed another worktree, and starts
    none where the command removed that checkout, no serve was drained, or
    no command was given.
    """
    steps, drained = [], Holder(checkout=tmp_path, pid=1) if serving else None

    @contextmanager
    def stopped(self: Berth) -> Iterator[Holder | None]:
        """
        Stands for the drain, recording when the hold ends.
        """
        yield drained
        steps.append("let go")

    monkeypatch.setattr(Berth, "stopped", stopped)
    if command:
        fp.register(
            command,
            callback   = lambda process: steps.append("run"),
            returncode = status
        )
    if standing is not None:
        fp.register(
            ["git", "-C", str(tmp_path), "rev-parse", "--git-dir"],
            returncode = standing
        )
    fp.register(["git", "rev-parse", "--local-env-vars"])
    fp.register(
        ["mise", "run", "shipyard:serve", "--", "--wait"],
        callback = lambda process: steps.append(("start", process.kwargs["cwd"]))
    )

    assert (Shipyard.stop(command), steps) == (
        status,
        [
            *(["run"] if command else []),
            *([("start", tmp_path)] if restarted else []),
            "let go"
        ]
    )
    assert ("again from" in capsys.readouterr().out) is restarted


def test_the_shipyard_reads_the_host_the_image_and_the_runs_one_event_queues(
    monkeypatch : MonkeyPatch,
    sized       : Callable[[int, int], None],
    tree        : TreeWriter
):
    """
    Asserts that the shipyard the task serves reads the platform it runs
    on, the image the variable mise sets for the task names, the tag the
    machine holds, and as many runners as the most runs one event queues at
    once among the routed jobs waiting on no other job, each row of a matrix
    a run of its own, across the workflows a pull request or a push starts
    together, leaving out a job waiting on another, a job naming its image
    alone, and a dispatch, which starts one workflow alone.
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

    assert Shipyard.read() == yard(
        capacity = Capacity(cpus=8, memory=16384, runners=3),
        tag      = Berth().tag()
    )


@mark.parametrize(
    "host, provisions",
    [
        param(Host.MACOS, [["mise", "install", "--include-task-tools"]], id="macos"),
        param(Host.LINUX, [], id="linux")
    ]
)
@mark.parametrize("folder", [param(None, id="no hooks"), param(".githooks", id="ours")])
def test_installing_turns_the_hook_on_and_removes_the_login_service(
    fp          : FakeProcess,
    folder      : str | None,
    host        : Host,
    hooked      : Callable[[str | None], None],
    monkeypatch : MonkeyPatch,
    provisions  : list[list[str]],
    reported    : Callable[..., None]
):
    """
    Asserts that installing installs the shipyard task's tools on macOS,
    runs the shipyard's doctor checks, then points the clone's hooks at
    the tracked folder and removes the login service an earlier install
    registered, returning it.
    """
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: host))
    monkeypatch.setattr(Service, "uninstall", lambda self: True)
    for call in provisions:
        fp.register(call)
    reported(engine="pass")
    hooked(folder)
    fp.register(["git", "config", "core.hooksPath", ".githooks"])

    assert (Shipyard.install(), [call for call in fp.calls if "--get" not in call]) == (
        host.service(),
        [
            *provisions,
            ["mise", "doctor", "project", "--json"],
            ["git", "config", "core.hooksPath", ".githooks"]
        ]
    )


def test_the_tag_is_drawn_once_as_eight_hex_digits_and_kept():
    """
    Asserts that the tag is 8 lowercase hex digits drawn once for the user
    on the machine and read back unchanged.
    """
    drawn = Berth().tag()

    assert (bool(fullmatch(r"[0-9a-f]{8}", drawn)), Berth().tag()) == (True, drawn)


@mark.parametrize(
    "folder, unsets",
    [
        param(".githooks", [["git", "config", "--unset", "core.hooksPath"]], id="ours"),
        param(".husky", [], id="another folder"),
        param(None, [], id="none")
    ]
)
def test_uninstalling_turns_off_only_the_hook_install_turned_on(
    fp          : FakeProcess,
    folder      : str | None,
    hooked      : Callable[[str | None], None],
    monkeypatch : MonkeyPatch,
    unsets      : list[list[str]]
):
    """
    Asserts that uninstalling unsets the clone's `core.hooksPath` only where
    it names the tracked folder, and removes the login service an earlier
    install registered.
    """
    removed = []
    monkeypatch.setattr(Host, "current", classmethod(lambda cls: Host.LINUX))
    monkeypatch.setattr(
        UserUnit,
        "uninstall",
        lambda self: removed.append(self) or False
    )
    hooked(folder)
    fp.register(["git", "config", "--unset", "core.hooksPath"])

    assert (Shipyard.uninstall(), removed, list(fp.calls)[1:]) == (
        None,
        [Host.LINUX.service()],
        unsets
    )


@mark.parametrize(
    "kind, removing",
    [
        param(
            LaunchAgent,
            [["launchctl", "bootout", "gui/501/fyi.tidemark.shipyard"]],
            id = "launchd"
        ),
        param(
            UserUnit,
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
@mark.parametrize(
    "written",
    [param(True, id="written"), param(False, id="never written")]
)
@mark.usefixtures("homed")
def test_the_login_service_an_earlier_install_wrote_is_stopped_and_removed(
    fp          : FakeProcess,
    kind        : type[LaunchAgent | UserUnit],
    monkeypatch : MonkeyPatch,
    removing    : list[list[str]],
    written     : bool
):
    """
    Asserts that removing the login service stops it through the platform's
    manager and removes its file where an earlier install wrote one, and
    sends the manager nothing where none was written.
    """
    monkeypatch.setattr(shipyard, "getuid", lambda: 501)
    service = kind(label="fyi.tidemark.shipyard")
    if written:
        service.path.parent.mkdir(parents=True)
        service.path.write_text("", encoding="utf-8")
    for call in removing:
        fp.register(call)

    assert (service.uninstall(), list(fp.calls), service.path.exists()) == (
        written,
        removing if written else [],
        False
    )


@mark.parametrize(
    "kind, path",
    [
        param(
            LaunchAgent,
            "Library/LaunchAgents/fyi.tidemark.shipyard.plist",
            id = "launchd"
        ),
        param(
            UserUnit,
            ".config/systemd/user/fyi.tidemark.shipyard.service",
            id = "systemd"
        )
    ]
)
def test_the_login_service_is_found_where_an_earlier_install_wrote_it(
    homed : Path,
    kind  : type[Service],
    path  : str
):
    """
    Asserts that the launchd agent sits under the user's own launch agents
    and the systemd user unit under the XDG configuration home.
    """
    assert kind(label="fyi.tidemark.shipyard").path == homed / path


def timed_out(process: FakePopen):
    """
    Raises what `subprocess.run` raises for a start still running at its
    timeout.
    """
    raise TimeoutExpired(process.args, PodmanMachine.limit.total_seconds())


@mark.usefixtures("found")
@mark.parametrize(
    "state, containers, steps",
    [
        param(None, "", [["init"], ["start"], ["stop"]], id="a machine created"),
        param(
            "stopped",
            "",
            [["stop"], ["set", *RESHAPE], ["start"], ["stop"]],
            id = "a stopped machine"
        ),
        param(
            "running",
            "",
            [["stop"], ["set", *RESHAPE], ["start"], ["stop"]],
            id = "a running machine"
        ),
        param("running", "f00d\n", [["stop"]], id="a machine still running a job")
    ]
)
def test_the_machine_is_created_reshaped_or_reused_then_stopped_once_the_block_ends(
    containers  : str,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    state       : str | None,
    steps       : list[list[str]],
    tmp_path    : Path
):
    """
    Asserts that the machine is created where none by its name exists, taken
    as it stands where it still runs a container, as one a serve stopped
    without its cleanup left mid-job, and otherwise stopped and set to the
    CPUs and the memory the capacity sizes whether it runs or not, then
    started, and stopped once the block ends, with its settings written
    where Podman is pointed at them.
    """
    monkeypatch.chdir(tmp_path)
    unmounted(fp, tmp_path, state)
    fp.register(
        ["podman", "--connection", PodmanMachine.name, "ps", "--quiet"],
        stdout = containers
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

    assert traced(fp) == steps
    assert pointed == [str(PodmanMachine.settings.absolute())] * len(steps)


@mark.parametrize(
    "wait, waited",
    [
        param(True, Shipyard.handover, id="from the hook"),
        param(False, timedelta(0), id="by hand")
    ]
)
def test_only_the_serve_the_hook_starts_waits_for_the_lock(
    monkeypatch : MonkeyPatch,
    wait        : bool,
    waited      : timedelta
):
    """
    Asserts that a serve the pre-push hook starts waits for the lock up
    to the handover, whereas a serve started by hand takes it at once or
    refuses.
    """
    held = []
    monkeypatch.setattr(Host, "require", lambda self: None)
    monkeypatch.setattr(Shipyard, "check", classmethod(lambda cls: None))
    monkeypatch.setattr(
        Berth,
        "held",
        lambda self, waiting: held.append(waiting) or nullcontext()
    )

    async def keep(self: Fleet):
        """
        Stands for the serve's loop.
        """

    monkeypatch.setattr(Fleet, "keep", keep)

    yard().serve(wait=wait)

    assert held == [waited]


def traced(fp: FakeProcess) -> list[list[str]]:
    """
    Lists each `podman machine` call but the inspects, in order and without
    the machine's name.
    """
    return [
        call[2:-1] for call in fp.calls if call[1] == "machine" and call[2] != "inspect"
    ]


def unmounted(fp: FakeProcess, path: Path, state: str | None, occurrences: int = 1):
    """
    Answers `podman machine inspect` `occurrences` times with a machine in
    `state` that mounts nothing, its file under `path`, or as missing where
    `state` is `None`.
    """
    (path / "shipyard.json").write_text(dumps({"Mounts": []}), encoding="utf-8")
    fp.register(
        INSPECT,
        occurrences = occurrences,
        **{"returncode": 125} if state is None else {
            "stdout": dumps([{"ConfigDir": {"Path": str(path)}, "State": state}])
        }
    )


def yard(host: Host = Host.LINUX, **fields) -> Shipyard:
    """
    Poses the shipyard of `host` serving the pinned image at `CAPACITY`
    under `TAG`, each of `fields` taking the place of its own.
    """
    return Shipyard(
        **{
            "capacity" : CAPACITY,
            "host"     : host,
            "image"    : IMAGE,
            "tag"      : TAG
        } | fields
    )


def test_a_poll_where_git_reads_no_checkout_refuses_before_reading_the_repository(
    checked : Checked,
    fp      : FakeProcess
):
    """
    Asserts that a poll first asks git whether it still reads the checkout
    the serve runs from, and refuses before reading the repository where it
    does not, as once that worktree is removed, rather than polling again.
    """
    checked(128)

    with raises(Unready, match="Git reads no checkout"):
        Survey.read()
    assert list(fp.calls) == [checked.command]


@mark.usefixtures("found")
@mark.parametrize(
    "state, steps, opening",
    [
        param(None, [["init"]], PodmanMachine.running, id="a machine created"),
        param(
            "stopped",
            [["stop"], ["set", *RESHAPE]],
            PodmanMachine.running,
            id = "a machine reshaped"
        ),
        param("stopped", [], PodmanMachine.revive, id="a machine revived")
    ]
)
def test_a_start_past_the_limit_stops_the_machine_and_raises(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    opening     : Callable[[PodmanMachine], object],
    state       : str | None,
    steps       : list[list[str]],
    tmp_path    : Path
):
    """
    Asserts that each route to starting the machine runs the start alone
    under the limit, and that a start still running at the limit stops the
    machine, leaving the next try a stopped machine, and raises naming the
    limit in minutes.
    """
    monkeypatch.chdir(tmp_path)
    unmounted(fp, tmp_path, state)
    for step in steps:
        fp.register(["podman", "machine", *step, PodmanMachine.name])
    fp.register(START, callback=timed_out)
    fp.register(HALT)
    spawn = Mock(wraps=shipyard.run)
    monkeypatch.setattr(shipyard, "run", spawn)

    with (
        raises(TimeoutError, match="did not start within 10 minutes"),
        opening(PodmanMachine(capacity=CAPACITY))
    ):
        pass

    assert [
        (call.args[0], call.kwargs["timeout"])
        for call in spawn.call_args_list
        if call.kwargs.get("timeout")
    ] == [(START, PodmanMachine.limit.total_seconds())]
    assert traced(fp) == [*steps, ["start"], ["stop"]]


@mark.usefixtures("found")
def test_a_poll_whose_start_runs_past_the_limit_opens_the_machine_on_the_next_try(
    capsys      : CaptureFixture,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a poll whose machine does not start within the limit prints
    why and tries again in place of ending the serve, and that the next try
    stops, sets, and starts the machine and serves on.
    """
    monkeypatch.chdir(tmp_path)
    unmounted(
        fp          = fp,
        occurrences = 2,
        path        = tmp_path,
        state       = "stopped"
    )
    monkeypatch.setattr(Shipyard, "build", lambda self: None)
    monkeypatch.setattr(Shipyard, "interval", timedelta(0))
    monkeypatch.setattr(shipyard, "to_thread", inline)
    reads = iter([surveyed(1), surveyed(1), surveyed(0)])
    monkeypatch.setattr(Survey, "read", classmethod(lambda cls: next(reads)))
    fp.register(Host.MACOS.waking, occurrences=2)
    fp.register(
        ["podman", "machine", "set", *RESHAPE, PodmanMachine.name],
        occurrences = 2
    )
    fp.register(HALT, occurrences=4)
    fp.register(START, callback=timed_out)
    fp.register(START)
    serving = Fleet(shipyard=yard(Host.MACOS))

    async def polled() -> bool:
        """
        Polls once past the failure.
        """
        async with TaskGroup() as group:
            return await serving.poll(group)

    assert run(polled()) is True
    serving.close()
    assert traced(fp) == [["stop"], ["set", *RESHAPE], ["start"], ["stop"]] * 2
    assert (
        "did not start within 10 minutes, so the shipyard stopped it. "
        "The shipyard polls again in 0 s."
    ) in capsys.readouterr().out

