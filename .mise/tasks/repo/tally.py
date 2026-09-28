#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "tally"
# MISE description = "Print the pooled coverage total the README badge reads"
"""
Pools the coverage of the Python suite and the site's suite into the one
total the README badge reads, as the `repo:tally` task, from the JSON
summary each suite's last coverage run left. The task adds both suites as
coverage.py's own `Numbers`, whose total the coverage.py FAQ defines as the
statements and branches executed divided by every statement and branch the
suite could have executed, so the pooled total rounds exactly as coverage.py
rounds its own. Each suite fails below 95% on its own, so the pooled total
never falls below 95% either. With `--publish-to`, `History.publish` writes
the total into that directory beside the history of recent totals, extended
with this workflow run's.
"""

from contextlib       import nullcontext
from coverage         import Coverage
from coverage.results import Numbers, display_covered
from cyclopts         import App
from json             import loads as from_json
from os               import environ
from pathlib          import Path
from pydantic         import BaseModel, RootModel
from tomllib          import loads as from_toml
from typing           import ClassVar, Self
from urllib.parse     import urljoin

from tidemark.gauges.schemas import Fetched

app = App(name="repo:tally", version_flags=())


class Counted(BaseModel, extra="ignore"):
    """
    How many of one kind of thing Vitest counted in the site's code, and how
    many of them a test reached.
    """

    covered : int
    total   : int

    @property
    def missed(self) -> int:
        """
        Counts how many of them no test reached.
        """
        return self.total - self.covered


class CoverageSummary(BaseModel, extra="ignore"):
    """
    The totals coverage.py writes for the Python suite, as the JSON report
    `py:cover` leaves carries them.
    """

    missing_branches : int
    missing_lines    : int
    num_branches     : int
    num_statements   : int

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

    @classmethod
    def read(cls) -> Self:
        """
        Reads the totals the last coverage run wrote from the JSON report at
        the path coverage.py's own configuration names.
        """
        report = Path(Coverage().get_option("json:output"))
        return cls.model_validate(from_json(report.read_bytes())["totals"])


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


class VitestSummary(BaseModel, extra="ignore"):
    """
    The totals Vitest writes for the site's suite, as the `json-summary`
    report `site:cover` leaves carries them.
    """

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
    def read(cls) -> Self:
        """
        Reads the totals the last coverage run wrote from the summary under
        `.cache/coverage/site/`.
        """
        summary = Path(".cache/coverage/site/coverage-summary.json")
        return cls.model_validate(from_json(summary.read_bytes())["total"])


@app.default
def main(*, publish_to: Path | None = None):
    """
    Prints the pooled total as the whole number the README badge reads.

    Args:
        publish_to: The directory the site publishes from, into which the
                    total and the extended history of recent totals are
                    written.
    """
    numbers = CoverageSummary.read().numbers + VitestSummary.read().numbers
    if publish_to:
        manifest = from_toml(Path("pyproject.toml").read_text(encoding="utf-8"))
        History.from_site(
            urljoin(manifest["project"]["urls"]["Homepage"], History.file)
        ).publish(publish_to, numbers)

    print(numbers.pc_covered_str)


if __name__ == "__main__":

    app()
