#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "tally"
# MISE description = "Print the pooled coverage total the README badge reads"
"""
Pools the coverage of the Python suite and the site's suite into the one
total the README badge reads, as the `repo:tally` task, from the JSON
summary in each suite's report, read from the report a run of the same
tree attached, wherever `--reused` holds one, and from the suite's own
last coverage run otherwise. The task adds both suites as coverage.py's
own `Numbers`, whose total the coverage.py FAQ defines as the statements
and branches executed divided by every statement and branch the suite could
have executed, so the pooled total rounds exactly as coverage.py rounds
its own and never falls below the 95% each suite holds on its own. With
`--publish-to`, `History.publish` writes the total into that directory
beside the history of recent totals, extended with this workflow run's, and
`Results.publish` writes the Python suite's results beside them, read from
the JUnit XML report `py:cover` leaves beside its JSON summary.
"""

from abc              import abstractmethod
from collections      import Counter
from collections.abc  import Sequence
from coverage         import Coverage
from coverage.results import Numbers, display_covered
from cyclopts         import App, Parameter
from math             import fsum
from more_itertools   import map_reduce
from operator         import attrgetter
from os               import environ
from pathlib          import Path, PurePosixPath
from pydantic         import BaseModel, Field, NonNegativeFloat, NonNegativeInt, RootModel, computed_field
from pydantic         import model_validator
from pydantic_core    import from_json
from task_io          import EnvironmentFile
from typing           import Annotated, ClassVar, Literal, Self
from urllib.parse     import urljoin
from xml.etree.ElementTree import Element, parse

from tidemark.sources.services.schemas import Fetched
from tidemark.tooling.repo.tree        import Tree

app = App(name="repo:tally", version_flags=())


class Case(BaseModel, extra="ignore", frozen=True):
    """
    One `testcase` element of the JUnit XML report `py:cover` writes, read
    from its attributes and the outcome its children record.
    """

    classname : str
    file      : Annotated[str, Field(pattern=r"^tests(/[a-z_][a-z0-9_]*)+\.py$")]
    name      : str
    outcome   : Literal["failed", "passed", "skipped"]
    time      : Annotated[float, Field(allow_inf_nan=False, ge=0)]

    @property
    def folder(self) -> str:
        """
        Names the folder holding the module the test sits in.
        """
        return PurePosixPath(self.file).parent.as_posix()

    @classmethod
    def read(cls, element: Element) -> Self:
        """
        Reads one `testcase` element, the test failing where a `failure`
        or an `error` child records a phase of it failing, skipped where a
        `skipped` child records a skip or an expected failure, and passed
        otherwise.
        """
        children = {child.tag for child in element}
        if children & {"error", "failure"}:
            outcome = "failed"
        elif "skipped" in children:
            outcome = "skipped"
        else:
            outcome = "passed"

        return cls.model_validate({**element.attrib, "outcome": outcome})


class Counted(BaseModel, extra="ignore", strict=True):
    """
    How many of one kind of thing Vitest counted in the site's code, and how
    many of them a test reached.
    """

    covered : NonNegativeInt
    total   : NonNegativeInt

    @property
    def missed(self) -> int:
        """
        Counts how many of them no test reached.
        """
        return self.total - self.covered

    @model_validator(mode="after")
    def no_more_covered_than_counted(self) -> Self:
        """
        Raises where a test reached more of them than Vitest counted.
        """
        if self.covered > self.total:
            raise ValueError("a summary covers no more than it counts")

        return self


class Total(BaseModel, extra="forbid", frozen=True):
    """
    One workflow run's pooled total beside the commit it measured.
    """

    commit : str
    total  : float

    @classmethod
    def measured(cls, numbers: Numbers) -> Self:
        """
        Records `numbers` for the commit `COMMIT` names, rounded to the
        precision `[tool.coverage.report]` sets, as coverage.py rounds its
        own total.
        """
        return cls(
            commit = environ["COMMIT"],
            total  = float(
                display_covered(
                    numbers.pc_covered,
                    Coverage().get_option("report:precision")
                )
            )
        )


class Written(BaseModel):
    """
    A report one suite's run writes, which a run of the same tree attaches
    as the artifact `artifact` names.
    """

    artifact: ClassVar[str]

    @classmethod
    def located(cls, reused: Path | None = None) -> Path:
        """
        Names the report a run of the same tree attached, wherever `reused`
        holds that report in a directory named for its artifact, and
        otherwise the report the suite's own last run wrote.
        """
        report = cls.written()
        if reused and (attached := reused / cls.artifact / report.name).is_file():
            return attached

        return report

    @classmethod
    @abstractmethod
    def written(cls) -> Path:
        """
        Names the report the suite's own last run writes.
        """


class Folder(BaseModel, extra="forbid", frozen=True):
    """
    How the tests of one module folder ended, how long they ran in all, and
    how many tests each of its modules holds, in the order of their paths.
    """

    failed  : NonNegativeInt
    folder  : str
    modules : list[NonNegativeInt]
    passed  : NonNegativeInt
    seconds : NonNegativeFloat
    skipped : NonNegativeInt

    @classmethod
    def tallied(cls, cases: Sequence[Case]) -> Self:
        """
        Counts each outcome among `cases`, the elements of one folder's
        tests, and the tests of each module, beside the seconds they ran,
        rounded to the milliseconds the report records. Elements sharing
        a `file`, a `classname`, and a `name` are one test, which pytest
        writes twice, each failed, where its call fails and its teardown
        errors, so each test counts once.
        """
        tests = {(case.file, case.classname, case.name): case.outcome for case in cases}
        counted = Counter(tests.values())
        modules = Counter(file for file, _, _ in tests)
        return cls(
            failed  = counted["failed"],
            folder  = cases[0].folder,
            modules = [modules[file] for file in sorted(modules)],
            passed  = counted["passed"],
            seconds = round(fsum(case.time for case in cases), 3),
            skipped = counted["skipped"]
        )


class Summary(Written, extra="ignore", strict=True):
    """
    The totals one suite's coverage run wrote into the JSON summary its
    report carries, each read strictly as a whole number.
    """

    key: ClassVar[str]

    @classmethod
    def read(cls, reused: Path | None = None) -> Self:
        """
        Reads the totals from the summary `located` names.
        """
        return cls.model_validate(from_json(cls.located(reused).read_bytes())[cls.key])


class CoverageSummary(Summary):
    """
    The totals coverage.py writes for the Python suite, as the JSON report
    `py:cover` leaves carries them.
    """

    artifact : ClassVar[str] = "python-coverage"
    key      : ClassVar[str] = "totals"

    missing_branches : NonNegativeInt
    missing_lines    : NonNegativeInt
    num_branches     : NonNegativeInt
    num_statements   : NonNegativeInt

    @property
    def numbers(self) -> Numbers:
        """
        Converts these totals to coverage.py's own `Numbers`.
        """
        return Numbers(
            n_branches         = self.num_branches,
            n_missing          = self.missing_lines,
            n_missing_branches = self.missing_branches,
            n_statements       = self.num_statements
        )

    @model_validator(mode="after")
    def no_more_missed_than_counted(self) -> Self:
        """
        Raises where the suite missed more statements or branches than
        coverage.py counted.
        """
        if (
            self.missing_lines       > self.num_statements
            or self.missing_branches > self.num_branches
        ):
            raise ValueError("a summary misses no more than it counts")

        return self

    @classmethod
    def written(cls) -> Path:
        """
        Names the JSON report at the path coverage.py's own configuration
        names.
        """
        return Path(Coverage().get_option("json:output"))


class History(RootModel[list[Total]]):
    """
    The pooled totals the deployed site holds, newest first, read through
    the session every service record reads through.
    """

    connection          = staticmethod(Fetched.connection)
    file: ClassVar[str] = "coverage-history.json"

    @classmethod
    def from_site(cls, address: str) -> Self:
        """
        Fetches the history the site holds at `address`, taking the site's
        answer that it holds no history yet as an empty one.

        Any other failure to read it raises, which stops the task before
        `publish` runs, so neither file is written.
        """
        response = cls.connection().get(address, timeout=30)
        if response.status_code == 404:
            return cls([])

        response.raise_for_status()
        return cls.model_validate(response.json())

    def led_by(self, latest: Total) -> Self:
        """
        Builds a copy of this history led by `latest`, keeping twenty
        totals in all and replacing any earlier total for the same commit,
        as a second workflow run on a commit that already deployed would
        otherwise repeat it.
        """
        kept = [entry for entry in self.root if entry.commit != latest.commit]
        return type(self)([latest, *kept][:20])

    def publish(self, directory: Path, numbers: Numbers):
        """
        Writes `numbers` as a whole number into `coverage.json` in
        `directory`, and writes this history, led by this workflow run's
        total, into `coverage-history.json` beside it. It also emits that
        extended history as `history=` to `$GITHUB_OUTPUT` when the variable
        is set, and to stdout otherwise.
        """
        totals = self.led_by(Total.measured(numbers)).model_dump_json()
        (directory / "coverage.json").write_text(
            f"{numbers.pc_covered_str}\n",
            encoding = "utf-8"
        )
        (directory / self.file).write_text(f"{totals}\n", encoding="utf-8")

        EnvironmentFile.OUTPUT.write([("history", totals)])


class Results(Written, extra="forbid", frozen=True):
    """
    How the tests of each module folder ended in the Python suite's last
    run, ordered by the folder's path, beside the tests it passed in all.
    """

    artifact : ClassVar[str] = CoverageSummary.artifact
    file     : ClassVar[str] = "suite.json"

    folders: list[Folder]

    @computed_field
    @property
    def passed(self) -> int:
        """
        Counts the tests the run passed in every folder.
        """
        return sum(folder.passed for folder in self.folders)

    def publish(self, directory: Path):
        """
        Writes these results into `suite.json` in `directory`.
        """
        directory.joinpath(self.file).write_text(
            f"{self.model_dump_json()}\n",
            encoding = "utf-8"
        )

    @classmethod
    def read(cls, reused: Path | None = None) -> Self:
        """
        Reduces the JUnit XML report `located` names to one entry per
        module folder, in the order of the folders' paths whatever order the
        workers finished the modules in.
        """
        cases = map_reduce(
            map(Case.read, parse(cls.located(reused)).iter("testcase")),
            keyfunc = attrgetter("folder")
        )
        return cls(folders=[Folder.tallied(cases[folder]) for folder in sorted(cases)])

    @classmethod
    def written(cls) -> Path:
        """
        Names the JUnit XML report beside the JSON report coverage.py
        writes.
        """
        return CoverageSummary.written().with_name("results.xml")


class VitestSummary(Summary):
    """
    The totals Vitest writes for the site's suite, as the `json-summary`
    report `site:cover` leaves carries them.
    """

    artifact : ClassVar[str] = "site-coverage"
    key      : ClassVar[str] = "total"

    branches   : Counted
    statements : Counted

    @property
    def numbers(self) -> Numbers:
        """
        Converts these totals to coverage.py's own `Numbers`, counting as
        missed whatever the suite did not reach, since Vitest reports what
        it covered rather than what it missed.
        """
        return Numbers(
            n_branches         = self.branches.total,
            n_missing          = self.statements.missed,
            n_missing_branches = self.branches.missed,
            n_statements       = self.statements.total
        )

    @classmethod
    def written(cls) -> Path:
        """
        Names the summary under `.cache/coverage/site/`.
        """
        return Path(".cache/coverage/site/coverage-summary.json")


@app.default
def main(
    *,
    publish_to : Annotated[
        Path | None,
        Parameter(
            help = "The directory the site publishes from, into which the total, "
            "the extended history of recent totals, and the Python suite's results "
            "are written."
        )
    ] = None,
    reused     : Annotated[
        Path | None,
        Parameter(
            help = "The directory holding each coverage report a run of the same "
            "tree attached, in a directory named for its artifact, read in place "
            "of that suite's own last coverage run."
        )
    ] = None
):
    """
    Prints the pooled total as the whole number the README badge reads.
    """
    numbers = CoverageSummary.read(reused).numbers + VitestSummary.read(reused).numbers
    if publish_to:
        Results.read(reused).publish(publish_to)
        History.from_site(urljoin(Tree().homepage, History.file)).publish(
            publish_to,
            numbers
        )

    print(numbers.pc_covered_str)


if __name__ == "__main__":

    app()
