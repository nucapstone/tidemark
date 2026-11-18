"""
Holds `Update`, the run `tidemark update` takes from the logins the fetches
need to the tables, the pages, the tests a fetch moved, and the draft pull
request carrying them, beside `Shell` and `Hub`, which run each command the
run takes on the checkout and on GitHub, `Progress`, the steps a run has
finished, and `Report`, the one report a run ends on, whose `Outcome` is the
status the command exits with.
"""

from collections.abc import Callable, Iterable
from contextlib      import suppress
from datetime        import date
from enum            import IntEnum
from functools       import partial
from itertools       import chain
from pathlib         import Path
from pydantic        import BaseModel, Field, InstanceOf, TypeAdapter, ValidationError
from rich.prompt     import Confirm
from rich.text       import Text
from shlex           import join, split
from subprocess      import CalledProcessError, PIPE, STDOUT, check_output, run
from sys             import stdin
from typing          import ClassVar, Protocol, Self, runtime_checkable

from tidemark.site.identity.terminal         import Failure, Notice, Screen, documented
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import LOGINS, Login
from tidemark.sources.storage.exceptions     import Unseeded
from tidemark.sources.storage.releases       import Milestone, Pack, Packs, Rebuild, Release
from tidemark.sources.storage.store          import Store
from tidemark.tooling.repo.exceptions        import Stopped
from tidemark.tooling.repo.lifts             import concurrently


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


class Pull(BaseModel, extra="ignore", frozen=True, validate_by_name=True):
    """
    One open pull request an update carries its tables to, as `gh pr list`
    and `gh pr create` name it.
    """

    number : int
    url    : str
    branch : str = Field(alias="headRefName")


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
    step    : str
    problem : str = "exited nonzero"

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


class Hub(BaseModel, extra="forbid", frozen=True):
    """
    Carries an update's commit to GitHub, pushing its branch through `git`
    and reading and opening its pull request through `gh` on the repository
    `[project.urls]` names, which a test replaces with one recording each
    call.
    """

    def commented(self, body: str, pull: Pull):
        """
        Comments `body` on `pull`.
        """
        Release.gh("pr", "comment", str(pull.number), "--body", body)

    def opened(self, body: str, branch: str, title: str) -> Pull:
        """
        Opens a draft pull request of `branch` into `main` under `title` and
        `body`, in the open milestone `Milestone.earliest` picks, where one
        is open.

        Returns:
            The pull request opened.
        """
        milestone = Milestone.earliest(Milestone.opened())
        url       = Release.gh(
            "pr",
            "create",
            "--draft",
            "--base",
            "main",
            "--head",
            branch,
            "--title",
            title,
            "--body",
            body,
            *["--milestone", milestone.title] if milestone else []
        ).strip()

        return Pull(branch=branch, number=int(url.rpartition("/")[2]), url=url)

    def pending(self) -> Pull | None:
        """
        Finds the open pull request an earlier update opened, on a branch
        under `update/`.

        Returns:
            The first such pull request GitHub lists, or `None` where none is
            open.
        """
        pulls = TypeAdapter(list[Pull]).validate_json(
            Release.gh(
                "pr",
                "list",
                "--state",
                "open",
                "--limit",
                "1000",
                "--json",
                "headRefName,number,url"
            )
        )

        return next((pull for pull in pulls if pull.branch.startswith("update/")), None)

    def pushed(self, branch: str):
        """
        Pushes `branch` to `origin`, setting it as the branch's upstream.
        """
        check_output(["git", "push", "--quiet", "--set-upstream", "origin", branch])


class Progress(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The steps an update has finished from one commit, which it writes after
    each step and reads back on the next run from that commit, carrying on
    past them rather than starting over.
    """

    commit: str
    """
    The commit the checkout held when the update started.
    """

    done: tuple[str, ...] = ()
    """
    The name of each step finished, in the order the steps ran.
    """

    failures: tuple[Stop, ...] = ()
    """
    Each fetch that exited nonzero, beside the command that runs it again.
    """

    held: tuple[Pack, ...] = ()
    """
    Each tar a failed fetch fills, whose pins the update keeps as the commit
    holds them.
    """

    moved: tuple[str, ...] = ()
    """
    Each file of recorded values the tests pinning data values wrote again.
    """

    rebuilt: tuple[Rebuild, ...] = ()
    """
    Each record of shipped tables the update rebuilt.
    """

    skipped: tuple[Rebuild, ...] = ()
    """
    Each record reading a tar in `held`, which the update left as shipped.
    """

    def finished(self, step: str) -> Self:
        """
        Records `step` done, unless a fetch failed, which leaves every step
        to run again on a rerun from the same commit.
        """
        return (
            self
            if self.failures
            else self.model_copy(update={"done": (*self.done, step)})
        )

    @classmethod
    def read(cls, commit: str, path: Path) -> Self | None:
        """
        Reads the record `write` left at `path`, where an update from
        `commit` wrote it.

        Returns:
            The record, or `None` where `path` holds none, one this record
            cannot read, or one written from another commit.
        """
        try:
            progress = cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

        return progress if progress.commit == commit else None

    def reported(self, **fields: object) -> Report:
        """
        Writes the report over `fields` naming each fetch that failed and
        each record left as shipped.
        """
        return Report(failures=self.failures, skipped=self.skipped, **fields)

    def write(self, path: Path):
        """
        Writes the record to `path`, making the folder holding it where it
        is missing.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(self.model_dump_json(indent=2) + "\n", encoding="utf-8")


class Report(BaseModel, extra="forbid", frozen=True):
    """
    The one report an update ends on, naming each file it changed and the
    branch and the pull request carrying them, each fetch that failed and
    each record it left as shipped for it, and the step it stopped at, or
    none of them where nothing changed.
    """

    branch   : str | None          = None
    changed  : tuple[str, ...]     = ()
    failures : tuple[Stop, ...]    = ()
    pull     : Pull | None         = None
    skipped  : tuple[Rebuild, ...] = ()
    stop     : Stop | None         = None

    @property
    def outcome(self) -> Outcome:
        """
        Reads the status the report exits with, `STOPPED` for a stop or
        a failed fetch, `CHANGED` for a file changed, and `UNCHANGED`
        otherwise.
        """
        if self.stop or self.failures:
            return Outcome.STOPPED

        return Outcome.CHANGED if self.changed else Outcome.UNCHANGED

    def shown(self, screen: Screen) -> int:
        """
        Prints the report on `screen`, the files changed and where they
        were committed, and the records left as shipped, as lines on the
        console, then each failed fetch and the stop as failure lines on the
        error console, or one line on the console where nothing changed and
        nothing failed.

        Returns:
            The status the report exits with.
        """
        if self.changed:
            screen.console.print(
                "Changed:",
                *(f"  {path}" for path in self.changed),
                f"Committed to {self.branch}." if self.branch else "Committed nothing.",
                *[f"Carried by {self.pull.url}."] if self.pull else [],
                sep = "\n"
            )
        elif not (self.stop or self.failures):
            screen.console.print(
                "Nothing changed, so every shipped table rebuilds from the store as "
                "the package ships it."
            )

        if self.skipped:
            screen.console.print(
                f"Left {', '.join(self.skipped)} as shipped, since each reads a tar a "
                "failed fetch fills."
            )

        for stop in (*self.failures, *filter(None, [self.stop])):
            screen.errors.print(stop.failure)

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


class Update(BaseModel, extra="forbid", frozen=True):
    """
    One run of `tidemark update`, which runs each step once the one before
    it succeeds, asking through `answer` at each point where a choice
    changes what follows, or taking each question's default under `yes`, and
    printing on `screen`. A fetch that fails leaves the rest to finish, and
    a run stopped partway carries on from the steps `progress` records.

    `closing` and `opening` name the milestone descriptions the roll it
    offers reads in place of the ones it drafts, `logins` each login it
    confirms, and `refresh` asks every source for every file again without
    asking.
    """

    message: ClassVar[str] = "chore: rebuild the shipped tables from the store"
    """
    The message of the commit carrying the files an update changed.
    """

    record: ClassVar[str] = "mise run py:test -- -m data --snapshot-update -n 0"
    """
    The command recording again the values the tests marked `data` pin, in
    one process, since syrupy writes no snapshot from a worker.
    """

    tests: ClassVar[tuple[str, ...]] = (
        "mise run py:affected", "mise run site:affected"
    )
    """
    The commands running the tests a changed table reaches.
    """

    title: ClassVar[str] = "Rebuild the shipped tables from the store"
    """
    The title of the pull request carrying the files an update changed.
    """

    screen : InstanceOf[Screen]
    shell  : Shell

    answer   : InstanceOf[Answer] | None = None
    closing  : Path | None               = None
    hub      : Hub = Hub()
    logins   : tuple[type[Login], ...] = LOGINS
    opening  : Path | None             = None
    progress : Path = Field(
        default_factory = lambda: Store.cache("update") / "progress.json"
    )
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
        Writes the command rolling the release, over the two descriptions
        where they are given, which `--dry-run` turns into the checks the
        roll runs before it waits on anything and its plan alone.
        """
        return [
            "mise", "run", "--yes", "gha:roll", "--",
            *(
                f"--{option}={path}"
                for option, path in (
                    ("closing", self.closing),
                    ("opening", self.opening)
                )
                if path
            )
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

    def checked(self, progress: Progress, *, record: Rebuild) -> Progress:
        """
        Checks `record` against the store, as `Rebuild.check` runs it, and
        where the check differs asks whether to rebuild it, below the lines
        the check printed, which name how many rows each table holds in the
        package and in a rebuild and how many the two share, then rebuilds
        it, leaving it as shipped where it reads a tar a failed fetch fills.

        Returns:
            `progress` naming `record` among those rebuilt where it was, or
            among those skipped where it reads a held tar.

        Raises:
            Stopped: Where the answer is no or the rebuild exits nonzero.
        """
        if record.reads & {*progress.held}:
            return progress.model_copy(update={"skipped": (*progress.skipped, record)})

        if (ran := self.shell.run(record.check, read=True)).passed:
            return progress

        self.screen.console.print(ran.output.strip())

        if not self.ask(f"Rebuild {record}?", default=True):
            raise Stopped(
                Stop(
                    command = record.rebuild,
                    problem = "differs from the store and was left as it is",
                    step    = record
                )
            )

        self.ran(record.rebuild, step="rebuild")

        return progress.model_copy(update={"rebuilt": (*progress.rebuilt, record)})

    def committed(self, changed: tuple[str, ...], progress: Progress) -> Report:
        """
        Asks whether to commit `changed` and carry them to a draft pull
        request, then commits them onto the branch of the one an earlier
        update opened, as a merge of that branch whose files are the ones
        this update wrote, or onto a new branch, `update/` and the day's
        date, and pushes the branch, opening a pull request where none is
        open and commenting on the open one otherwise.

        Returns:
            The report naming the files, the branch, and the pull request,
            or the files alone where the answer is no.

        Raises:
            Stopped: Where `git` or `gh` exits nonzero, naming the command
                     that runs the step again, `tidemark update` before
                     the commit.
        """
        if not self.ask(
            "Commit the files that changed and carry them to a draft pull request?",
            default = True
        ):
            return progress.reported(changed=changed)

        retry = "tidemark update"
        try:
            pull   = self.hub.pending()
            branch = pull.branch if pull else f"update/{date.today()}"
            self.shell.git("add", "--", *changed)
            body = self.described(changed, progress)

            if pull:
                self.shell.git("fetch", "--quiet", "origin", branch)
                merge = self.shell.git(
                    "commit-tree",
                    self.shell.git("write-tree"),
                    "-p",
                    "FETCH_HEAD",
                    "-p",
                    "HEAD",
                    "-m",
                    self.message
                )
                self.shell.git("switch", "--quiet", "--force-create", branch, merge)
            else:
                self.shell.git("switch", "--quiet", "--create", branch)
                self.shell.git("commit", "--quiet", "--message", self.message)

            self.progress.unlink(missing_ok=True)
            retry = join(["git", "push", "--set-upstream", "origin", branch])
            self.hub.pushed(branch)

            if pull:
                retry = join(["gh", "pr", "comment", str(pull.number)])
                self.hub.commented(body, pull)
            else:
                retry = join(["gh", "pr", "create", "--draft", "--head", branch])
                pull  = self.hub.opened(body, branch, self.title)
        except (CalledProcessError, Unseeded) as error:
            raise Stopped(
                Stop(command=retry, problem=str(error), step="pull request")
            ) from error

        return progress.reported(branch=branch, changed=changed, pull=pull)

    def described(self, changed: Iterable[str], progress: Progress) -> str:
        """
        Writes the body of the pull request carrying `changed`, listing each
        file, the staged diff of each value the tests pinning data values
        recorded again, each fetch that failed beside the command that runs
        it again, and the command rebuilding each record left as shipped.
        """
        return "\n".join(
            [
                "Rebuilds the shipped tables from the store.", "", "Changed:", "",
                *(f"- `{path}`" for path in changed),
                *(
                    [
                        "", "Values the tests pin moved:", "", "```diff",
                        self.shell.git(
                            "diff",
                            "--cached",
                            "--no-color",
                            "--",
                            *progress.moved
                        ),
                        "```"
                    ]
                    if progress.moved
                    else []
                ),
                *(
                    [
                        "", "Fetches that failed, whose tars keep their pins:", "",
                        *(f"- `{stop.command}`" for stop in progress.failures)
                    ]
                    if progress.failures
                    else []
                ),
                *(
                    [
                        "",
                        "Tables left as shipped, since each reads a tar a failed "
                        "fetch fills:",
                        "",
                        *(f"- `{record.rebuild}`" for record in progress.skipped)
                    ]
                    if progress.skipped
                    else []
                )
            ]
        )

    def fetched(self, progress: Progress) -> Progress:
        """
        Asks whether to ask every source for every file again, unless
        `refresh` is set, then runs every fetch, through the waves
        `Pack.fetch_all` writes, each wave's commands at once, printing what
        each prints as it runs.

        Returns:
            `progress` naming each fetch that exited nonzero and each tar it
            fills, and no record skipped yet.
        """
        refresh = self.refresh or self.ask(
            "Ask every source for every file again, past what its own checks "
            "find revised?",
            default = False
        )
        failed = [
            (command, packs)
            for wave in Pack.fetch_all(refresh=refresh)
            for (command, packs), ran in zip(
                wave.items(),
                concurrently(wave, self.shell.run),
                strict = True
            )
            if not ran.passed
        ]

        return progress.model_copy(
            update = {
                "failures" : tuple(
                    Stop(command=command, step="fetch") for command, _ in failed
                ),
                "held"     : tuple(chain.from_iterable(packs for _, packs in failed)),
                "skipped"  : ()
            }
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
            self.ran(join(self.roll), step="roll")

    def packed(self, progress: Progress) -> Progress:
        """
        Packs the store's tars again and pins them in `packs.json`, which
        writes again only a tar whose files changed, then restores the pins
        the starting commit holds for each tar a failed fetch fills.

        Returns:
            `progress` as it was.

        Raises:
            Stopped: Where the pack exits nonzero or `gh` cannot list the
                     published releases, naming the pack step.
        """
        self.ran("mise run data:pack", step="pack")

        if progress.held and (shipped := Packs.shipped()) and (
            earlier := Packs.at(progress.commit)
        ):
            try:
                releases = Release.every()
            except Unseeded as error:
                raise Stopped(
                    Stop(command="tidemark update", problem=str(error), step="pack")
                ) from error

            shipped.keeping(earlier, progress.held, releases).write()

        return progress

    def ran(self, command: str, *, step: str):
        """
        Runs `command`, printing what it prints as it runs.

        Raises:
            Stopped: Where it exits nonzero, naming `step`.
        """
        if not self.shell.run(command).passed:
            raise Stopped(Stop(command=command, step=step))

    def ready(self) -> Progress:
        """
        Confirms each login of `logins`, printing the line naming the
        source that supplies it, then reads the progress an earlier run from
        the same commit left, or confirms that the checkout holds nothing
        uncommitted where there is none.

        Returns:
            The earlier run's progress, or a fresh one from the commit.

        Raises:
            Stopped: Where a login every fetch needs is missing or rejected,
                     naming the task that saves it, or the checkout holds an
                     uncommitted change no earlier run left.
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

        commit = self.shell.git("rev-parse", "HEAD")
        if progress := Progress.read(commit, self.progress):
            self.screen.console.print(
                f"Carrying on past {', '.join(progress.done) or 'no step'}."
            )
            return progress

        if changed := self.changed:
            raise Stopped(
                Stop(
                    command = "tidemark update",
                    problem = f"the checkout holds {', '.join(changed)} uncommitted",
                    step    = "checkout"
                )
            )

        return Progress(commit=commit)

    def rendered(self, progress: Progress) -> Progress:
        """
        Renders the page regions drawn from the tables where any record
        was rebuilt.

        Returns:
            `progress` as it was.
        """
        if progress.rebuilt:
            self.ran("mise run docs:render", step="render")

        return progress

    def report(self) -> Report:
        """
        Runs each step once the one before it succeeds, `ready`, `fetched`,
        `checked` for each record, `packed`, `rendered`, and `tested`,
        skipping each step an earlier run from the same commit finished,
        then `committed` where any file changed and `offered` where none did
        and every fetch passed.

        Returns:
            The report naming each file changed and the branch and the pull
            request holding them, each fetch that failed, and the step the
            run stopped at.
        """
        progress = None
        try:
            progress = self.ready()
            for step, work in [
                ("fetch", self.fetched),
                *((record, partial(self.checked, record=record)) for record in Rebuild),
                ("pack", self.packed),
                ("render", self.rendered),
                ("tests", self.tested)
            ]:
                progress = self.resumed(progress, step, work)

            if changed := self.changed:
                return self.committed(changed, progress)

            self.progress.unlink(missing_ok=True)

            if not progress.failures:
                self.offered()
        except Stopped as stopped:
            return (
                progress.reported(stop=stopped.stop)
                if progress
                else Report(stop=stopped.stop)
            )

        return progress.reported()

    def resumed(
        self,
        progress : Progress,
        step     : str,
        work     : Callable[[Progress], Progress]
    ) -> Progress:
        """
        Runs `work` on `progress` unless `step` is among the steps it names
        done, then records `step` done, as `Progress.finished` records it,
        and writes the record to `progress`.

        Returns:
            The progress `work` returned, naming `step` done unless a fetch
            failed.
        """
        if step in progress.done:
            return progress

        finished = work(progress).finished(step)
        finished.write(self.progress)

        return finished

    def tested(self, progress: Progress) -> Progress:
        """
        Runs the tests a changed table reaches where any record was rebuilt,
        printing each line naming one that failed, and where any failed asks
        whether to record the values the tests marked `data` pin again, then
        runs the failed tests again.

        Returns:
            `progress` naming each file of recorded values written again.

        Raises:
            Stopped: Where the answer is no, or a test still fails once the
                     values are recorded again.
        """
        failed = [
            command
            for command in (self.tests if progress.rebuilt else ())
            if not self.tried(command)
        ]
        if not failed:
            return progress

        if not self.ask(
            "Record the values the tests pinning data hold again?",
            default = True
        ):
            raise Stopped(
                Stop(command=failed[0], problem="names values that moved", step="tests")
            )

        self.ran(self.record, step="tests")

        if still := [command for command in failed if not self.tried(command)]:
            raise Stopped(
                Stop(
                    command = still[0],
                    problem = "fails past the values the data tests recorded again",
                    step    = "tests"
                )
            )

        return progress.model_copy(
            update = {
                "moved": tuple(
                    path for path in self.changed if path.startswith("tests/")
                )
            }
        )

    def tried(self, command: str) -> bool:
        """
        Runs the tests `command` runs, printing each line naming one that
        failed.

        Returns:
            Whether every test passed.
        """
        ran = self.shell.run(command, read=True)
        self.screen.console.print(*ran.failing, sep="\n")

        return ran.passed
