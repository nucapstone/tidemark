"""
Pins the pooled total the README badge reads, adding both suites' counts as
coverage.py adds its own, and the history of recent totals the `🌊 Pages`
run extends from what the deployed site already holds.
"""

from collections.abc       import Callable
from common.services       import Answered, Recorded
from coverage.results      import Numbers
from hypothesis            import given
from hypothesis.strategies import integers
from json     import dumps, loads
from pathlib  import Path
from pydantic import ValidationError
from pytest   import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from requests import HTTPError
from types    import ModuleType

TODAY = {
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


def pooled(python: dict, site: dict, total: ModuleType) -> Numbers:
    """
    Returns the totals coverage.py wrote in `python` and the totals Vitest
    wrote in `site`, read through the task's own records and added as the
    task adds them.
    """
    return (
        total.CoverageSummary.model_validate(python).numbers
        + total.VitestSummary.model_validate(site).numbers
    )


def python(missed: int, statements: int) -> dict:
    """
    Returns the totals coverage.py writes for a suite that missed `missed`
    of its `statements` statements and took every branch.
    """
    return {
        "missing_branches" : 0,
        "missing_lines"    : missed,
        "num_branches"     : 0,
        "num_statements"   : statements
    }


def site(covered: int, statements: int) -> dict:
    """
    Returns the totals Vitest writes for a suite that covered `covered` of
    its `statements` statements and carries no branch.
    """
    return {
        "branches"   : {"covered": 0, "total": 0},
        "statements" : {"covered": covered, "total": statements}
    }


@fixture
def measured(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Enters a directory holding the summary each suite's coverage run leaves,
    the Python suite missing ten of its ninety statements and the site's
    covering all ten of its own, beside a manifest naming the site's address
    and where coverage.py writes its summary.
    """
    summaries = {
        "summaries/python.json": {"totals": python(10, 90)},
        ".cache/coverage/site/coverage-summary.json": {"total": site(10, 10)}
    }
    for name, summary in summaries.items():
        (tmp_path / name).parent.mkdir(parents=True)
        (tmp_path / name).write_text(dumps(summary))
    (tmp_path / "pyproject.toml").write_text(
        '[project.urls]\nHomepage = "https://example.test/"\n\n'
        '[tool.coverage.json]\noutput = "summaries/python.json"\n'
    )
    monkeypatch.chdir(tmp_path)

    return tmp_path


@fixture(scope="module")
def total(load_task: Callable[[str], ModuleType]) -> ModuleType:
    """
    Loads the total task script.
    """
    return load_task(".mise/tasks/repo/total.py")


@fixture
def site_answering(
    monkeypatch : MonkeyPatch,
    total       : ModuleType
) -> Callable[..., Recorded]:
    """
    Returns a function pointing the task's read of the deployed site at a
    session answering with the response given, recording what it was asked.
    """
    def point(answer: Answered) -> Recorded:
        """
        Points the task's `get` at a session answering with `answer`.
        """
        session = Recorded.answering(answer)
        monkeypatch.setattr(total, "get", session.get)

        return session

    return point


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


@given(
    python_missed = integers(0, 500),
    site_missed   = integers(0, 500),
    size          = integers(10_000, 100_000)
)
def test_two_suites_at_the_gate_never_pool_below_it(
    python_missed : int,
    site_missed   : int,
    size          : int,
    total         : ModuleType
):
    """
    Asserts a pooled total never falls below 95% while each suite holds at
    or above 95% on its own, each missing at most five hundred of at least
    ten thousand statements and as many of its branches.
    """
    summed = pooled(
        python = {
            "missing_branches" : python_missed,
            "missing_lines"    : python_missed,
            "num_branches"     : size,
            "num_statements"   : size
        },
        site = {
            "branches"   : {"covered": size - site_missed, "total": size},
            "statements" : {"covered": size - site_missed, "total": size}
        },
        total = total
    )

    assert summed.pc_covered >= 95


@mark.parametrize(
    "answer, error",
    [
        param(Answered(status_code=503), HTTPError, id="site-unavailable"),
        param(
            Answered(body=[{"commit": "f" * 40}]),
            ValidationError,
            id = "history-malformed"
        )
    ]
)
def test_a_failed_read_of_the_history_writes_nothing(
    answer         : Answered,
    error          : type[Exception],
    monkeypatch    : MonkeyPatch,
    site_answering : Callable[..., Recorded],
    tmp_path       : Path,
    total          : ModuleType
):
    """
    Asserts any failure to read the history other than its absence, a
    history the site serves in a shape the task cannot read included, stops
    the run before either file is written, so a history the site holds is
    never replaced by one that lost it.
    """
    site_answering(answer)
    monkeypatch.setenv("COMMIT", "f" * 40)

    with raises(error):
        total.publish("https://tidemark.fyi/", tmp_path, pooled(total=total, **TODAY))

    assert list(tmp_path.iterdir()) == []


def test_publishing_reads_the_history_from_the_address_the_manifest_declares(
    measured       : Path,
    monkeypatch    : MonkeyPatch,
    site_answering : Callable[..., Recorded],
    total          : ModuleType
):
    """
    Asserts that the task, told to publish, reads the history once from the
    homepage the manifest declares and writes the whole number beside it
    into the directory named.
    """
    session = site_answering(Answered(status_code=404))
    monkeypatch.setenv("COMMIT", "f" * 40)

    total.main(publish_to=measured)

    assert session.calls[0]["url"] == "https://example.test/coverage-history.json"
    assert len(session.calls) == 1
    assert (measured / "coverage.json").read_text(encoding="utf-8") == "90\n"


def test_the_task_prints_the_total_of_each_suite_s_last_run(
    capsys   : CaptureFixture[str],
    measured : Path,
    total    : ModuleType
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
            Answered(body=[{"commit": "f" * 40, "total": 99.5}, *HELD[:19]]),
            HELD[:19],
            id = "same-commit-again"
        )
    ]
)
def test_publishing_puts_the_run_ahead_of_the_history_the_site_holds(
    answer         : Answered,
    kept           : list[dict],
    monkeypatch    : MonkeyPatch,
    site_answering : Callable[..., Recorded],
    tmp_path       : Path,
    total          : ModuleType
):
    """
    Asserts the published total is the whole number the badge reads, and
    that the history leads with this run's commit and total ahead of the
    most recent the deployed site holds, twenty in all, a site answering
    `404` before the first run publishes one leaving this run alone and a
    second run on the same commit replacing that commit's earlier total.
    """
    session = site_answering(answer)
    output  = tmp_path / "output"
    monkeypatch.setenv("COMMIT", "f" * 40)
    monkeypatch.setenv("GITHUB_OUTPUT", str(output))

    total.publish("https://tidemark.fyi/", tmp_path, pooled(total=total, **TODAY))
    written = (tmp_path / "coverage-history.json").read_text(encoding="utf-8")

    assert session.calls[0]["url"] == "https://tidemark.fyi/coverage-history.json"
    assert session.calls[0]["timeout"] == 30
    assert (tmp_path / "coverage.json").read_text(encoding="utf-8") == "99\n"
    assert loads(written) == [{"commit": "f" * 40, "total": 99.67}, *kept]
    assert output.read_text(encoding="utf-8") == f"history={written}"
