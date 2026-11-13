"""
Holds `Update`, the run `tidemark update` takes from the logins the fetches
need to the tables, the pages, and the tests a fetch moved, beside `Shell`,
which runs each command the run takes, `Stop`, the step a run stopped at,
and `Report`, the one report a run ends on, whose `Outcome` is the status
the command exits with.
"""

from collections.abc    import Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib         import suppress
from datetime           import date
from enum               import IntEnum
from functools          import partial
from pathlib            import Path
from pydantic           import BaseModel, InstanceOf
from rich.prompt        import Confirm
from rich.text          import Text
from shlex              import join, split
from subprocess         import PIPE, STDOUT, check_output, run
from sys                import stdin
from typing             import Protocol, runtime_checkable

from tidemark.site.identity.terminal         import Failure, Notice, Screen, documented
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import AvisoLogin, EarthdataLogin, Login, UsgsLogin
from tidemark.sources.storage.releases       import Pack, Rebuild
from tidemark.tooling.repo.exceptions        import Stopped


@runtime_checkable
class Answer(Protocol):
    """
    The means an update asks a question through in place of the terminal,
    which a test answers from a script.
    """

    def __call__(self, question: str, *, default: bool) -> bool:
        """
        Answers `question`, offering `default`.
        """


class Outcome(IntEnum):
    """
    The status `tidemark update` exits with, one for each report it ends on,
    where a changed checkout takes 3 since cyclopts exits 2 on a token it
    does not declare.
    """

    CHANGED   = 3
    STOPPED   = 1
    UNCHANGED = 0


class Ran(BaseModel, extra="forbid", frozen=True):
    """
    What one command an update runs exited with, beside what it printed
    where the update read its output.
    """

    status : int
    output : str = ""

    @property
    def failing(self) -> list[str]:
        """
        Picks out each line of the output naming a test that failed, as
        pytest and Vitest both open such a line on `FAIL`.
        """
        return [line for line in self.output.splitlines() if "FAIL" in line]

    @property
    def passed(self) -> bool:
        """
        Reads whether the command exited 0.
        """
        return not self.status


class Stop(BaseModel, extra="forbid", frozen=True):
    """
    The step an update stopped at, what stopped it, and the command that
    runs that step again.
    """

    command : str
    problem : str
    step    : str

    @property
    def failure(self) -> Failure:
        """
        Writes the failure line the report closes on, linking the section of
        the commands page on `tidemark update`.
        """
        return Failure(
            item    = self.step,
            link    = documented("reproduce/commands#tidemark-update"),
            problem = self.problem,
            remedy  = f"Run {self.command} again."
        )


class Report(BaseModel, extra="forbid", frozen=True):
    """
    The one report an update ends on, naming each file it changed and the
    branch they were committed to, or the step it stopped at, or neither
    where nothing changed.
    """

    branch  : str | None      = None
    changed : tuple[str, ...] = ()
    stop    : Stop | None     = None

    @property
    def outcome(self) -> Outcome:
        """
        Reads the status the report exits with, `STOPPED` for a stop,
        `CHANGED` for a file changed, and `UNCHANGED` otherwise.
        """
        if self.stop:
            return Outcome.STOPPED

        return Outcome.CHANGED if self.changed else Outcome.UNCHANGED

    def shown(self, screen: Screen) -> int:
        """
        Prints the report on `screen`, a stop as a failure line on the error
        console and every other report as lines on the console.

        Returns:
            The status the report exits with.
        """
        if self.stop:
            screen.errors.print(self.stop.failure)
        elif self.changed:
            screen.console.print(
                "Changed:",
                *(f"  {path}" for path in self.changed),
                f"Committed to {self.branch}." if self.branch else "Committed nothing.",
                sep = "\n"
            )
        else:
            screen.console.print(
                "Nothing changed, so every shipped table rebuilds from the store as "
                "the package ships it."
            )

        return self.outcome


class Shell(BaseModel, extra="forbid", frozen=True):
    """
    Runs each command an update takes in the checkout of the working
    directory, which a test replaces with one answering from a table.
    """

    def git(self, *arguments: str) -> str:
        """
        Runs `git` with `arguments`.

        Returns:
            What it printed, without the newline closing it.
        """
        return check_output(["git", *arguments], text=True).removesuffix("\n")

    def run(self, command: str, *, read: bool = False) -> Ran:
        """
        Runs `command`, printing what it prints as it runs unless `read`
        is set, which keeps its output and its errors as one stream in the
        order it wrote them.
        """
        done = run(
            split(command),
            stderr = STDOUT if read else None,
            stdout = PIPE if read else None,
            text   = True
        )

        return Ran(output=done.stdout or "", status=done.returncode)

    def runs(self, commands: Sequence[str]) -> list[Ran]:
        """
        Runs every command of `commands` at once, each on a thread of its
        own, reading each one's output, so each source's own requests and
        the retry its refusals set pace the fetches.

        Returns:
            What each command exited with, in the order of `commands`.
        """
        with ThreadPoolExecutor(max_workers=len(commands)) as threads:
            return list(
                threads.map(partial(self.run, read=True), commands)
            )


class Update(BaseModel, extra="forbid", frozen=True):
    """
    One run of `tidemark update`, which runs each step once the one before
    it succeeds, asking through `answer` at each point where a choice
    changes what follows, or taking each question's default under `yes`, and
    printing on `screen`.

    `closing` and `opening` name the milestone descriptions the roll it
    offers reads, `logins` each login it confirms, and `refresh` asks every
    source for every file again without asking.
    """

    closing : Path
    opening : Path
    screen  : InstanceOf[Screen]
    shell   : Shell

    answer  : InstanceOf[Answer] | None = None
    logins  : tuple[type[Login], ...]   = (EarthdataLogin, AvisoLogin, UsgsLogin)
    refresh : bool = False
    yes     : bool = False

    @property
    def changed(self) -> tuple[str, ...]:
        """
        Lists each file of the checkout that differs from its commit or that
        git does not track yet, as `git status` names them.
        """
        return tuple(
            line[3:] for line in self.shell.git("status", "--porcelain").splitlines()
        )

    @property
    def roll(self) -> list[str]:
        """
        Writes the command rolling the release over the two descriptions,
        which `--dry-run` turns into the plan alone.
        """
        return [
            "mise", "run", "--yes", "gha:roll", "--",
            f"--closing={self.closing}",
            f"--opening={self.opening}"
        ]

    def ask(self, question: str, *, default: bool) -> bool:
        """
        Asks `question`, taking `default` under `yes`, through `answer`
        where it is given, and at the terminal otherwise.

        Raises:
            Stopped: Where no terminal is attached to ask at or nothing
                     answers the prompt.
        """
        if self.yes:
            return default

        if self.answer:
            return self.answer(question, default=default)

        if stdin.isatty():
            with suppress(EOFError):
                return Confirm.ask(
                    Text(question),
                    console = self.screen.console,
                    default = default
                )

        raise Stopped(
            Stop(
                command = "tidemark update --yes",
                problem = "has no terminal attached to answer it",
                step    = "question"
            )
        )

    def checked(self) -> list[Rebuild]:
        """
        Checks each record of shipped tables against the store, as
        `Rebuild.check` runs it, and asks whether to rebuild the records
        that differ, below each line their checks printed, which name how
        many rows each table holds in the package and in a rebuild and how
        many the two share.

        Returns:
            Each record to rebuild, none where every check passes.

        Raises:
            Stopped: Where the answer is no.
        """
        ran = {record: self.shell.run(record.check, read=True) for record in Rebuild}
        differs = [record for record, done in ran.items() if not done.passed]

        if differs:
            self.screen.console.print(
                *(ran[record].output.strip() for record in differs),
                sep = "\n"
            )

            if not self.ask(f"Rebuild {', '.join(differs)}?", default=True):
                raise Stopped(
                    Stop(
                        command = differs[0].rebuild,
                        problem = "differs from the store and was left as it is",
                        step    = ", ".join(differs)
                    )
                )

        return differs

    def committed(self, changed: Iterable[str]) -> str | None:
        """
        Asks whether to commit `changed` to a new branch for a pull request,
        and commits them to `update/` and the day's date where the answer
        is yes.

        Returns:
            The branch the files were committed to, or `None` where the
            answer is no.
        """
        branch = f"update/{date.today()}"
        if not self.ask(
            f"Commit the files that changed to a new branch, {branch}?",
            default = False
        ):
            return None

        self.shell.git("switch", "--create", branch)
        self.shell.git("add", "--", *changed)
        self.shell.git(
            "commit",
            "--message",
            "chore: rebuild the shipped tables from the store"
        )

        return branch

    def fetched(self):
        """
        Asks whether to ask every source for every file again, unless
        `refresh` is set, then runs every fetch the roll runs at once, as
        `Pack.fetches` lists them, printing what each printed.

        Raises:
            Stopped: Where a fetch exits nonzero, naming the first that did.
        """
        refresh = self.refresh or self.ask(
            "Ask every source for every file again, past what its own checks find "
            "revised?",
            default = False
        )
        commands = Pack.fetches(refresh=refresh)

        for command, ran in zip(commands, self.shell.runs(commands)):
            self.screen.console.print(f"$ {command}", ran.output.rstrip(), sep="\n")

            if not ran.passed:
                raise Stopped(
                    Stop(command=command, problem="exited nonzero", step="fetch")
                )

    def offered(self):
        """
        Offers the roll from a checkout of `main`'s head, outside `yes`,
        below the plan its dry run prints, and rolls the release where the
        answer is yes, leaving it to the plan's own lines where the dry run
        sends nothing, such as for a description it wrote.

        Raises:
            Stopped: Where the roll exits nonzero.
        """
        if self.yes:
            return

        self.shell.git("fetch", "--quiet", "origin", "main")
        if self.shell.git("rev-parse", "HEAD") != self.shell.git(
            "rev-parse",
            "origin/main"
        ):
            return

        plan = self.shell.run(join([*self.roll, "--dry-run"]), read=True)
        self.screen.console.print(plan.output.rstrip())

        if plan.passed and self.ask("Roll the release with this plan?", default=False):
            if not self.shell.run(join(self.roll)).passed:
                raise Stopped(
                    Stop(command=join(self.roll), problem="exited nonzero", step="roll")
                )

    def ready(self):
        """
        Confirms each login of `logins`, printing the line naming the source
        that supplies it, and that the checkout holds nothing uncommitted.

        Raises:
            Stopped: Where a login every fetch needs is missing or rejected,
                     naming the task that saves it, or the checkout holds an
                     uncommitted change.
        """
        try:
            notices = [
                Notice(
                    item   = kind.name,
                    reason = kind(
                        console       = self.screen.console,
                        error_console = self.screen.errors
                    ).reported()
                )
                for kind in self.logins
            ]
        except Refused as refusal:
            raise Stopped(
                Stop(
                    command = f"mise run {refusal.task}",
                    problem = str(refusal),
                    step    = "login"
                )
            ) from refusal

        self.screen.noted(notices)

        if changed := self.changed:
            raise Stopped(
                Stop(
                    command = "tidemark update",
                    problem = f"the checkout holds {', '.join(changed)} uncommitted",
                    step    = "checkout"
                )
            )

    def rebuilt(self, records: Iterable[Rebuild]):
        """
        Rebuilds each of `records`, then renders the page regions drawn from
        the tables.

        Raises:
            Stopped: Where a rebuild or the render exits nonzero.
        """
        for command in (
            *(record.rebuild for record in records),
            "mise run docs:render"
        ):
            if not self.shell.run(command).passed:
                raise Stopped(
                    Stop(command=command, problem="exited nonzero", step="rebuild")
                )

    def report(self) -> Report:
        """
        Runs each step once the one before it succeeds, `ready`, `fetched`,
        `checked`, `rebuilt` and `tested` where any record differs, then
        `committed` where any file changed and `offered` where none did.

        Returns:
            The report naming each file changed and the branch holding them,
            the step the run stopped at, or neither.
        """
        try:
            self.ready()
            self.fetched()

            if differs := self.checked():
                self.rebuilt(differs)
                self.tested()

            if changed := self.changed:
                return Report(branch=self.committed(changed), changed=changed)

            self.offered()
        except Stopped as stopped:
            return Report(stop=stopped.stop)

        return Report()

    def tested(self):
        """
        Runs the tests a changed table reaches, asking whether to carry on
        where any failed, below each line naming one.

        Raises:
            Stopped: Where a test fails and the answer is no.
        """
        for command in ("mise run py:affected", "mise run site:affected"):
            if not (ran := self.shell.run(command, read=True)).passed:
                self.screen.console.print(*ran.failing, sep="\n")

                if not self.ask(
                    "Carry on with the pins these tests name moved?",
                    default = False
                ):
                    raise Stopped(
                        Stop(
                            command = command,
                            problem = "names pins that moved",
                            step    = "tests"
                        )
                    )
