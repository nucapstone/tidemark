"""
Holds what the `shipyard:serve` and `shipyard:retire` tasks run, meaning
`Shipyard`, the switch routing the `🌊 CI` and `🌊 Site` jobs to the
`Runner`s GitHub registers for one job each, several waiting at once as the
`Capacity` the host affords sets, each started in a fresh container of the
image the shipyard builds on the `Image` `.mise/config.toml` pins, on the
`Host` serving it, inside the `PodmanMachine` the task creates on macOS or
the `PodmanPod` it creates on Linux and WSL 2. The module reaches GitHub
through `GhCall` from `task_io`, which the editable install puts on the
path, so it imports only inside a checkout.
"""

from asyncio         import Lock, TaskGroup, create_subprocess_exec, get_running_loop, run as run_loop, timeout
from asyncio         import to_thread
from collections.abc import Iterable, Iterator, Mapping, MutableMapping
from contextlib      import AbstractContextManager, contextmanager, suppress
from datetime        import timedelta
from enum            import StrEnum, auto
from functools       import cached_property
from itertools       import count
from os              import environ, getpid, process_cpu_count, sysconf
from pathlib         import Path
from platform        import machine, release
from pydantic        import BaseModel, PositiveInt, SecretStr
from pydantic_core   import from_json
from shutil          import which
from subprocess      import PIPE, Popen, STDOUT, run
from sys             import platform
from task_io         import GhCall
from tomlkit         import dumps
from typing          import ClassVar, Self

from tidemark.docs.repository import Doctor
from tidemark.repo.exceptions import Unready
from tidemark.repo.schemas    import Job
from tidemark.repo.tree       import Tree


class Capacity(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    How much of the host the shipyard takes while it serves, and how many
    runners wait at once inside it, where the CPUs and the memory it takes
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
    How many runners wait at once.
    """

    @property
    def counts(self) -> list[str]:
        """
        Spells the options giving a container the CPUs the shipyard takes as
        the count pytest-xdist and Python read, where `os.cpu_count()` reads
        the host's on Linux.
        """
        return [
            "--env",
            f"PYTEST_XDIST_AUTO_NUM_WORKERS={self.cpus}",
            "--env",
            f"PYTHON_CPU_COUNT={self.cpus}"
        ]

    @classmethod
    def read(cls, queued: int) -> Self:
        """
        Sizes the shipyard from the host the task runs on, keeping as many
        runners waiting as the variable `variable` names, or otherwise one
        for each of the `queued` jobs a push starts at once.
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

    def delete(self) -> bool:
        """
        Asks GitHub to remove the runner.

        Returns:
            Whether GitHub removed it, which it refuses for a runner it has
            already removed after its job.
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


class Host(StrEnum):
    """
    The platform of the machine serving runners, which names each runner it
    mints and sets how each runner's container starts.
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

    def engine(self, capacity: Capacity) -> AbstractContextManager:
        """
        Opens what holds every container to `capacity` for as long as the
        block runs, the podman machine on macOS and the pod on the distro's
        own engine elsewhere.
        """
        if self is Host.MACOS:
            return PodmanMachine(capacity=capacity).running()
        return PodmanPod(capacity=capacity).running()

    def require(self):
        """
        Confirms the host carries every command it starts containers
        through.

        Raises:
            Unready: Naming each missing command beside how to install it.
        """
        if missing := [command for command in self.commands if not which(command)]:
            raise Unready(f"The machine lacks {', '.join(missing)}. {self.install}")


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

    @contextmanager
    def running(self) -> Iterator[None]:
        """
        Creates the pod, replacing one by its name an earlier serve left,
        and removes it beside any container still in it once the block ends.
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
        try:
            yield
        finally:
            run(["podman", "pod", "rm", "--force", self.name], check=True)


class Shipyard(BaseModel, extra="forbid", frozen=True):
    """
    The runners one machine keeps waiting for the jobs a workflow routes
    to them while the repository variable `variable` reads `true`, as many
    just-in-time runners at once as `capacity` sets, each labeled `label`
    and started on `host` in a fresh container of the image `containerfile`
    builds on `image`, with nothing of the machine's mounted.
    """

    containerfile : ClassVar[Path] = Path(".mise/tasks/shipyard/Containerfile")
    label         : ClassVar[str]  = "shipyard"
    variable      : ClassVar[str]  = "SHIPYARD"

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
        return timedelta(minutes=max(job.timeout for job in self.routed()))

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

    def check(self):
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
            if check["name"].startswith(f"{self.label}:")
            and check["status"] not in {"pass", "skipped"}
        ]:
            raise Unready("\n".join(failing))

    def container(self, runner: Runner) -> list[str]:
        """
        Spells the command starting `runner` in a fresh container of the
        built image, named for the runner, holding nothing of the machine's,
        and removed once the runner exits after its one job.
        """
        return [
            *self.host.podman,
            "run", "--env", Runner.variable,
            *self.capacity.counts,
            *self.host.joining,
            "--name", runner.name, "--rm", self.built, "./run.sh"
        ]

    @classmethod
    def expression(cls, image: str) -> str:
        """
        Writes the `runs-on` that routes a job to the shipyard's label while
        the repository variable reads `true`, and to `image` otherwise.
        """
        return f"${{{{ vars.{cls.variable} == 'true' && '{cls.label}' || '{image}' }}}}"

    def mint(self) -> Runner:
        """
        Mints the next runner under the lowest number no runner the
        repository registers holds in its name.

        Raises:
            Unready: While the repository reads as public, or while the
                     variable `variable` reads other than `true`, ignoring
                     case as the workflows' expression compares it.
        """
        if GhCall.of(
            "repo",
            "view",
            "--json",
            "visibility"
        ).read()["visibility"] == "PUBLIC":
            raise Unready(
                "The repository reads as public, so the shipyard mints no runner. "
                "Run `mise run shipyard:retire`."
            )

        if (
            self.variables()
                .get(self.variable, "")
                .casefold()
        ) != "true":
            raise Unready(
                f"The repository variable {self.variable} does not read true, so the "
                "shipyard mints no runner. Run `gh variable set "
                f"{self.variable} --body true` to route the CI and Site jobs to it."
            )

        return Runner.minted(self.vacant(Runner.listed()))

    @classmethod
    def read(cls) -> Self:
        """
        Builds the shipyard of the host the task runs on, sized from that
        host for the runs a push queues at once, those of each routed
        job that waits on no other, and serving the image the variable
        `Image.variable` names, which mise sets for the `shipyard:serve`
        task.
        """
        return cls(
            capacity = Capacity.read(
                sum(job.runs for job in cls.routed() if not job.needs)
            ),
            host  = Host.current(),
            image = Image.read(environ[Image.variable])
        )

    @classmethod
    def retire(cls) -> tuple[list[str], list[str]]:
        """
        Deletes the repository variable `variable` where the repository sets
        it, then asks GitHub to remove every runner it registers under a
        name opening on the label.

        Returns:
            The name of each runner GitHub removed, beside the name of each
            it refused to, such as a runner still running a job.
        """
        if cls.variable in cls.variables():
            GhCall.of("variable", "delete", cls.variable).call()

        removed, refused = [], []
        for runner in Runner.listed():
            if runner.name.startswith(f"{cls.label}-"):
                (removed if runner.delete() else refused).append(runner.name)

        return removed, refused

    @classmethod
    def routed(cls) -> list[Job]:
        """
        Reads every job a workflow routes to the shipyard's label.
        """
        return [
            job
            for jobs in Tree().jobs.values()
            for job in jobs.values()
            if job.runs_on == cls.expression(job.image)
        ]

    def serve(self):
        """
        Keeps the runners `capacity` sets waiting for jobs on the host,
        awake and with its engine open, building the image once before the
        first mint, until the task is stopped, which stops every runner's
        container before the engine and the wake lock, or until each
        runner's next mint is refused.
        """
        self.host.require()
        self.check()
        with (
            self.host.awake(),
            self.host.engine(self.capacity),
            suppress(KeyboardInterrupt)
        ):
            self.build()
            run_loop(self.waiting())

    async def take(self, runner: Runner):
        """
        Starts `runner`'s container and prints each line the runner prints
        after its name, stopping the container where it still runs `timeout`
        after the runner's `Running job:` line opens its job, or once the
        task is stopped.
        """
        process = await create_subprocess_exec(
            *self.container(runner),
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
                            limit.reschedule(
                                get_running_loop().time() + self.timeout.total_seconds()
                            )
        finally:
            if not process.stdout.at_eof():
                await to_thread(
                    run,
                    [*self.host.podman, "stop", "--ignore", runner.name]
                )
            await process.wait()

    async def tend(self, minting: Lock) -> Unready:
        """
        Keeps one runner waiting, minting the next once each runner's job
        ends while holding `minting`, so no two runners take one name,
        and asks GitHub to remove each runner it still registers once its
        container ends.

        Returns:
            The refusal of the mint that ends it.
        """
        while True:
            try:
                async with minting:
                    runner = await to_thread(self.mint)
            except Unready as refused:
                return refused

            try:
                await self.take(runner)
            finally:
                await to_thread(runner.delete)

    def vacant(self, runners: Iterable[Runner]) -> str:
        """
        Names the runner the host mints next, numbered by the lowest number
        no runner in `runners` holds under the host's prefix.
        """
        taken = {runner.name for runner in runners}
        return next(
            name for number in count(
                1
            ) if (name := f"{self.prefix}{number}") not in taken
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

    async def waiting(self):
        """
        Tends as many runners at once as `capacity` sets, each ending at its
        own refused mint, so a job another runner already took finishes.

        Raises:
            Unready: The refusal the first runner tended met, once every
                     runner has met one.
        """
        minting = Lock()
        async with TaskGroup() as group:
            tended = [
                group.create_task(self.tend(minting))
                for _ in range(self.capacity.runners)
            ]

        raise tended[0].result()
