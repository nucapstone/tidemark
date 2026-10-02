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
beside the history of recent totals, extended with this workflow run's.
"""

from abc              import abstractmethod
from contextlib       import nullcontext
from coverage         import Coverage
from coverage.results import Numbers, display_covered
from cyclopts         import App, Parameter
from os               import environ
from pathlib          import Path
from pydantic         import BaseModel, NonNegativeInt, RootModel, model_validator
from pydantic_core    import from_json
from tomllib          import loads
from typing           import Annotated, ClassVar, Self
from urllib.parse     import urljoin

from tidemark.gauges.schemas import Fetched

app = App(name="repo:tally", version_flags=())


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


class Summary(BaseModel, extra="ignore", strict=True):
    """
    The totals one suite's coverage run wrote into the JSON summary its
    report carries, each read strictly as a whole number.
    """

    artifact : ClassVar[str]
    key      : ClassVar[str]

    @classmethod
    def read(cls, reused: Path | None = None) -> Self:
        """
        Reads the totals from the summary in the report a run of the same
        tree attached, wherever `reused` holds that report in a directory
        named for its artifact, and otherwise from the summary the suite's
        own last coverage run wrote.
        """
        report = cls.written()
        if reused and (attached := reused / cls.artifact / report.name).is_file():
            report = attached

        return cls.model_validate(from_json(report.read_bytes())[cls.key])

    @classmethod
    @abstractmethod
    def written(cls) -> Path:
        """
        Names the summary the suite's own last coverage run writes.
        """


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

        path = environ.get("GITHUB_OUTPUT")
        with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
            print(f"history={totals}", file=output)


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
            help = "The directory the site publishes from, into which the total "
            "and the extended history of recent totals are written."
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
        manifest = loads(Path("pyproject.toml").read_text(encoding="utf-8"))
        History.from_site(
            urljoin(manifest["project"]["urls"]["Homepage"], History.file)
        ).publish(publish_to, numbers)

    print(numbers.pc_covered_str)


if __name__ == "__main__":

    app()
