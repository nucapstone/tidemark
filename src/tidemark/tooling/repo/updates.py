"""
Holds `Update`, the run `tidemark update` takes in the worktree of the
`Issue` it serves, from the logins the fetches need to the tables, the
pages, the tests a fetch moved, and the draft pull request closing that
issue, beside `Shell` and `Hub`, which run each command the run takes on
the checkout and on GitHub, `Progress`, the steps a run has finished, and
`Report`, the one report a run ends on, whose `Outcome` is the status the
command exits with.
"""

from collections.abc import Callable, Iterable, Mapping
from contextlib      import suppress
from enum            import IntEnum
from functools       import cached_property, partial
from itertools       import chain
from pathlib         import Path
from pydantic        import BaseModel, Field, InstanceOf, TypeAdapter, ValidationError, field_validator
from rich.prompt     import Confirm
from rich.text       import Text
from shlex           import join, split
from subprocess      import CalledProcessError, PIPE, STDOUT, check_output, run
from sys             import stdin
from typing          import ClassVar, Literal, Protocol, Self, runtime_checkable

from tidemark.site.identity.terminal         import Failure, Notice, Screen, documented
from tidemark.sources.credentials.exceptions import Refused
from tidemark.sources.credentials.logins     import LOGINS, Login
from tidemark.sources.storage.exceptions     import Unseeded
from tidemark.sources.storage.oci            import SnapshotManifest
from tidemark.sources.storage.releases       import Milestone, Pack, Rebuild, Release
from tidemark.sources.storage.store          import Store
from tidemark.sources.swot.origins           import Origins
from tidemark.tooling.release.state          import ExitCode, Journal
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


class Issue(BaseModel, extra="ignore", frozen=True):
    """
    The issue an update serves, as `gh issue view` names it, whose title,
    labels, and milestone the pull request carrying the update takes.
    """

    labels    : tuple[str, ...]
    milestone : Milestone | None
    number    : int
    state     : Literal["CLOSED", "MERGED", "OPEN"]
    title     : str

    @property
    def headline(self) -> str:
        """
        Writes the title of the pull request closing the issue, its number
        in brackets before its own title.
        """
        return f"[{self.number}] {self.title}"

    @field_validator("labels", mode="before")
    @classmethod
    def named(cls, labels: Iterable[Mapping[str, object]]) -> list[object]:
        """
        Reads the name of each label `gh` lists beside its color and
        description.
        """
        return [label["name"] for label in labels]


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
    and `gh pr create` name it, beside the number of each issue it closes.
    """

    number : int
    url    : str
    branch : str             = Field(alias="headRefName")
    closes : tuple[int, ...] = Field(alias="closingIssuesReferences", default=())

    @field_validator("closes", mode="before")
    @classmethod
    def numbered(cls, issues: Iterable[Mapping[str, object]]) -> list[object]:
        """
        Reads the number of each issue `gh` lists the pull request as
        closing.
        """
        return [issue["number"] for issue in issues]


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
    Carries an update's commit to GitHub, reading the issue it serves,
    pushing its branch through `git`, and reading and opening its pull
    request through `gh` on the repository `[project.urls]` names, which a
    test replaces with one recording each call.
    """

    def commented(self, body: str, pull: Pull):
        """
        Comments `body` on `pull`.
        """
        Release.gh("pr", "comment", str(pull.number), "--body", body)

    def issue(self, number: int) -> Issue:
        """
        Reads the issue `number` names through `gh issue view`.

        Raises:
            Unseeded: When `gh` cannot read it, as `Release.gh` sets out.
        """
        return Issue.model_validate_json(
            Release.gh(
                "issue",
                "view",
                str(number),
                "--json",
                "labels,milestone,number,state,title"
            )
        )

    def linked(self, issue: Issue) -> list[str]:
        """
        Lists each branch `gh issue develop` links to `issue`, which prints
        each beside its URL, a tab between them.

        Raises:
            Unseeded: When `gh` cannot list them, as `Release.gh` sets out.
        """
        return [
            line.partition("\t")[0]
            for line in Release.gh(
                "issue",
                "develop",
                "--list",
                str(issue.number)
            ).splitlines()
        ]

    def opened(self, body: str, branch: str, issue: Issue) -> Pull:
        """
        Opens a draft pull request of `branch` into `main` closing `issue`,
        under its headline and `body`, with its labels and its milestone.

        Returns:
            The pull request opened.
        """
        url = Release.gh(
            "pr",
            "create",
            "--draft",
            "--base",
            "main",
            "--head",
            branch,
            "--title",
            issue.headline,
            "--body",
            f"{body}\n\nCloses #{issue.number}",
            *chain.from_iterable(("--label", label) for label in issue.labels),
            *["--milestone", issue.milestone.title] if issue.milestone else []
        ).strip()

        return Pull(branch=branch, number=int(url.rpartition("/")[2]), url=url)

    def pending(self, issue: Issue) -> Pull | None:
        """
        Finds the open pull request closing `issue`, as `gh` lists the
        issues each closes.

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
                "closingIssuesReferences,headRefName,number,url"
            )
        )

        return next((pull for pull in pulls if issue.number in pull.closes), None)

    def pushed(self, branch: str):
        """
        Pushes `branch` to `origin`, setting it as the branch's upstream.
        """
        check_output(["git", "push", "--quiet", "--set-upstream", "origin", branch])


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
        Writes the record atomically to `path` via `Store.replacing`, making
        the folder holding it where it is missing.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class Update(BaseModel, extra="forbid", frozen=True):
    """
    One run of `tidemark update` serving the open issue `issue` names,
    in that issue's worktree, which runs each step once the one before it
    succeeds, asking through `answer` at each point where a choice changes
    what follows, or taking each question's default under `yes`, and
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

    issue  : int
    screen : InstanceOf[Screen]
    shell  : Shell

    answer   : InstanceOf[Answer] | None = None
    closing  : Path | None               = None
    hub      : Hub  = Hub()
    journal  : Path = Field(default_factory=Journal.default_path)
    logins   : tuple[type[Login], ...] = LOGINS
    opening  : Path | None             = None
    progress : Path = Field(
        default_factory = lambda: Store.cache("update") / "progress.json"
    )
    refresh : bool = False
    yes     : bool = False

    @cached_property
    def branch(self) -> str:
        """
        Reads the branch the checkout holds, as `git branch --show-current`
        names it, empty where none is checked out.
        """
        return self.shell.git("branch", "--show-current")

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
    def rerun(self) -> str:
        """
        Writes the command running the update for `issue` again.
        """
        return f"tidemark update --issue {self.issue}"

    @property
    def roll(self) -> list[str]:
        """
        Writes the command running `mise release`, over the two descriptions
        where they are given, which `--dry-run` turns into the checks the
        release state machine runs, its plan, and nothing sent.
        """
        return [
            "mise", "run", "release", "--",
            *(
                f"--{option}={path}"
                for option, path in (
                    ("closing", self.closing),
                    ("opening", self.opening)
                )
                if path
            )
        ]

    @cached_property
    def served(self) -> Issue:
        """
        Reads the issue `issue` names and confirms that the run starts in
        its worktree, on its `<issue>/<slug>` branch that `gh issue develop`
        links to it or the open pull request closing it comes from, since
        GitHub lists no linked branch once a pull request opens from it,
        in a folder named for that branch with its slash as a hyphen, as
        `worktrees/<issue>-<slug>` holds `<issue>/<slug>`.

        Returns:
            The issue.

        Raises:
            Stopped: Where `gh` cannot read the issue, its branches, or its
                     open pull request, the number names a closed issue or a
                     merged pull request, the checkout is not its worktree,
                     or the open pull request closing it comes from a branch
                     not named for it or other than the checkout's.
        """
        try:
            issue  = self.hub.issue(self.issue)
            linked = self.hub.linked(issue)
            pull   = self.hub.pending(issue)
        except Unseeded as error:
            raise Stopped(
                Stop(command=self.rerun, problem=str(error), step="issue")
            ) from error

        if issue.state != "OPEN":
            raise Stopped(
                Stop(
                    command = "tidemark update --issue <open issue>",
                    problem = f"#{issue.number} is {issue.state.lower()}",
                    step    = "issue"
                )
            )

        if pull and not pull.branch.startswith(f"{issue.number}/"):
            raise Stopped(
                Stop(
                    command = f"{self.rerun} from its worktree, once {pull.url} "
                    f"no longer closes #{issue.number}",
                    problem = f"{pull.url} closes #{issue.number} from {pull.branch}, "
                    f"a branch not named for #{issue.number}",
                    step = "issue"
                )
            )

        if pull and pull.branch != self.branch:
            raise Stopped(
                Stop(
                    command = f"{self.rerun} from {pull.branch.replace('/', '-')}",
                    problem = f"{pull.url} closes #{issue.number} from "
                    f"{pull.branch}, while the checkout is on "
                    f"{self.branch or 'no branch'}",
                    step = "issue"
                )
            )

        folder = Path(self.shell.git("rev-parse", "--show-toplevel")).name

        if (
            self.branch not in [*linked, *([pull.branch] if pull else [])]
            or not self.branch.startswith(f"{issue.number}/")
            or folder != self.branch.replace("/", "-")
        ):
            raise Stopped(
                Stop(
                    command = f"{self.rerun} from its worktree",
                    problem = f"starts on {self.branch or 'no branch'} in {folder}, "
                    f"outside the worktree of a {issue.number}/<slug> branch gh "
                    f"issue develop links to #{issue.number} or its open pull "
                    "request comes from",
                    step = "issue"
                )
            )

        return issue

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
                command = f"{self.rerun} --yes",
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
        request closing `served`, then commits them on the worktree's own
        branch and pushes it, commenting on the open pull request closing
        `served`, as `Hub.pending` finds it, or opening one where none is.

        Returns:
            The report naming the files, the branch, and the pull request,
            or the files alone where the answer is no.

        Raises:
            Stopped: Where `git` or `gh` exits nonzero, naming the command
                     that runs the step again, `rerun` before the commit,
                     or the open pull request closing `served` comes from
                     another branch.
        """
        if not self.ask(
            "Commit the files that changed and carry them to a draft pull request?",
            default = True
        ):
            return progress.reported(changed=changed)

        retry = self.rerun
        try:
            pull = self.hub.pending(self.served)

            if pull and pull.branch != self.branch:
                raise Stopped(
                    Stop(
                        command = retry,
                        problem = f"{pull.url} closes #{self.served.number} from "
                        f"{pull.branch}, while the checkout is on {self.branch}",
                        step = "pull request"
                    )
                )

            self.shell.git("add", "--", *changed)
            body = self.described(changed, progress)
            self.shell.git("commit", "--quiet", "--message", self.message)

            self.progress.unlink(missing_ok=True)
            retry = join(["git", "push", "--set-upstream", "origin", self.branch])
            self.hub.pushed(self.branch)

            if pull:
                retry = join(["gh", "pr", "comment", str(pull.number)])
                self.hub.commented(body, pull)
            else:
                retry = join(["gh", "pr", "create", "--draft", "--head", self.branch])
                pull  = self.hub.opened(body, self.branch, self.served)
        except (CalledProcessError, Unseeded) as error:
            raise Stopped(
                Stop(command=retry, problem=str(error), step="pull request")
            ) from error

        return progress.reported(branch=self.branch, changed=changed, pull=pull)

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

        if plan.status in {
            int(ExitCode.CHECKPOINT),
            int(ExitCode.WAITING)
        } and self.ask("Roll the release with this plan?", default=False):
            if self.shell.run(join(self.roll)).status not in {
                int(ExitCode.CHECKPOINT),
                int(ExitCode.OK),
                int(ExitCode.WAITING)
            }:
                raise Stopped(Stop(command=join(self.roll), step="roll"))

    def packed(self, progress: Progress) -> Progress:
        """
        Packs the store's tars again and updates `snapshot.json`, passing
        `--hold` for each pack a failed fetch fills so its prior layer
        descriptors are carried forward into a valid spliced OCI index,
        then compares each part `parts.json` records with the files packed,
        failing closed on missing keys except for explicitly held packs.

        Returns:
            `progress` as it was.

        Raises:
            Stopped: Where the pack exits nonzero or a tar packed a part
                     other than the one `parts.json` records, naming the
                     pack step and, for a part, each such file and the
                     rebuild recording it again before the update runs
                     again.
        """
        command = (
            "mise run data:pack -- "
            + " ".join(f"--hold {pack}" for pack in progress.held)
            if progress.held
            else "mise run data:pack"
        )
        self.ran(command, step="pack")

        if (snapshot := SnapshotManifest.shipped()) and (
            differing := Origins.shipped().differing(
                snapshot.packed(Store().packs, [str(pack) for pack in progress.held]),
                held = progress.held
            )
        ):
            parts = dict.fromkeys(
                path for paths in differing.values() for path in paths
            )
            raise Stopped(
                Stop(
                    command = ", then ".join(
                        [
                            *(Rebuild(command).rebuild for command in differing),
                            self.rerun
                        ]
                    ),
                    problem = f"packed {', '.join(parts)} other than the parts "
                    "parts.json records",
                    step = "pack"
                )
            )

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
        Confirms the issue `served` reads, printing its headline, then each
        login of `logins`, printing the line naming the source that supplies
        it, then reads the progress an earlier run from the same commit
        left, or confirms that the checkout holds nothing uncommitted where
        there is none.

        Returns:
            The earlier run's progress, or a fresh one from the commit.

        Raises:
            Stopped: Where the issue cannot take the update, as `served`
                     sets out, a login every fetch needs is missing or
                     rejected, naming the task that saves it, or the
                     checkout holds an uncommitted change no earlier run
                     left.
        """
        self.screen.console.print(f"Updating the data for {self.served.headline}.")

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
                    command = self.rerun,
                    problem = f"the checkout holds {', '.join(changed)} uncommitted",
                    step    = "checkout"
                )
            )

        return Progress(commit=commit)

    def record_journal(self, progress: Progress):
        """
        Persists failed fetches, held packs, and skipped rebuilds atomically
        into `self.journal` via `Store.replacing` so carry-forward omissions
        survive retries and commits and surface in `mise release`.
        """
        Journal.read(self.journal).merged(
            commit   = progress.commit,
            failures = tuple(
                (stop.command, stop.problem) for stop in progress.failures
            ),
            held    = tuple(str(pack) for pack in progress.held),
            skipped = tuple(str(rebuild) for rebuild in progress.skipped)
        ).write(self.journal)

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
                self.record_journal(progress)
                return self.committed(changed, progress)

            self.record_journal(progress)
            self.progress.unlink(missing_ok=True)

            if not progress.failures:
                self.offered()
        except Stopped as stopped:
            if progress is not None:
                self.record_journal(progress)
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
