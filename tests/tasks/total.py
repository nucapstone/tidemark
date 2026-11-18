"""
Pins the pooled total the README badge reads, adding both suites' counts as
coverage.py adds its own, read from a report a run of the same tree attached
wherever one was reused and refused where that report holds a count coverage
never writes, the history of recent totals the `🌊 Pages` workflow run
extends from what the deployed site already holds, and the results of the
Python suite reduced to one entry per module folder.
"""

from collections.abc  import Iterable
from common.services  import Answered, Answering
from common.tasks     import ManifestWriter, TaskLoader
from coverage.results import Numbers
from json             import dumps, loads
from pathlib          import Path
from pydantic         import ValidationError
from pytest           import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from requests         import HTTPError
from shlex            import split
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
RUN  = [
    ("tests/tooling/cli/app.py", "0.250", None),
    ("tests/analysis/geodesy/datums.py", "1.500", None),
    ("tests/tooling/cli/run.py", "0.500", "failure"),
    ("tests/analysis/geodesy/datums.py", "0.125", "skipped"),
    ("tests/tooling/cli/app.py", "0.000", "error"),
    ("tests/analysis/geodesy/sphere.py", "2.000", None)
]
TALLIED = {
    "passed"  : 3,
    "folders" : [
        {
            "failed"  : 0,
            "folder"  : "tests/analysis/geodesy",
            "passed"  : 2,
            "seconds" : 3.625,
            "skipped" : 1,
            "modules" : [2, 1]
        },
        {
            "failed"  : 2,
            "folder"  : "tests/tooling/cli",
            "passed"  : 1,
            "seconds" : 0.75,
            "skipped" : 0,
            "modules" : [2, 1]
        }
    ]
}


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


def reported(cases: Iterable[tuple[str, str, str | None]]) -> str:
    """
    Builds the JUnit XML report pytest writes under `junit_family = xunit1`
    for `cases`, each the module a test sits in, the seconds it ran, and the
    element recording how it ended, or `None` for a pass.
    """
    testcases = "".join(
        f'<testcase classname="c" name="n{index}" file="{file}" line="1" time="{time}">'
        f'{f"<{child} />" if child else ""}</testcase>'
        for index, (file, time, child) in enumerate(cases)
    )
    return (
        '<?xml version="1.0" encoding="utf-8"?><testsuites name="pytest tests">'
        f'<testsuite name="pytest">{testcases}</testsuite></testsuites>'
    )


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
    covering all ten of its own, beside the results the Python suite's
    run `RUN` records and a manifest naming the site's address and where
    coverage.py writes its summary.
    """
    laid(
        root      = tmp_path,
        summaries = {
            "summaries/python.json": {"totals": python(10, 90)},
            ".cache/coverage/site/coverage-summary.json": {"total": site(10, 10)}
        }
    )
    (tmp_path / "summaries/results.xml").write_text(reported(RUN))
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


@mark.parametrize("cases", [param(RUN, id="as-run"), param(RUN[::-1], id="reversed")])
@mark.usefixtures("measured")
def test_the_results_tally_each_folder_in_the_order_of_its_path(
    cases : list[tuple[str, str, str | None]],
    total : ModuleType
):
    """
    Asserts the results count the tests of each module folder that passed,
    failed, and were skipped beside the seconds they ran and the tests each
    module holds, a failure or an error counting a test failed, ordered by
    the folder's and the module's path whatever order the report lists the
    tests in, beside the tests passed in all.
    """
    Path("summaries/results.xml").write_text(reported(cases))

    assert total.Results.read().model_dump() == TALLIED


def test_a_reused_report_s_results_are_read_in_place_of_the_suite_s_own(
    measured : Path,
    total    : ModuleType
):
    """
    Asserts the results come from the report a run of the same tree attached
    wherever the reused directory holds one under the artifact's name.
    """
    (measured / "reused/python-coverage").mkdir(parents=True)
    (measured / "reused/python-coverage/results.xml").write_text(
        reported([("tests/hooks/route.py", "0.500", None)])
    )

    assert total.Results.read(measured / "reused").model_dump() == {
        "passed"  : 1,
        "folders" : [
            {
                "failed"  : 0,
                "folder"  : "tests/hooks",
                "passed"  : 1,
                "seconds" : 0.5,
                "skipped" : 0,
                "modules" : [1]
            }
        ]
    }


@mark.parametrize(
    "case",
    [
        param(("../outside/tests.py", "0.100", None), id="file-outside-the-suite"),
        param(("tests/&lt;b&gt;/app.py", "0.100", None), id="folder-holding-markup"),
        param(("tests/tooling/cli/app.txt", "0.100", None), id="file-no-module"),
        param(("tests/tooling/cli/app.py", "-0.100", None), id="time-below-zero"),
        param(("tests/tooling/cli/app.py", "nan", None), id="time-not-a-number"),
        param(("tests/tooling/cli/app.py", "soon", None), id="time-as-text"),
        param(("tests/tooling/cli/app.py", "inf", None), id="time-infinite"),
        param(("tests/9geodesy/egm.py", "0.100", None), id="folder-opening-on-a-digit")
    ]
)
@mark.usefixtures("measured")
def test_a_report_holding_what_pytest_never_writes_stops_the_results(
    case  : tuple[str, str, str | None],
    total : ModuleType
):
    """
    Asserts the results refuse a report as untrusted data wherever a test
    sits outside a module under `tests/` or ran for anything but a finite
    number of seconds no smaller than zero.
    """
    Path("summaries/results.xml").write_text(reported([case]))

    with raises(ValidationError):
        total.Results.read()


@mark.usefixtures("commit")
def test_publishing_writes_the_results_beside_the_total(
    answering : Answering,
    measured  : Path,
    total     : ModuleType
):
    """
    Asserts that the task, told to publish, writes the results of the Python
    suite's last run into `suite.json` beside the total.
    """
    answering(total.History, Answered(status_code=404))

    total.main(publish_to=measured)

    assert loads((measured / "suite.json").read_text(encoding="utf-8")) == TALLIED


@mark.usefixtures("commit")
def test_publishing_from_a_reused_report_writes_its_results(
    answering : Answering,
    measured  : Path,
    total     : ModuleType
):
    """
    Asserts that the task, told to publish beside a reused report, writes
    the results that report holds in place of the suite's own last run.
    """
    answering(total.History, Answered(status_code=404))
    (measured / "reused/python-coverage").mkdir(parents=True)
    (measured / "reused/python-coverage/results.xml").write_text(
        reported([("tests/hooks/route.py", "0.500", None)])
    )

    total.main(publish_to=measured, reused=measured / "reused")

    assert loads((measured / "suite.json").read_text(encoding="utf-8"))["folders"] == [
        {
            "failed"  : 0,
            "folder"  : "tests/hooks",
            "passed"  : 1,
            "seconds" : 0.5,
            "skipped" : 0,
            "modules" : [1]
        }
    ]


@mark.usefixtures("measured")
def test_a_folder_s_seconds_round_to_the_milliseconds_the_report_records(
    total: ModuleType
):
    """
    Asserts the seconds of a folder's tests sum to the milliseconds the
    report records, free of the binary remainder a sum of decimals leaves.
    """
    Path("summaries/results.xml").write_text(
        reported(
            cases = [
                ("tests/hooks/route.py", "0.100", None),
                ("tests/hooks/route.py", "0.200", None)
            ]
        )
    )

    assert total.Results.read().folders[0].seconds == 0.3


@mark.usefixtures("measured")
def test_a_module_path_holding_digits_names_its_folder(total: ModuleType):
    """
    Asserts a test in a module or folder whose name holds digits after its
    first letter counts in the folder its path names.
    """
    Path("summaries/results.xml").write_text(
        reported([("tests/geodesy2/egm2008.py", "0.500", None)])
    )

    assert total.Results.read().folders[0].folder == "tests/geodesy2"


def test_py_cover_writes_the_results_where_the_task_reads_them(total: ModuleType):
    """
    Asserts the JUnit XML report `py:cover` writes lands at the path
    `Results.written` names beside coverage.py's JSON report.
    """
    words = split(
        Path(".mise/tasks/py/cover").read_text(encoding="utf-8").splitlines()[-1]
    )

    assert Path(words[words.index("--junit-xml") + 1]) == total.Results.written()
    assert words[words.index("-o") + 1] == "junit_family=xunit1"


@mark.usefixtures("measured")
def test_an_internal_error_naming_no_module_stops_the_results(total: ModuleType):
    """
    Asserts the results refuse the test case pytest writes for an internal
    error, which names no module file, rather than count it in any folder.
    """
    Path("summaries/results.xml").write_text(
        reported([]).replace(
            "</testsuite>",
            '<testcase classname="pytest" name="internal" time="0.000">'
            '<error message="internal error" /></testcase></testsuite>'
        )
    )

    with raises(ValidationError):
        total.Results.read()


@mark.usefixtures("measured")
def test_a_report_holding_no_test_publishes_no_folder(total: ModuleType):
    """
    Asserts a report listing no test reduces to no folder and no test
    passed.
    """
    Path("summaries/results.xml").write_text(reported([]))

    assert total.Results.read().model_dump() == {"passed": 0, "folders": []}


@mark.parametrize(
    "testcases",
    [
        param(
            '<testcase classname="c" name="n" file="tests/hooks/route.py" line="1" '
            'time="0.375"><failure /></testcase>'
            '<testcase classname="c" name="n" file="tests/hooks/route.py" line="1" '
            'time="0.125"><error /></testcase>',
            id = "failed-then-torn-down-in-error"
        ),
        param(
            '<testcase classname="c" name="n" file="tests/hooks/route.py" line="1" '
            'time="0.500"><skipped /><error /></testcase>',
            id = "skipped-then-torn-down-in-error"
        )
    ]
)
@mark.usefixtures("measured")
def test_a_test_recording_an_error_beside_another_outcome_counts_once_as_failed(
    testcases : str,
    total     : ModuleType
):
    """
    Asserts a test whose teardown errors after its call failed, which pytest
    writes as two elements, or after it skipped, which pytest writes as one,
    counts once, as failed, over the seconds every phase ran.
    """
    Path("summaries/results.xml").write_text(
        reported([]).replace("</testsuite>", f"{testcases}</testsuite>")
    )

    assert total.Results.read().folders == [
        total.Folder(
            failed  = 1,
            folder  = "tests/hooks",
            modules = [1],
            passed  = 0,
            seconds = 0.5,
            skipped = 0
        )
    ]


@mark.usefixtures("measured")
def test_tests_sharing_a_name_in_two_classes_count_as_two(total: ModuleType):
    """
    Asserts two tests of one name, each in its own class of one module,
    count as two tests.
    """
    Path("summaries/results.xml").write_text(
        reported([]).replace(
            "</testsuite>",
            '<testcase classname="c.TestA" name="n" file="tests/hooks/route.py" '
            'line="1" time="0.250"></testcase>'
            '<testcase classname="c.TestB" name="n" file="tests/hooks/route.py" '
            'line="1" time="0.250"></testcase></testsuite>'
        )
    )

    assert total.Results.read().folders[0].passed == 2


def test_the_site_s_fixture_holds_the_results_the_task_writes(total: ModuleType):
    """
    Asserts the results the site's tests hold, which a site build with no
    recorded run draws, carry every field the task writes into `suite.json`
    and the tests their folders passed in all, whatever layout `docs:render`
    gives the file.
    """
    held = loads(
        Path("docs/.vitepress/tests/common/reproduce/suite.json").read_text(
            encoding = "utf-8"
        )
    )

    assert loads(total.Results(folders=held["folders"]).model_dump_json()) == held
