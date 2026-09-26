"""
Pins the `tidemark fetch gauges` command, covering which gauges it fetches,
what it prints for each, and the names and the span it refuses.
"""

from common.cli import invoke
from pytest     import CaptureFixture, MonkeyPatch, fixture

from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames  import KEY
from tidemark.gauges.series  import Series


@fixture
def fetching(monkeypatch: MonkeyPatch) -> list[Series]:
    """
    Stands in for each series' fetch, so the command runs without a request
    reaching the ERDDAP.

    Returns:
        The series the command fetched, in the order it fetched them.
    """
    asked: list[Series] = []

    def fetch(series: Series) -> str:
        """
        Records `series` and returns the line a fetch of it prints.
        """
        asked.append(series)
        return f"Fetched {series.station}"

    monkeypatch.setattr(Series, "fetch", fetch)

    return asked


def test_fetch_fetches_each_named_gauge_over_the_span_in_turn(
    capsys   : CaptureFixture,
    fetching : list[Series]
):
    """
    Asserts that each gauge named on the command line is fetched over the
    days `--start` and `--end` name, in the order given, with the line each
    fetch returns printed as it lands.
    """
    result = invoke(
        "fetch",
        "gauges",
        "USGS_tide_Saco_ME",
        "Hohonu_tide_Bath_ME",
        "--start",
        "2025-06-01",
        "--end",
        "2025-06-02"
    )

    assert result.code == 0
    assert capsys.readouterr().out.splitlines() == [
        "Fetched USGS_tide_Saco_ME", "Fetched Hohonu_tide_Bath_ME"
    ]
    assert {series.span.name for series in fetching} == {"2025-06-01--2025-06-02"}


def test_fetch_refuses_a_gauge_the_erddap_publishes_no_series_for(
    capsys   : CaptureFixture,
    fetching : list[Series]
):
    """
    Asserts that a name the catalog files no ERDDAP series under, a NOAA
    station among them, exits 1 naming it beside the gauges the ERDDAP does
    publish, and that nothing is fetched, not even the names it knows.
    """
    result = invoke(
        "fetch",
        "gauges",
        "Hohonu_tide_Bath_ME",
        "NWLON_8418150",
        "--start",
        "2025-06-01",
        "--end",
        "2025-06-02"
    )
    printed = capsys.readouterr().out.splitlines()

    assert result.code == 1
    assert printed[0] == "NWLON_8418150 has no series on the ERDDAP"
    assert printed[1].startswith("The ERDDAP publishes Greenstream_tide_ME_BKS, ")
    assert fetching == []


def test_fetch_refuses_a_span_ending_before_it_starts(fetching: list[Series]):
    """
    Asserts that a span whose last day falls before its first exits 1 naming
    the rule it breaks, before any gauge is fetched.
    """
    result = invoke("fetch", "gauges", "--start", "2025-06-02", "--end", "2025-06-01")

    assert result.code == 1
    assert "a span ends on or after the day it starts" in result.reported
    assert fetching == []


def test_fetch_without_a_name_fetches_every_gauge_the_erddap_publishes(
    fetching: list[Series]
):
    """
    Asserts that naming no gauge fetches every gauge whose series the
    NERACOOS ERDDAP publishes, in the catalog's order.
    """
    invoke("fetch", "gauges", "--start", "2025-06-01", "--end", "2025-06-02")

    assert [each.station for each in fetching] == list(Catalog.shipped().erddap[KEY])
