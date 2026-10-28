"""
Holds what the `shipyard:serve`, `shipyard:install`, `shipyard:uninstall`,
and `shipyard:retire` tasks run, meaning `Shipyard`, the switch routing
every workflow's jobs to the `Runner`s GitHub registers for one job each,
which the `Fleet` of one serve mints for each `WorkflowJob` a `Survey`
finds queued, as many at once as the `Capacity` the host affords sets,
each started in a fresh container of the image the shipyard builds on the
`Image` `.mise/config.toml` pins, on the `Host` serving it, inside the
`PodmanMachine` the task creates on macOS or the `PodmanPod` it creates
on Linux and WSL 2, and started with each session by the `LaunchAgent` or
the `UserUnit` that installs it as a `Service`. The module reaches GitHub
through `GhCall` from `task_io`, which the editable install puts on the
path, so it imports only inside a checkout.
"""

from asyncio         import CancelledError, Task, TaskGroup, create_subprocess_exec, create_task, current_task
from asyncio         import get_running_loop, run as run_loop, shield, sleep, timeout, to_thread, wait
from collections.abc import Iterable, Iterator, Mapping, MutableMapping
from configparser    import ConfigParser
from contextlib      import ExitStack, contextmanager, suppress
from datetime        import timedelta
from enum            import StrEnum, auto
from fcntl           import LOCK_EX, LOCK_NB, flock
from functools       import cached_property
from io              import StringIO
from itertools       import count, islice
from more_itertools  import always_iterable
from os              import confstr, environ, getpid, getuid, pathsep, process_cpu_count, sysconf
from pathlib         import Path
from platform        import machine, release
from plistlib        import dumps as to_plist
from pydantic        import BaseModel, Field, InstanceOf, PositiveInt, SecretStr
from pydantic_core   import from_json
from shlex           import join
from shutil          import which
from signal          import SIGHUP, SIGINT, SIGTERM
from subprocess      import CalledProcessError, PIPE, Popen, STDOUT, run
from sys             import platform
from task_io         import GhCall
from tempfile        import gettempdir
from tenacity        import AsyncRetrying, RetryCallState, retry_if_exception_type, wait_full_jitter
from tomlkit         import dumps
from typing          import ClassVar, Self

from tidemark.docs.repository import Doctor
from tidemark.repo.exceptions import Unready
from tidemark.repo.schemas    import Job
from tidemark.repo.tree       import Tree


class Capacity(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How much of the host the shipyard takes while it serves, and how many
    runners run at once inside it, where the CPUs and the memory it takes
    bound every job together, held by the podman machine on macOS and by the
    pod every container joins on Linux and WSL 2.
    """

    spare: ClassVar[int] = 2
    """
    The CPUs left to the host's own work, such as its desktop.
    """

    variable: ClassVar[str] = "usage_runners"
    """
    The variable mise sets from the `--runners` flag of `shipyard:serve`, or
    from `SHIPYARD_RUNNERS` where the flag is left out.
    """

    cpus: PositiveInt
    """
    The CPUs the shipyard takes, every CPU of the host's but `spare`.
    """

    memory: PositiveInt
    """
    The memory the shipyard takes in MiB, half of the host's.
    """

    runners: PositiveInt
    """
    How many runners run at once, at the most.
    """

    def counts(self, together: int) -> list[str]:
        """
        Spells the options giving a container its share of the CPUs the
        shipyard takes while `together` containers run at once, the CPUs
        divided among them and one at the least, as the count pytest-xdist,
        Vitest, and Python read, where `os.cpu_count()` reads the host's
        on Linux.
        """
        share = max(self.cpus // together, 1)
        return [
            option
            for variable in (
                "PYTEST_XDIST_AUTO_NUM_WORKERS", "PYTHON_CPU_COUNT",
                "VITEST_MAX_WORKERS"
            )
            for option in ("--env", f"{variable}={share}")
        ]

    @classmethod
    def read(cls, queued: int) -> Self:
        """
        Sizes the shipyard from the host the task runs on, running as many
        runners at once as the variable `variable` names, or otherwise one
        for each of the `queued` jobs one push starts at once.
        """
        # 2**21 bytes are 2 MiB, so `memory` is half the host's memory in MiB
        return cls(
            cpus    = max(process_cpu_count() - cls.spare, 1),
            memory  = sysconf("SC_PAGE_SIZE") * sysconf("SC_PHYS_PAGES") // 2**21,
            runners = environ.get(cls.variable) or queued
        )


class Image(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    GitHub's runner image as the `shipyard:serve` block of
    `.mise/config.toml` pins it, by the runner release it is tagged with and
    the digest of its index, which `lock:lift` moves to the latest release
    `repository` publishes.
    """

    repository: ClassVar[str] = "actions/runner"
    """
    The GitHub repository whose releases tag the image.
    """

    task: ClassVar[str] = "shipyard:serve"
    """
    The task whose variables pin the image.
    """

    variable: ClassVar[str] = "SHIPYARD_IMAGE"
    """
    The variable naming the image to that task.
    """

    digest: str
    """
    The SHA-256 digest of the image's index, which names the build for
    every platform the image carries.
    """

    name: str
    """
    The address of the image in its registry.
    """

    tag: str
    """
    The runner release the image is tagged with.
    """

    @property
    def reference(self) -> str:
        """
        Names the image by its tag and its digest, the form Podman pulls.
        """
        return f"{self.name}:{self.tag}@{self.digest}"

    @classmethod
    def home(cls, config: Mapping) -> MutableMapping:
        """
        Reaches the table of `config`, the parsed `.mise/config.toml`, whose
        `variable` pins the image.
        """
        return config["tasks"][cls.task]["env"]

    def pin(self, config: Mapping):
        """
        Writes the image into `config`, the parsed `.mise/config.toml`, as
        the variable `variable` pins it.
        """
        self.home(config)[self.variable] = self.reference

    @classmethod
    def pinned(cls, config: Mapping) -> Self:
        """
        Reads the image `config`, the parsed `.mise/config.toml`, pins.
        """
        return cls.read(cls.home(config)[cls.variable])

    @classmethod
    def read(cls, reference: str) -> Self:
        """
        Parses `reference`, an image named by its tag and its digest.
        """
        named, _, digest = reference.partition("@")
        name, _, tag     = named.rpartition(":")
        return cls(digest=digest, name=name, tag=tag)


class Runner(BaseModel, extra="ignore", frozen=True):
    """
    One self-hosted runner the repository registers, as GitHub lists it,
    or as GitHub's endpoint for a just-in-time runner mints it beside the
    configuration the runner starts from, which registers it for one job.
    """

    group: ClassVar[int] = 1
    """
    The runner group every runner joins, the default group the repository
    registers its runners in.
    """

    variable: ClassVar[str] = "ACTIONS_RUNNER_INPUT_JITCONFIG"
    """
    The variable the runner reads its configuration from, which it clears
    before running a job.
    """

    id   : int
    name : str
    busy : bool = False

    config: SecretStr | None = None
    """
    The encoded just-in-time configuration the runner starts from, which
    a listed runner carries none of.
    """

    status: str = "offline"
    """
    Whether GitHub reads the runner as connected, `online`, or not,
    `offline`, as a minted runner reads until its container connects.
    """

    @property
    def environment(self) -> dict[str, str]:
        """
        Passes the configuration in `variable`.
        """
        return {self.variable: self.config.get_secret_value()}

    @property
    def ours(self) -> bool:
        """
        Tells whether the runner carries a name the shipyard mints under,
        opening on `shipyard-`, whichever machine minted it.
        """
        return self.name.startswith(f"{Shipyard.label}-")

    @property
    def stale(self) -> bool:
        """
        Tells whether the runner is one of the shipyard's that GitHub reads
        as offline and running no job.
        """
        return self.ours and self.status == "offline" and not self.busy

    def delete(self) -> bool:
        """
        Asks GitHub to remove the runner.

        Returns:
            Whether GitHub removed it, which it refuses for a runner running
            a job and for one it has already removed after its job.
        """
        return not (
            GhCall.api(f"actions/runners/{self.id}", method="DELETE")
                  .attempt().returncode
        )

    @classmethod
    def listed(cls) -> list[Self]:
        """
        Reads every self-hosted runner the repository registers, on every
        page of its listing.
        """
        return [
            cls.model_validate(runner)
            for page in GhCall.listing("actions/runners").read()
            for runner in page["runners"]
        ]

    @classmethod
    def minted(cls, name: str) -> Self:
        """
        Registers a just-in-time runner named `name` carrying the
        shipyard's label alone, through the endpoint documented at
        https://docs.github.com/en/rest/actions/self-hosted-runners.
        """
        made = GhCall.api(
            "actions/runners/generate-jitconfig",
            body = {
                "name"            : name,
                "runner_group_id" : cls.group,
                "labels"          : [Shipyard.label]
            },
            method = "POST"
        ).read()
        return cls.model_validate(
            made["runner"] | {"config": made["encoded_jit_config"]}
        )


class WorkflowJob(BaseModel, extra="ignore", frozen=True):
    """
    One job of a workflow run as GitHub's REST API lists it, under the
    labels its `runs-on` resolved to and how far it has got, which is
    `queued` until a runner takes it.
    """

    labels : list[str]
    status : str

    @property
    def outstanding(self) -> bool:
        """
        Tells whether the job is routed to the shipyard and has yet to
        complete.
        """
        return Shipyard.label in self.labels and self.status != "completed"

    @property
    def queued(self) -> bool:
        """
        Tells whether the job waits for a runner to take it.
        """
        return self.status == "queued"

    @classmethod
    def listed(cls) -> list[Self]:
        """
        Reads every job routed to the shipyard that has not completed, in
        each run GitHub lists as queued or in progress, since a run some of
        whose jobs started lists as in progress while its others, and each
        job waiting on them, queue, through the endpoints documented at
        https://docs.github.com/en/rest/actions/workflow-runs.
        """
        return [
            job
            for status in ("queued", "in_progress")
            for runs in (
                GhCall.listing(f"actions/runs?status={status}&per_page=100")
                      .read()
            )
            for listed in runs["workflow_runs"]
            for jobs in (
                GhCall.listing(f"actions/runs/{listed['id']}/jobs?per_page=100")
                      .read()
            )
            for job in map(cls.model_validate, jobs["jobs"])
            if job.outstanding
        ]


class Survey(BaseModel, extra="forbid", frozen=True):
    """
    What one poll of a serve reads of the repository: whether it reads as
    public, whether the variable `Shipyard.variable` reads `true`, every job
    routed to the shipyard while it does, and every runner it registers.
    """

    public   : bool
    jobs     : list[WorkflowJob] = []
    runners  : list[Runner]      = []
    switched : bool              = False

    @property
    def active(self) -> bool:
        """
        Tells whether any job routed to the shipyard has yet to complete,
        which a run's later jobs wait on.
        """
        return bool(self.jobs)

    @property
    def queued(self) -> int:
        """
        Counts the jobs routed to the shipyard that wait for a runner.
        """
        return sum(job.queued for job in self.jobs)

    @classmethod
    def read(cls) -> Self:
        """
        Reads the repository's visibility, and while it is private, the
        variable `Shipyard.variable`, ignoring case as the workflows'
        expression compares it, every runner the repository registers, and
        every job routed to the shipyard where the variable reads `true`.
        """
        if GhCall.of(
            "repo",
            "view",
            "--json",
            "visibility"
        ).read()["visibility"] == "PUBLIC":
            return cls(public=True)

        switched = (
            Shipyard.variables()
                    .get(Shipyard.variable, "")
                    .casefold()
        ) == "true"
        return cls(
            jobs     = WorkflowJob.listed() if switched else [],
            public   = False,
            runners  = Runner.listed(),
            switched = switched
        )


class Host(StrEnum):
    """
    The platform of the machine serving runners, which names each runner it
    mints and sets how each runner's container starts and how the session
    starts serving.
    """

    LINUX = auto()
    MACOS = auto()
    WSL   = auto()

    @property
    def commands(self) -> tuple[str, ...]:
        """
        Names each command the host starts a runner's container through.
        """
        return (*PodmanMachine.helpers, "podman") if self is Host.MACOS else ("podman",)

    @property
    def install(self) -> str:
        """
        Says how to install the commands the host lacks, mise's install of
        the task's own tools on macOS and the distro's engine elsewhere, as
        the doctor check on that engine hints.
        """
        if self is Host.MACOS:
            return "Run `mise install --include-task-tools`, which installs them."
        return Doctor.read().declared[f"{Shipyard.label}:engine"]["hint"]

    @property
    def joining(self) -> list[str]:
        """
        Spells the options joining a container to the pod holding every
        container together on Linux and WSL 2, where the podman machine
        holds them itself on macOS.
        """
        return [] if self is Host.MACOS else ["--pod", PodmanPod.name]

    @property
    def podman(self) -> list[str]:
        """
        Spells the start of each container command, which reaches the podman
        machine through its connection on macOS.
        """
        if self is Host.MACOS:
            return ["podman", "--connection", PodmanMachine.name]
        return ["podman"]

    @property
    def waking(self) -> list[str]:
        """
        Spells the command holding the machine awake until the process
        reading it ends, `caffeinate` on macOS and `systemd-inhibit`
        elsewhere.
        """
        if self is Host.MACOS:
            return ["caffeinate", "-i", "-w", str(getpid())]

        return [
            "systemd-inhibit", "--what=idle:sleep", "--who=shipyard:serve",
            "--why=A runner waits for a job", "tail",
            f"--pid={getpid()}",
            "-f", "/dev/null"
        ]

    @contextmanager
    def awake(self) -> Iterator[None]:
        """
        Holds the machine awake for as long as the block runs.
        """
        holding = Popen(self.waking)
        try:
            yield
        finally:
            holding.terminate()

    @classmethod
    def current(cls) -> Self:
        """
        Reads the platform the interpreter runs on, telling WSL 2 from
        another Linux by the `microsoft` its kernel's release names.

        Raises:
            Unready: On a Mac without Apple silicon, for which Podman
                     publishes no build.
        """
        if platform == "darwin":
            if machine() != "arm64":
                raise Unready(
                    "Podman publishes its macOS build for Apple silicon alone."
                )
            return cls.MACOS

        return cls.WSL if "microsoft" in release().lower() else cls.LINUX

    def engine(self, capacity: Capacity) -> PodmanMachine | PodmanPod:
        """
        Names what holds every container to `capacity`, the podman machine
        on macOS and the pod on the distro's own engine elsewhere.
        """
        if self is Host.MACOS:
            return PodmanMachine(capacity=capacity)
        return PodmanPod(capacity=capacity)

    def require(self):
        """
        Confirms the host carries every command it starts containers
        through.

        Raises:
            Unready: Naming each missing command beside how to install it.
        """
        if missing := [command for command in self.commands if not which(command)]:
            raise Unready(f"The machine lacks {', '.join(missing)}. {self.install}")

    def service(self, checkout: Path) -> LaunchAgent | UserUnit:
        """
        Names the login service serving from `checkout`, a launchd agent
        on macOS and a systemd user unit elsewhere, each under the reverse
        of the repository's domain followed by the shipyard's label, as
        `fyi.tidemark.shipyard`.
        """
        label = ".".join([*reversed(Tree().domain.split(".")), Shipyard.label])
        if self is Host.MACOS:
            return LaunchAgent(checkout=checkout, label=label)
        return UserUnit(checkout=checkout, label=label)


class PodmanMachine(BaseModel, extra="forbid", frozen=True):
    """
    The podman machine named `name` running each runner's container on
    macOS, on Apple's hypervisor through `vfkit` with `gvproxy` carrying
    its network, holding the CPUs and the memory `capacity` sizes, which the
    file at `settings` sets for a new machine as the containers.conf Podman
    loads last.
    """

    helpers  : ClassVar[tuple[str, ...]] = ("gvproxy", "vfkit")
    name     : ClassVar[str]             = "shipyard"
    settings : ClassVar[Path]            = Path(".cache/shipyard/containers.conf")

    capacity: Capacity

    @property
    def configuration(self) -> str:
        """
        Writes the containers.conf naming the folder of each helper `podman
        machine` starts, beside the machine's CPUs, its memory in MiB, the
        `applehv` provider, and no volume, where Podman's default mounts
        `/Users`, `/private`, and `/var/folders` into the machine.
        """
        return dumps(
            {
                "engine"  : {
                    "helper_binaries_dir": sorted(
                        {str(Path(which(helper)).parent) for helper in self.helpers}
                    )
                },
                "machine" : {
                    "cpus"     : self.capacity.cpus,
                    "memory"   : self.capacity.memory,
                    "provider" : "applehv",
                    "volumes"  : []
                }
            }
        )

    @property
    def environment(self) -> dict[str, str]:
        """
        Points Podman at the file `settings` names, on top of the
        environment the task runs in.
        """
        return environ | {"CONTAINERS_CONF_OVERRIDE": str(self.settings.absolute())}

    def inspected(self) -> dict | None:
        """
        Reads what `podman machine inspect` reports of the machine, or
        nothing where no machine by its name exists.
        """
        ran = run(
            ["podman", "machine", "inspect", self.name],
            capture_output = True,
            encoding       = "utf-8",
            env            = self.environment
        )
        return None if ran.returncode else from_json(ran.stdout)[0]

    def machine(self, *arguments: str):
        """
        Runs `podman machine` with `arguments` under the machine's settings,
        raising on a nonzero status.
        """
        run(["podman", "machine", *arguments], check=True, env=self.environment)

    def revive(self):
        """
        Starts the machine again where it no longer runs, as after the Mac
        slept through it or someone stopped it by hand.
        """
        if (self.inspected() or {}).get("State") != "running":
            self.machine("start", self.name)

    @contextmanager
    def running(self) -> Iterator[None]:
        """
        Creates the machine where none by its name exists, and otherwise
        stops it and sets its CPUs and memory to those `capacity` sizes
        through `podman machine set`, which leaves a machine already of that
        shape as it stands, then starts it and stops it once the block ends.

        Raises:
            Unready: Where a machine by its name shares a folder of the
                     Mac's, which `podman machine set` cannot remove.
        """
        self.settings.parent.mkdir(exist_ok=True, parents=True)
        self.settings.write_text(self.configuration, encoding="utf-8")
        if (found := self.inspected()) is None:
            self.machine("init", self.name)
        elif self.shares(found):
            raise Unready(
                f"The podman machine {self.name} shares a folder of the Mac's, so "
                f"remove it with `podman machine rm {self.name}` and serve again."
            )
        else:
            self.machine("stop", self.name)
            self.machine(
                "set",
                f"--cpus={self.capacity.cpus}",
                f"--memory={self.capacity.memory}",
                self.name
            )

        self.machine("start", self.name)
        try:
            yield
        finally:
            self.machine("stop", self.name)

    def shares(self, inspected: Mapping) -> bool:
        """
        Tells whether the machine `inspected` describes mounts a folder
        of the Mac's, as the file Podman keeps it in under the folder the
        report names records it.
        """
        return bool(
            from_json(
                Path(inspected["ConfigDir"]["Path"], f"{self.name}.json").read_bytes()
            )["Mounts"]
        )


class PodmanPod(BaseModel, extra="forbid", frozen=True):
    """
    The pod named `name` that every runner's container joins on Linux and
    WSL 2, holding them together to the CPUs and the memory `capacity`
    sizes on the cgroup Podman makes each member's parent, and sharing no
    namespace among them, each job keeping its own network.
    """

    name: ClassVar[str] = "shipyard"

    capacity: Capacity

    def create(self):
        """
        Creates the pod, replacing one by its name beside every container
        still in it.
        """
        run(
            [
                "podman", "pod", "create", "--replace", "--share=none",
                f"--cpuset-cpus=0-{self.capacity.cpus - 1}",
                f"--memory={self.capacity.memory}m",
                "--name", self.name
            ],
            check = True
        )

    def revive(self):
        """
        Creates the pod again where none by its name exists any longer, as
        after someone removed it by hand.
        """
        if run(["podman", "pod", "exists", self.name]).returncode:
            self.create()

    @contextmanager
    def running(self) -> Iterator[None]:
        """
        Creates the pod, replacing one an earlier serve left, and removes it
        beside any container still in it once the block ends.
        """
        self.create()
        try:
            yield
        finally:
            run(["podman", "pod", "rm", "--force", self.name], check=True)


class Service(BaseModel, extra="forbid", frozen=True):
    """
    The login service starting `shipyard:serve` from `checkout` with each of
    the user's sessions under `label`, restarting it `restart_seconds` after
    it fails, and stopping it with the session by the signal its stop sends,
    waiting `stop_seconds` for it to remove what it started.
    """

    restart_seconds : ClassVar[int] = 60
    stop_seconds    : ClassVar[int] = 90

    checkout : Path
    label    : str

    @property
    def command(self) -> list[str]:
        """
        Spells the command the service runs, `mise run shipyard:serve` by
        the path of the `mise` the install found.
        """
        return [which("mise"), "run", Image.task]

    @property
    def environment(self) -> dict[str, str]:
        """
        Sets the path to the folder holding `mise` ahead of the system's
        default, where the standard utilities sit, and Python's output to
        reach the log line by line.
        """
        return {
            "PATH"             : pathsep.join(
                [str(Path(self.command[0]).parent), confstr("CS_PATH")]
            ),
            "PYTHONUNBUFFERED" : "1"
        }

    def write(self):
        """
        Writes the service's definition to its path, making the folder
        holding it.
        """
        self.path.parent.mkdir(exist_ok=True, parents=True)
        self.path.write_text(self.definition, encoding="utf-8")


class LaunchAgent(Service):
    """
    The launchd agent in the user's GUI domain that starts `shipyard:serve`
    at login and once it fails, writing what it prints to `log` under the
    checkout.
    """

    log: ClassVar[Path] = Path(".cache/shipyard/serve.log")

    @property
    def definition(self) -> str:
        """
        Writes the agent's property list in the keys `launchd.plist(5)`
        documents.
        """
        logged = str(self.checkout / self.log)
        return to_plist(
            {
                "EnvironmentVariables" : self.environment,
                "ExitTimeOut"          : self.stop_seconds,
                "Label"                : self.label,
                "ProgramArguments"     : self.command,
                "RunAtLoad"            : True,
                "StandardErrorPath"    : logged,
                "StandardOutPath"      : logged,
                "ThrottleInterval"     : self.restart_seconds,
                "KeepAlive"            : {"SuccessfulExit": False},
                "WorkingDirectory"     : str(self.checkout)
            }
        ).decode()

    @property
    def domain(self) -> str:
        """
        Names the user's GUI domain, which `launchctl` loads the agent into.
        """
        return f"gui/{getuid()}"

    @property
    def path(self) -> Path:
        """
        Names the file the agent is written to, under the user's own
        `~/Library/LaunchAgents`.
        """
        return Path.home() / "Library/LaunchAgents" / f"{self.label}.plist"

    def install(self):
        """
        Writes the agent and loads it into the user's GUI domain, which
        starts it, unloading one an earlier install loaded first.
        """
        (self.checkout / self.log).parent.mkdir(exist_ok=True, parents=True)
        self.write()
        self.unload()
        run(["launchctl", "bootstrap", self.domain, str(self.path)], check=True)

    def uninstall(self):
        """
        Unloads the agent, which stops `shipyard:serve` by `SIGTERM`, and
        removes its file.
        """
        self.unload()
        self.path.unlink(missing_ok=True)

    def unload(self):
        """
        Unloads the agent from the user's GUI domain where it is loaded.
        """
        run(
            ["launchctl", "bootout", f"{self.domain}/{self.label}"],
            capture_output = True
        )


class UserUnit(Service):
    """
    The systemd user unit that starts `shipyard:serve` with the user's
    session and once it fails, writing what it prints to the journal.
    """

    @property
    def definition(self) -> str:
        """
        Writes the unit in the sections and keys `systemd.service(5)`
        documents.
        """
        unit             = ConfigParser(interpolation=None)
        unit.optionxform = str
        unit.read_dict(
            {
                "Install" : {"WantedBy": "default.target"},
                "Service" : {
                    "Environment"      : join(
                        f"{name}={value}" for name, value in self.environment.items()
                    ),
                    "ExecStart"        : join(self.command),
                    "Restart"          : "on-failure",
                    "RestartSec"       : str(self.restart_seconds),
                    "TimeoutStopSec"   : str(self.stop_seconds),
                    "WorkingDirectory" : str(self.checkout)
                },
                "Unit"    : {"Description": f"{Image.task} in {self.checkout}"}
            }
        )
        written = StringIO()
        unit.write(written, space_around_delimiters=False)
        return written.getvalue()

    @property
    def path(self) -> Path:
        """
        Names the file the unit is written to, under the user's own systemd
        folder of the XDG configuration home.
        """
        home = Path(environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
        return home / "systemd/user" / f"{self.label}.service"

    def install(self):
        """
        Writes the unit, enables it for the user's sessions, and starts it
        again, so a unit an earlier install started runs what the file now
        says.

        Raises:
            Unready: Where systemd runs no manager for the user, as under a
                     WSL 2 distro that has not turned systemd on.
        """
        self.write()
        if run(["systemctl", "--user", "daemon-reload"]).returncode:
            raise Unready(
                "systemd runs no manager for the user here. On WSL 2, write "
                "`[boot]` and `systemd=true` into `/etc/wsl.conf` with `sudo`, then "
                "run `wsl.exe --shutdown` from Windows and install again."
            )
        run(["systemctl", "--user", "enable", self.path.name], check=True)
        run(["systemctl", "--user", "restart", self.path.name], check=True)

    def uninstall(self):
        """
        Disables the unit and stops it, which stops `shipyard:serve` by
        `SIGTERM`, then removes its file.
        """
        run(
            ["systemctl", "--user", "disable", "--now", self.path.name],
            capture_output = True
        )
        self.path.unlink(missing_ok=True)
        run(["systemctl", "--user", "daemon-reload"], capture_output=True)


class Shipyard(BaseModel, extra="forbid", frozen=True):
    """
    The machine serving the jobs every workflow routes to the label `label`
    while the repository variable `variable` reads `true`, minting a
    just-in-time runner for each such job it finds queued as it polls every
    `interval`, as many at once as `capacity` sets, each labeled `label`
    and started on `host` in a fresh container of the image `containerfile`
    builds on `image`, with nothing of the machine's mounted.
    """

    containerfile : ClassVar[Path]      = Path(".mise/tasks/shipyard/Containerfile")
    interval      : ClassVar[timedelta] = timedelta(seconds=15)
    label         : ClassVar[str]       = "shipyard"
    variable      : ClassVar[str]       = "SHIPYARD"

    capacity : Capacity
    host     : Host
    image    : Image

    @property
    def built(self) -> str:
        """
        Names the image `build` tags, under the label and the hex of the
        pinned image's digest, which moving the pin changes.
        """
        return f"localhost/{self.label}:{self.image.digest.removeprefix('sha256:')}"

    @cached_property
    def engine(self) -> PodmanMachine | PodmanPod:
        """
        Names what holds every container on the host to `capacity`.
        """
        return self.host.engine(self.capacity)

    @property
    def lock(self) -> Path:
        """
        Names the file a serve holds locked while it runs, in the user's
        temporary folder, so a second serve on the machine finds it held.
        """
        return Path(gettempdir(), f"{self.label}-{getuid()}.lock")

    @property
    def prefix(self) -> str:
        """
        Opens the name of each runner the host mints, as `shipyard-macos-`.
        """
        return f"{self.label}-{self.host}-"

    @cached_property
    def timeout(self) -> timedelta:
        """
        Reads the longest `timeout-minutes` a job routed to the shipyard
        sets, which bounds how long a runner's container runs once its job
        starts.
        """
        return timedelta(
            minutes = max(
                job.timeout for jobs in self.routed().values() for job in jobs
            )
        )

    def build(self):
        """
        Builds the image `built` names from `containerfile` on the pinned
        image, where Podman reuses each layer an earlier build cached, so
        only a moved pin or an edited `containerfile` builds a layer anew.
        """
        run(
            [
                *self.host.podman,
                "build", "--build-arg",
                f"{Image.variable}={self.image.reference}",
                "--tag", self.built,
                str(self.containerfile.parent)
            ],
            check = True
        )

    @classmethod
    def check(cls):
        """
        Confirms the machine passes each doctor check the shipyard declares,
        which those on Linux and WSL 2 alone run.

        Raises:
            Unready: Naming each check that did not pass beside its hint.
        """
        report = run(
            ["mise", "doctor", "project", "--json"],
            capture_output = True,
            encoding       = "utf-8"
        )
        if failing := [
            f"{check['name']}: {check['description']} {check['hint']}"
            for check in from_json(report.stdout)["checks"]
            if check["name"].startswith(f"{cls.label}:")
            and check["status"] not in {"pass", "skipped"}
        ]:
            raise Unready("\n".join(failing))

    def container(self, runner: Runner, together: int) -> list[str]:
        """
        Spells the command starting `runner` in a fresh container of the
        built image, named for the runner and replacing one by that name an
        engine stopped mid-job left, holding nothing of the machine's but
        its share of the CPUs while `together` containers run at once, and
        removed once the runner exits after its one job.
        """
        return [
            *self.host.podman,
            "run", "--env", Runner.variable,
            *self.capacity.counts(together),
            *self.host.joining,
            "--name", runner.name, "--replace", "--rm", self.built, "./run.sh"
        ]

    @classmethod
    def expression(cls, image: str) -> str:
        """
        Writes the `runs-on` that routes a job to the shipyard's label while
        the repository variable reads `true`, and to `image` otherwise.
        """
        return f"${{{{ vars.{cls.variable} == 'true' && '{cls.label}' || '{image}' }}}}"

    @contextmanager
    def held(self) -> Iterator[None]:
        """
        Holds `lock` locked for as long as the block runs, which the system
        releases however the process ends.

        Raises:
            Unready: Where another serve on the machine holds it, as the
                     login service `shipyard:install` registers does.
        """
        with self.lock.open("a") as locked:
            try:
                flock(locked, LOCK_EX | LOCK_NB)
            except BlockingIOError:
                raise Unready(
                    "Another shipyard:serve already serves on this machine, such as "
                    "the one `mise run shipyard:install` starts with each session."
                ) from None
            yield

    @classmethod
    def install(cls) -> LaunchAgent | UserUnit:
        """
        Installs the tools the shipyard's own task pins on macOS, confirms
        the machine passes the shipyard's doctor checks, then registers
        `shipyard:serve` from the working directory as the platform's login
        service, which starts it.

        Raises:
            Unready: Naming each check that did not pass beside its hint, or
                     where systemd runs no manager for the user.
        """
        host = Host.current()
        if host is Host.MACOS:
            run(["mise", "install", "--include-task-tools"], check=True)
        cls.check()
        service = host.service(Path.cwd())
        service.install()
        return service

    @classmethod
    def queued(cls) -> int:
        """
        Counts the most runs one event queues at once among the jobs routed
        to the shipyard that wait on no other, each row of a matrix a run
        of its own, across the workflows a push or a pull request starts
        together, leaving out a dispatch, which starts one workflow alone.
        """
        tree = Tree()
        runs = {
            path: sum(job.runs for job in jobs if not job.needs)
            for path, jobs in cls.routed().items()
        }
        events = {
            path: set(always_iterable(tree.triggers(path))) - {"workflow_dispatch"}
            for path in runs
        }
        return max(
            sum(runs[path] for path in runs if event in events[path])
            for event in set().union(*events.values())
        )

    @classmethod
    def read(cls) -> Self:
        """
        Builds the shipyard of the host the task runs on, sized from that
        host for the runs one event queues at once, and serving the image
        the variable `Image.variable` names, which mise sets for the
        `shipyard:serve` task.
        """
        return cls(
            capacity = Capacity.read(cls.queued()),
            host     = Host.current(),
            image    = Image.read(environ[Image.variable])
        )

    @classmethod
    def retire(cls) -> tuple[list[str], list[str]]:
        """
        Uninstalls the login service serving from the working directory,
        deletes the repository variable `variable` where the repository sets
        it, then asks GitHub to remove every runner it registers under a
        name opening on the label.

        Returns:
            The name of each runner GitHub removed, beside the name of each
            it refused to, such as a runner still running a job.
        """
        cls.uninstall()
        if cls.variable in cls.variables():
            GhCall.of("variable", "delete", cls.variable).call()

        removed, refused = [], []
        for runner in Runner.listed():
            if runner.ours:
                (removed if runner.delete() else refused).append(runner.name)

        return removed, refused

    @classmethod
    def routed(cls) -> dict[Path, list[Job]]:
        """
        Reads every job a workflow routes to the shipyard's label, under the
        path of the workflow's file.
        """
        return {
            path: [
                job for job in jobs.values() if job.runs_on == cls.expression(job.image)
            ]
            for path, jobs in Tree().jobs.items()
        }

    def serve(self):
        """
        Serves the jobs routed to the shipyard from the host until the
        task is stopped by `SIGINT`, `SIGTERM`, or `SIGHUP`, or until the
        repository reads as public, once the host carries every command it
        starts containers through, passes the shipyard's doctor checks, and
        runs no other serve.
        """
        self.host.require()
        self.check()
        with self.held(), suppress(CancelledError, KeyboardInterrupt):
            run_loop(Fleet(shipyard=self).keep())

    @classmethod
    def uninstall(cls) -> LaunchAgent | UserUnit:
        """
        Removes the login service serving from the working directory, which
        stops a serve it started.
        """
        service = Host.current().service(Path.cwd())
        service.uninstall()
        return service

    def vacancies(self, taken: Iterable[str]) -> Iterator[str]:
        """
        Names each runner the host may mint next, in the order of the lowest
        number no name in `taken` holds under the host's prefix.
        """
        held = set(taken)
        return (
            name for number in count(
                1
            ) if (name := f"{self.prefix}{number}") not in held
        )

    @classmethod
    def variables(cls) -> dict[str, str]:
        """
        Reads the value of each variable the repository sets for its
        workflows, by the variable's name.
        """
        return {
            variable["name"]: variable["value"]
            for variable in GhCall.of("variable", "list", "--json", "name,value").read()
        }


class Fleet(BaseModel, extra="forbid"):
    """
    The runners one serve of `shipyard` tends, each minted for a queued job
    and taken by its own task, beside what the serve keeps open while any
    of them runs or any job routed to the shipyard has yet to complete, the
    runners it has seen take a job, the stale runners its last poll listed,
    and whether that poll found the switch on.
    """

    shipyard: Shipyard

    afloat: InstanceOf[ExitStack] | None = None
    """
    The wake lock and the engine, with the image built inside it, held open
    while the serve needs them, or nothing while it idles.
    """

    busy: set[str] = Field(default_factory=set)
    """
    The name of each tended runner that has printed the line opening its
    job.
    """

    sighted: set[int] = Field(default_factory=set)
    """
    The id of each stale runner the last poll listed.
    """

    switched: bool | None = None
    """
    Whether the last poll found the variable `Shipyard.variable` reading
    `true`, or nothing before the first poll.
    """

    tended: dict[Runner, InstanceOf[Task]] = Field(default_factory=dict)
    """
    The task taking the job of each runner the serve minted, by the runner.
    """

    @property
    def idle(self) -> list[Runner]:
        """
        Lists each tended runner that has yet to take a job, in the order
        the serve minted them.
        """
        return [runner for runner in self.tended if runner.name not in self.busy]

    def close(self):
        """
        Releases the wake lock and stops the engine where the serve holds
        them open.
        """
        if self.afloat:
            self.afloat.close()
            self.afloat = None

    async def keep(self):
        """
        Polls the repository every `Shipyard.interval`, tending the runners
        each poll calls for, until a `SIGINT`, `SIGTERM`, or `SIGHUP` stops
        the task, each read through `asyncio`'s handlers as the first alone
        would be, or until a poll finds the repository public, then stops
        every tended runner's container and asks GitHub to remove each
        runner, a runner whose task the stop cancelled before it started
        among them, before closing the engine and the wake lock.
        """
        stopping = current_task()
        for signal in (SIGHUP, SIGINT, SIGTERM):
            get_running_loop().add_signal_handler(
                signal,
                lambda: stopping.cancelling() or stopping.cancel()
            )

        try:
            async with TaskGroup() as group:
                while await self.poll(group):
                    await sleep(self.shipyard.interval.total_seconds())
                for task in self.tended.values():
                    task.cancel()
        finally:
            for runner in self.tended:
                await to_thread(runner.delete)
            await to_thread(self.close)

    async def launch(self, group: TaskGroup, survey: Survey):
        """
        Mints a runner for each job `survey` finds queued that no idle
        runner waits for, as many as the capacity leaves room for, opening
        the engine or starting it again first, on a thread a stop waits out
        so the close that follows the stop finds what it opened, and tends
        each in `group` with its share of the CPUs among every runner then
        running.
        """
        if (wanted := min(
            survey.queued - len(self.idle),
            self.shipyard.capacity.runners - len(self.tended)
        )) <= 0:
            return

        opening = create_task(
            to_thread(self.shipyard.engine.revive if self.afloat else self.open)
        )
        try:
            await shield(opening)
        except CancelledError:
            with suppress(CalledProcessError):
                await opening
            raise
        together = len(self.tended) + wanted
        for name in islice(
            self.shipyard.vacancies(
                runner.name for runner in [*survey.runners, *self.tended]
            ),
            wanted
        ):
            runner              = await self.mint(name)
            self.tended[runner] = group.create_task(self.tend(runner, together))

    async def mint(self, name: str) -> Runner:
        """
        Mints a runner named `name` on a thread a stop cannot cut short,
        asking GitHub to remove that runner again where a stop arrives while
        GitHub registers it, so a stop leaves no runner it minted behind.
        """
        minting = create_task(to_thread(Runner.minted, name))
        try:
            return await shield(minting)
        except CancelledError:
            with suppress(CalledProcessError):
                await to_thread((await minting).delete)
            raise

    def open(self):
        """
        Holds the machine awake, opens the engine, and builds the image on
        it, keeping whichever opened where a later step fails closed again.
        """
        with ExitStack() as opening:
            opening.enter_context(self.shipyard.host.awake())
            opening.enter_context(self.shipyard.engine.running())
            self.shipyard.build()
            self.afloat = opening.pop_all()

    async def poll(self, group: TaskGroup) -> bool:
        """
        Reads the repository, then removes each runner `stranded` names,
        removes each idle runner beyond the jobs queued, mints a runner
        for each queued job no idle runner waits for, up to the capacity,
        in `group`, and closes the engine once nothing runs or waits to,
        trying the whole poll again after each refused command, a GitHub
        call cut off or rate limited among them, at a wait drawn at random
        from a window that opens at `Shipyard.interval` and doubles up to 5
        minutes, which tenacity calls full jitter.

        Returns:
            Whether the serve keeps serving, which it stops once the
            repository reads as public.
        """
        async for attempt in AsyncRetrying(
            before_sleep = self.refused,
            retry        = retry_if_exception_type(CalledProcessError),
            wait         = wait_full_jitter(
                max        = timedelta(minutes=5),
                multiplier = self.shipyard.interval.total_seconds()
            )
        ):
            with attempt:
                survey = await to_thread(Survey.read)
                if survey.public:
                    print(
                        "The repository reads as public, so serving stops. "
                        "Run `mise run shipyard:retire`.",
                        flush = True
                    )
                    return False

                self.shipyard.lock.touch()
                self.report(survey.switched)
                for runner in self.stranded(survey):
                    await to_thread(runner.delete)
                for runner in self.idle[survey.queued:]:
                    if await to_thread(runner.delete):
                        await self.scuttle(runner)
                await self.launch(group, survey)
                if self.afloat and not (survey.active or self.tended):
                    await to_thread(self.close)
        return True

    @staticmethod
    def refused(state: RetryCallState):
        """
        Prints the command the poll's attempt `state` saw refused, beside
        how long the serve waits before polling again.
        """
        print(
            f"{state.outcome.exception()} The shipyard polls again in "
            f"{state.upcoming_sleep:.0f} s.",
            flush = True
        )

    def report(self, switched: bool):
        """
        Prints whether the shipyard serves wherever `switched`, whether the
        variable `Shipyard.variable` reads `true`, differs from the last
        poll's.
        """
        if switched == self.switched:
            return

        self.switched = switched
        if switched:
            print(
                f"The shipyard serves each job routed to {Shipyard.label}, polling "
                f"every {self.shipyard.interval.seconds} s.",
                flush = True
            )
        else:
            print(
                f"The repository variable {Shipyard.variable} does not read true, so "
                "the shipyard mints no runner. Run `gh variable set "
                f"{Shipyard.variable} --body true` to route the jobs to it.",
                flush = True
            )

    async def scuttle(self, runner: Runner):
        """
        Stops the container of `runner`, whom GitHub has just removed, and
        waits for it to stop, forgetting the runner first so its task asks
        GitHub nothing more.
        """
        task = self.tended.pop(runner)
        task.cancel()
        await wait([task])

    def stranded(self, survey: Survey) -> list[Runner]:
        """
        Names each stale runner `survey` lists that the serve does not tend
        and that the last poll also listed as stale, since a runner another
        machine just minted lists as offline until its container connects,
        and keeps the stale runners of this poll for the next.
        """
        tended = {runner.name for runner in self.tended}
        stale  = [
            runner
            for runner in survey.runners
            if runner.stale and runner.name not in tended
        ]
        stranded, self.sighted = (
            [runner for runner in stale if runner.id in self.sighted],
            {runner.id for runner in stale}
        )
        return stranded

    async def take(self, runner: Runner, together: int):
        """
        Starts `runner`'s container and prints each line the runner prints
        after its name, marking it busy at its `Running job:` line and
        stopping the container where it still runs `Shipyard.timeout` after
        that line, or once the task is stopped, leaving a runner that loses
        GitHub's broker to reconnect as it does itself.
        """
        process = await create_subprocess_exec(
            *self.shipyard.container(runner, together),
            env    = environ | runner.environment,
            stderr = STDOUT,
            stdout = PIPE
        )
        try:
            with suppress(TimeoutError):
                async with timeout(None) as limit:
                    async for line in process.stdout:
                        print(f"{runner.name}:", line.decode(), end="", flush=True)
                        if b": Running job: " in line and limit.when() is None:
                            self.busy.add(runner.name)
                            limit.reschedule(
                                get_running_loop().time()
                                + self.shipyard.timeout.total_seconds()
                            )
        finally:
            if not process.stdout.at_eof():
                await to_thread(
                    run,
                    [*self.shipyard.host.podman, "stop", "--ignore", runner.name]
                )
            await process.wait()

    async def tend(self, runner: Runner, together: int):
        """
        Takes `runner`'s job, then forgets it, freeing its place for the
        next poll to mint into, and asks GitHub to remove it where the serve
        still tended it, as for a container that ended without finishing
        a job.
        """
        try:
            await self.take(runner, together)
        finally:
            self.busy.discard(runner.name)
            if self.tended.pop(runner, None):
                await to_thread(runner.delete)
