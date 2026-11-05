"""
Holds what the `shipyard:serve`, `shipyard:start`, `shipyard:stop`,
`shipyard:install`, `shipyard:uninstall`, and `shipyard:retire` tasks
run, meaning `Shipyard`, the switch routing every workflow's jobs to the
`Runner`s GitHub registers for one job each, which the `Fleet` of one serve
mints for each `WorkflowJob` a `Survey` finds queued, as many at once as
the `Capacity` the host affords sets, each started in a fresh container of
the image the shipyard builds on the `Image` `.mise/config.toml` pins, on
the `Host` serving it, inside the `PodmanMachine` the task creates on macOS
or the `PodmanPod` it creates on Linux and WSL 2. The pre-push hook starts
a serve, which holds the lock in the `Berth` every serve of the user's on
the machine shares, recording itself there as its `Holder`, and every task
removes the `LaunchAgent` or the `UserUnit` an earlier install registered
as a `Service`. The module reaches GitHub through `GhCall` from `task_io`,
which the editable install puts on the path, so it imports only inside
a checkout.
"""

from asyncio         import CancelledError, Task, TaskGroup, create_subprocess_exec, create_task, current_task
from asyncio         import get_running_loop, run as run_loop, shield, sleep, timeout, to_thread, wait
from collections.abc import Iterator, Mapping, MutableMapping
from contextlib      import ExitStack, contextmanager, suppress
from datetime        import UTC, datetime, timedelta
from enum            import StrEnum, auto
from fcntl           import LOCK_EX, LOCK_NB, flock
from functools       import cached_property
from itertools       import count
from more_itertools  import always_iterable
from os              import environ, getpid, getuid, kill, process_cpu_count, sysconf
from pathlib         import Path
from platform        import machine, release
from pydantic        import AliasPath, BaseModel, Field, InstanceOf, PositiveInt, SecretStr
from pydantic_core   import from_json
from secrets         import token_hex
from shutil          import which
from signal          import SIGHUP, SIGINT, SIGTERM, SIGUSR1
from subprocess      import CalledProcessError, DEVNULL, PIPE, Popen, STDOUT, TimeoutExpired, run
from sys             import platform
from task_io         import GhCall
from tenacity        import AsyncRetrying, RetryCallState, Retrying, retry_if_exception_type
from tenacity        import retry_if_not_exception_type, stop_after_delay, wait_fixed, wait_full_jitter
from tomlkit         import dumps
from typing          import ClassVar, Self, TextIO

from tidemark.docs.repository import Doctor
from tidemark.repo.exceptions import Taken, Unready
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


class Holder(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The serve holding the lock of the user's `Berth`, as it records itself
    in the lock file once it takes the lock.
    """

    checkout: Path
    """
    The checkout the serve runs from, which it reads its code and
    `.cache/shipyard/` from.
    """

    pid: int
    """
    The id of the serve's own process, which `shipyard:stop` signals.
    """

    @property
    def standing(self) -> bool:
        """
        Tells whether git still reads `checkout` as a checkout, which it
        stops doing once the worktree there is removed.
        """
        return not run(
            ["git", "-C", str(self.checkout), "rev-parse", "--git-dir"],
            capture_output = True
        ).returncode

    @classmethod
    def read(cls) -> Self:
        """
        Reads the serve this process runs, from the working directory.

        Raises:
            Unready: Where git reads no checkout there, as once the worktree
                     the serve runs from is removed.
        """
        # Path.cwd() raises FileNotFoundError once the working directory is removed
        with suppress(FileNotFoundError):
            if (holder := cls(checkout=Path.cwd(), pid=getpid())).standing:
                return holder
        raise Unready(
            "Git reads no checkout where this shipyard:serve runs, as once its "
            "worktree is removed, so it stops."
        )

    def record(self, locked: TextIO):
        """
        Writes this serve into the lock file `locked` in place of what it
        held, flushed so a probe reading the file finds it at once.
        """
        locked.truncate(0)
        locked.write(self.model_dump_json())
        locked.flush()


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

        Raises:
            CalledProcessError : Where GitHub refuses the runner otherwise.
            Taken              : Where GitHub answers `409 Conflict`, as for
                                 a name another runner it registers already
                                 holds, which `gh` reports as `(HTTP 409)`.
        """
        answered = GhCall.api(
            "actions/runners/generate-jitconfig",
            body = {
                "name"            : name,
                "runner_group_id" : cls.group,
                "labels"          : [Shipyard.label]
            },
            method = "POST"
        ).attempt()
        if "(HTTP 409)" in answered.stderr:
            raise Taken(name)

        answered.check_returncode()
        made = from_json(answered.stdout)
        return cls.model_validate(
            made["runner"] | {"config": made["encoded_jit_config"]}
        )


class WorkflowJob(
    BaseModel,
    extra                    = "ignore",
    frozen                   = True,
    use_attribute_docstrings = True,
    validate_by_name         = True
):
    """
    One job of a workflow run as GitHub's REST API lists it, by its id,
    under the labels its `runs-on` resolved to and how far it has got, which
    is `queued` until a runner takes it, beside the runner that took it and
    the login of whoever started its run.
    """

    id     : int
    labels : list[str]
    status : str

    actor: str | None = Field(
        default          = None,
        validation_alias = AliasPath("run", "triggering_actor", "login")
    )
    """
    The login of whoever started the job's run, as the run's
    `triggering_actor` names it, which for a rerun is whoever reran it.
    """

    runner_name: str | None = None
    """
    The name of the runner that took the job, or nothing while it queues.
    """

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
        Reads every job routed to the shipyard that has not completed,
        in each run GitHub lists as queued or in progress, since a
        run some of whose jobs started lists as in progress while
        its others, and each job waiting on them, queue, each beside
        the run it belongs to, through the endpoints documented at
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
            for job in (
                cls.model_validate(entry | {"run": listed}) for entry in jobs["jobs"]
            )
            if job.outstanding
        ]


class Host(StrEnum):
    """
    The platform of the machine serving runners, which names each runner
    it mints and sets how each runner's container starts and which login
    service an earlier install registered.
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

    def service(self) -> LaunchAgent | UserUnit:
        """
        Names the login service an earlier `shipyard:install` registered, a
        launchd agent on macOS and a systemd user unit elsewhere, each under
        the reverse of the repository's domain followed by the shipyard's
        label, as `fyi.tidemark.shipyard`.
        """
        label = ".".join([*reversed(Tree().domain.split(".")), Shipyard.label])
        if self is Host.MACOS:
            return LaunchAgent(label=label)
        return UserUnit(label=label)


class PodmanMachine(BaseModel, extra="forbid", frozen=True):
    """
    The podman machine named `name` running each runner's container on
    macOS, on Apple's hypervisor through `vfkit` with `gvproxy` carrying
    its network, holding the CPUs and the memory `capacity` sizes, which the
    file at `settings` sets for a new machine as the containers.conf Podman
    loads last, each start given the time `limit` sets.
    """

    helpers  : ClassVar[tuple[str, ...]] = ("gvproxy", "vfkit")
    limit    : ClassVar[timedelta]       = timedelta(minutes=10)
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

    def machine(self, *arguments: str, timeout: float | None = None):
        """
        Runs `podman machine` with `arguments` under the machine's settings,
        raising on a nonzero status or once it has run for `timeout`
        seconds.
        """
        run(
            ["podman", "machine", *arguments],
            check   = True,
            env     = self.environment,
            timeout = timeout
        )

    def occupied(self, inspected: Mapping) -> bool:
        """
        Tells whether the machine `inspected` describes runs a container,
        as one still taking a job that a serve stopped without its cleanup
        left.
        """
        return inspected["State"] == "running" and bool(
            run(
                ["podman", "--connection", self.name, "ps", "--quiet"],
                capture_output = True,
                encoding       = "utf-8",
                env            = self.environment
            ).stdout.strip()
        )

    def revive(self):
        """
        Starts the machine again where it no longer runs, as after the Mac
        slept through it or someone stopped it by hand.
        """
        if (self.inspected() or {}).get("State") != "running":
            self.start()

    @contextmanager
    def running(self) -> Iterator[None]:
        """
        Creates the machine where none by its name exists and starts it,
        takes it as it stands where it still runs a container, and otherwise
        stops it, sets its CPUs and memory to those `capacity` sizes through
        `podman machine set`, which leaves a machine already of that shape
        as it stands, and starts it, then stops it once the block ends.

        Raises:
            Unready: Where a machine by its name shares a folder of the
                     Mac's, which `podman machine set` cannot remove.
        """
        self.settings.parent.mkdir(exist_ok=True, parents=True)
        self.settings.write_text(self.configuration, encoding="utf-8")
        if (found := self.inspected()) is None:
            self.machine("init", self.name)
            self.start()
        elif self.shares(found):
            raise Unready(
                f"The podman machine {self.name} shares a folder of the Mac's, so "
                f"remove it with `podman machine rm {self.name}` and serve again."
            )
        elif not self.occupied(found):
            self.machine("stop", self.name)
            self.machine(
                "set",
                f"--cpus={self.capacity.cpus}",
                f"--memory={self.capacity.memory}",
                self.name
            )
            self.start()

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

    def start(self):
        """
        Starts the machine and stops it where the start runs past `limit`,
        as happens when the guest drops into emergency mode. A start ended
        at the limit leaves the machine reading as running with `vfkit` and
        `gvproxy` up, which `revive` takes for a running machine, whereas a
        stopped machine starts on the next try.

        Raises:
            TimeoutError: Where the start runs past `limit`.
        """
        try:
            self.machine("start", self.name, timeout=self.limit.total_seconds())
        except TimeoutExpired:
            self.machine("stop", self.name)
            raise TimeoutError(
                f"The podman machine {self.name} did not start within "
                f"{self.limit.seconds // 60} minutes, so the shipyard stopped it."
            ) from None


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

    def occupied(self) -> bool:
        """
        Tells whether a container runs in the pod, as one still taking a job
        that a serve stopped without its cleanup left.
        """
        return bool(
            run(
                ["podman", "ps", "--quiet", "--filter", f"pod={self.name}"],
                capture_output = True,
                encoding       = "utf-8"
            ).stdout.strip()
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
        Creates the pod, replacing one an earlier serve left unless a
        container still runs in it, and removes it beside any container
        still in it once the block ends.
        """
        if not self.occupied():
            self.create()

        try:
            yield
        finally:
            run(["podman", "pod", "rm", "--force", self.name], check=True)


class Service(BaseModel, extra="forbid", frozen=True):
    """
    The login service an earlier `shipyard:install` registered under `label`
    to start `shipyard:serve` with each of the user's sessions, which
    `shipyard:install`, `shipyard:uninstall`, and `shipyard:retire` each
    remove where they find one.
    """

    label: str

    def uninstall(self) -> bool:
        """
        Stops the service and removes its file where an earlier install
        wrote one.

        Returns:
            Whether an earlier install had written it.
        """
        if found := self.path.exists():
            self.remove()
        return found


class LaunchAgent(Service):
    """
    The launchd agent in the user's GUI domain that an earlier install
    loaded, which macOS lists under Background App Activity.
    """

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

    def remove(self):
        """
        Unloads the agent from the user's GUI domain, which stops the serve
        it started by `SIGTERM`, and removes its file.
        """
        run(
            ["launchctl", "bootout", f"{self.domain}/{self.label}"],
            capture_output = True
        )
        self.path.unlink()


class UserUnit(Service):
    """
    The systemd user unit that an earlier install enabled for the user's
    sessions.
    """

    @property
    def path(self) -> Path:
        """
        Names the file the unit is written to, under the user's own systemd
        folder of the XDG configuration home.
        """
        home = Path(environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
        return home / "systemd/user" / f"{self.label}.service"

    def remove(self):
        """
        Disables the unit and stops it, which stops the serve it started by
        `SIGTERM`, then removes its file and reloads the user's manager.
        """
        run(
            ["systemctl", "--user", "disable", "--now", self.path.name],
            capture_output = True
        )
        self.path.unlink()
        run(["systemctl", "--user", "daemon-reload"], capture_output=True)


class Berth(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The files every serve of the user's on the machine shares, in a folder
    fixed under the home directory, so the pre-push hook, `shipyard:stop`,
    and each serve find the same files whatever environment runs them: the
    lock a serve holds while it serves, which records its `Holder`, the
    marker the hook touches on each push, and the tag naming the runners the
    machine mints.
    """

    folder: Path = Field(default_factory=lambda: Path.home() / ".local/state/tidemark")
    """
    The folder holding the files, the default the XDG Base Directory
    Specification gives `$XDG_STATE_HOME`, read as a fixed path.
    """

    @property
    def lock(self) -> Path:
        """
        Names the file a serve holds locked while it serves.
        """
        return self.folder / "shipyard.lock"

    @property
    def marked(self) -> datetime | None:
        """
        Reads when the pre-push hook last touched the marker, or nothing
        where no push has.
        """
        with suppress(FileNotFoundError):
            return datetime.fromtimestamp(self.marker.stat().st_mtime, UTC)
        return None

    @property
    def marker(self) -> Path:
        """
        Names the file the pre-push hook touches on each push.
        """
        return self.folder / "shipyard.pushed"

    @property
    def recorded(self) -> Holder | None:
        """
        Reads the serve the lock file records, the last to have held it, or
        nothing where it records none, as once `stopped` has held the lock.
        """
        if recorded := self.lock.read_bytes():
            return Holder.model_validate_json(recorded)
        return None

    @property
    def tags(self) -> Path:
        """
        Names the file holding the tag.
        """
        return self.folder / "shipyard.tag"

    @contextmanager
    def held(self, wait: timedelta) -> Iterator[None]:
        """
        Holds the lock for as long as the block runs, which the system
        releases however the process ends, trying again each second for up
        to `wait` while another serve or `stopped` holds it, and records
        the serve's own process beside the checkout it serves from, as
        `Holder.read` reads them.

        Raises:
            Unready: Where another serve or `stopped` still holds it once
                     `wait` has passed, naming the checkout that serve runs
                     from, or where git reads no checkout at the working
                     directory, letting the lock go with its record as it
                     was.
        """
        with self.opened() as locked:
            try:
                Retrying(
                    reraise = True,
                    retry   = retry_if_exception_type(BlockingIOError),
                    stop    = stop_after_delay(wait),
                    wait    = wait_fixed(1)
                )(flock, locked, LOCK_EX | LOCK_NB)
            except BlockingIOError:
                raise Unready(
                    "Another shipyard:serve already serves on this machine, from "
                    f"{serving.checkout}."
                    if (serving := self.recorded) else
                    "shipyard:stop holds the lock on this machine until the command "
                    "it runs ends."
                ) from None

            Holder.read().record(locked)
            yield

    def holder(self) -> Holder | None:
        """
        Reads the serve holding the lock, or nothing where no serve holds
        it.
        """
        with self.opened() as probe:
            try:
                flock(probe, LOCK_EX | LOCK_NB)
            except BlockingIOError:
                return self.recorded
            return None

    def mark(self):
        """
        Touches the marker, which holds a running serve off its idle exit.
        """
        self.folder.mkdir(exist_ok=True, parents=True)
        self.marker.touch()

    @contextmanager
    def opened(self) -> Iterator[TextIO]:
        """
        Opens the lock file for the block, making it and its folder where
        neither exists yet.
        """
        self.folder.mkdir(exist_ok=True, parents=True)
        with self.lock.open("a", encoding="utf-8") as locked:
            yield locked

    @contextmanager
    def stopped(self) -> Iterator[Holder | None]:
        """
        Holds the lock for as long as the block runs, which the system
        releases however the process ends, taking it at once where no
        serve holds it, and otherwise asking the serve holding it to drain
        by `SIGUSR1`, which only a serve holding it is sent, then waiting
        for that serve to let the lock go once its last step, stopping the
        engine, has run. It leaves the lock file recording no serve, so a
        serve waiting for the lock takes it only once the block ends.

        Yields:
            The serve it drained, or nothing where no serve held the lock.
        """
        with self.opened() as locked:
            try:
                flock(locked, LOCK_EX | LOCK_NB)
            except BlockingIOError:
                if drained := self.recorded:
                    print(
                        f"Draining shipyard:serve from {drained.checkout}, which "
                        "takes no new job and exits once its runners finish the "
                        "jobs they run.",
                        flush = True
                    )
                    with suppress(ProcessLookupError):
                        kill(drained.pid, SIGUSR1)
                flock(locked, LOCK_EX)
            else:
                drained = None

            locked.truncate(0)
            yield drained

    def tag(self) -> str:
        """
        Reads the tag, first drawing it where the machine holds none yet as
        8 lowercase hex digits at random, the 4 bytes `secrets.token_hex`
        draws, and creating the file only where none exists, so two serves
        drawing at once both read the one tag the first wrote.
        """
        self.folder.mkdir(exist_ok=True, parents=True)
        with suppress(FileExistsError), self.tags.open("x", encoding="utf-8") as drawn:
            drawn.write(token_hex(4))
        return self.tags.read_text(encoding="utf-8")


class Survey(BaseModel, extra="forbid", frozen=True):
    """
    What one poll of a serve reads of the repository: whether it reads as
    public, whether the variable `Shipyard.variable` reads `true`, every
    runner it registers, and every job routed to the shipyard while the
    variable does.
    """

    public   : bool
    jobs     : list[WorkflowJob] = []
    runners  : list[Runner]      = []
    switched : bool              = False

    @property
    def queued(self) -> int:
        """
        Counts the jobs routed to the shipyard that wait for a runner.
        """
        return sum(job.queued for job in self.jobs)

    def filled(self) -> Self:
        """
        Lists every job routed to the shipyard where the variable reads
        `true`, after the runners this survey already lists, so a job a
        runner takes between the two listings lists as running rather than
        as queued beside a runner already busy with it.

        Returns:
            The survey holding those jobs, or this one where the variable
            reads otherwise.
        """
        if not self.switched:
            return self

        return self.model_copy(update={"jobs": WorkflowJob.listed()})

    @classmethod
    def read(cls) -> Self:
        """
        Reads the repository's visibility, and while it is private,
        every runner the repository registers and the variable
        `Shipyard.variable`, then every job `filled` lists, once
        `Holder.read` finds git still reading the checkout the serve runs
        from.

        Raises:
            Unready: Where git reads no checkout at the working directory.
        """
        Holder.read()
        if Shipyard.public():
            return cls(public=True)

        return cls(
            public   = False,
            runners  = Runner.listed(),
            switched = Shipyard.switched()
        ).filled()


class Shipyard(BaseModel, extra="forbid", frozen=True):
    """
    The machine serving the jobs every workflow routes to the label `label`
    while the repository variable `variable` reads `true`, minting a
    just-in-time runner as it polls every `interval` for each such job it
    finds queued in a run its own user started, and for any other once it
    has seen that job queued for `grace`, as many at once as `capacity`
    sets, each labeled `label`, named under `tag`, and started on `host` in
    a fresh container of the image `containerfile` builds on `image`, with
    nothing of the machine's mounted, until it has had no work of its own
    for `window`. The pre-push hook starts it from the checkout pushing,
    once `install` points the clone's hooks at `hooks`, writing to `log`,
    and the serve it starts waits up to `handover` for one already serving.
    """

    containerfile : ClassVar[Path]      = Path(".mise/tasks/shipyard/Containerfile")
    grace         : ClassVar[timedelta] = timedelta(minutes=2)
    handover      : ClassVar[timedelta] = timedelta(minutes=3)
    hooks         : ClassVar[str]       = ".githooks"
    interval      : ClassVar[timedelta] = timedelta(seconds=15)
    label         : ClassVar[str]       = "shipyard"
    log           : ClassVar[Path]      = Path(".cache/shipyard/serve.log")
    variable      : ClassVar[str]       = "SHIPYARD"
    window        : ClassVar[timedelta] = timedelta(minutes=30)

    capacity : Capacity
    host     : Host
    image    : Image
    tag      : str = Field(pattern=r"^[0-9a-f]{8}$")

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

    @cached_property
    def login(self) -> str:
        """
        Reads the login `gh` holds, which names the user a run's
        `triggering_actor` matches where the user started it.
        """
        return GhCall.of("api", "user", "--jq", ".login").output()

    @property
    def prefix(self) -> str:
        """
        Opens the name of each runner the serve mints, as
        `shipyard-macos-0a1b2c3d-`, under the host and the machine's tag.
        """
        return f"{self.label}-{self.host}-{self.tag}-"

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

    @classmethod
    def hooked(cls) -> str | None:
        """
        Reads the folder the clone sends its hooks to, as its
        `core.hooksPath` names it, or nothing where it names none.
        """
        return run(
            ["git", "config", "--get", "core.hooksPath"],
            capture_output = True,
            encoding       = "utf-8"
        ).stdout.strip() or None

    @classmethod
    def install(cls) -> LaunchAgent | UserUnit | None:
        """
        Installs the tools the shipyard's own task pins on macOS, confirms
        the machine passes the shipyard's doctor checks, then turns the
        pre-push hook on for every checkout of the clone by setting its
        `core.hooksPath` to the relative `hooks`, which git reads from the
        root of whichever checkout pushes, and removes the login service an
        earlier install registered.

        Returns:
            That login service, or nothing where no earlier install left one.

        Raises:
            Unready: Where the clone already sends its hooks to another
                     folder, or naming each check that did not pass beside
                     its hint.
        """
        if (hooked := cls.hooked()) not in {None, cls.hooks}:
            raise Unready(
                f"The clone's core.hooksPath already sends its hooks to {hooked}, so "
                f"move them into {cls.hooks} or unset it, then install again."
            )

        if Host.current() is Host.MACOS:
            run(["mise", "install", "--include-task-tools"], check=True)
        cls.check()
        run(["git", "config", "core.hooksPath", cls.hooks], check=True)
        return cls.unregister()

    def owns(self, name: str | None) -> bool:
        """
        Tells whether `name` names a runner the machine's serves mint, under
        `prefix`, rather than another machine's or none at all.
        """
        return (name or "").startswith(self.prefix)

    @classmethod
    def public(cls) -> bool:
        """
        Tells whether the repository reads as public.
        """
        return GhCall.of(
            "repo",
            "view",
            "--json",
            "visibility"
        ).read()["visibility"] == "PUBLIC"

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
        host for the runs one event queues at once, serving the image
        the variable `Image.variable` names, which mise sets for the
        `shipyard:serve` task, and naming its runners under the tag the
        machine holds for the user.
        """
        return cls(
            capacity = Capacity.read(cls.queued()),
            host     = Host.current(),
            image    = Image.read(environ[Image.variable]),
            tag      = Berth().tag()
        )

    @classmethod
    def retire(cls) -> tuple[list[str], list[str]]:
        """
        Turns the pre-push hook off and removes the login service an earlier
        install registered, drains the serve the machine runs, then, holding
        the machine's lock so no serve takes it meanwhile, deletes the
        repository variable `variable` where the repository sets it and asks
        GitHub to remove every runner it registers under a name opening on
        the label.

        Returns:
            The name of each runner GitHub removed, beside the name of each
            it refused to, such as a runner still running a job.
        """
        cls.uninstall()
        removed, refused = [], []
        with Berth().stopped():
            if cls.variable in cls.variables():
                GhCall.of("variable", "delete", cls.variable).call()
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

    def serve(self, wait: bool = False):
        """
        Serves the jobs routed to the shipyard from the host until the
        task is stopped by `SIGINT`, `SIGTERM`, or `SIGHUP`, drained by
        `SIGUSR1`, idle for `window`, or the repository reads as public, or
        until git no longer reads the checkout it serves from, as once that
        worktree is removed, once the host carries every command it starts
        containers through, passes the shipyard's doctor checks, and holds
        the machine's lock, waiting up to `handover` for another serve to
        let it go where `wait` is set, as for a serve the pre-push hook
        starts.
        """
        self.host.require()
        self.check()
        with (
            Berth().held(self.handover if wait else timedelta(0)),
            suppress(CancelledError, KeyboardInterrupt)
        ):
            run_loop(Fleet(shipyard=self).keep())

    @classmethod
    def spawn(cls, checkout: Path):
        """
        Starts `shipyard:serve -- --wait` from `checkout` in a session
        of its own, to which a closed terminal sends no `SIGHUP`, writing
        to `log` there, without the variables git sets for the repository
        a hook runs in, which `git rev-parse --local-env-vars` lists, as
        `githooks(5)` advises.
        """
        local = run(
            ["git", "rev-parse", "--local-env-vars"],
            capture_output = True,
            encoding       = "utf-8"
        ).stdout.split()
        (checkout / cls.log).parent.mkdir(exist_ok=True, parents=True)
        with (checkout / cls.log).open("a", encoding="utf-8") as log:
            Popen(
                ["mise", "run", Image.task, "--", "--wait"],
                cwd = checkout,
                env = {
                    name: value for name, value in environ.items() if name not in local
                },
                start_new_session = True,
                stderr            = STDOUT,
                stdin             = DEVNULL,
                stdout            = log
            )

    @classmethod
    def start(cls) -> str:
        """
        Starts `shipyard:serve` from the working directory through `spawn`,
        where the variable `variable` reads `true` and the repository is
        private, as the pre-push hook runs it. It first touches the marker
        that holds a serve already running off its idle exit, and the serve
        it starts waits for the lock, so a serve exiting idle as the push
        lands leaves a serve behind it.

        Returns:
            The line the hook prints, saying whether it started a serve or
            which checkout already serves.
        """
        try:
            public, switched = cls.public(), cls.switched()
        except CalledProcessError:
            return "gh could not read the repository, so the push started no serve."
        if public:
            return "The repository reads as public, so the push started no serve."
        if not switched:
            return (
                f"The repository variable {cls.variable} does not read true, so the "
                "push started no serve."
            )

        berth = Berth()
        berth.mark()
        holder = berth.holder()
        cls.spawn(Path.cwd())
        if holder:
            return (
                f"shipyard:serve already serves from {holder.checkout}, and the serve "
                "this push started takes over should it exit."
            )
        return f"The push started shipyard:serve, which writes to {cls.log}."

    @classmethod
    def stop(cls, command: list[str]) -> int:
        """
        Drains the machine's serve, then runs `command` while it holds the
        machine's lock, as `shipyard:stop` does, so no serve takes the lock
        until `command` ends, and starts the drained serve again through
        `spawn` from the checkout it ran from where git still reads that
        checkout once `command` ends or fails to start, as where `command`
        removed another worktree.

        Returns:
            The status `command` exits with, or 0 where none is given.
        """
        with Berth().stopped() as drained:
            if drained:
                print(
                    f"shipyard:serve from {drained.checkout} has drained and exited.",
                    flush = True
                )
            else:
                print("No shipyard:serve serves on this machine.", flush=True)
            if not command:
                return 0

            try:
                return run(command).returncode
            finally:
                if drained and drained.standing:
                    cls.spawn(drained.checkout)
                    print(
                        f"Started shipyard:serve again from {drained.checkout}, "
                        f"which writes to {cls.log} there."
                    )

    @classmethod
    def switched(cls) -> bool:
        """
        Tells whether the repository variable `variable` reads `true`,
        ignoring case as the workflows' expression compares it.
        """
        return (
            cls.variables()
               .get(cls.variable, "")
               .casefold()
        ) == "true"

    @classmethod
    def uninstall(cls) -> LaunchAgent | UserUnit | None:
        """
        Turns the pre-push hook off by unsetting the clone's
        `core.hooksPath` where it names `hooks`, and removes the login
        service an earlier install registered.

        Returns:
            That login service, or nothing where no earlier install left one.
        """
        if cls.hooked() == cls.hooks:
            run(["git", "config", "--unset", "core.hooksPath"], check=True)
        return cls.unregister()

    @classmethod
    def unregister(cls) -> LaunchAgent | UserUnit | None:
        """
        Removes the login service an earlier install registered, which stops
        the serve it started.

        Returns:
            That login service, or nothing where none was left.
        """
        service = Host.current().service()
        return service if service.uninstall() else None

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


class Fleet(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    The runners one serve of `shipyard` tends, each minted for a queued job
    and taken by its own task, beside what the serve keeps open while it has
    work of its own, which is a queued job it would take, a job running on a
    runner under its tag, or a runner it tends.
    """

    shipyard: Shipyard

    active: datetime = Field(default_factory=lambda: datetime.now(UTC))
    """
    When the serve last had work of its own, or when it started where it has
    had none since.
    """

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

    draining: datetime | None = None
    """
    When `shipyard:stop` asked the serve to drain, or nothing while it
    serves on.
    """

    numbers: InstanceOf[count] = Field(default_factory=lambda: count(1))
    """
    The numbers the serve names its runners by, counting upward for as long
    as it serves.
    """

    sighted: dict[int, datetime] = Field(default_factory=dict)
    """
    When the serve first saw each job still queued, by the job's id.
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

    @property
    def quiet(self) -> timedelta:
        """
        Measures how long the serve has had no work of its own, from the
        later of its last work and the latest push the marker records.
        """
        return datetime.now(UTC) - max(self.active, Berth().marked or self.active)

    def close(self):
        """
        Releases the wake lock and stops the engine where the serve holds
        them open.
        """
        if self.afloat:
            self.afloat.close()
            self.afloat = None

    def drain(self):
        """
        Marks the serve draining the first time `shipyard:stop` asks, after
        which it mints no runner and stops once its runners' jobs end.
        """
        if self.draining is None:
            self.draining = datetime.now(UTC)
            print(
                "shipyard:stop asked the shipyard to drain, so it mints no runner "
                "and stops once its runners finish their jobs.",
                flush = True
            )

    def ending(self, survey: Survey) -> str | None:
        """
        Tells why the serve stops after the poll that read `survey`, which
        a drain does once no runner it tends or job under its tag runs,
        or once `Shipyard.timeout` has passed since the drain began, and a
        serve does otherwise once `quiet` reaches `Shipyard.window`.

        Returns:
            The line the serve prints as it stops, or nothing where it
            serves on.
        """
        if self.draining is None:
            if self.quiet < self.shipyard.window:
                return None
            return (
                "The shipyard has had nothing of its own to serve for "
                f"{self.shipyard.window.seconds // 60} minutes, so it stops."
            )

        if not (self.tended or self.running(survey)):
            return "The shipyard has drained, so it stops."
        if datetime.now(UTC) - self.draining >= self.shipyard.timeout:
            return (
                "The shipyard's runners outlived the longest timeout-minutes a job "
                "sets, so it stops them."
            )
        return None

    async def keep(self):
        """
        Polls the repository every `Shipyard.interval`, tending the runners
        each poll calls for, until a `SIGINT`, `SIGTERM`, or `SIGHUP` stops
        the task, each read through `asyncio`'s handlers as the first alone
        would be, or until a poll finds the repository public or the serve
        drained or idle, a `SIGUSR1` starting the drain, then stops every
        tended runner's container and asks GitHub to remove each runner, a
        runner whose task the stop canceled before it started among them,
        before closing the engine and the wake lock.
        """
        stopping = current_task()
        for signal in (SIGHUP, SIGINT, SIGTERM):
            get_running_loop().add_signal_handler(
                signal,
                lambda: stopping.cancelling() or stopping.cancel()
            )
        get_running_loop().add_signal_handler(SIGUSR1, self.drain)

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
        Mints the runners `wanted` calls for, opening the engine or starting
        it again first, on a thread a stop waits out so the close that
        follows the stop finds what it opened, and reading the repository
        afresh once it opened the engine, which takes minutes, and tends
        each in `group` with its share of the CPUs among every runner then
        running.
        """
        if not self.wanted(survey):
            return

        opened  = not self.afloat
        opening = create_task(
            to_thread(self.open if opened else self.shipyard.engine.revive)
        )
        try:
            await shield(opening)
        except CancelledError:
            with suppress(Exception):
                await opening
            raise
        if opened:
            survey = await to_thread(Survey.read)
            self.sight(survey)

        wanted   = self.wanted(survey)
        together = len(self.tended) + wanted
        for _ in range(wanted):
            runner              = await self.mint()
            self.tended[runner] = group.create_task(self.tend(runner, together))

    async def mint(self) -> Runner:
        """
        Mints a runner under the next of `numbers` no runner GitHub
        registers holds, on a thread a stop cannot cut short, asking GitHub
        to remove that runner again where a stop arrives while GitHub
        registers it, so a stop leaves no runner it minted behind.
        """
        for number in self.numbers:
            minting = create_task(
                to_thread(Runner.minted, f"{self.shipyard.prefix}{number}")
            )
            try:
                return await shield(minting)
            except Taken:
                continue
            except CancelledError:
                with suppress(CalledProcessError, Taken):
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
        Reads the repository, then removes the idle runners `sweep` and
        `trim` find, mints in `group` the runners `wanted` calls for unless
        the serve drains, and closes the engine once the serve has no
        work of its own, trying the whole poll again after any failure but
        `Unready`, a GitHub call cut off or rate limited among them, at a
        wait drawn at random from a window that opens at `Shipyard.interval`
        and doubles up to 5 minutes, which tenacity calls full jitter.

        Returns:
            Whether the serve keeps serving, which it stops once the
            repository reads as public or `ending` gives a reason.
        """
        async for attempt in AsyncRetrying(
            before_sleep = self.refused,
            retry        =
                retry_if_exception_type(Exception)
                & retry_if_not_exception_type(Unready),
            wait = wait_full_jitter(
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

                self.report(survey.switched)
                self.sight(survey)
                await self.sweep(survey)
                await self.trim(survey)
                if self.draining is None:
                    await self.launch(group, survey)
                if self.taking(survey) or self.running(survey) or self.tended:
                    self.active = datetime.now(UTC)
                elif self.afloat:
                    await to_thread(self.close)
                if reason := self.ending(survey):
                    print(reason, flush=True)
                    return False
        return True

    @staticmethod
    def refused(state: RetryCallState):
        """
        Prints the failure the poll's attempt `state` met, beside how long
        the serve waits before polling again.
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

    def running(self, survey: Survey) -> list[WorkflowJob]:
        """
        Lists each job `survey` finds running on a runner under the serve's
        tag, whether the serve tends that runner or a serve stopped without
        its cleanup left it.
        """
        return [job for job in survey.jobs if self.shipyard.owns(job.runner_name)]

    async def scuttle(self, runner: Runner):
        """
        Stops the container of `runner`, whom GitHub has just removed, and
        waits for it to stop, forgetting the runner first so its task asks
        GitHub nothing more.
        """
        task = self.tended.pop(runner)
        task.cancel()
        await wait([task])

    def sight(self, survey: Survey):
        """
        Records when the serve first saw each job `survey` finds queued,
        forgetting each job no longer queued.
        """
        now          = datetime.now(UTC)
        self.sighted = {
            job.id: self.sighted.get(job.id, now) for job in survey.jobs if job.queued
        }

    async def sweep(self, survey: Survey):
        """
        Asks GitHub to remove each runner `survey` lists under the serve's
        tag that runs no job and that the serve does not tend, online or
        offline, as one a serve stopped without its cleanup left.
        """
        tended = {runner.name for runner in self.tended}
        for runner in survey.runners:
            if (
                self.shipyard.owns(runner.name)
                and not runner.busy
                and runner.name not in tended
            ):
                await to_thread(runner.delete)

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

    def taking(self, survey: Survey) -> list[WorkflowJob]:
        """
        Lists each job `survey` finds queued that the serve takes, which is
        every job of a run the serve's own user started and any other job
        the serve first saw queued `Shipyard.grace` ago or longer.
        """
        now = datetime.now(UTC)
        return [
            job
            for job in survey.jobs
            if job.queued and (
                job.actor == self.shipyard.login
                or now - self.sighted.get(job.id, now) >= self.shipyard.grace
            )
        ]

    async def tend(self, runner: Runner, together: int):
        """
        Takes `runner`'s job, printing any failure in place of ending the
        serve, then forgets it, freeing its place for the next poll to mint
        into, and asks GitHub to remove it where the serve still tended it,
        as for a container that ended without finishing a job.
        """
        try:
            await self.take(runner, together)
        except Exception as failed:
            print(f"{runner.name}: {failed}", flush=True)
        finally:
            self.busy.discard(runner.name)
            if self.tended.pop(runner, None):
                await to_thread(runner.delete)

    async def trim(self, survey: Survey):
        """
        Asks GitHub to remove each runner the serve tends that waits for
        a job beyond the jobs `survey` finds queued, or every such runner
        while the serve drains, and stops the container of each GitHub
        removed, leaving one GitHub refused, as a runner just handed a job.
        """
        for runner in self.idle[0 if self.draining else survey.queued:]:
            if await to_thread(runner.delete):
                await self.scuttle(runner)

    def wanted(self, survey: Survey) -> int:
        """
        Counts the runners to mint for the jobs the serve takes from
        `survey` that no idle runner waits for, as many as the capacity
        leaves room for.
        """
        return max(
            min(
                len(self.taking(survey)) - len(self.idle),
                self.shipyard.capacity.runners - len(self.tended)
            ),
            0
        )
