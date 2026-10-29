"""
Pins the pooled total the README badge reads, adding both suites' counts as
coverage.py adds its own, read from a report a run of the same tree attached
wherever one was reused and refused where that report holds a count coverage
never writes, and the history of recent totals the `🌊 Pages` workflow run
extends from what the deployed site already holds.
"""

from common.services  import Answered, Answering
from common.tasks     import ManifestWriter, TaskLoader
from coverage.results import Numbers
from json             import dumps, loads
from pathlib          import Path
from pydantic         import ValidationError
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from requests         import HTTPError
from types            import ModuleType

COMMIT = "f" * 40
TODAY  = {
    "python": {
        "missing_branches" : 4,
        "missing_lines"    : 3,
        "num_branches"     : 242,
        "num_statements"   : 1216
    },

    "site": {
        "branches"   : {"covered": 409, "total": 413},
        "statements" : {"covered": 1420, "total": 1420}
    }
}
HELD = [{"commit": f"{n:040x}", "total": 99.5} for n in range(20)]


def laid(root: Path, summaries: dict[str, dict]):
    """
    Writes each summary as JSON at the path under `root` it is keyed by.
    """
    for name, summary in summaries.items():
        (root / name).parent.mkdir(exist_ok=True, parents=True)
        (root / name).write_text(dumps(summary))


def pooled(python: dict, site: dict, total: ModuleType) -> Numbers:
    """
    Pools the totals coverage.py wrote in `python` with the totals Vitest
    wrote in `site`, reading each through the task's own records and adding
    them as the task adds them.
    """
    return (
        total.CoverageSummary.model_validate(python).numbers
        + total.VitestSummary.model_validate(site).numbers
    )


def python(
    missed     : int,
    statements : int,
    *,
    branches   : int = 0,
    untaken    : int = 0
) -> dict:
    """
    Builds the totals coverage.py writes for a suite.

    Returns:
        Those totals for a suite that missed `missed` of its `statements`
        statements and left `untaken` of its `branches` branches untaken.
    """
    return {
        "missing_branches" : untaken,
        "missing_lines"    : missed,
        "num_branches"     : branches,
        "num_statements"   : statements
    }


def site(covered: int, statements: int, *, branches: int = 0, taken: int = 0) -> dict:
    """
    Builds the totals Vitest writes for a suite.

    Returns:
        Those totals for a suite that covered `covered` of its `statements`
        statements and took `taken` of its `branches` branches.
    """
    return {
        "branches"   : {"covered": taken, "total": branches},
        "statements" : {"covered": covered, "total": statements}
    }


@fixture
def commit(monkeypatch: MonkeyPatch):
    """
    Sets `COMMIT` as a workflow sets it, naming the commit a workflow run
    publishes its total for.
    """
    monkeypatch.setenv("COMMIT", COMMIT)


@fixture
def measured(manifest: ManifestWriter, tmp_path: Path) -> Path:
    """
    Enters a directory holding the summary each suite's coverage run leaves,
    the Python suite missing ten of its ninety statements and the site's
    covering all ten of its own, beside a manifest naming the site's address
    and where coverage.py writes its summary.
    """
    laid(
        root      = tmp_path,
        summaries = {
            "summaries/python.json": {"totals": python(10, 90)},
            ".cache/coverage/site/coverage-summary.json": {"total": site(10, 10)}
        }
    )
    manifest(
        '[project.urls]\nHomepage = "https://example.test/"\n\n'
        '[tool.coverage.json]\noutput = "summaries/python.json"\n'
    )

    return tmp_path


@fixture(scope="module")
def total(load_task: TaskLoader) -> ModuleType:
    """
    Loads the total task script.
    """
    return load_task(".mise/tasks/repo/tally.py")


@mark.parametrize(
    "counts, expected",
    [
        param(TODAY, "99", id="today"),
        param({"python": python(0, 100), "site": site(100, 100)}, "100", id="complete"),
        param({"python": python(1, 1000), "site": site(1000, 1000)}, "99", id="nearly"),
        param({"python": python(7, 200), "site": site(0, 0)}, "96", id="site-empty"),
        param({"python": python(5, 50), "site": site(50, 50)}, "95", id="pooled-evenly")
    ]
)
def test_the_pooled_total_rounds_as_coverage_rounds_its_own(
    counts   : dict[str, dict],
    expected : str,
    total    : ModuleType
):
    """
    Asserts the pooled total adds the site's statements and branches to
    the Python suite's before dividing, and shows `100` only where every
    statement and branch in both suites ran.
    """
    assert pooled(total=total, **counts).pc_covered_str == expected


@mark.parametrize(
    "counts",
    [
        param(
            {
                "python": python(
                    branches   = 10_000,
                    missed     = 500,
                    statements = 10_000,
                    untaken    = 500
                ),

                "site": site(
                    branches   = 10_000,
                    covered    = 9_500,
                    statements = 10_000,
                    taken      = 9_500
                )
            },
            id = "both-at-the-gate"
        ),
        param(
            {
                "python": python(
                    branches   = 100_000,
                    missed     = 5_000,
                    statements = 100_000,
                    untaken    = 5_000
                ),

                "site": site(
                    branches   = 10_000,
                    covered    = 9_500,
                    statements = 10_000,
                    taken      = 9_500
                )
            },
            id = "both-at-the-gate-ten-times-apart-in-size"
        ),
        param(
            {
                "python" : python(
                    branches   = 2_000,
                    missed     = 100,
                    statements = 10_000,
                    untaken    = 500
                ),
                "site"   : site(19, 20)
            },
            id = "branches-short-of-the-gate-inside-a-suite-at-it"
        ),
        param(
            {
                "python" : python(
                    branches   = 10_000,
                    missed     = 500,
                    statements = 10_000,
                    untaken    = 500
                ),
                "site"   : site(9_500, 10_000)
            },
            id = "at-the-gate-beside-a-suite-taking-no-branch"
        ),
        param(
            {
                "python": python(
                    branches   = 10_000,
                    missed     = 500,
                    statements = 10_000,
                    untaken    = 500
                ),

                "site": site(
                    branches   = 10_000,
                    covered    = 10_000,
                    statements = 10_000,
                    taken      = 10_000
                )
            },
            id = "at-the-gate-beside-a-complete-suite"
        )
    ]
)
def test_two_suites_at_the_gate_never_pool_below_it(
    counts : dict[str, dict],
    total  : ModuleType
):
    """
    Asserts a pooled total never falls below 95% while each suite holds
    at or above 95% on its own. The pooled total weighs each suite by its
    size, so it falls lowest where both suites sit exactly at the gate,
    which the cases pose at equal sizes, at sizes ten times apart, beside
    a suite taking no branch, and in a suite whose statements make up for
    branches short of the gate. One more case pairs a suite at the gate with
    a complete one.
    """
    assert pooled(total=total, **counts).pc_covered >= 95


@mark.parametrize(
    "answer, error",
    [
        param(Answered(status_code=503), HTTPError, id="site-unavailable"),
        param(
            Answered(body=[{"commit": COMMIT}]),
            ValidationError,
            id = "history-malformed"
        )
    ]
)
def test_a_failed_read_of_the_history_writes_nothing(
    answer    : Answered,
    answering : Answering,
    error     : type[Exception],
    tmp_path  : Path,
    total     : ModuleType
):
    """
    Asserts any failure to read the history other than its absence, a
    history the site serves in a shape the task cannot read included, stops
    the task before either file is written, so a history the site holds is
    never replaced by one that lost it.
    """
    answering(total.History, answer)

    with raises(error):
        total.History.from_site("https://tidemark.fyi/coverage-history.json").publish(
            tmp_path,
            pooled(total=total, **TODAY)
        )

    assert list(tmp_path.iterdir()) == []


@mark.usefixtures("commit")
def test_publishing_reads_the_history_from_the_address_the_manifest_declares(
    answering : Answering,
    measured  : Path,
    total     : ModuleType
):
    """
    Asserts that the task, told to publish, reads the history once from the
    homepage the manifest declares and writes the whole number beside it
    into the directory named.
    """
    answering(total.History, Answered(status_code=404))

    total.main(publish_to=measured)

    assert answering.calls(
        total.History
    )[0]["url"] == "https://example.test/coverage-history.json"
    assert len(answering.calls(total.History)) == 1
    assert (measured / "coverage.json").read_text(encoding="utf-8") == "90\n"


@mark.usefixtures("measured")
def test_the_task_prints_the_total_of_each_suite_s_last_run(
    capsys : CaptureFixture[str],
    total  : ModuleType
):
    """
    Asserts the task reads the summary each suite's last coverage run left,
    the Python suite's where coverage.py's configuration names, and prints
    their pooled total.
    """
    total.main()

    assert capsys.readouterr().out == "90\n"


@mark.parametrize(
    "answer, kept",
    [
        param(Answered(status_code=404), [], id="no-history-yet"),
        param(Answered(body=HELD), HELD[:19], id="twenty-held"),
        param(
            Answered(body=[{"commit": COMMIT, "total": 99.5}, *HELD[:19]]),
            HELD[:19],
            id = "same-commit-again"
        )
    ]
)
@mark.usefixtures("commit")
def test_publishing_puts_the_run_ahead_of_the_history_the_site_holds(
    answer      : Answered,
    answering   : Answering,
    kept        : list[dict],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    total       : ModuleType
):
    """
    Asserts the published total is the whole number the badge reads, and
    that the history leads with this workflow run's commit and total ahead
    of the most recent the deployed site holds, twenty in all, a site
    answering `404` before the first workflow run publishes one leaving this
    workflow run's total alone and a second workflow run on the same commit
    replacing that commit's earlier total.
    """
    answering(total.History, answer)
    output = tmp_path / "output"
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))

    total.History.from_site("https://tidemark.fyi/coverage-history.json").publish(
        tmp_path,
        pooled(total=total, **TODAY)
    )
    written = (tmp_path / "coverage-history.json").read_text(encoding="utf-8")

    assert answering.calls(
        total.History
    )[0]["url"] == "https://tidemark.fyi/coverage-history.json"
    assert answering.calls(total.History)[0]["timeout"] == 30
    assert (tmp_path / "coverage.json").read_text(encoding="utf-8") == "99\n"
    assert loads(written) == [{"commit": COMMIT, "total": 99.67}, *kept]
    assert output.read_text(encoding="utf-8") == f"history={written}"


@mark.parametrize(
    "reused, expected",
    [
        param({}, "90", id="neither-reused"),
        param(
            {"python-coverage/python.json": {"totals": python(0, 90)}},
            "100",
            id = "python-reused"
        ),
        param(
            {"site-coverage/coverage-summary.json": {"total": site(5, 10)}},
            "85",
            id = "site-reused"
        ),
        param(
            {
                "python-coverage/python.json"         : {"totals": python(0, 90)},
                "site-coverage/coverage-summary.json" : {"total": site(5, 10)}
            },
            "95",
            id = "both-reused"
        )
    ]
)
def test_a_report_a_run_of_the_same_tree_attached_is_read_in_place_of_its_suite(
    capsys   : CaptureFixture[str],
    expected : str,
    measured : Path,
    reused   : dict[str, dict],
    total    : ModuleType
):
    """
    Asserts the task reads each suite's totals from the report a run of the
    same tree attached, wherever the reused directory holds one under the
    artifact's name, and from the suite's own last coverage run otherwise.
    """
    laid(measured / "reused", reused)

    total.main(reused=measured / "reused")

    assert capsys.readouterr().out == f"{expected}\n"


@mark.parametrize(
    "name, summary",
    [
        param(
            "python-coverage/python.json",
            {"totals": python(10, 90) | {"num_statements": "90"}},
            id = "count-as-text"
        ),
        param(
            "python-coverage/python.json",
            {"totals": python(10, 90) | {"missing_lines": 1.5}},
            id = "count-as-fraction"
        ),
        param(
            "python-coverage/python.json",
            {"totals": python(-1, 90)},
            id = "count-below-zero"
        ),
        param(
            "python-coverage/python.json",
            {
                "totals": python(
                    branches   = 4,
                    missed     = 10,
                    statements = 90,
                    untaken    = -1
                )
            },
            id = "branches-missed-below-zero"
        ),
        param(
            "site-coverage/coverage-summary.json",
            {"total": site(-1, 10)},
            id = "site-count-below-zero"
        ),
        param(
            "python-coverage/python.json",
            {"totals": python(91, 90)},
            id = "more-missed-than-counted"
        ),
        param(
            "python-coverage/python.json",
            {
                "totals": python(
                    branches   = 4,
                    missed     = 10,
                    statements = 90,
                    untaken    = 5
                )
            },
            id = "more-branches-missed-than-counted"
        ),
        param(
            "site-coverage/coverage-summary.json",
            {"total": site(10, 10) | {"statements": {"covered": "10", "total": 10}}},
            id = "site-count-as-text"
        ),
        param(
            "site-coverage/coverage-summary.json",
            {"total": site(11, 10)},
            id = "more-covered-than-counted"
        )
    ]
)
def test_a_reused_summary_holding_what_coverage_never_writes_stops_the_task(
    measured : Path,
    name     : str,
    summary  : dict,
    total    : ModuleType
):
    """
    Asserts the task refuses a reused summary as untrusted data wherever
    a count arrives as anything but a whole number no smaller than zero,
    or the suite misses or covers more than it counts, before any total is
    pooled from it.
    """
    laid(measured / "reused", {name: summary})

    with raises(ValidationError):
        total.main(reused=measured / "reused")
