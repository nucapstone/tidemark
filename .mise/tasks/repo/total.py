#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "total"
# MISE description = "Print the pooled coverage total the README badge reads"
"""
Pools the coverage of the Python suite and the site's suite into the one
total the README badge reads, as the `repo:total` task, from the JSON
summary each suite's last coverage run left under `.cache/coverage/`.

coverage.py's FAQ defines its total as the statements and branches the suite
executed over every statement and branch it could have, and the task extends
that total to the statements and branches Vitest counts by adding both
suites as coverage.py's own `Numbers`, so the pooled total rounds exactly
as coverage.py rounds its own. Each suite fails below 95% on its own, so the
pooled total never can.

With `--publish-to`, the task also writes the whole number into
`coverage.json` in the directory it names, reads the history of recent
totals back from the deployed site, adds this run's total for the
commit `COMMIT` names ahead of them, and writes the most recent into
`coverage-history.json` beside it, emitting that history to `$GITHUB_OUTPUT`
for the gate's summary.
"""

from contextlib       import nullcontext
from coverage         import Coverage
from coverage.results import Numbers, display_covered
from cyclopts         import App
from json             import dumps as to_json, loads as from_json
from os               import environ
from pathlib          import Path
from requests         import get
from tomllib          import loads as from_toml
from urllib.parse     import urljoin

app = App(name="repo:total", version_flags=())


def pooled(python: dict, site: dict) -> Numbers:
    """
    Returns the totals coverage.py wrote for the Python suite in `python`
    and the totals Vitest wrote for the site's suite in `site`, added into
    one `Numbers`.

    coverage.py reports the statements and branches its suite missed,
    whereas Vitest reports how many of each its suite covered, so the site's
    missed counts are the difference.
    """
    statements, branches = site["statements"], site["branches"]
    return Numbers(
        n_branches         = python["num_branches"],
        n_missing          = python["missing_lines"],
        n_missing_branches = python["missing_branches"],
        n_statements       = python["num_statements"]
    ) + Numbers(
        n_branches         = branches["total"],
        n_missing          = statements["total"] - statements["covered"],
        n_missing_branches = branches["total"] - branches["covered"],
        n_statements       = statements["total"]
    )


def publish(address: str, directory: Path, total: Numbers):
    """
    Writes `total` as a whole number into `coverage.json` in `directory`,
    and ahead of the most recent totals the site at `address` holds, twenty
    in all, into `coverage-history.json` beside it, emitting that history as
    `history=` to `$GITHUB_OUTPUT` when it is set and to stdout otherwise.
    """
    history = "coverage-history.json"
    latest  = {
        "commit" : environ["COMMIT"],
        "total"  : float(display_covered(total.pc_covered, 2))
    }
    totals = to_json([latest, *published(urljoin(address, history))][:20])
    for name, text in {"coverage.json": total.pc_covered_str, history: totals}.items():
        (directory / name).write_text(f"{text}\n", encoding="utf-8")

    path = environ.get("GITHUB_OUTPUT")
    with open(path, "a", encoding="utf-8") if path else nullcontext() as output:
        print(f"history={totals}", file=output)


def published(address: str) -> list[dict]:
    """
    Returns the history of recent totals the deployed site holds at
    `address`, newest first, or none where the site answers that it holds no
    history yet.

    Any other failure to read it raises, which stops `publish` before either
    file is written.
    """
    response = get(address, timeout=30)
    if response.status_code == 404:
        return []

    response.raise_for_status()
    return response.json()


@app.default
def main(*, publish_to: Path | None = None):
    """
    Prints the pooled total as the whole number the README badge reads.

    Args:
        publish_to: The directory the site publishes from, into which the
                    total and the extended history of recent totals are
                    written.
    """
    total = pooled(
        python = from_json(
            Path(Coverage().get_option("json:output")).read_bytes()
        )["totals"],
        site = from_json(
            Path(".cache/coverage/site/coverage-summary.json").read_bytes()
        )["total"]
    )
    if publish_to:
        manifest = from_toml(Path("pyproject.toml").read_text(encoding="utf-8"))
        publish(manifest["project"]["urls"]["Homepage"], publish_to, total)

    print(total.pc_covered_str)


if __name__ == "__main__":

    app()
