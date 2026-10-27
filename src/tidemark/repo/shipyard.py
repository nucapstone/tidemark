"""
Holds what the `shipyard:serve` and `shipyard:retire` tasks run, meaning
`Shipyard`, the switch routing the `🌊 CI` and `🌊 Site` jobs to a `Runner`
GitHub registers for one job at a time, each started in a fresh container
of the image the shipyard builds on the `Image` `.mise/config.toml` pins,
on the `Host` serving it, inside the `PodmanMachine` the task creates on
macOS. The module reaches GitHub through `GhCall` from `task_io`, which the
editable install puts on the path, so it imports only inside a checkout.
"""

from collections.abc import Iterable, Iterator, Mapping, MutableMapping
from contextlib      import AbstractContextManager, contextmanager, nullcontext, suppress
from datetime        import timedelta
from enum            import StrEnum, auto
from functools       import cached_property
from itertools       import count
from os              import environ, getpid
from pathlib         import Path
from platform        import machine, release
from pydantic        import BaseModel, SecretStr
from pydantic_core   import from_json
from shutil          import which
from subprocess      import PIPE, Popen, STDOUT, run
from sys             import platform
from task_io         import GhCall
from threading       import Timer
from tomlkit         import dumps
from typing          import ClassVar, Self

from tidemark.docs.repository import Doctor
from tidemark.repo.exceptions import Unready
from tidemark.repo.tree       import Tree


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
    def limits(self) -> list[str]:
        """
        Spells the options holding a container on Linux and WSL 2 to the
        CPUs the shipyard takes, a set of CPUs it runs on beside the count
        pytest-xdist and Python read, since `--cpus` caps only the time a
        container spends and `os.cpu_count()` still reads the machine's. The
        podman machine holds that many CPUs itself on macOS.
        """
        if self is Host.MACOS:
            return []

        return [
            "--cpuset-cpus",
            f"0-{Shipyard.cpus - 1}",
            "--env",
            f"PYTEST_XDIST_AUTO_NUM_WORKERS={Shipyard.cpus}",
            "--env",
            f"PYTHON_CPU_COUNT={Shipyard.cpus}"
        ]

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

    def engine(self) -> AbstractContextManager:
        """
        Opens what runs the containers for as long as the block runs, the
        podman machine on macOS, whereas the distro's own engine needs
        nothing opened.
        """
        return PodmanMachine().running() if self is Host.MACOS else nullcontext()

    def require(self):
        """
        Confirms the host carries every command it starts containers
        through.

        Raises:
            Unready: Naming each missing command beside how to install it.
        """
        if missing := [command for command in self.commands if not which(command)]:
            raise Unready(f"The machine lacks {', '.join(missing)}. {self.install}")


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


class PodmanMachine(BaseModel, extra="forbid", frozen=True):
    """
    The podman machine named `name` running each runner's container on
    macOS, on Apple's hypervisor through `vfkit` with `gvproxy` carrying its
    network, whose shape the file at `settings` sets as the containers.conf
    Podman loads last.
    """

    # `memory` is in MiB, the 8 GB GitHub gives a private repository's Linux runner
    helpers  : ClassVar[tuple[str, ...]] = ("gvproxy", "vfkit")
    memory   : ClassVar[int]             = 8192
    name     : ClassVar[str]             = "shipyard"
    settings : ClassVar[Path]            = Path(".cache/shipyard/containers.conf")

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
                    "cpus"     : Shipyard.cpus,
                    "memory"   : self.memory,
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
        Creates the machine where none by its name exists and starts it
        where it is stopped, then stops it once the block ends.

        Raises:
            Unready: Where a machine by its name holds other CPUs or memory,
                     or shares a folder of the Mac's.
        """
        self.settings.parent.mkdir(exist_ok=True, parents=True)
        self.settings.write_text(self.configuration, encoding="utf-8")
        if (found := self.inspected()) is None:
            self.machine("init", self.name)
        elif not self.shaped(found):
            raise Unready(
                f"The podman machine {self.name} holds another shape, so remove it "
                f"with `podman machine rm {self.name}` and serve again."
            )

        if found is None or found["State"] != "running":
            self.machine("start", self.name)
        try:
            yield
        finally:
            self.machine("stop", self.name)

    def shaped(self, inspected: Mapping) -> bool:
        """
        Tells whether the machine `inspected` describes holds the shipyard's
        CPUs and memory and mounts nothing, as the file Podman keeps it in
        under the folder the report names records it.
        """
        kept = from_json(
            (Path(inspected["ConfigDir"]["Path"]) / f"{self.name}.json").read_bytes()
        )
        return (
            kept["Resources"]["CPUs"],
            kept["Resources"]["Memory"],
            kept["Mounts"]
        ) == (
            Shipyard.cpus, self.memory,
            []
        )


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


class Shipyard(BaseModel, extra="forbid", frozen=True):
    """
    The runners one machine keeps waiting for the jobs a workflow routes
    to them while the repository variable `variable` reads `true`, one
    just-in-time runner at a time, each labeled `label` and started on
    `host` in a fresh container of the image `containerfile` builds on
    `image`, with nothing of the machine's mounted.
    """

    containerfile : ClassVar[Path] = Path(".mise/tasks/shipyard/Containerfile")
    cpus          : ClassVar[int]  = 4
    label         : ClassVar[str]  = "shipyard"
    variable      : ClassVar[str]  = "SHIPYARD"

    host  : Host
    image : Image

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
        return timedelta(
            minutes = max(
                job.timeout
                for jobs in Tree().jobs.values()
                for job in jobs.values()
                if job.runs_on == self.expression(job.image)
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
            *self.host.limits,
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
        Builds the shipyard of the host the task runs on, serving the
        image the variable `Image.variable` names, which mise sets for the
        `shipyard:serve` task.
        """
        return cls(host=Host.current(), image=Image.read(environ[Image.variable]))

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

    def serve(self):
        """
        Keeps one runner waiting for a job on the host, awake and with
        its engine open, building the image once before the first mint and
        minting the next once each runner's job ends, until the task is
        stopped or `mint` refuses the next, and removes a runner GitHub
        still registers once its container ends.
        """
        self.host.require()
        self.check()
        with self.host.awake(), self.host.engine(), suppress(KeyboardInterrupt):
            self.build()
            while True:
                runner = self.mint()
                try:
                    self.take(runner)
                finally:
                    runner.delete()

    def take(self, runner: Runner):
        """
        Starts `runner`'s container and prints what the runner prints,
        stopping the container where it is still running `timeout` after the
        runner starts its job, the line `Running job:` opening that job.
        """
        stop = Timer(
            self.timeout.total_seconds(),
            run,
            [[*self.host.podman, "stop", runner.name]]
        )
        stop.daemon = True
        try:
            with Popen(
                self.container(runner),
                encoding = "utf-8",
                env      = environ | runner.environment,
                stderr   = STDOUT,
                stdout   = PIPE
            ) as process:
                for line in process.stdout:
                    print(line, end="", flush=True)
                    if ": Running job: " in line and stop.ident is None:
                        stop.start()
        finally:
            stop.cancel()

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
