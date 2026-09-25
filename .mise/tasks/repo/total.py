#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "total"
# MISE description = "Print the pooled coverage total the README badge reads"
"""
Pools the coverage of the Python suite and the site's suite into the one
total the README badge reads, as the `repo:total` task, from the JSON
summary each suite's last coverage run left.

coverage.py's FAQ defines its total as the statements and branches the suite
executed over every statement and branch it could have, and the task extends
that total to the statements and branches Vitest counts by adding both
suites as coverage.py's own `Numbers`, so the pooled total rounds exactly
as coverage.py rounds its own. Each suite fails below 95% on its own, so the
pooled total never can.

With `--publish-to`, the task also writes the whole number into
`coverage.json` in the directory it names, reads the history of recent
totals back from the deployed site, puts this run's total for the
commit `COMMIT` names ahead of them, and writes the most recent into
`coverage-history.json` beside it, emitting that history to `$GITHUB_OUTPUT`
for the gate's summary.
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
from typing           import Self
from urllib.parse     import urljoin

from tidemark.gauges.schemas import Fetched

app = App(name="repo:total", version_flags=())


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
    `py:coverage` leaves carries them.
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
        Reads the totals the last run wrote from the JSON report at the path
        coverage.py's own configuration names.
        """
        report = Path(Coverage().get_option("json:output"))
        return cls.model_validate(from_json(report.read_bytes())["totals"])


class Total(BaseModel, extra="forbid", frozen=True):
    """
    One run's pooled total beside the commit it measured.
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

    connection = staticmethod(Fetched.connection)

    @classmethod
    def from_site(cls, address: str) -> Self:
        """
        Fetches the history the site holds at `address`, taking the site's
        answer that it holds no history yet as an empty one.

        Any other failure to read it raises, which stops `publish` before
        either file is written.
        """
        response = cls.connection().get(address, timeout=30)
        if response.status_code == 404:
            return cls([])

        response.raise_for_status()
        return cls.model_validate(response.json())

    def led_by(self, latest: Total) -> Self:
        """
        Builds a copy of this history led by `latest`, keeping twenty totals
        in all and replacing any earlier total for the same commit, as a
        second run on a commit that already deployed would otherwise repeat
        it.
        """
        kept = [run for run in self.root if run.commit != latest.commit]
        return type(self)([latest, *kept][:20])


class VitestSummary(BaseModel, extra="ignore"):
    """
    The totals Vitest writes for the site's suite, as the `json-summary`
    report `site:coverage` leaves carries them.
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
        Reads the totals the last run wrote from the summary under
        `.cache/coverage/site/`.
        """
        summary = Path(".cache/coverage/site/coverage-summary.json")
        return cls.model_validate(from_json(summary.read_bytes())["total"])


def publish(address: str, directory: Path, total: Numbers):
    """
    Writes `total` as a whole number into `coverage.json` in `directory`,
    and ahead of the most recent totals the site at `address` holds into
    `coverage-history.json` beside it, emitting that history as `history=`
    to `$GITHUB_OUTPUT` when it is set and to stdout otherwise.
    """
    history = "coverage-history.json"
    totals  = (
        History.from_site(urljoin(address, history))
               .led_by(Total.measured(total))
               .model_dump_json()
    )
    for name, text in {"coverage.json": total.pc_covered_str, history: totals}.items():
        (directory / name).write_text(f"{text}\n", encoding="utf-8")

    path = environ.get("GITHUB_OUTPUT")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
        print(f"history={totals}", file=output)


@app.default
def main(*, publish_to: Path | None = None):
    """
    Prints the pooled total as the whole number the README badge reads.

    Args:
        publish_to: The directory the site publishes from, into which the
                    total and the extended history of recent totals are
                    written.
    """
    total = CoverageSummary.read().numbers + VitestSummary.read().numbers
    if publish_to:
        manifest = from_toml(Path("pyproject.toml").read_text(encoding="utf-8"))
        publish(manifest["project"]["urls"]["Homepage"], publish_to, total)

    print(total.pc_covered_str)


if __name__ == "__main__":

    app()
